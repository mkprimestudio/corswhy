'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseHeaders, diagnose, fixFor } = require('../logic.js');

const ORIGIN = 'https://app.example.com';

function rules(input) {
  return diagnose(input).failures.map((f) => f.rule);
}

test('parses headers case-insensitively and keeps duplicates together', () => {
  const headers = parseHeaders('HTTP/2 200\nAccess-Control-Allow-Origin: https://a.com\nvary: Origin\nvary: Accept-Encoding\n');
  assert.strictEqual(headers['access-control-allow-origin'], 'https://a.com');
  assert.strictEqual(headers['vary'], 'Origin, Accept-Encoding');
});

test('a good response passes', () => {
  const result = diagnose({
    origin: ORIGIN,
    method: 'GET',
    headersText: 'access-control-allow-origin: https://app.example.com\nvary: Origin\n'
  });
  assert.strictEqual(result.ok, true);
  assert.deepStrictEqual(result.failures, []);
});

test('no allow-origin header is the first failure', () => {
  const result = diagnose({ origin: ORIGIN, headersText: 'content-type: application/json\n' });
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.failures[0].rule, 'missing-allow-origin');
});

test('wildcard plus credentials is rejected', () => {
  const result = diagnose({
    origin: ORIGIN,
    credentials: true,
    headersText: 'access-control-allow-origin: *\naccess-control-allow-credentials: true\n'
  });
  assert.strictEqual(result.ok, false);
  assert.deepStrictEqual(rules({ origin: ORIGIN, credentials: true, headersText: 'access-control-allow-origin: *\naccess-control-allow-credentials: true\n' }), ['wildcard-with-credentials']);
});

test('a different origin fails, and the fix is offered', () => {
  const result = diagnose({
    origin: ORIGIN,
    headersText: 'access-control-allow-origin: https://staging.example.com\nvary: Origin\n'
  });
  assert.strictEqual(result.failures[0].rule, 'origin-mismatch');
  assert.match(fixFor('origin-mismatch', 'express'), /allowlist/);
});

test('credentials need allow-credentials as well', () => {
  const result = diagnose({
    origin: ORIGIN,
    credentials: true,
    headersText: 'access-control-allow-origin: https://app.example.com\nvary: Origin\n'
  });
  assert.deepStrictEqual(result.failures.map((f) => f.rule), ['missing-allow-credentials']);
});

test('a PUT preflight needs the method listed', () => {
  const result = diagnose({
    origin: ORIGIN,
    method: 'PUT',
    headersText: 'access-control-allow-origin: https://app.example.com\naccess-control-allow-methods: GET,POST\nvary: Origin\n'
  });
  assert.ok(result.needsPreflight);
  assert.deepStrictEqual(result.failures.map((f) => f.rule), ['method-not-allowed']);
});

test('a custom request header needs allow-headers', () => {
  const result = diagnose({
    origin: ORIGIN,
    method: 'GET',
    requestHeader: 'x-request-id',
    headersText: 'access-control-allow-origin: https://app.example.com\nvary: Origin\n'
  });
  assert.deepStrictEqual(result.failures.map((f) => f.rule), ['header-not-allowed']);
  const fixed = diagnose({
    origin: ORIGIN,
    requestHeader: 'x-request-id',
    headersText: 'access-control-allow-origin: https://app.example.com\naccess-control-allow-headers: content-type, x-request-id\nvary: Origin\n'
  });
  assert.strictEqual(fixed.ok, true);
});

test('a fixed origin without Vary is a warning, not a failure', () => {
  const result = diagnose({
    origin: ORIGIN,
    headersText: 'access-control-allow-origin: https://app.example.com\n'
  });
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.warnings[0].rule, 'missing-vary-origin');
});

test('fixes exist for every rule the tool can report', () => {
  for (const rule of ['missing-allow-origin', 'wildcard-with-credentials', 'origin-mismatch', 'missing-allow-credentials', 'method-not-allowed', 'header-not-allowed', 'missing-vary-origin', 'no-expose-headers']) {
    assert.ok(fixFor(rule, 'express'), 'missing express fix for ' + rule);
    assert.ok(fixFor(rule, 'nginx'), 'missing nginx fix for ' + rule);
  }
});
