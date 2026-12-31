const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_only_jwt_secret_key_min_32_characters_long';
process.env.AGENT_INTERNAL_API_KEY = process.env.AGENT_INTERNAL_API_KEY || 'test_only_agent_internal_api_key_32_chars_min';
const app = require('../src/index');
const db = require('../src/db');
const { reserveTokenBudget, reconcileTokenBudget, releaseTokenBudget } = require('../src/utils/budget');

let apiServer;
let baseUrl;
let agentProc;

function resolvePythonBin(agentDir) {
  if (process.env.PYTHON_BIN && process.env.PYTHON_BIN.trim()) {
    return process.env.PYTHON_BIN.trim();
  }
  const winVenv = path.join(agentDir, '.venv', 'Scripts', 'python.exe');
  if (fs.existsSync(winVenv)) return winVenv;
  const posixVenv = path.join(agentDir, '.venv', 'bin', 'python');
  if (fs.existsSync(posixVenv)) return posixVenv;
  return process.platform === 'win32' ? 'python' : 'python3';
}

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

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

test.before(async () => {
  await new Promise((resolve) => {
    apiServer = http.createServer(app);
    apiServer.listen(0, '127.0.0.1', () => {
      const { port } = apiServer.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });

  const agentDir = path.resolve(__dirname, '../../agent');
  const pyExe = resolvePythonBin(agentDir);
  agentProc = spawn(pyExe, ['-m', 'uvicorn', 'app.main:app', '--app-dir', agentDir, '--port', '8000'], {
    stdio: 'ignore',
    env: { ...process.env, AGENT_INTERNAL_API_KEY: process.env.AGENT_INTERNAL_API_KEY },
  });

  let agentReady = false;
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch('http://127.0.0.1:8000/health');
      if (res.ok) {
        agentReady = true;
        break;
      }
    } catch {
      // wait
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!agentReady) {
    throw new Error('FastAPI agent failed to start on port 8000');
  }
});

test.after(async () => {
  if (agentProc) agentProc.kill();
  if (apiServer) await new Promise((resolve) => apiServer.close(resolve));
});

test('1. Strict schemas reject unknown fields and invalid UUID params return 400', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Schema Tester', email: `schema_${suffix}@test.local`, password: 'Password123' },
  });
  const token = reg.data.token;

  const badBodies = [
    ['/api/projects', { name: 'OK', extraField: true }],
    ['/api/rooms', { projectId: '00000000-0000-0000-0000-000000000000', name: 'R', roomType: 'living', length: 12, width: 10, height: 10, injected: 1 }],
    ['/api/sessions', { roomId: '00000000-0000-0000-0000-000000000000', unexpected: 'x' }],
    ['/api/renders/queue', { versionId: '00000000-0000-0000-0000-000000000000', cost: 0 }],
    ['/api/shares', { sessionId: '00000000-0000-0000-0000-000000000000', versionId: '00000000-0000-0000-0000-000000000000', isApproved: true }],
    ['/api/catalogue', { category: 'seating', name: 'Sofa', approval_status: 'approved' }],
  ];
  for (const [route, body] of badBodies) {
    const res = await apiFetch(route, { method: 'POST', token, body });
    assert.equal(res.status, 400, `Expected 400 for unknown field on ${route}`);
    assert.equal(res.data.error, 'VALIDATION_ERROR');
  }

  const badUuidRoutes = [
    ['GET', '/api/rooms/not-a-uuid'],
    ['GET', '/api/rooms/project/not-a-uuid'],
    ['GET', '/api/sessions/not-a-uuid'],
    ['GET', '/api/sessions/room/not-a-uuid'],
    ['GET', '/api/renders/not-a-uuid'],
    ['GET', '/api/renders/session/not-a-uuid'],
    ['GET', '/api/shares/session/not-a-uuid'],
    ['POST', '/api/shares/not-a-uuid/revoke'],
  ];
  for (const [method, route] of badUuidRoutes) {
    const res = await apiFetch(route, { method, token });
    assert.equal(res.status, 400, `Expected 400 for invalid UUID on ${method} ${route}`);
  }
});

