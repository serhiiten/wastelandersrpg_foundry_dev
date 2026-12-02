/**
 * «Чекаю на тебе» outside the chat (author, 2026-12-02; plan docs/plans/2026-12-02-player-reactions-wave2-plan.md, Fable's
 * verdict): the source of «what the game waits for this user to answer». No data and no socket of its own: the providers
 * read what lies in the world, the source looks again when their hooks fire and tells the rest with the hook
 * `pustWaiting` ({items, added, rose}). The pure part: module/rules/waiting.mjs.
 *
 * A provider (registered by the module that owns the kind; pending-attack.mjs registers «dodge»):
 *   { id, hooks: ["createChatMessage", …], relevant?(…hookArgs) → bool, list({owns}) → items,
 *     open(item, {btn}) — the dock's button, bar(item, more) → the strip's data, act(item, action) — the strip's buttons }
 * The next kind (a consequence at 0 HP, author, 2026-12-01) is one more provider; the dock, the strip, the GM's chip and the
 * sound don't know the kinds.
 *
 * The sound (R4) plays here: a player's own (never the GM's: the GM made the attack), the main window only, when a kind
 * rises from 0, not on the first look after loading.
 */
import { mergeWaits, waitDiff } from "../rules/waiting.mjs";

const PROVIDERS = new Map();
let items = [];
let sigs = null; // null until the first look after «ready» (the baseline: silent)
let started = false, queued = false;

/** The user's items now (the GM: every one), the newest first; `actorUuid` narrows them to one character */
export function waitingNow(actorUuid = null) {
  return actorUuid ? items.filter((it) => it.actor === actorUuid) : items.slice();
}

/** The provider of an item */
export const providerOf = (it) => PROVIDERS.get(it?.kind) ?? null;

/** A kind of waiting: its hooks ask for a new look (only those `relevant` says matter) */
export function registerWaitProvider(p) {
  if (!p?.id || PROVIDERS.has(p.id)) return;
  PROVIDERS.set(p.id, p);
  for (const h of p.hooks ?? []) Hooks.on(h, (...args) => { if (!p.relevant || p.relevant(...args)) look(); });
  if (started) look();
}

/** One new look for every hook of one step (Fable 7: a microtask, not a timer — a background tab's timers lag up to 1 s) */
function look() {
  if (!started || queued) return;
  queued = true;
  queueMicrotask(() => { queued = false; recount(); });
}

function recount() {
  const gm = game.user.isGM;
  // the GM answers for every row (Fable 6: a deleted actor's row still counts, as ▶ reminds of it)
  const owns = gm ? () => true : (uuid) => { try { return !!fromUuidSync(uuid)?.isOwner; } catch { return false; } };
  const lists = [];
  for (const p of PROVIDERS.values()) {
    try { lists.push(p.list({ owns })); } catch (err) { console.warn(`Пустельники | waiting «${p.id}»`, err); }
  }
  const next = mergeWaits(lists);
  const d = waitDiff(sigs, next);
  sigs = d.sigs;
  if (!d.changed) return;
  items = next;
  Hooks.callAll("pustWaiting", { items: next.slice(), added: d.added, rose: d.rose });
  if (d.rose.length && !gm) sound();
}

let played = 0;
/** How many times this page played the sound (the seams test: F5 in the middle of a wait plays none) */
export const waitSoundsPlayed = () => played;

async function sound() {
  try {
    const { playEventSfx } = await import("../helpers/sfx.mjs");
    if (await playEventSfx("waits")) played++;
  } catch (err) { console.warn("Пустельники | waiting sound", err); }
}

/** Wiring (wastelanders.mjs, ready): the first look is the baseline; a character's owners changed or one is gone */
export function readyWaiting() {
  started = true;
  Hooks.on("updateActor", (_a, ch) => { if (ch && "ownership" in ch) look(); });
  Hooks.on("deleteActor", () => look());
  look();
}
