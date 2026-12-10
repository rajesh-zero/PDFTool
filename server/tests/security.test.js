import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEnv } from '../src/config/env.js';
import { neutralizeCsvCell, toCsv } from '../src/utils/csv.js';
import { hashApiToken } from '../src/services/authService.js';

test('loadEnv fails fast in production when JWT_SECRET is missing, short, or dev fallback', () => {
  assert.throws(
    () => loadEnv({ NODE_ENV: 'production' }, { loadDotenv: false }),
    /Invalid JWT_SECRET/
  );

  assert.throws(
    () => loadEnv({ NODE_ENV: 'production', JWT_SECRET: 'too-short' }, { loadDotenv: false }),
    /Invalid JWT_SECRET/
  );

  assert.throws(
    () =>
      loadEnv(
        {
          NODE_ENV: 'production',
          JWT_SECRET: 'local-dev-secret-change-in-production-min-32-chars',
        },
        { loadDotenv: false }
      ),
    /Invalid JWT_SECRET/
  );

  const valid = loadEnv(
    {
      NODE_ENV: 'production',
      JWT_SECRET: 'a-very-strong-production-secret-key-at-least-32-characters',
    },
    { loadDotenv: false }
  );
  assert.equal(valid.isProduction, true);
  assert.equal(valid.cookieSecure, true);
});

test('neutralizeCsvCell prefixes spreadsheet formula triggers', () => {
  assert.equal(neutralizeCsvCell('=1+1'), "'=1+1");
  assert.equal(neutralizeCsvCell('+cmd'), "'+cmd");
  assert.equal(neutralizeCsvCell('-10'), "'-10");
  assert.equal(neutralizeCsvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(neutralizeCsvCell('\tcell'), "'\tcell");
  assert.equal(neutralizeCsvCell('\rcell'), "\"'\rcell\"");
  assert.equal(neutralizeCsvCell('normal.pdf'), 'normal.pdf');
});

test('toCsv escapes quotes and neutralizes formulas in rows', () => {
  const csv = toCsv(['Filename', 'Notes'], [['=HYPERLINK("x")', 'quote "here"']]);
  assert.match(csv, /^Filename,Notes\r\n/);
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  assert.match(csv, /"quote ""here"""/);
});

test('hashApiToken produces consistent 64-char SHA-256 hex digest', () => {
  const digest = hashApiToken('pdfl_example_token');
  assert.equal(digest.length, 64);
  assert.equal(digest, hashApiToken('pdfl_example_token'));
  assert.notEqual(digest, hashApiToken('pdfl_other_token'));
});
