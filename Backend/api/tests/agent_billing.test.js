const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_only_jwt_secret_key_min_32_characters_long';
process.env.AGENT_INTERNAL_API_KEY = process.env.AGENT_INTERNAL_API_KEY || 'test_only_agent_internal_api_key_32_chars_min';
const app = require('../src/index');
const db = require('../src/db');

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

test('1. Enforces organisation token limit on layout generation', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Quota Tester', email: `quota_${suffix}@test.local`, password: 'Password123' },
  });
  const token = reg.data.token;
  const orgId = reg.data.user.organisation_id;

  // Exhaust organisation token limit
  await db.query('UPDATE organisations SET token_limit = 1000, tokens_used = 1000 WHERE id = $1', [orgId]);

  const proj = await apiFetch('/api/projects', {
    method: 'POST',
    token,
    body: { name: 'Quota Project', unitSystem: 'feet' },
  });
  const room = await apiFetch('/api/rooms', {
    method: 'POST',
    token,
    body: { projectId: proj.data.project.id, name: 'Room', roomType: 'living_room', length: 14, width: 12, height: 10 },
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

  const genRes = await apiFetch(`/api/sessions/${sess.data.session.id}/generate`, {
    method: 'POST',
    token,
    body: { useMock: true },
  });
  assert.equal(genRes.status, 429);
  assert.equal(genRes.data.error, 'TOKEN_LIMIT_EXCEEDED');
});

test('2. Pilot matrix: 2 room sizes x 2 colour themes = 4 validated results with tokens/cost saved', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Pilot Tester', email: `pilot_${suffix}@test.local`, password: 'Password123' },
  });
  const token = reg.data.token;

  const proj = await apiFetch('/api/projects', {
    method: 'POST',
    token,
    body: { name: 'Pilot 2x2 Matrix', unitSystem: 'feet' },
  });
  const projectId = proj.data.project.id;

  const roomConfigs = [
    { name: 'Compact Living (12x10)', length: 12, width: 10, height: 10 },
    { name: 'Spacious Living (16x14)', length: 16, width: 14, height: 10 },
  ];

  const themeConfigs = [
    {
      label: 'Modern Light',
      prefs: {
        theme: 'Modern Light',
        wall_finish: 'Matte White Paint',
        floor_material: 'Vitrified Tile',
        wood_laminate: 'Natural Oak',
        fabric: 'Beige Linen',
        pop_ceiling: 'Plain',
        lighting_setup: 'Neutral',
        pooja_corner: false,
      },
    },
    {
      label: 'Warm Indian',
      prefs: {
        theme: 'Warm Indian',
        wall_finish: 'Cream Texture Paint',
        floor_material: 'Italian Marble',
        wood_laminate: 'Natural Teak',
        fabric: 'Cream Cotton',
        pop_ceiling: 'Cove Light',
        lighting_setup: 'Warm',
        pooja_corner: true,
      },
    },
  ];

  const results = [];
  for (const rc of roomConfigs) {
    const roomRes = await apiFetch('/api/rooms', {
      method: 'POST',
      token,
      body: {
        projectId,
        name: rc.name,
        roomType: 'living_room',
        length: rc.length,
        width: rc.width,
        height: rc.height,
        doors: [{ id: 'd1', kind: 'door', wall: 'south', offset: 1, width: 3, swing_clearance: 3 }],
      },
    });
    assert.equal(roomRes.status, 201);

    for (const tc of themeConfigs) {
      const sessRes = await apiFetch('/api/sessions', {
        method: 'POST',
        token,
        body: { roomId: roomRes.data.room.id, preferences: tc.prefs },
      });
      assert.equal(sessRes.status, 201);

      const genRes = await apiFetch(`/api/sessions/${sessRes.data.session.id}/generate`, {
        method: 'POST',
        token,
        body: { useMock: true },
      });
      assert.equal(genRes.status, 201, JSON.stringify(genRes.data));
      assert.equal(genRes.data.version.validation_passed, true);
      assert.ok(genRes.data.version.model_version.includes('claude-sonnet-5-6'));

      results.push({
        room: rc.name,
        theme: tc.label,
        model: genRes.data.version.model_version,
        valid: genRes.data.version.validation_passed,
        furniture: genRes.data.version.layout_2d_json.furniture.map((f) => ({
          name: f.name,
          x: f.x,
          y: f.y,
          rot: f.rotation_deg,
          colour: f.colour,
        })),
      });
    }
  }

  assert.equal(results.length, 4);
  console.log('PILOT_4_RESULTS:', JSON.stringify(results));
});