test('2. Upload magic-byte check, 10MB cap, and cross-org /api/uploads/file blocking', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const regA = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Up A', email: `upa_${suffix}@test.local`, password: 'Password123' },
  });
  const regB = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Up B', email: `upb_${suffix}@test.local`, password: 'Password123' },
  });
  const tokenA = regA.data.token;
  const tokenB = regB.data.token;

  const projA = await apiFetch('/api/projects', { method: 'POST', token: tokenA, body: { name: 'PA' } });
  const roomA = await apiFetch('/api/rooms', {
    method: 'POST',
    token: tokenA,
    body: { projectId: projA.data.project.id, name: 'RA', roomType: 'living', length: 14, width: 12, height: 10 },
  });
  const roomAId = roomA.data.room.id;

  // Spoofed PNG magic bytes rejected
  const spoofed = await apiFetch(`/api/uploads/rooms/${roomAId}`, {
    method: 'POST',
    token: tokenA,
    body: {
      kind: 'floor_plan',
      mimeType: 'image/png',
      dataBase64: Buffer.from('not really a png').toString('base64'),
    },
  });
  assert.equal(spoofed.status, 400);
  assert.equal(spoofed.data.error, 'INVALID_FILE_CONTENT');

  // >10MB decoded file rejected (10MB + 1 byte)
  const tooBig = Buffer.alloc(10 * 1024 * 1024 + 1, 0x41);
  tooBig.set(VALID_PNG_BYTES, 0);
  const bigRes = await apiFetch(`/api/uploads/rooms/${roomAId}`, {
    method: 'POST',
    token: tokenA,
    body: {
      kind: 'floor_plan',
      mimeType: 'image/png',
      dataBase64: tooBig.toString('base64'),
    },
  });
  assert.equal(bigRes.status, 413);
  assert.equal(bigRes.data.error, 'FILE_TOO_LARGE');

  // Valid PNG succeeds for Org A
  const validUpload = await apiFetch(`/api/uploads/rooms/${roomAId}`, {
    method: 'POST',
    token: tokenA,
    body: {
      kind: 'floor_plan',
      mimeType: 'image/png',
      dataBase64: VALID_PNG_BYTES.toString('base64'),
    },
  });
  assert.equal(validUpload.status, 201);
  const signedUrl = validUpload.data.signedUrl;
  const uploadedPath = path.resolve(__dirname, '../../storage', validUpload.data.storageKey);

  try {
    // Org A can download with valid signed URL
    const ownerDl = await apiFetch(signedUrl, { token: tokenA });
    assert.equal(ownerDl.status, 200);

    // Org B cannot download Org A's signed URL even with valid HMAC signature
    const attackerDl = await apiFetch(signedUrl, { token: tokenB });
    assert.equal(attackerDl.status, 404);
    assert.equal(attackerDl.data.error, 'FILE_NOT_FOUND');
  } finally {
    if (fs.existsSync(uploadedPath)) fs.unlinkSync(uploadedPath);
  }
});

test('3. Cross-session/org parentVersionId rejected and malformed share tokens rejected', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const regA = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Parent A', email: `parenta_${suffix}@test.local`, password: 'Password123' },
  });
  const regB = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Parent B', email: `parentb_${suffix}@test.local`, password: 'Password123' },
  });

  const projA = await apiFetch('/api/projects', { method: 'POST', token: regA.data.token, body: { name: 'PA' } });
  const roomA = await apiFetch('/api/rooms', {
    method: 'POST',
    token: regA.data.token,
    body: { projectId: projA.data.project.id, name: 'RA', roomType: 'living', length: 14, width: 12, height: 10 },
  });
  const sessA = await apiFetch('/api/sessions', { method: 'POST', token: regA.data.token, body: { roomId: roomA.data.room.id } });
  const verA = await apiFetch(`/api/sessions/${sessA.data.session.id}/versions`, {
    method: 'POST',
    token: regA.data.token,
    body: {
      layout2d: {
        furniture: [{ id: 'f1', name: 'Sofa', category: 'seating', x: 2, y: 2, width: 5, depth: 3, height: 2.8 }],
      },
    },
  });
  assert.equal(verA.status, 201);

  const projB = await apiFetch('/api/projects', { method: 'POST', token: regB.data.token, body: { name: 'PB' } });
  const roomB = await apiFetch('/api/rooms', {
    method: 'POST',
    token: regB.data.token,
    body: { projectId: projB.data.project.id, name: 'RB', roomType: 'living', length: 14, width: 12, height: 10 },
  });
  const sessB = await apiFetch('/api/sessions', { method: 'POST', token: regB.data.token, body: { roomId: roomB.data.room.id } });

  // Org B tries to link its version to Org A's parentVersionId
  const hijack = await apiFetch(`/api/sessions/${sessB.data.session.id}/versions`, {
    method: 'POST',
    token: regB.data.token,
    body: {
      parentVersionId: verA.data.version.id,
      layout2d: {
        furniture: [{ id: 'f1', name: 'Sofa', category: 'seating', x: 2, y: 2, width: 5, depth: 3, height: 2.8 }],
      },
    },
  });
  assert.equal(hijack.status, 404);
  assert.equal(hijack.data.error, 'PARENT_VERSION_NOT_FOUND');

  // Malformed share tokens rejected on both endpoints
  const badView = await apiFetch('/api/shares/not-hex');
  assert.equal(badView.status, 400);
  assert.equal(badView.data.error, 'INVALID_SHARE_TOKEN');

  const badAssets = await apiFetch('/api/shares/not-hex/assets?key=renders/x.png');
  assert.equal(badAssets.status, 400);
  assert.equal(badAssets.data.error, 'INVALID_SHARE_TOKEN');
});

