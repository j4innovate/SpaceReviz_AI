const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_only_jwt_secret_key_min_32_characters_long';
process.env.AGENT_INTERNAL_API_KEY = process.env.AGENT_INTERNAL_API_KEY || 'test_only_agent_internal_api_key_32_chars_min';

const app = require('../src/index');
const db = require('../src/db');

let server;
let baseUrl;

async function apiFetch(route, { method = 'GET', token = null, body = null } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== null) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return { status: res.status, headers: res.headers, data: await res.json() };
  }
  return { status: res.status, headers: res.headers, data: Buffer.from(await res.arrayBuffer()) };
}

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test('1. render_jobs has glb_key and walkthrough_meta_json, and share + preview serve GLB securely', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Builder GLB', email: `glb_${suffix}@test.local`, password: 'Password123', organisationName: 'SecretOrgName' },
  });
  assert.equal(reg.status, 201);
  const token = reg.data.token;

  const proj = await apiFetch('/api/projects', { method: 'POST', token, body: { name: 'GLB Project' } });
  const room = await apiFetch('/api/rooms', {
    method: 'POST',
    token,
    body: {
      projectId: proj.data.project.id,
      name: 'Living Room',
      roomType: 'living_room',
      length: 14,
      width: 12,
      height: 10,
      doors: [{ id: 'd1', kind: 'door', wall: 'south', offset: 1, width: 3, swing_clearance: 3 }],
    },
  });
  const sess = await apiFetch('/api/sessions', { method: 'POST', token, body: { roomId: room.data.room.id } });
  const sessionId = sess.data.session.id;

  const verInsert = await db.query(
    `INSERT INTO design_versions (session_id, version_number, layout_2d_json, validation_passed, is_approved)
     VALUES ($1, 1, $2::jsonb, TRUE, TRUE) RETURNING id`,
    [
      sessionId,
      JSON.stringify({
        room: { unit: 'feet', length: 14, width: 12, height: 10 },
        openings: [{ id: 'd1', kind: 'door', wall: 'south', offset: 1, width: 3, swing_clearance: 3 }],
        furniture: [{ id: 'f1', name: 'Sofa', category: 'seating', x: 4, y: 1, width: 5.5, depth: 3, height: 2.8 }],
      }),
    ]
  );
  const versionId = verInsert.rows[0].id;

  const glbFilename = `test_walk_${suffix}.glb`;
  const glbKey = `renders/${glbFilename}`;
  const rendersDir = path.resolve(__dirname, '../../storage/renders');
  fs.mkdirSync(rendersDir, { recursive: true });
  const glbPath = path.join(rendersDir, glbFilename);
  // Minimal valid GLB header magic bytes
  fs.writeFileSync(glbPath, Buffer.from('glTF\x02\x00\x00\x00\x10\x00\x00\x00', 'latin1'));

  const meta = {
    roomName: 'Living Room',
    bounds: { length: 4.267, width: 3.658, height: 3.048 },
    spawn: { x: 0.76, y: 0.8, z: 1.6 },
    colliders: [],
    doorways: [{ id: 'd1', wall: 'south', minX: 0.305, maxX: 1.219, minY: -0.2, maxY: 0.2 }],
  };

  try {
    const jobRes = await db.query(
      `INSERT INTO render_jobs (version_id, idempotency_key, status, glb_key, walkthrough_meta_json)
       VALUES ($1, $2, 'completed', $3, $4::jsonb) RETURNING id`,
      [versionId, `idem_glb_${suffix}`, glbKey, JSON.stringify(meta)]
    );
    const jobId = jobRes.rows[0].id;

    // 1) Builder polls render status -> includes glb_key and walkthrough_meta_json
    const jobGet = await apiFetch(`/api/renders/${jobId}`, { token });
    assert.equal(jobGet.status, 200);
    assert.equal(jobGet.data.job.glb_key, glbKey);
    assert.deepEqual(jobGet.data.job.walkthrough_meta_json, meta);

    // 2) Builder previews GLB inside the app via signed URL
    const signed = await apiFetch(`/api/uploads/signed-url?key=${encodeURIComponent(glbKey)}`, { token });
    assert.equal(signed.status, 200);
    const previewRes = await apiFetch(signed.data.signedUrl, { token });
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.ok((previewRes.headers.get('content-type') || '').includes('model/gltf-binary'));

    // 3) Share link exposes glbUrl + walkthroughMeta and NO PII
    const shareCreate = await apiFetch('/api/shares', {
      method: 'POST',
      token,
      body: { sessionId, versionId },
    });
    assert.equal(shareCreate.status, 201);
    const shareToken = shareCreate.data.shareToken;

    const pubView = await apiFetch(`/api/shares/${shareToken}`);
    assert.equal(pubView.status, 200);
    assert.ok(pubView.data.render.glbUrl, 'Expected glbUrl on public share');
    assert.deepEqual(pubView.data.render.walkthroughMeta, meta);
    const pubJsonText = JSON.stringify(pubView.data);
    assert.ok(!pubJsonText.includes('SecretOrgName'), 'No org name in public share');
    assert.ok(!pubJsonText.includes(`glb_${suffix}@test.local`), 'No builder email in public share');

    // 4) Public GLB asset serves with model/gltf-binary and cross-origin CORP
    const glbAsset = await apiFetch(pubView.data.render.glbUrl);
    assert.equal(glbAsset.status, 200);
    assert.equal(glbAsset.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.ok((glbAsset.headers.get('content-type') || '').includes('model/gltf-binary'));
  } finally {
    if (fs.existsSync(glbPath)) fs.unlinkSync(glbPath);
  }
});

