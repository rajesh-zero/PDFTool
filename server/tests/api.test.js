import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

function createInMemoryRepositories() {
  let nextUserId = 1;
  let nextTokenId = 1;
  let nextConversionId = 1;

  const users = [];
  const apiTokens = [];
  const conversions = [];

  return {
    userRepository: {
      async findByEmail(email) {
        return users.find((u) => u.email === email) || null;
      },
      async findById(id) {
        const u = users.find((row) => row.id === Number(id));
        if (!u) return null;
        const { password_hash: _ignored, ...rest } = u;
        return rest;
      },
      async findAuthById(id) {
        return users.find((row) => row.id === Number(id)) || null;
      },
      async createUser({ email, name, passwordHash }) {
        const row = {
          id: nextUserId++,
          email,
          name,
          password_hash: passwordHash,
          default_preset: 'under_1mb',
          default_page_size: 'fit',
          default_filter: 'photo',
          theme_preference: 'system',
          created_at: new Date().toISOString(),
        };
        users.push(row);
        return this.findById(row.id);
      },
      async updatePreferences(
        userId,
        { defaultPreset, defaultPageSize, defaultFilter, themePreference }
      ) {
        const u = users.find((row) => row.id === Number(userId));
        if (!u) return null;
        u.default_preset = defaultPreset;
        u.default_page_size = defaultPageSize;
        u.default_filter = defaultFilter;
        u.theme_preference = themePreference;
        return this.findById(u.id);
      },
      async updatePasswordAndRevokeTokens(userId, passwordHash) {
        const u = users.find((row) => row.id === Number(userId));
        if (u) {
          u.password_hash = passwordHash;
        }
        for (const tok of apiTokens) {
          if (tok.user_id === Number(userId) && !tok.revoked_at) {
            tok.revoked_at = new Date().toISOString();
          }
        }
      },
    },

    apiTokenRepository: {
      async listByUserId(userId) {
        return apiTokens
          .filter((t) => t.user_id === Number(userId))
          .map(({ token_hash: _ignored, ...rest }) => rest);
      },
      async createToken({ userId, name, tokenHash, tokenPrefix }) {
        const row = {
          id: nextTokenId++,
          user_id: Number(userId),
          name,
          token_hash: tokenHash,
          token_prefix: tokenPrefix,
          last_used_at: null,
          revoked_at: null,
          created_at: new Date().toISOString(),
        };
        apiTokens.push(row);
        const { token_hash: _ignored, ...rest } = row;
        return rest;
      },
      async findActiveByHash(tokenHash) {
        return apiTokens.find((t) => t.token_hash === tokenHash && !t.revoked_at) || null;
      },
      async touchLastUsed(tokenId, userId) {
        const t = apiTokens.find((row) => row.id === Number(tokenId) && row.user_id === Number(userId));
        if (t) {
          t.last_used_at = new Date().toISOString();
        }
      },
      async revokeToken(tokenId, userId) {
        const t = apiTokens.find(
          (row) => row.id === Number(tokenId) && row.user_id === Number(userId) && !row.revoked_at
        );
        if (!t) return false;
        t.revoked_at = new Date().toISOString();
        return true;
      },
    },

    conversionRepository: {
      async listByUserId(userId, limit = 50) {
        return conversions
          .filter((c) => c.user_id === Number(userId))
          .slice(0, limit);
      },
      async createEntry({
        userId,
        filename,
        pageCount,
        originalBytes,
        outputBytes,
        pageFormat,
        qualityPreset,
        tagsJson,
      }) {
        const row = {
          id: nextConversionId++,
          user_id: Number(userId),
          filename,
          page_count: pageCount,
          original_bytes: originalBytes,
          output_bytes: outputBytes,
          page_format: pageFormat,
          quality_preset: qualityPreset,
          tags_json: tagsJson,
          created_at: new Date().toISOString(),
        };
        conversions.unshift(row);
        return row;
      },
      async deleteEntry(entryId, userId) {
        const idx = conversions.findIndex(
          (c) => c.id === Number(entryId) && c.user_id === Number(userId)
        );
        if (idx === -1) return false;
        conversions.splice(idx, 1);
        return true;
      },
      async clearByUserId(userId) {
        for (let i = conversions.length - 1; i >= 0; i--) {
          if (conversions[i].user_id === Number(userId)) {
            conversions.splice(i, 1);
          }
        }
      },
    },
  };
}

