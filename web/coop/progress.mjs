import { advance, newSave } from './pet.mjs';

export function progressKey(moduleUrl) {
  const path = new URL('../', moduleUrl).pathname.replace(/\/$/, '');
  return 'kuryatnik.pet.v1' + (path ? ':' + path : '');
}

export function applyProgress(raw, createId, update, now) {
  const save = raw ? JSON.parse(raw) : newSave(createId());
  if (save.version !== 1 || !save.clutch || !Array.isArray(save.journal) || !save.records) {
    throw Error('Не удалось прочитать сохранение этого браузера.');
  }
  const before = JSON.stringify(save);
  advance(save, now);
  const result = update(save, now);
  const after = JSON.stringify(save);
  return { save, result, changed: !raw || after !== before, serialized: after };
}
