const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_only_jwt_secret_key_min_32_characters_long';
process.env.AGENT_INTERNAL_API_KEY = process.env.AGENT_INTERNAL_API_KEY || 'test_only_agent_internal_api_key_32_chars_min';

const db = require('../src/db');

let fakeAgentMode = 'ok';
let fakeAgentDelayMs = 0;
let fakeAgentUsage = { input: 100, output: 50 };
let fakeAgentServer;
let fakeAgentUrl;
let apiServer;
let baseUrl;
let app;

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
  fakeAgentServer = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyText = Buffer.concat(chunks).toString('utf8');
    let payload = {};
    try {
      payload = JSON.parse(bodyText);
    } catch {
      // ignore
    }

    if (fakeAgentDelayMs > 0) {
      await new Promise((r) => setTimeout(r, fakeAgentDelayMs));
    }

    if (fakeAgentMode === '401') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ detail: { error: 'UNAUTHORIZED_AGENT_CALL' } }));
      return;
    }

    if (fakeAgentMode === '422') {
      res.writeHead(422, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ detail: [{ msg: 'secret-internal-schema-hint' }] }));
      return;
    }

    if (fakeAgentMode === 'error_before_claude') {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          detail: {
            error: 'AI_PROVIDER_ERROR',
            message: 'ANTHROPIC_API_KEY is not configured on the agent server.',
            tokens_input: 0,
            tokens_output: 0,
            estimated_cost_usd: 0,
            claude_called: false,
          },
        })
      );
      return;
    }

    if (fakeAgentMode === 'error_after_claude_with_usage') {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          detail: {
            error: 'AI_PROVIDER_ERROR',
            message: 'Invalid response returned by AI model.',
            tokens_input: fakeAgentUsage.input,
            tokens_output: fakeAgentUsage.output,
            estimated_cost_usd: 0.01,
            claude_called: true,
          },
        })
      );
      return;
    }

    if (fakeAgentMode === 'drop_connection') {
      req.socket.destroy();
      return;
    }

    if (req.url === '/validate-layout') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ valid: true, errors: [], item_count: (payload.furniture || []).length }));
      return;
    }

    // Default /generate-layout and /revise-layout success response
    const layout = payload.parent_layout || {
      room: payload.room || { unit: 'feet', length: 14, width: 12, height: 10 },
      openings: payload.openings || [],
      furniture: [
        { id: 'f1', name: 'Sofa', category: 'seating', x: 2, y: 2, width: 5, depth: 3, height: 2.8, rotation_deg: 0 },
      ],
    };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        success: true,
        layout_2d: layout,
        validation_errors: [],
        attempts: 1,
        tokens_input: fakeAgentUsage.input,
        tokens_output: fakeAgentUsage.output,
        estimated_cost_usd: 0.01,
        model_version: 'claude-sonnet-5-6 (fake)',
        prompt_version: 'v2.2.0',
        claude_called: true,
        error: null,
      })
    );
  });

  await new Promise((resolve) => fakeAgentServer.listen(0, '127.0.0.1', resolve));
  fakeAgentUrl = `http://127.0.0.1:${fakeAgentServer.address().port}`;
  process.env.AGENT_SERVICE_URL = fakeAgentUrl;

  // Require app AFTER setting AGENT_SERVICE_URL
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
  if (apiServer) await new Promise((resolve) => apiServer.close(resolve));
  if (fakeAgentServer) await new Promise((resolve) => fakeAgentServer.close(resolve));
});

async function createUserSession(suffix, { preferences = {} } = {}) {
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: `U ${suffix}`, email: `fix_${suffix}@test.local`, password: 'Password123' },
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
    body: { roomId: room.data.room.id, preferences },
  });
  return { token, orgId, sessionId: sess.data.session.id };
}

test('1. Duplicate registration rolls back organisation creation (no orphan org)', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const email = `dup_${suffix}@test.local`;

  const first = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'First User', email, password: 'Password123', organisationName: `DupOrg_${suffix}` },
  });
  assert.equal(first.status, 201);

  const before = await db.query('SELECT COUNT(*)::int AS cnt FROM organisations');
  const second = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Second User', email, password: 'Password123', organisationName: `OrphanOrg_${suffix}` },
  });
  assert.equal(second.status, 409);
  assert.equal(second.data.error, 'EMAIL_ALREADY_EXISTS');

  const after = await db.query('SELECT COUNT(*)::int AS cnt FROM organisations');
  assert.equal(after.rows[0].cnt, before.rows[0].cnt, 'Duplicate registration must not leave an orphan organisation');
});

