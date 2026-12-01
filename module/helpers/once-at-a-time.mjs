/**
 * One job per key at a time (playtest 2026-12-01): several actors of a battle folder deleted together each saw the folder
 * empty and each deleted it, and Foundry logged «Folder … does not exist» for every late one. The first call for a key
 * runs `fn`; calls for the same key while it runs get `undefined` and do nothing.
 */
const running = new Set();

export async function onceAtATime(key, fn) {
  if (running.has(key)) return undefined;
  running.add(key);
  try { return await fn(); } finally { running.delete(key); }
}
