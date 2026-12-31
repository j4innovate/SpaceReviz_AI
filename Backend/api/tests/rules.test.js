const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_only_jwt_secret_key_min_32_characters_long';
process.env.AGENT_INTERNAL_API_KEY = process.env.AGENT_INTERNAL_API_KEY || 'test_only_agent_internal_api_key_32_chars_min';
const app = require('../src/index');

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

let apiServer;
let apiBaseUrl;
let agentProc;

async function apiFetch(route, { method = 'GET', token = null, body = null } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== null) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${apiBaseUrl}${route}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, data: json };
}

test.before(async () => {
  await new Promise((resolve) => {
    apiServer = http.createServer(app);
    apiServer.listen(0, '127.0.0.1', () => {
      const { port } = apiServer.address();
      apiBaseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });

  // Start FastAPI agent on port 8000 if not already listening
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
      // wait for startup
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!agentReady) {
    throw new Error('FastAPI agent failed to start on port 8000 within 20s');
  }
});

test.after(async () => {
  if (agentProc) {
    agentProc.kill();
  }
  if (apiServer) {
    await new Promise((resolve) => apiServer.close(resolve));
  }
});

test('1. Reject negative or zero room measurements', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Meas Tester', email: `meas_${suffix}@test.local`, password: 'Password123' },
  });
  const token = reg.data.token;

  const proj = await apiFetch('/api/projects', {
    method: 'POST',
    token,
    body: { name: 'Measurement Project', unitSystem: 'feet' },
  });
  const projectId = proj.data.project.id;

  const zeroRoom = await apiFetch('/api/rooms', {
    method: 'POST',
    token,
    body: { projectId, name: 'Zero Room', roomType: 'living', length: 0, width: 12, height: 10 },
  });
  assert.equal(zeroRoom.status, 400);
  assert.equal(zeroRoom.data.error, 'INVALID_MEASUREMENTS');

  const negRoom = await apiFetch('/api/rooms', {
    method: 'POST',
    token,
    body: { projectId, name: 'Neg Room', roomType: 'living', length: 14, width: -5, height: 10 },
  });
  assert.equal(negRoom.status, 400);
  assert.equal(negRoom.data.error, 'INVALID_MEASUREMENTS');

  const validRoom = await apiFetch('/api/rooms', {
    method: 'POST',
    token,
    body: { projectId, name: 'Valid Room', roomType: 'living', length: 14, width: 12, height: 10 },
  });
  assert.equal(validRoom.status, 201);

  const badConfirm = await apiFetch(`/api/rooms/${validRoom.data.room.id}/confirm-features`, {
    method: 'POST',
    token,
    body: { height: -2 },
  });
  assert.equal(badConfirm.status, 400);
  assert.equal(badConfirm.data.error, 'INVALID_MEASUREMENTS');
});

test('2. Room size, doors, and windows always come from DB and only approved designs can be shared', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'DB Truth Tester', email: `dbtruth_${suffix}@test.local`, password: 'Password123' },
  });
  const token = reg.data.token;

  const proj = await apiFetch('/api/projects', {
    method: 'POST',
    token,
    body: { name: 'DB Truth Project', unitSystem: 'feet' },
  });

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
      windows: [{ id: 'w1', kind: 'window', wall: 'north', offset: 2, width: 4, swing_clearance: 2 }],
    },
  });
  assert.equal(room.status, 201);

  const sess = await apiFetch('/api/sessions', {
    method: 'POST',
    token,
    body: { roomId: room.data.room.id },
  });
  const sessionId = sess.data.session.id;

  // Send spoofed room dimensions (99x99) and empty openings in request body;
  // server must override with DB room (14x12) and DB door/window, catching the window block!
  const blockedVer = await apiFetch(`/api/sessions/${sessionId}/versions`, {
    method: 'POST',
    token,
    body: {
      layout2d: {
        room: { unit: 'feet', length: 99, width: 99, height: 20 },
        openings: [],
        furniture: [
          { id: 'f1', name: 'Cabinet', category: 'storage', x: 3, y: 10.5, width: 3, depth: 1.5, height: 5, rotation_deg: 0 },
        ],
      },
    },
  });
  assert.equal(blockedVer.status, 201, JSON.stringify(blockedVer.data));
  assert.equal(blockedVer.data.validation.valid, false);
  assert.ok(blockedVer.data.validation.errors.some((e) => e.includes("blocks window 'w1'")));

  // Valid version (still unapproved)
  const validVer = await apiFetch(`/api/sessions/${sessionId}/versions`, {
    method: 'POST',
    token,
    body: {
      layout2d: {
        room: { unit: 'feet', length: 99, width: 99, height: 20 },
        openings: [],
        furniture: [
          { id: 'f1', name: 'Sofa', category: 'seating', x: 7, y: 6.5, width: 6, depth: 3, height: 3, rotation_deg: 0 },
        ],
      },
    },
  });
  assert.equal(validVer.status, 201);
  assert.equal(validVer.data.validation.valid, true);
  const versionId = validVer.data.version.id;

  // Verify DB dimensions were stored, not spoofed 99x99
  const sessGet = await apiFetch(`/api/sessions/${sessionId}`, { token });
  const savedVer = sessGet.data.versions.find((v) => v.id === versionId);
  assert.equal(savedVer.layout_2d_json.room.length, 14);
  assert.equal(savedVer.layout_2d_json.openings.length, 2);

  // Sharing an unapproved version must be rejected
  const unapprovedShare = await apiFetch('/api/shares', {
    method: 'POST',
    token,
    body: { sessionId, versionId },
  });
  assert.equal(unapprovedShare.status, 400);
  assert.equal(unapprovedShare.data.error, 'VERSION_NOT_APPROVED_FOR_SHARING');

  // Approve version, then sharing succeeds
  const approve = await apiFetch(`/api/sessions/${sessionId}/versions/${versionId}/approve`, {
    method: 'POST',
    token,
  });
  assert.equal(approve.status, 200);

  const approvedShare = await apiFetch('/api/shares', {
    method: 'POST',
    token,
    body: { sessionId, versionId },
  });
  assert.equal(approvedShare.status, 201);
  assert.ok(approvedShare.data.shareToken);
});
