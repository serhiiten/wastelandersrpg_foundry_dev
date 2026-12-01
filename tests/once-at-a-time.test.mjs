// One job per key at a time (module/helpers/once-at-a-time.mjs; playtest 2026-12-01): a battle folder emptied by several
// actors deleted together is deleted once, not once per actor («Folder … does not exist» in the console).
// Run: node tests/once-at-a-time.test.mjs
import { onceAtATime } from "../module/helpers/once-at-a-time.mjs";

let failures = 0;
const ok = (c, m) => { if (!c) { failures++; console.log("FAIL", m); } };

// four hooks at once on one folder: the folder is deleted once
{
  let exists = true, deletes = 0, errors = 0;
  const del = async () => { await new Promise((r) => setTimeout(r, 20)); if (!exists) errors++; else { exists = false; deletes++; } };
  const hook = () => onceAtATime("folder:f1", async () => { if (exists) await del(); });
  await Promise.all([hook(), hook(), hook(), hook()]);
  ok(deletes === 1 && errors === 0, `four hooks together: one delete, no «does not exist» (deletes ${deletes}, errors ${errors})`);
  // a later hook: the key is free again, the folder is gone, nothing happens
  await hook();
  ok(deletes === 1 && errors === 0, "a later hook finds the folder gone and does nothing");
}

// different keys don't wait for each other; the value comes back; a throw frees the key
{
  const seen = [];
  await Promise.all([onceAtATime("a", async () => seen.push("a")), onceAtATime("b", async () => seen.push("b"))]);
  ok(seen.length === 2, "two keys run side by side");
  ok((await onceAtATime("c", async () => 7)) === 7, "the job's value comes back");
  try { await onceAtATime("d", async () => { throw new Error("x"); }); } catch { /* expected */ }
  ok((await onceAtATime("d", async () => "again")) === "again", "a job that threw frees its key");
}

if (failures) { console.log(`once-at-a-time: ${failures} failure(s)`); process.exit(1); }
console.log("once-at-a-time: OK");