async function startTestServer(envOverrides = {}, healthCheck = async () => {}) {
  const env = {
    nodeEnv: 'test',
    isProduction: false,
    port: 0,
    jwtSecret: 'test-secret-key-with-more-than-32-characters',
    cookieSecure: false,
    allowRegistration: true,
    autoInitSchema: false,
    ...envOverrides,
  };

  const repositories = createInMemoryRepositories();
  const app = createApp({ env, repositories, healthCheck });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

test('health endpoint reports connected and 503 on DB failure', async () => {
  const healthy = await startTestServer();
  try {
    const res = await fetch(`${healthy.baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, { status: 'ok', database: 'connected' });

    const csp = res.headers.get('content-security-policy') || '';
    assert.match(csp, /script-src 'self'/);
    assert.doesNotMatch(csp, /upgrade-insecure-requests/);
    assert.equal(res.headers.get('strict-transport-security'), null);
    assert.equal(res.headers.get('cross-origin-opener-policy'), null);
  } finally {
    await healthy.close();
  }

  const unhealthy = await startTestServer({}, async () => {
    throw new Error('DB down');
  });
  try {
    const res = await fetch(`${unhealthy.baseUrl}/api/health`);
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.deepEqual(body, { status: 'error', database: 'disconnected' });
  } finally {
    await unhealthy.close();
  }
});

test('cookie-only auth, registration flag, API keys, scoping, and CSV export safety', async () => {
  const srv = await startTestServer();
  try {
    const cfgRes = await fetch(`${srv.baseUrl}/api/auth/config`);
    assert.deepEqual(await cfgRes.json(), { allowRegistration: true });

    const regRes = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'password123',
      }),
    });
    assert.equal(regRes.status, 201);
    const regBody = await regRes.json();
    assert.equal(regBody.token, undefined);
    assert.equal(regBody.user.email, 'alice@example.com');

    const setCookie = regRes.headers.get('set-cookie') || '';
    assert.match(setCookie, /pdflite_session=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);

    const aliceCookie = setCookie.split(';')[0];

    const meRes = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Cookie: aliceCookie },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.authMethod, 'session');

    // Update default style/filter and page size preferences
    const prefRes = await fetch(`${srv.baseUrl}/api/auth/preferences`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: aliceCookie,
      },
      body: JSON.stringify({
        defaultFilter: 'colorpaper',
        defaultPageSize: 'a4',
      }),
    });
    assert.equal(prefRes.status, 200);
    const prefBody = await prefRes.json();
    assert.equal(prefBody.user.defaultFilter, 'colorpaper');
    assert.equal(prefBody.user.defaultPageSize, 'a4');

    // Create API key via session
    const tokRes = await fetch(`${srv.baseUrl}/api/tokens`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: aliceCookie,
      },
      body: JSON.stringify({ name: 'CLI Script' }),
    });
    assert.equal(tokRes.status, 201);
    const { plaintext } = await tokRes.json();
    assert.match(plaintext, /^pdfl_/);

    // API key can read profile & log conversions
    const apiMe = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${plaintext}` },
    });
    assert.equal(apiMe.status, 200);
    assert.equal((await apiMe.json()).authMethod, 'api_key');

    // API key is blocked from password changes & key management (403)
    const blockedPw = await fetch(`${srv.baseUrl}/api/auth/password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': plaintext,
      },
      body: JSON.stringify({ currentPassword: 'password123', newPassword: 'newpassword123' }),
    });
    assert.equal(blockedPw.status, 403);

    const blockedTok = await fetch(`${srv.baseUrl}/api/tokens`, {
      headers: { 'X-API-Key': plaintext },
    });
    assert.equal(blockedTok.status, 403);

    // Log formula-like filename & verify CSV export neutralizes it
    const logRes = await fetch(`${srv.baseUrl}/api/conversions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': plaintext,
      },
      body: JSON.stringify({
        filename: '=CMD("calc").pdf',
        pageCount: 1,
        originalBytes: 2500000,
        outputBytes: 420000,
        pageFormat: 'fit',
        qualityPreset: 'under_1mb',
      }),
    });
    assert.equal(logRes.status, 201);
    const { entry } = await logRes.json();

    const csvRes = await fetch(`${srv.baseUrl}/api/conversions/export`, {
      headers: { Cookie: aliceCookie },
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.match(csvText, /'=CMD/);

    // Register User B and verify cross-user isolation
    const bobRes = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bob',
        email: 'bob@example.com',
        password: 'password123',
      }),
    });
    const bobCookie = (bobRes.headers.get('set-cookie') || '').split(';')[0];

    const bobDeleteAlice = await fetch(`${srv.baseUrl}/api/conversions/${entry.id}`, {
      method: 'DELETE',
      headers: { Cookie: bobCookie },
    });
    assert.equal(bobDeleteAlice.status, 404);
  } finally {
    await srv.close();
  }
});

test('registration endpoint returns 403 when ALLOW_REGISTRATION=false', async () => {
  const srv = await startTestServer({ allowRegistration: false });
  try {
    const cfgRes = await fetch(`${srv.baseUrl}/api/auth/config`);
    assert.deepEqual(await cfgRes.json(), { allowRegistration: false });

    const regRes = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Closed',
        email: 'closed@example.com',
        password: 'password123',
      }),
    });
    assert.equal(regRes.status, 403);
  } finally {
    await srv.close();
  }
});
