import test from 'node:test';
import assert from 'node:assert/strict';
import { applyProgress, progressKey } from '../web/coop/progress.mjs';
import { chooseEgg } from '../web/coop/pet.mjs';

test('A Pages project uses its own progress key and localhost keeps the existing key', () => {
  assert.equal(progressKey('http://127.0.0.1:4173/coop/save.mjs'), 'kuryatnik.pet.v1');
  assert.equal(progressKey('https://owner.github.io/kuryatnik/coop/save.mjs'), 'kuryatnik.pet.v1:/kuryatnik');
});

test('An existing snapshot keeps the selected egg across independent transactions', () => {
  const first = applyProgress(null, () => 'first', save => chooseEgg(save, 'sand'), 0);
  const next = applyProgress(first.serialized, () => 'unused', save => chooseEgg(save, 'sage'), 100);
  assert.equal(next.save.pet.seed, 'first-sand');
  assert.equal(next.result, false);
  assert.equal(next.changed, false);
});
