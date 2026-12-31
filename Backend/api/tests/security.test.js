const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_only_jwt_secret_key_min_32_characters_long';
process.env.AGENT_INTERNAL_API_KEY = process.env.AGENT_INTERNAL_API_KEY || 'test_only_agent_internal_api_key_32_chars_min';
const app = require('../src/index');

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
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('1. Server refuses to start if JWT_SECRET is missing or shorter than 32 characters', () => {
  const missing = spawnSync(
    process.execPath,
    [
      '-e',
      "delete process.env.JWT_SECRET; const { getJwtSecret } = require('./src/utils/auth'); getJwtSecret();",
    ],
    {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, JWT_SECRET: '' },
      encoding: 'utf8',
    }
  );
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /JWT_SECRET/);

  const tooShort = spawnSync(
    process.execPath,
    [
      '-e',
      "const { getJwtSecret } = require('./src/utils/auth'); getJwtSecret();",
    ],
    {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, JWT_SECRET: 'short_secret_under_32_chars' },
      encoding: 'utf8',
    }
  );
  assert.notEqual(tooShort.status, 0);
  assert.match(tooShort.stderr, /32 characters/);

  const missingAgentKey = spawnSync(
    process.execPath,
    [
      '-e',
      "delete process.env.AGENT_INTERNAL_API_KEY; const { getAgentInternalApiKey } = require('./src/utils/auth'); getAgentInternalApiKey();",
    ],
    {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, AGENT_INTERNAL_API_KEY: '' },
      encoding: 'utf8',
    }
  );
  assert.notEqual(missingAgentKey.status, 0);
  assert.match(missingAgentKey.stderr, /AGENT_INTERNAL_API_KEY/);
});

test('2. Public register forbids admin role and ignores organisationId in body', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

  // Attempt admin registration
  const adminAttempt = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Evil Admin',
      email: `admin_${suffix}@test.local`,
      password: 'Password123',
      role: 'admin',
    },
  });
  assert.equal(adminAttempt.status, 403);
  assert.equal(adminAttempt.data.error, 'ADMIN_REGISTRATION_FORBIDDEN');

  // Register User A
  const regA = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'User A',
      email: `usera_${suffix}@test.local`,
      password: 'Password123',
      role: 'builder',
      organisationName: 'Org A',
    },
  });
  assert.equal(regA.status, 201);
  const orgA = regA.data.user.organisation_id;
  assert.ok(orgA);

  // Register User B trying to join Org A via unknown organisationId field -> rejected by strict schema
  const regB = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'User B',
      email: `userb_${suffix}@test.local`,
      password: 'Password123',
      role: 'builder',
      organisationId: orgA,
    },
  });
  assert.equal(regB.status, 400);
  assert.equal(regB.data.error, 'VALIDATION_ERROR');
});

test('3. Protected routes require login (401 without token)', async () => {
  const protectedCalls = [
    ['GET', '/api/projects'],
    ['POST', '/api/projects'],
    ['GET', '/api/rooms/project/00000000-0000-0000-0000-000000000000'],
    ['POST', '/api/rooms'],
    ['POST', '/api/sessions'],
    ['GET', '/api/sessions/00000000-0000-0000-0000-000000000000'],
    ['POST', '/api/renders/queue'],
    ['GET', '/api/catalogue'],
    ['GET', '/api/uploads/signed-url?key=rooms/test.png'],
    ['GET', '/api/uploads/file?key=rooms/test.png&expires=9999999999999&sig=bad'],
    ['GET', '/api/admin/dashboard'],
  ];

  for (const [method, route] of protectedCalls) {
    const res = await apiFetch(route, { method, body: method === 'POST' ? {} : null });
    assert.equal(res.status, 401, `Expected 401 for ${method} ${route}, got ${res.status}`);
  }

  // Public customer share route remains accessible without login (returns 400 for malformed token, 404 for unknown valid-format token)
  const shareMalformed = await apiFetch('/api/shares/nonexistent-public-token');
  assert.equal(shareMalformed.status, 400);
  assert.equal(shareMalformed.data.error, 'INVALID_SHARE_TOKEN');

  const shareUnknown = await apiFetch('/api/shares/' + 'a'.repeat(48));
  assert.equal(shareUnknown.status, 404);
});

