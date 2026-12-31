const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_only_jwt_secret_key_min_32_characters_long';
process.env.AGENT_INTERNAL_API_KEY = process.env.AGENT_INTERNAL_API_KEY || 'test_only_agent_internal_api_key_32_chars_min';
const app = require('../src/index');

let server;
let baseUrl;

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

test('1. TRUST_PROXY rejects "true" and "*" and accepts exact hop count or IP list', () => {
  const apiDir = path.resolve(__dirname, '..');
  const baseEnv = {
    ...process.env,
    JWT_SECRET: 'test_only_jwt_secret_key_min_32_characters_long',
    AGENT_INTERNAL_API_KEY: 'test_only_agent_internal_api_key_32_chars_min',
  };

  for (const badVal of ['true', '*']) {
    const child = spawnSync(process.execPath, ['-e', "require('./src/index');"], {
      cwd: apiDir,
      env: { ...baseEnv, TRUST_PROXY: badVal },
      encoding: 'utf8',
    });
    assert.notEqual(child.status, 0, `Expected TRUST_PROXY=${badVal} to fail`);
    assert.match(child.stderr, /TRUST_PROXY/);
  }

  for (const [goodVal, expected] of [
    ['1', 1],
    ['127.0.0.1,10.0.0.0/8', ['127.0.0.1', '10.0.0.0/8']],
  ]) {
    const child = spawnSync(
      process.execPath,
      ['-e', "const app = require('./src/index'); console.log(JSON.stringify(app.get('trust proxy')));"],
      {
        cwd: apiDir,
        env: { ...baseEnv, TRUST_PROXY: goodVal },
        encoding: 'utf8',
      }
    );
    assert.equal(child.status, 0, `Expected TRUST_PROXY=${goodVal} to succeed: ${child.stderr}`);
    assert.deepEqual(JSON.parse(child.stdout.trim()), expected);
  }
});

test('2. Auth rate limiter returns 429 TOO_MANY_AUTH_ATTEMPTS after limit', async () => {
  let hit429 = false;
  for (let i = 0; i < 35; i += 1) {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (res.status === 429) {
      const body = await res.json();
      assert.equal(body.error, 'TOO_MANY_AUTH_ATTEMPTS');
      hit429 = true;
      break;
    }
  }
  assert.equal(hit429, true, 'Expected auth rate limiter to return 429');
});

test('3. Share rate limiter returns 429 RATE_LIMIT_EXCEEDED after limit', async () => {
  let hit429 = false;
  for (let i = 0; i < 65; i += 1) {
    const res = await fetch(`${baseUrl}/api/shares/000000000000000000000000000000000000000000000000`);
    if (res.status === 429) {
      const body = await res.json();
      assert.equal(body.error, 'RATE_LIMIT_EXCEEDED');
      hit429 = true;
      break;
    }
  }
  assert.equal(hit429, true, 'Expected share rate limiter to return 429');
});

test('4. AI rate limiter returns 429 AI_RATE_LIMIT_EXCEEDED after limit', async () => {
  let hit429 = false;
  for (let i = 0; i < 35; i += 1) {
    const res = await fetch(`${baseUrl}/api/sessions/00000000-0000-0000-0000-000000000000/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ useMock: true }),
    });
    if (res.status === 429) {
      const body = await res.json();
      assert.equal(body.error, 'AI_RATE_LIMIT_EXCEEDED');
      hit429 = true;
      break;
    }
  }
  assert.equal(hit429, true, 'Expected AI rate limiter to return 429');
});
