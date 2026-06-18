import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

test('allows logging commands required for summary and test-result publishing', () => {
  const manifestPath = path.resolve(process.cwd(), 'task.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.restrictions?.commands?.mode, 'any');
  assert.deepEqual(manifest.restrictions?.settableVariables?.allowed, [
    'executionCount',
    'hashes',
    'resultUrls',
    'testCases',
    'passed',
    'failed',
    'errors',
    'status',
  ]);
});