test('4. Organisation isolation: Org B cannot read or mutate Org A resources and body orgId is ignored', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

  const regA = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Owner A', email: `ownera_${suffix}@test.local`, password: 'Password123' },
  });
  const regB = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Owner B', email: `ownerb_${suffix}@test.local`, password: 'Password123' },
  });

  const tokenA = regA.data.token;
  const orgA = regA.data.user.organisation_id;
  const tokenB = regB.data.token;
  const orgB = regB.data.user.organisation_id;

  // User B tries to create a project passing spoofed organisationId / createdBy -> rejected by strict schema
  const spoofedProj = await apiFetch('/api/projects', {
    method: 'POST',
    token: tokenB,
    body: { organisationId: orgA, createdBy: regA.data.user.id, name: 'Spoofed Org Project' },
  });
  assert.equal(spoofedProj.status, 400);
  assert.equal(spoofedProj.data.error, 'VALIDATION_ERROR');

  // Valid project creation by User B creates strictly under Org B
  const projB = await apiFetch('/api/projects', {
    method: 'POST',
    token: tokenB,
    body: { name: 'Org B Project' },
  });
  assert.equal(projB.status, 201);
  assert.equal(projB.data.project.organisation_id, orgB);

  // User A creates a project and room
  const projA = await apiFetch('/api/projects', {
    method: 'POST',
    token: tokenA,
    body: { name: 'Org A Private Project' },
  });
  assert.equal(projA.status, 201);

  const roomA = await apiFetch('/api/rooms', {
    method: 'POST',
    token: tokenA,
    body: {
      projectId: projA.data.project.id,
      name: 'Master Bedroom',
      roomType: 'bedroom',
      length: 14,
      width: 12,
      height: 10,
    },
  });
  assert.equal(roomA.status, 201);

  // User B lists projects -> must not see Org A's project
  const listB = await apiFetch(`/api/projects?organisationId=${orgA}`, { token: tokenB });
  assert.equal(listB.status, 200);
  assert.ok(!listB.data.projects.some((p) => p.id === projA.data.project.id));

  // User B tries to create a room inside Org A's project -> 404
  const roomAttack = await apiFetch('/api/rooms', {
    method: 'POST',
    token: tokenB,
    body: {
      projectId: projA.data.project.id,
      name: 'Injected Room',
      roomType: 'bedroom',
      length: 10,
      width: 10,
      height: 10,
    },
  });
  assert.equal(roomAttack.status, 404);

  // User B tries to create a session for Org A's room -> 404
  const sessionAttack = await apiFetch('/api/sessions', {
    method: 'POST',
    token: tokenB,
    body: { roomId: roomA.data.room.id },
  });
  assert.equal(sessionAttack.status, 404);
});

test('5. Upload path traversal and invalid roomId/fileType are blocked', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Uploader', email: `up_${suffix}@test.local`, password: 'Password123' },
  });
  const token = reg.data.token;

  // Path traversal in roomId parameter
  const badRoom = await apiFetch('/api/uploads/rooms/..%2F..%2Fevil', {
    method: 'POST',
    token,
    body: {
      kind: 'floor_plan',
      mimeType: 'image/png',
      dataBase64: Buffer.from('fake-png').toString('base64'),
    },
  });
  assert.equal(badRoom.status, 400);
  assert.equal(badRoom.data.error, 'INVALID_ROOM_ID');

  // Path traversal in signed-url key
  const badSignedKey = await apiFetch('/api/uploads/signed-url?key=../../.env', { token });
  assert.equal(badSignedKey.status, 400);
  assert.equal(badSignedKey.data.error, 'INVALID_STORAGE_KEY');
});

test('6. Phase 1: JWT alg:none/wrong-claims rejected, headers/CORS/password-cap/error-handler enforced', async () => {
  const jwt = require('jsonwebtoken');

  // alg: none forged token
  const fakeHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const fakePayload = Buffer.from(
    JSON.stringify({ userId: '00000000-0000-0000-0000-000000000001', role: 'admin', iss: 'spacereviz-api', aud: 'spacereviz-clients' })
  ).toString('base64url');
  const algNoneRes = await apiFetch('/api/auth/me', { token: `${fakeHeader}.${fakePayload}.` });
  assert.equal(algNoneRes.status, 401);

  // Wrong secret token
  const wrongSecretToken = jwt.sign(
    { userId: '00000000-0000-0000-0000-000000000001', role: 'admin' },
    'different_secret_key_that_is_also_32_characters',
    { algorithm: 'HS256', issuer: 'spacereviz-api', audience: 'spacereviz-clients' }
  );
  const wrongSecretRes = await apiFetch('/api/auth/me', { token: wrongSecretToken });
  assert.equal(wrongSecretRes.status, 401);

  // Valid secret but wrong audience/issuer
  const wrongClaimToken = jwt.sign(
    { userId: '00000000-0000-0000-0000-000000000001', role: 'admin' },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', issuer: 'other-issuer', audience: 'other-audience' }
  );
  const wrongClaimRes = await apiFetch('/api/auth/me', { token: wrongClaimToken });
  assert.equal(wrongClaimRes.status, 401);

  // Helmet security header on /health
  const healthRes = await fetch(`${baseUrl}/health`);
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');

  // Disallowed CORS origin rejected cleanly
  const corsRes = await fetch(`${baseUrl}/health`, {
    headers: { Origin: 'https://evil.example.com' },
  });
  assert.equal(corsRes.status, 403);
  const corsBody = await corsRes.json();
  assert.equal(corsBody.error, 'CORS_ORIGIN_NOT_ALLOWED');

  // Oversized password rejected cleanly
  const longPwd = 'A'.repeat(129);
  const regLong = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Long', email: `long_${Date.now()}@test.local`, password: longPwd },
  });
  assert.equal(regLong.status, 400);
  assert.equal(regLong.data.error, 'PASSWORD_TOO_LONG');

  const loginLong = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { email: 'nobody@test.local', password: longPwd },
  });
  assert.equal(loginLong.status, 401);
  assert.equal(loginLong.data.error, 'INVALID_CREDENTIALS');

  // Malformed JSON returns 400 without internal error message
  const badJsonRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{bad json',
  });
  assert.equal(badJsonRes.status, 400);
  const badJsonBody = await badJsonRes.json();
  assert.deepEqual(badJsonBody, { error: 'INVALID_JSON' });

  // Unknown route returns 404 NOT_FOUND
  const notFound = await apiFetch('/api/does-not-exist');
  assert.equal(notFound.status, 404);
  assert.deepEqual(notFound.data, { error: 'NOT_FOUND' });
});
