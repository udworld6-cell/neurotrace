// Runs the browser self-test suite in Node and asserts every check passes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runSelfTests } from '../js/selftest.js';

const model = JSON.parse(readFileSync(new URL('../model/model.json', import.meta.url), 'utf8'));
const reference = JSON.parse(
  readFileSync(new URL('./fixtures/reference.json', import.meta.url), 'utf8')
);

test('built-in self-test suite passes every check', () => {
  const results = runSelfTests(model, reference);
  assert.ok(results.length >= 15, `expected at least 15 self-checks, got ${results.length}`);
  const failed = results.filter((r) => !r.ok);
  assert.deepEqual(
    failed.map((r) => `${r.name}: ${r.detail}`),
    [],
    'self-test failures'
  );
  assert.ok(results.some((r) => r.name.includes('Python reference cases')));
});
