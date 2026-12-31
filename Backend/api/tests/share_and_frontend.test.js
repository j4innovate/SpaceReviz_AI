const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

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
    return { status: res.status, data: await res.json() };
  }
  return { status: res.status, data: Buffer.from(await res.arrayBuffer()) };
}

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test('1. Frontend summary, room detail, session list, render list, and share list endpoints work', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'FE Tester', email: `fe_${suffix}@test.local`, password: 'Password123' },
  });
  const token = reg.data.token;

  const proj = await apiFetch('/api/projects', {
    method: 'POST',
    token,
    body: { name: 'FE Project', unitSystem: 'feet' },
  });
  const room = await apiFetch('/api/rooms', {
    method: 'POST',
    token,
    body: { projectId: proj.data.project.id, name: 'Living', roomType: 'living', length: 14, width: 12, height: 10 },
  });
  const sess = await apiFetch('/api/sessions', {
    method: 'POST',
    token,
    body: { roomId: room.data.room.id },
  });

  const summary = await apiFetch('/api/projects/summary', { token });
  assert.equal(summary.status, 200);
  assert.equal(summary.data.totalProjects, 1);

  const roomDetail = await apiFetch(`/api/rooms/${room.data.room.id}`, { token });
  assert.equal(roomDetail.status, 200);
  assert.equal(roomDetail.data.room.id, room.data.room.id);

  const sessList = await apiFetch(`/api/sessions/room/${room.data.room.id}`, { token });
  assert.equal(sessList.status, 200);
  assert.equal(sessList.data.sessions.length, 1);

  const renderList = await apiFetch(`/api/renders/session/${sess.data.session.id}`, { token });
  assert.equal(renderList.status, 200);
  assert.deepEqual(renderList.data.jobs, []);

  const shareList = await apiFetch(`/api/shares/session/${sess.data.session.id}`, { token });
  assert.equal(shareList.status, 200);
  assert.deepEqual(shareList.data.shares, []);
});

test('2. Customer share page loads only its own approved render images securely without login', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Share Tester', email: `shareimg_${suffix}@test.local`, password: 'Password123' },
  });
  const token = reg.data.token;

  const proj = await apiFetch('/api/projects', {
    method: 'POST',
    token,
    body: { name: 'Share Project', unitSystem: 'feet' },
  });
  const room = await apiFetch('/api/rooms', {
    method: 'POST',
    token,
    body: { projectId: proj.data.project.id, name: 'Living', roomType: 'living', length: 14, width: 12, height: 10 },
  });
  const sess = await apiFetch('/api/sessions', {
    method: 'POST',
    token,
    body: { roomId: room.data.room.id },
  });

  // Insert an approved version + completed render job with a real test file in storage/renders
  const verRes = await db.query(
    `INSERT INTO design_versions (session_id, version_number, layout_2d_json, validation_passed, is_approved)
     VALUES ($1, 1, '{"furniture":[]}', TRUE, TRUE)
     RETURNING id`,
    [sess.data.session.id]
  );
  const versionId = verRes.rows[0].id;

  const renderFilename = `test_share_${suffix}_360.png`;
  const renderKey = `renders/${renderFilename}`;
  const rendersDir = path.resolve(__dirname, '../../storage/renders');
  fs.mkdirSync(rendersDir, { recursive: true });
  const renderFilePath = path.join(rendersDir, renderFilename);
  fs.writeFileSync(renderFilePath, Buffer.from('PNG_TEST_BYTES'));

  try {
    await db.query(
      `INSERT INTO render_jobs (version_id, idempotency_key, status, output_360_keys)
       VALUES ($1, $2, 'completed', $3::jsonb)`,
      [versionId, `idem_${suffix}`, JSON.stringify([renderKey])]
    );

    const shareRes = await apiFetch('/api/shares', {
      method: 'POST',
      token,
      body: { sessionId: sess.data.session.id, versionId },
    });
    assert.equal(shareRes.status, 201);
    const shareToken = shareRes.data.shareToken;

    // Customer fetches share view without login
    const pubView = await apiFetch(`/api/shares/${shareToken}`);
    assert.equal(pubView.status, 200);
    assert.ok(pubView.data.render);
    assert.equal(pubView.data.render.imageUrls.length, 1);

    // Customer loads the render image URL without login and gets cross-origin CORP header
    const rawImgRes = await fetch(`${baseUrl}${pubView.data.render.imageUrls[0]}`);
    assert.equal(rawImgRes.status, 200);
    assert.equal(rawImgRes.headers.get('cross-origin-resource-policy'), 'cross-origin');
    const imgBytes = Buffer.from(await rawImgRes.arrayBuffer());
    assert.equal(imgBytes.toString('utf8'), 'PNG_TEST_BYTES');

    // Private signed file route also sets cross-origin CORP header for frontend rendering
    const signedRes = await apiFetch(`/api/uploads/signed-url?key=${encodeURIComponent(renderKey)}`, { token });
    assert.equal(signedRes.status, 200);
    const rawSignedFile = await fetch(`${baseUrl}${signedRes.data.signedUrl}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(rawSignedFile.status, 200);
    assert.equal(rawSignedFile.headers.get('cross-origin-resource-policy'), 'cross-origin');

    // Non-image routes stay same-origin (Helmet default)
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.headers.get('cross-origin-resource-policy'), 'same-origin');

    // Customer cannot use the share token to access an unrelated file or traverse paths
    const unrelated = await apiFetch(`/api/shares/${shareToken}/assets?key=renders/other.png`);
    assert.equal(unrelated.status, 403);

    const traversal = await apiFetch(`/api/shares/${shareToken}/assets?key=../../.env`);
    assert.equal(traversal.status, 400);
  } finally {
    if (fs.existsSync(renderFilePath)) {
      fs.unlinkSync(renderFilePath);
    }
  }
});
