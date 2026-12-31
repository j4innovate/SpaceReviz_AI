const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_only_jwt_secret_key_min_32_characters_long';
process.env.AGENT_INTERNAL_API_KEY = process.env.AGENT_INTERNAL_API_KEY || 'test_only_agent_internal_api_key_32_chars_min';

const db = require('../src/db');
const budget = require('../src/utils/budget');

let claudeMode = 'ok';
let claudeRequestCount = 0;
let fakeClaudeServer;
let agentProc;
let apiServer;
let baseUrl;
let app;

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
  // 1) Fake Claude HTTP server (ANTHROPIC_BASE_URL)
  fakeClaudeServer = http.createServer(async (req, res) => {
    claudeRequestCount += 1;
    // Drain request body
    for await (const _chunk of req) {
      // discard
    }

    if (claudeMode === 'timeout') {
      // Sleep longer than CLAUDE_TIMEOUT_SECONDS (1s in test)
      await new Promise((r) => setTimeout(r, 3000));
      if (!res.destroyed) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: 'msg_late', type: 'message', role: 'assistant', content: [], usage: { input_tokens: 1, output_tokens: 1 } }));
      }
      return;
    }

    if (claudeMode === 'drop_connection') {
      req.socket.destroy();
      return;
    }

    if (claudeMode === '529') {
      res.writeHead(529, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          type: 'error',
          error: { type: 'overloaded_error', message: 'Overloaded' },
        })
      );
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'unexpected mode' }));
  });
  await new Promise((resolve) => fakeClaudeServer.listen(0, '127.0.0.1', resolve));
  const fakeClaudeUrl = `http://127.0.0.1:${fakeClaudeServer.address().port}`;

  // 2) Start REAL FastAPI agent pointing to fake Claude server
  const agentDir = path.resolve(__dirname, '../../agent');
  const pyExe = resolvePythonBin(agentDir);
  const agentPort = 8012;
  agentProc = spawn(
    pyExe,
    ['-m', 'uvicorn', 'app.main:app', '--app-dir', agentDir, '--port', String(agentPort)],
    {
      stdio: 'ignore',
      env: {
        ...process.env,
        AGENT_INTERNAL_API_KEY: process.env.AGENT_INTERNAL_API_KEY,
        ANTHROPIC_BASE_URL: fakeClaudeUrl,
        ANTHROPIC_API_KEY: 'sk-ant-fake-test-key',
        CLAUDE_TIMEOUT_SECONDS: '1.0',
      },
    }
  );

  let agentReady = false;
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${agentPort}/health`);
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
    throw new Error(`Real FastAPI agent failed to start on port ${agentPort}`);
  }

  // 3) Start REAL Express API pointing to the real FastAPI agent
  process.env.AGENT_SERVICE_URL = `http://127.0.0.1:${agentPort}`;
  delete require.cache[require.resolve('../src/routes/sessions')];
  delete require.cache[require.resolve('../src/index')];
  app = require('../src/index');

  await new Promise((resolve) => {
    apiServer = http.createServer(app);
    apiServer.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${apiServer.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (agentProc) agentProc.kill();
  if (apiServer) await new Promise((resolve) => apiServer.close(resolve));
  if (fakeClaudeServer) await new Promise((resolve) => fakeClaudeServer.close(resolve));
});

async function setupSessionWithVersion(suffix) {
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: `RC ${suffix}`, email: `realclaude_${suffix}@test.local`, password: 'Password123' },
  });
  assert.equal(reg.status, 201);
  const token = reg.data.token;
  const orgId = reg.data.user.organisation_id;
  const proj = await apiFetch('/api/projects', { method: 'POST', token, body: { name: 'P' } });
  const room = await apiFetch('/api/rooms', {
    method: 'POST',
    token,
    body: { projectId: proj.data.project.id, name: 'Living', roomType: 'living_room', length: 14, width: 12, height: 10 },
  });
  const sess = await apiFetch('/api/sessions', {
    method: 'POST',
    token,
    body: { roomId: room.data.room.id, preferences: {} },
  });
  const ver = await apiFetch(`/api/sessions/${sess.data.session.id}/versions`, {
    method: 'POST',
    token,
    body: {
      layout2d: {
        furniture: [{ id: 'f1', name: 'Sofa', category: 'seating', x: 2, y: 2, width: 5, depth: 3, height: 2.8 }],
      },
    },
  });
  assert.equal(ver.status, 201);
  return { token, orgId, sessionId: sess.data.session.id, versionId: ver.data.version.id };
}

