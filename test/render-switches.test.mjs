import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { submissionSettings } from '../src/artelo-order-submission.mjs';
import { printShrimpSubmissionSettings } from '../src/printshrimp-order-submission.mjs';

test('render.yaml never overwrites the ordering switches, and a switch that is not set is off', () => {
  const blueprint = readFileSync(new URL('../render.yaml', import.meta.url), 'utf8');
  const found = [...blueprint.matchAll(/- key: (FULFILLMENT_LIVE_SUBMISSION_ENABLED|\w+_FULFILLMENT_ENABLED|\w+_AUTO_SUBMIT_ENABLED)\n\s+(.+)/g)];
  assert.ok(found.length >= 8);
  for (const [, key, setting] of found) assert.equal(setting, 'sync: false', key);
  assert.equal(submissionSettings({}).masterEnabled || submissionSettings({}).arteloEnabled || submissionSettings({}).autoEnabled, false);
  assert.equal(printShrimpSubmissionSettings({}).printShrimpEnabled || printShrimpSubmissionSettings({}).autoEnabled, false);
});
