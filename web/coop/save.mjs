import { applyProgress, progressKey } from './progress.mjs';

const key = progressKey(new URL('../../', import.meta.url).pathname);
export const uniqueId = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(36)).join('-');
let memory, queue = Promise.resolve();
let storage;
try {
  storage = window.localStorage;
  storage.setItem(key + '.probe', '1');
  storage.removeItem(key + '.probe');
} catch { storage = null; }
export const temporarySave = !storage;
export function change(update = () => {}, now = Date.now()) {
  const commit = () => {
    const raw = storage ? storage.getItem(key) : memory;
    const {save, result, changed, serialized} = applyProgress(raw, uniqueId, update, now);
    if (changed) {
      if (storage) storage.setItem(key, serialized);
      else memory = serialized;
    }
    return { save, result };
  };
  const task = queue.then(() => navigator.locks?.request ? navigator.locks.request(key, commit) : commit());
  queue = task.catch(() => {});
  return task;
}
export function onOtherTab(callback) {
  window.addEventListener('storage', e => { if (e.key === key || e.key === null) callback(); });
}