test('4. Inactive organisation blocked on login and on existing authenticated requests', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const email = `inactive_${suffix}@test.local`;
  const password = 'Password123';
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Inactive User', email, password },
  });
  assert.equal(reg.status, 201);
  const token = reg.data.token;
  const orgId = reg.data.user.organisation_id;

  // Deactivate org
  await db.query('UPDATE organisations SET is_active = FALSE WHERE id = $1', [orgId]);

  // Existing JWT is blocked immediately
  const projectsRes = await apiFetch('/api/projects', { token });
  assert.equal(projectsRes.status, 403);
  assert.equal(projectsRes.data.error, 'ORGANISATION_INACTIVE');

  // Login is also blocked
  const loginRes = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(loginRes.status, 403);
  assert.equal(loginRes.data.error, 'ORGANISATION_INACTIVE');
});

test('5. Atomic AI token budget reservation blocks parallel race and reconciles/releases properly', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Race Tester', email: `race_${suffix}@test.local`, password: 'Password123' },
  });
  const token = reg.data.token;
  const orgId = reg.data.user.organisation_id;

  // Exact room for 1 reservation (default reserve = 500)
  await db.query('UPDATE organisations SET token_limit = 500, tokens_used = 0 WHERE id = $1', [orgId]);

  const proj = await apiFetch('/api/projects', { method: 'POST', token, body: { name: 'Race Proj' } });
  const room = await apiFetch('/api/rooms', {
    method: 'POST',
    token,
    body: { projectId: proj.data.project.id, name: 'Living', roomType: 'living_room', length: 14, width: 12, height: 10 },
  });
  const sess = await apiFetch('/api/sessions', {
    method: 'POST',
    token,
    body: {
      roomId: room.data.room.id,
      preferences: {
        theme: 'Modern Light',
        wall_finish: 'Paint',
        floor_material: 'Tile',
        wood_laminate: 'Oak',
        fabric: 'Linen',
        pop_ceiling: 'Plain',
        lighting_setup: 'Warm',
      },
    },
  });

  // 1) Pure atomic race: 3 simultaneous reservations against a 500-token limit (reserve = 500 each)
  const raceResults = await Promise.all([
    reserveTokenBudget(orgId, 500),
    reserveTokenBudget(orgId, 500),
    reserveTokenBudget(orgId, 500),
  ]);
  const raceWinners = raceResults.filter((r) => r.ok);
  const raceBlocked = raceResults.filter((r) => !r.ok && r.status === 429 && r.error === 'TOKEN_LIMIT_EXCEEDED');
  assert.equal(raceWinners.length, 1, 'Expected exactly 1 concurrent reservation winner');
  assert.equal(raceBlocked.length, 2, 'Expected exactly 2 concurrent reservations blocked with 429');
  const afterRace = await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId]);
  assert.equal(Number(afterRace.rows[0].tokens_used), 500);

  // 2) Full HTTP endpoint check: with the 500-token reservation held, /generate is blocked with 429
  const blockedHttp = await apiFetch(`/api/sessions/${sess.data.session.id}/generate`, {
    method: 'POST',
    token,
    body: { useMock: true },
  });
  assert.equal(blockedHttp.status, 429);
  assert.equal(blockedHttp.data.error, 'TOKEN_LIMIT_EXCEEDED');

  // 3) Release on failure restores budget to 0
  await releaseTokenBudget(orgId, 500);
  const afterRelease = await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId]);
  assert.equal(Number(afterRelease.rows[0].tokens_used), 0);

  // 4) HTTP mock generate succeeds when limit covers worst-case reservation and reconciles to actual usage (0 tokens)
  await db.query('UPDATE organisations SET token_limit = 100000 WHERE id = $1', [orgId]);
  const genOk = await apiFetch(`/api/sessions/${sess.data.session.id}/generate`, {
    method: 'POST',
    token,
    body: { useMock: true },
  });
  assert.equal(genOk.status, 201);
  const afterMock = await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId]);
  assert.equal(Number(afterMock.rows[0].tokens_used), 0);

  // 5) Reconcile adjusts reservation to actual non-zero token usage
  const r2 = await reserveTokenBudget(orgId, 400);
  assert.equal(r2.ok, true);
  await reconcileTokenBudget(orgId, 400, 125);
  const afterReconcile = await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId]);
  assert.equal(Number(afterReconcile.rows[0].tokens_used), 125);
});