test('2. Parallel requests against small limit block overcommit using dynamic worst-case estimate', async () => {
  const budget = require('../src/utils/budget');
  assert.equal(typeof budget.estimateGenerateReservation, 'function', 'estimateGenerateReservation must exist');
  assert.equal(typeof budget.estimateReviseReservation, 'function', 'estimateReviseReservation must exist');

  const smallReserve = budget.estimateGenerateReservation({
    room: { unit: 'feet', length: 14, width: 12, height: 10 },
    openings: [],
    preferences: {},
  });
  assert.ok(smallReserve > 10000, `Expected worst-case generate reserve > 10000, got ${smallReserve}`);

  // 100-item layout revise reserve must scale significantly larger than small layout
  const bigLayout = {
    room: { unit: 'feet', length: 50, width: 50, height: 12 },
    openings: [],
    furniture: Array.from({ length: 100 }, (_, i) => ({
      id: `f${i}`,
      name: `Custom Designer Furniture Item Number ${i}`,
      category: 'seating',
      x: (i % 10) * 4,
      y: Math.floor(i / 10) * 4,
      width: 2,
      depth: 2,
      height: 2,
      rotation_deg: 0,
      material: 'Solid Teak Wood Veneer Finish',
      colour: 'Deep Warm Walnut Brown',
    })),
  };
  const smallRevise = budget.estimateReviseReservation({
    parentLayout: { room: bigLayout.room, openings: [], furniture: [bigLayout.furniture[0]] },
    instruction: 'Change sofa colour to walnut',
  });
  const bigRevise = budget.estimateReviseReservation({
    parentLayout: bigLayout,
    instruction: 'Change sofa colour to walnut',
  });
  assert.ok(
    bigRevise > smallRevise * 2,
    `Expected 100-item revise reserve (${bigRevise}) > 2x single-item reserve (${smallRevise})`
  );

  // Set limit to exact space for 1 generate call
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const { token, orgId, sessionId } = await createUserSession(suffix);
  await db.query('UPDATE organisations SET token_limit = $1, tokens_used = 0 WHERE id = $2', [
    smallReserve,
    orgId,
  ]);

  fakeAgentMode = 'ok';
  fakeAgentDelayMs = 150;
  fakeAgentUsage = { input: 3500, output: 1200 };

  const responses = await Promise.all([
    apiFetch(`/api/sessions/${sessionId}/generate`, { method: 'POST', token, body: { useMock: false } }),
    apiFetch(`/api/sessions/${sessionId}/generate`, { method: 'POST', token, body: { useMock: false } }),
    apiFetch(`/api/sessions/${sessionId}/generate`, { method: 'POST', token, body: { useMock: false } }),
    apiFetch(`/api/sessions/${sessionId}/generate`, { method: 'POST', token, body: { useMock: false } }),
  ]);
  fakeAgentDelayMs = 0;

  const winners = responses.filter((r) => r.status === 201);
  const blocked = responses.filter((r) => r.status === 429 && r.data.error === 'TOKEN_LIMIT_EXCEEDED');
  assert.equal(winners.length, 1, `Expected 1 winner, got ${responses.map((r) => r.status).join(',')}`);
  assert.equal(blocked.length, 3, `Expected 3 blocked with 429, got ${responses.map((r) => r.status).join(',')}`);

  const orgAfter = await db.query('SELECT tokens_used, token_limit FROM organisations WHERE id = $1', [orgId]);
  assert.equal(Number(orgAfter.rows[0].tokens_used), 4700);
  assert.ok(Number(orgAfter.rows[0].tokens_used) <= Number(orgAfter.rows[0].token_limit));
});