test('Real agent + fake Claude: timeout and drop keep reservation charged; 529 releases (generate & revise)', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const { token, orgId, sessionId, versionId } = await setupSessionWithVersion(suffix);
  const genReserve = budget.estimateGenerateReservation({
    room: { unit: 'feet', length: 14, width: 12, height: 10 },
    openings: [],
    preferences: {},
  });
  const storedLayout = (
    await db.query('SELECT layout_2d_json FROM design_versions WHERE id = $1', [versionId])
  ).rows[0].layout_2d_json;
  const revReserve = budget.estimateReviseReservation({
    parentLayout: storedLayout,
    instruction: 'Change sofa to walnut',
  });

  await db.query('UPDATE organisations SET token_limit = $1, tokens_used = 0 WHERE id = $2', [
    Math.max(genReserve, revReserve) * 2,
    orgId,
  ]);

  // 1) GENERATE: timeout -> reservation stays charged
  claudeRequestCount = 0;
  claudeMode = 'timeout';
  const genTimeout = await apiFetch(`/api/sessions/${sessionId}/generate`, {
    method: 'POST',
    token,
    body: { useMock: false },
  });
  assert.equal(genTimeout.status, 503);
  assert.ok(claudeRequestCount >= 1, 'Expected fake Claude to receive timeout request');
  const afterGenTimeout = Number(
    (await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId])).rows[0].tokens_used
  );
  assert.equal(afterGenTimeout, genReserve, 'Generate timeout must KEEP reservation charged');

  // 2) GENERATE: dropped connection -> reservation stays charged
  await db.query('UPDATE organisations SET tokens_used = 0 WHERE id = $1', [orgId]);
  claudeRequestCount = 0;
  claudeMode = 'drop_connection';
  const genDrop = await apiFetch(`/api/sessions/${sessionId}/generate`, {
    method: 'POST',
    token,
    body: { useMock: false },
  });
  assert.equal(genDrop.status, 503);
  assert.ok(claudeRequestCount >= 2, `Expected SDK retry to hit fake Claude >= 2 times, got ${claudeRequestCount}`);
  const afterGenDrop = Number(
    (await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId])).rows[0].tokens_used
  );
  assert.equal(afterGenDrop, genReserve, 'Generate dropped connection must KEEP reservation charged');

  // 3) GENERATE: 529 overloaded -> reservation released to 0
  await db.query('UPDATE organisations SET tokens_used = 0 WHERE id = $1', [orgId]);
  claudeMode = '529';
  const gen529 = await apiFetch(`/api/sessions/${sessionId}/generate`, {
    method: 'POST',
    token,
    body: { useMock: false },
  });
  assert.equal(gen529.status, 503);
  const afterGen529 = Number(
    (await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId])).rows[0].tokens_used
  );
  assert.equal(afterGen529, 0, 'Generate 529 must RELEASE reservation');

  // 4) REVISE: timeout -> reservation stays charged
  await db.query('UPDATE organisations SET tokens_used = 0 WHERE id = $1', [orgId]);
  claudeMode = 'timeout';
  const revTimeout = await apiFetch(`/api/sessions/${sessionId}/versions/${versionId}/revise-text`, {
    method: 'POST',
    token,
    body: { instruction: 'Change sofa to walnut', useMock: false },
  });
  assert.equal(revTimeout.status, 503);
  const afterRevTimeout = Number(
    (await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId])).rows[0].tokens_used
  );
  assert.equal(afterRevTimeout, revReserve, 'Revise timeout must KEEP reservation charged');

  // 5) REVISE: dropped connection -> reservation stays charged
  await db.query('UPDATE organisations SET tokens_used = 0 WHERE id = $1', [orgId]);
  claudeMode = 'drop_connection';
  const revDrop = await apiFetch(`/api/sessions/${sessionId}/versions/${versionId}/revise-text`, {
    method: 'POST',
    token,
    body: { instruction: 'Change sofa to walnut', useMock: false },
  });
  assert.equal(revDrop.status, 503);
  const afterRevDrop = Number(
    (await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId])).rows[0].tokens_used
  );
  assert.equal(afterRevDrop, revReserve, 'Revise dropped connection must KEEP reservation charged');

  // 6) REVISE: 529 overloaded -> reservation released to 0
  await db.query('UPDATE organisations SET tokens_used = 0 WHERE id = $1', [orgId]);
  claudeMode = '529';
  const rev529 = await apiFetch(`/api/sessions/${sessionId}/versions/${versionId}/revise-text`, {
    method: 'POST',
    token,
    body: { instruction: 'Change sofa to walnut', useMock: false },
  });
  assert.equal(rev529.status, 503);
  const afterRev529 = Number(
    (await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId])).rows[0].tokens_used
  );
  assert.equal(afterRev529, 0, 'Revise 529 must RELEASE reservation');
});
