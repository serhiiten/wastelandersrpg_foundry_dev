/**
 * The check panel's small rules (author, 2026-11-22, package П1 of docs/plans/2026-11-22-dev51-fixes.md). Pure: no Foundry
 * (tests/check-route.test.mjs). The panel is module/applications/check-panel.mjs.
 *   routeOf      — where a check opens: a player's own character → the docked panel on the left, else the window (1.5)
 *   presetKey    — which ready check stays pressed, by its name (an index shifts when perks change) (1.3)
 *   presetOfWeapon — the attack preset a weapon from the sheet stands for (1.3)
 *   unfinished   — a result whose damage or effect is still to be dealt: a new check asks «Замінити?» first (1.5)
 *   keepTargets  — the result still needs the user's targets; otherwise they are cleared after the roll (1.4)
 */

/** «dock» for a player's own character while the map's dock shows its «Зробити перевірку»; the GM and others: «window» */
export function routeOf({ isGM = false, owned = false, dockReady = false } = {}) {
  return !isGM && owned && dockReady ? "dock" : "window";
}

/** The pressed ready check's key: «preset:<name>» / «xpreset:<name>»; null for anything else */
export function presetKey(r, label) {
  if (!["preset", "xpreset"].includes(r) || !label) return null;
  return `${r}:${String(label).trim()}`;
}

/** The ROLL_PRESETS index a weapon / grenade from the sheet stands for: ranged 0, melee 1, grenade / explosive 2; else null */
export function presetOfWeapon(kind) {
  return kind === "ranged" ? 0 : kind === "melee" ? 1 : kind === "grenade" || kind === "explosive" ? 2 : null;
}

/** The check types whose targets are the healing's or repair's (their own flow, package П2): kept as they are */
export const TARGET_TYPES = ["med", "treat", "repair"];

/**
 * An attack rolled to a partial success or better whose damage was not rolled and no effect applied instead; a grenade's
 * failure (`blast`, П3 3.4) whose blast was not thrown nor the grenade written off by «Фух»
 */
export function unfinished(last, fxDone = false, blast = false) {
  if (blast) return !!last && !last.dmg && !last.fuh;
  return !!last && last.type === "attack" && Number(last.verdict) >= 1 && !last.dmg && !fxDone;
}

/**
 * Does the result still need the targets (author, 2026-11-22, answer А)? A plain check and an avoidance — no; an attack — while
 * its damage or effect is to come (a failure gives none); healing and repair — yes, their own flow clears them.
 */
export function keepTargets(last, fxDone = false, blast = false) {
  if (!last) return true;
  if (blast) return false; // a grenade's failure hits the thrower's zone, not the targets
  if (TARGET_TYPES.includes(last.type)) return true;
  return unfinished(last, fxDone);
}

/**
 * The ready check a check opened by its kind stands for (author, 2026-12-02, mockup 2В; Fable Ж3): «Уникнення шкоди» by its
 * attribute (ВП / ІН / ВТР), «Отримання наслідків» by its kind alone — found by kind and attribute, never by the button's name.
 * @param {{t:string, a?:string}[]} list the engine's ROLL_PRESETS @returns {number|null}
 */
export function presetIndexOf(list, type, attr = "") {
  if (!["dodge", "consq"].includes(type)) return null;
  const i = (list ?? []).findIndex((p) => p?.t === type && (type !== "dodge" || p.a === attr));
  return i >= 0 ? i : null;
}

/**
 * The skill a check opened by its kind starts with (author, 2026-12-02, check-nits вада 1): «Уникнення шкоди» and «Отримання
 * наслідків» roll an attribute alone (the wiki, «Стандартні дії»: ВП, ІН or ВТР), so the skill of the check before (an
 * attack's «Стрільба») is dropped; a skill given with it stays, other kinds keep the current one.
 */
export function skillOnOpen(type, skill, cur = "") {
  if (skill) return skill;
  return ["dodge", "consq"].includes(type) ? "" : cur;
}

/**
 * The ready check lit in the panel (author, 2026-12-02, check-nits вада 3): the one an avoidance or the check owed stands for by
 * kind and attribute; else the one pressed by hand. An avoidance on an attribute without a ready check (УДЧ taken by «Воно
 * саме виходить», СПР) lights none: the one pressed before stood for another attribute.
 */
export function litPreset(type, readyKey, picked) {
  if (readyKey) return readyKey;
  return type === "dodge" ? null : picked ?? null;
}

/**
 * A result that still waits for the user's action (author, 2026-12-02, mockup 1А; Fable): the dock's button opens the panel as
 * it was instead of an avoidance over it. An attack or a grenade's failure not dealt (`unfinished`); healing or repair rolled
 * and not applied (`last.hx` empty); a split damage not sent; an avoidance rolled for another attack and not applied.
 * @param {{last:object|null, fxDone?:boolean, blast?:boolean, split?:boolean, dodgeOpen?:boolean}} o
 *   dodgeOpen — `last` is the avoidance sent to a row still open other than the one waiting now
 */
export function waitsForAction({ last = null, fxDone = false, blast = false, split = false, dodgeOpen = false } = {}) {
  if (!last) return false;
  if (unfinished(last, fxDone, blast) || split) return true;
  if (TARGET_TYPES.includes(last.type)) return !last.hx;
  return last.type === "dodge" && dodgeOpen;
}

/**
 * «Зробити перевірку» opened again on the same thing keeps its result (author, 2026-12-02; Fable Ж2): an avoidance whose roll was
 * sent to that very row, still open; the check owed for 0 HP whose roll is the one kept on the character and not yet written.
 * @param {{preset:object, last:object|null, pend?:{msg:string,row:string}|null, sent?:object|null, rowOpen?:boolean, koTime?:number|null}} o
 */
/**
 * What the dock's «Зробити перевірку» does (author, 2026-12-02, mockup 1А; reviewer's вада 2): "close", "open" (the item waiting),
 * "asWas" (the panel as it was, the item in the strip over it) or "toggle" (nothing waits: the plain panel opens or closes).
 * Open: closes when it shows the item, or holds a result still to act on, or would only keep the item's result as it is, or
 * the item is an avoidance this character has rolled already («Інша перевірка» and another kind chosen after it: the roll is
 * on the card, nothing is left to roll — pressing again closes, nothing is redrawn in place).
 * @param {{rendered:boolean, it:object|null, shows?:boolean, sameActor?:boolean, held?:boolean, keeps?:boolean}} o
 */
export function dockAction({ rendered = false, it = null, shows = false, sameActor = false, held = false, keeps = false } = {}) {
  if (!it) return rendered ? "close" : "toggle";
  const rolled = it.kind === "dodge" && it.status === "rolled";
  if (rendered) return shows || (sameActor && (held || keeps || rolled)) ? "close" : "open";
  return held ? "asWas" : "open";
}

export function samePreset({ preset = {}, last = null, pend = null, sent = null, rowOpen = false, koTime = null } = {}) {
  if (!last || !preset?.type) return false;
  if (preset.type === "dodge") return last.type === "dodge" && !!pend && !!sent && sent.msg === pend.msg && sent.row === pend.row
    && sent.time === last.time && rowOpen;
  if (preset.type === "consq") return last.type === "consq" && !last.hx && koTime != null && koTime === last.time;
  return false;
}