test('2. Polling GET /api/renders/:id does not hit rate limits', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Poller', email: `poll_${suffix}@test.local`, password: 'Password123' },
  });
  const token = reg.data.token;
  const fakeJobId = '00000000-0000-0000-0000-000000000000';

  for (let i = 0; i < 320; i += 1) {
    const res = await apiFetch(`/api/renders/${fakeJobId}`, { token });
    assert.notEqual(res.status, 429, `Polling hit 429 at iteration ${i}`);
  }
});

test('3. Confirm, approve, share, and revoke write structured audit_logs entries', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Audit Builder', email: `audit_${suffix}@test.local`, password: 'Password123' },
  });
  assert.equal(reg.status, 201);
  const token = reg.data.token;
  const orgId = reg.data.user.organisation_id;

  const proj = await apiFetch('/api/projects', { method: 'POST', token, body: { name: 'Audit Proj' } });
  const room = await apiFetch('/api/rooms', {
    method: 'POST',
    token,
    body: { projectId: proj.data.project.id, name: 'Living', roomType: 'living_room', length: 14, width: 12, height: 10 },
  });
  const roomId = room.data.room.id;

  // 1) Confirm features
  const conf = await apiFetch(`/api/rooms/${roomId}/confirm-features`, {
    method: 'POST',
    token,
    body: { length: 14.5 },
  });
  assert.equal(conf.status, 200);

  // 2) Create session & valid version, then approve
  const sess = await apiFetch('/api/sessions', { method: 'POST', token, body: { roomId } });
  const sessionId = sess.data.session.id;
  const verInsert = await db.query(
    `INSERT INTO design_versions (session_id, version_number, layout_2d_json, validation_passed, is_approved)
     VALUES ($1, 1, '{}'::jsonb, TRUE, FALSE) RETURNING id`,
    [sessionId]
  );
  const versionId = verInsert.rows[0].id;

  const appRes = await apiFetch(`/api/sessions/${sessionId}/versions/${versionId}/approve`, {
    method: 'POST',
    token,
  });
  assert.equal(appRes.status, 200);

  // 3) Create share link, then revoke
  const shareRes = await apiFetch('/api/shares', {
    method: 'POST',
    token,
    body: { sessionId, versionId },
  });
  assert.equal(shareRes.status, 201);
  const shareId = shareRes.data.share.id;

  const revokeRes = await apiFetch(`/api/shares/${shareId}/revoke`, { method: 'POST', token });
  assert.equal(revokeRes.status, 200);

  const logs = await db.query(
    `SELECT action FROM audit_logs WHERE organisation_id = $1 ORDER BY created_at ASC`,
    [orgId]
  );
  const actions = logs.rows.map((r) => r.action);
  for (const expected of [
    'room_features_confirmed',
    'design_version_approved',
    'share_link_created',
    'share_link_revoked',
  ]) {
    assert.ok(actions.includes(expected), `Missing audit_logs action '${expected}' in ${JSON.stringify(actions)}`);
  }
});