test('3. Releases reservation only when Claude was definitely not called; keeps on unknown outcome', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const { token, orgId, sessionId } = await createUserSession(suffix);
  const budget = require('../src/utils/budget');
  const reserve = budget.estimateGenerateReservation({
    room: { unit: 'feet', length: 14, width: 12, height: 10 },
    openings: [],
    preferences: {},
  });

  // Case A: Agent 401 -> released
  await db.query('UPDATE organisations SET token_limit = $1, tokens_used = 0 WHERE id = $2', [reserve * 4, orgId]);
  fakeAgentMode = '401';
  const r401 = await apiFetch(`/api/sessions/${sessionId}/generate`, { method: 'POST', token, body: {} });
  assert.equal(r401.status, 401);
  assert.equal(Number((await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId])).rows[0].tokens_used), 0);

  // Case B: Agent 422 -> released
  fakeAgentMode = '422';
  const r422 = await apiFetch(`/api/sessions/${sessionId}/generate`, { method: 'POST', token, body: {} });
  assert.equal(r422.status, 422);
  assert.equal(Number((await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId])).rows[0].tokens_used), 0);

  // Case C: Error before Claude (claude_called: false) -> released
  fakeAgentMode = 'error_before_claude';
  const rBefore = await apiFetch(`/api/sessions/${sessionId}/generate`, { method: 'POST', token, body: {} });
  assert.equal(rBefore.status, 503);
  assert.equal(Number((await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId])).rows[0].tokens_used), 0);

  // Case D: Error after Claude with real usage -> charge real usage (not 0, not full reserve)
  fakeAgentMode = 'error_after_claude_with_usage';
  fakeAgentUsage = { input: 900, output: 300 };
  const rAfter = await apiFetch(`/api/sessions/${sessionId}/generate`, { method: 'POST', token, body: {} });
  assert.equal(rAfter.status, 503);
  assert.equal(
    Number((await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId])).rows[0].tokens_used),
    1200
  );

  // Case E: Dropped connection (unknown outcome) -> KEEP reservation charged!
  await db.query('UPDATE organisations SET tokens_used = 0 WHERE id = $1', [orgId]);
  fakeAgentMode = 'drop_connection';
  const rDrop = await apiFetch(`/api/sessions/${sessionId}/generate`, { method: 'POST', token, body: {} });
  assert.equal(rDrop.status, 503);
  assert.equal(
    Number((await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId])).rows[0].tokens_used),
    reserve,
    'Reservation must stay charged when agent connection drops (unknown outcome)'
  );
  fakeAgentMode = 'ok';
});

test('4. Actual usage exceeding reservation is never clamped to token_limit', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const { token, orgId, sessionId } = await createUserSession(suffix);
  const budget = require('../src/utils/budget');
  const reserve = budget.estimateGenerateReservation({
    room: { unit: 'feet', length: 14, width: 12, height: 10 },
    openings: [],
    preferences: {},
  });

  await db.query('UPDATE organisations SET token_limit = $1, tokens_used = 0 WHERE id = $2', [reserve, orgId]);
  fakeAgentMode = 'ok';
  fakeAgentUsage = { input: reserve, output: 500 }; // intentionally > reserve and > token_limit

  const res = await apiFetch(`/api/sessions/${sessionId}/generate`, { method: 'POST', token, body: {} });
  assert.equal(res.status, 201);
  const after = await db.query('SELECT tokens_used FROM organisations WHERE id = $1', [orgId]);
  assert.equal(Number(after.rows[0].tokens_used), reserve + 500, 'Real usage must never be clamped');
});

test('5. LAYOUT_SCHEMA_INVALID does not leak raw FastAPI details', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const { token, sessionId } = await createUserSession(suffix);
  fakeAgentMode = '422';
  const res = await apiFetch(`/api/sessions/${sessionId}/versions`, {
    method: 'POST',
    token,
    body: {
      layout2d: {
        furniture: [{ id: 'f1', name: 'Sofa', category: 'seating', x: 1, y: 1, width: 4, depth: 2, height: 2 }],
      },
    },
  });
  fakeAgentMode = 'ok';
  assert.equal(res.status, 422);
  assert.equal(res.data.error, 'LAYOUT_SCHEMA_INVALID');
  assert.equal(res.data.details, undefined, 'Raw FastAPI details must not be returned to client');
  assert.ok(!JSON.stringify(res.data).includes('secret-internal-schema-hint'));
});
