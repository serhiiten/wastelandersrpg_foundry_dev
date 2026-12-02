/**
 * Battle and health rules the Foundry system adds over the HTML sheet's engine (author, 2026-11-21; Fable's verdict;
 * docs/decisions/battle.md «Бій і здоров'я»). Pure, Node-testable; the windows: applications/battle-health.mjs.
 *   A5 — the free invokes made by actions go at the scene's end (wiki «Стандартні дії»), the aspects stay;
 *   A6 — «Отримання наслідків»: the slot by the verdict, one step heavier while it is taken, no slot left = doomed;
 *   A7 — «Медична допомога» / «Ремонт» on the target (T): the heal, once a day a patient (twice with «Медик» /
 *        «Мастак-ремонтник»); the max HP lost to a failed «Лікування наслідків» lives on its consequence and goes with it.
 */

const int = (v, d = 0) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; };

/* ---------------- A5 ---------------- */

/**
 * The list with every free invoke at 0.
 * @param {object[]} list aspects, e.g. [{t, inv}] or [{name, invoked}]
 * @returns {{next: object[], gone: {name:string, n:number}[]}} `gone`: the aspects that had some
 */
export function zeroInvokes(list, { inv = "inv", name = "t" } = {}) {
  const gone = [];
  const next = (Array.isArray(list) ? list : []).map((a) => {
    const n = int(a?.[inv]);
    if (n <= 0) return a;
    gone.push({ name: String(a[name] ?? "").trim(), n });
    return { ...a, [inv]: 0 };
  });
  return { next, gone };
}

/** The card's line for what went: «Безкоштовні Посилення знято: «Купи брухту» (+1), …» or "" */
export function invokesLine(gone) {
  if (!gone?.length) return "";
  return `Безкоштовні Посилення знято: ${gone.map((g) => `«${g.name}»${g.where ? ` (${g.where})` : ""}`).join(", ")}.`;
}

/**
 * The aspects near a check with a free invoke: [{key, label, src, name, inv, uuid, list, i}]
 * `sources`: [{uuid, list:"zone"|"enemy"|"enemyBase"|"character"|"place", where: label of the source, aspects: [{t, inv}]}]
 */
export function nearbyInvokes(sources) {
  const out = [];
  for (const s of sources ?? []) {
    (s.aspects ?? []).forEach((a, i) => {
      const t = String(a?.t ?? "").trim();
      if (!t || int(a?.inv) <= 0) return;
      out.push({ key: `${s.uuid}|${s.list}|${i}`, uuid: s.uuid, list: s.list, i, name: t, inv: int(a.inv), where: s.where });
    });
  }
  return out;
}

/** One free invoke spent on the list's aspect `i` when it still is `name` with one left; null when it isn't there */
export function spendOne(list, i, name, { inv = "inv", nameKey = "t" } = {}) {
  const a = list?.[i];
  if (!a || String(a[nameKey] ?? "").trim() !== String(name).trim() || int(a[inv]) <= 0) return null;
  return list.map((x, k) => (k === i ? { ...x, [inv]: int(x[inv]) - 1 } : x));
}

/* ---------------- A6 ---------------- */

export const SLOT_NAME = { l: "легкий", m: "середній", m2: "середній (Міцний)", h: "тяжкий" };
const WANT = { 2: "l", 1: "m", 0: "h" };

/**
 * Where «Отримання наслідків» puts the consequence (wiki «Очки здоров'я, наслідки, смерть»): ≤9 heavy, 10–14 medium,
 * 15–18 light, 19+ none (back with 1 HP at the scene's end); a taken slot (treated ones too) makes it one step heavier;
 * the second medium slot only with «Міцний» (medSlots > 1); no slot left = doomed.
 * @returns {{kind:"wake"}|{kind:"slot", k:string, want:string, shifted:boolean}|{kind:"doomed", want:string}}
 */
export function consqPlan(verdict, cons = {}, medSlots = 1) {
  if (verdict >= 3) return { kind: "wake" };
  const want = WANT[Math.max(0, verdict)];
  const ladder = ["l", "m", ...(medSlots > 1 ? ["m2"] : []), "h"];
  const from = ladder.indexOf(want);
  const k = ladder.slice(from).find((x) => !String(cons?.[x] ?? "").trim());
  return k ? { kind: "slot", k, want, shifted: k !== want && !(want === "m" && k === "m2") } : { kind: "doomed", want };
}

/**
 * After the engine's «Кінець сцени» (also inside «Новий день» / «Кінець сесії»), on the character's state, for the group's
 * end and the sheet's own button alike: the free invokes of its situational aspects go (A5); 19+ of «Отримання наслідків»
 * (`st.ko.wake`) brings it back with 1 HP while it is at 0; the doomed (`st.ko.doomed`) dies now — the line says so and the
 * mark goes. The engine's message `L.chem().last` gets the lines. @returns {string[]} the lines
 */
export function sceneEndHealth(st, L, d) {
  const lines = [];
  const z = zeroInvokes(st.sit, { inv: "inv", name: "t" });
  if (z.gone.length) { st.sit = z.next; lines.push(invokesLine(z.gone)); }
  const ko = st.ko && typeof st.ko === "object" ? st.ko : null;
  if (ko?.doomed) lines.push("Приречений: наприкінці сцени персонаж помирає.");
  else if (ko?.wake) {
    if (int(L.curHp(d)) <= 0) { st.hpCur = "1"; lines.push("Опритомнює з 1 ОЗ."); }
  }
  // the check owed for a fall to 0 HP outlives the scene (author, 2026-12-02, answer 1 — А): the card names it; the marks of
  // A6 go, and `ko` itself only when nothing is left in it (Fable 11: the HTML copy deletes it whole; same on inputs without
  // `need` / `roll` — tests/battle-health-html.test.mjs)
  if (ko) {
    if (int(ko.need?.n) > 0) lines.push(KO_OWED_LINE);
    delete ko.wake; delete ko.doomed;
    koTidy(st);
  }
  if (lines.length) { const c = L.chem(); c.last = `${String(c.last || "").trim()} ${lines.join(" ")}`.trim(); }
  return lines;
}

/**
 * «Кінець сцени» (also inside «Новий день» / «Кінець сесії») takes off every situational aspect of the character: the standard
 * ones, the covers and the ones typed by hand (author, 2026-12-01, playtest; the permanent aspects and the consequences stay).
 * Run before `sceneEndHealth`, so its free invokes aren't named twice. The engine's message `L.chem().last` gets the line.
 * The HTML sheet keeps a copy (tests/battle-health-html.test.mjs). @returns {string[]} the names gone
 */
export function dropSituational(st, L) {
  const gone = (Array.isArray(st.sit) ? st.sit : []).map((a) => String(a?.t ?? "").trim()).filter(Boolean);
  if (!Array.isArray(st.sit) || !st.sit.length) return gone;
  st.sit = [];
  if (gone.length && L) { const c = L.chem(); c.last = `${String(c.last || "").trim()} ${situationalLine(gone)}`.trim(); }
  return gone;
}

/** The card's line for the aspects gone: «Аспекти зникли: «…», «…».» */
export const situationalLine = (names) => `Аспекти зникли: ${names.map((t) => `«${t}»`).join(", ")}.`;

/** «Записати наслідок»: the plan put on the state. @returns {{ok:boolean, msg:string}} */
export function writeConsq(st, plan, name) {
  const t = String(name ?? "").trim();
  if (plan.kind === "wake") { st.ko = { ...(st.ko || {}), wake: true }; return { ok: true, msg: "Наприкінці сцени персонаж опритомніє з 1 ОЗ." }; }
  if (plan.kind === "doomed") { st.ko = { ...(st.ko || {}), doomed: true }; return { ok: true, msg: "Вільних слотів наслідків немає: персонаж приречений і наприкінці сцени помре." }; }
  if (!t) return { ok: false, msg: "Впиши назву наслідку." };
  if (String(st.cons?.[plan.k] ?? "").trim()) return { ok: false, msg: "Цей слот уже зайнято." };
  st.cons = { ...(st.cons || {}), [plan.k]: t };
  st.consT = { ...(st.consT || {}), [plan.k]: false };
  if (st.consAt?.[plan.k]) { st.consAt = { ...st.consAt }; delete st.consAt[plan.k]; } // a new consequence: no clock of the old one
  return { ok: true, msg: `${SLOT_NAME[plan.k][0].toUpperCase()}${SLOT_NAME[plan.k].slice(1)} наслідок «${t}» записано.` };
}

/* ---------------- «Чекаю на тебе»: the check owed for a fall to 0 HP ---------------- */
// plan docs/plans/2026-12-02-zero-hp-consequences-plan.md (author's answers and Fable's two verdicts, 2026-12-02)

/** The scene's end card: a character still owes «Отримання наслідків» (its own row names it) */
export const KO_OWED_LINE = "Ще не кинуто «Отримання наслідків».";

const objOf = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : null);

/**
 * A character's update brings its HP from above 0 to 0 or below (wiki «Очки здоров'я, наслідки, смерть»: the player gets a
 * Fate token and owes a ВТР check; «Друге дихання»: a new fall, a new check). Pure: `next` is the update's `system` (whole
 * with `whole` — the sheet writes with recursive:false — else partial), `src` the stored system before it.
 * - one more check owed, `ko.need = {n, at, scene}` (not for the doomed: answer 5 — А); `scene` is the absolute scene number
 *   before the update (Fable 9: a super-stimpak drops it at the scene's end, in the same write that counts the scene);
 * - one more Fate token DUE, `ko.fate` (answer 2 — Б), and `chem.koFate` so the sheet's button stays off. The token itself is
 *   not written here: a count written from the faller's older number undid a token the player had spent a moment before
 *   (live, 2026-12-02); one window gives it from the character's own queue (applications/battle-health.mjs koFateGive).
 * @returns {{patch:object, need:boolean}|null} the patch to merge into `next` (nested only, never a dotted key)
 */
export function koFallPatch(next, src, { now = Date.now(), whole = false } = {}) {
  const hp1 = next?.hp?.value;
  if (hp1 === undefined || hp1 === null || hp1 === "") return null;
  if (!(int(src?.hp?.value) > 0 && int(hp1) <= 0)) return null;
  const base = whole ? next : src;
  const extra = objOf(base?.engine?.extra) ?? objOf(src?.engine?.extra) ?? {};
  const ko = { ...(objOf(extra.ko) ?? {}) };
  const need = !ko.doomed;
  if (need) ko.need = { n: int(objOf(ko.need)?.n) + 1, at: int(now), scene: int(objOf(src?.chem)?.sceneAbs) };
  ko.fate = int(ko.fate) + 1;
  return { patch: { chem: { koFate: true }, engine: { extra: { ko } } }, need };
}

/** `ko` with nothing left in it goes (a token given leaves `fate: 0`: a partial write can't delete a key). Mutates `st`. */
function koTidy(st) {
  const ko = objOf(st?.ko);
  if (!ko) return;
  if (int(ko.fate) <= 0) delete ko.fate;
  if (!Object.keys(ko).length) delete st.ko;
}

/**
 * Who gives the token due (one window in the world): the active player whose «Player Character» it is (`pc`), else the first
 * active player who owns it (by id) — their own spending goes through the same queue — else the first active GM (Fable-3:
 * with several owning players the one who plays it first). Pure. @param {{id, active, isGM, owner, pc}[]} users
 */
export function koGiver(users) {
  const byId = (a, b) => String(a.id).localeCompare(String(b.id));
  const on = (users ?? []).filter((u) => u.active).sort(byId);
  return (on.find((u) => !u.isGM && u.owner && u.pc) ?? on.find((u) => !u.isGM && u.owner) ?? on.find((u) => u.isGM))?.id ?? null;
}

/** The checks owed and the roll waiting to be written: `{n, at, scene, roll}` or null */
export function koOwed(ko) {
  const k = objOf(ko), n = int(objOf(k?.need)?.n);
  if (n <= 0) return null;
  const r = objOf(k.roll);
  return { n, at: int(k.need.at), scene: int(k.need.scene), roll: r ? { v: int(r.v), at: int(r.at) } : null };
}

/** One owed check answered: n − 1, `need` gone at 0, the roll gone; `ko` itself when empty. Mutates `st`. */
export function koDone(st) {
  const ko = objOf(st?.ko);
  if (!ko) return;
  const n = int(objOf(ko.need)?.n) - 1;
  if (n > 0) ko.need = { ...ko.need, n }; else delete ko.need;
  delete ko.roll;
  koTidy(st);
}

/** The GM's «Без наслідків»: nothing is owed any more (the Fate token stays: answer — А). Mutates `st`. */
export function koClear(st) {
  const ko = objOf(st?.ko);
  if (!ko) return;
  delete ko.need; delete ko.roll;
  koTidy(st);
}

/**
 * The roll of «Отримання наслідків» follows the owed check (Fable 3: one source of the verdict for the block and the write).
 * Without comparing clocks of two machines (the reviewer: the fall is timed by the GM, the roll by the player): the roll
 * just made by this action (`fresh`) is the check's, and later the same roll again (`at` kept) when an aspect changes its
 * verdict. An older roll — written already, or made before the fall — never comes back; a new roll never replaces the
 * check's roll made and not yet written (author, 2026-12-02). Mutates `st`.
 * @returns {boolean} changed
 */
export function koRollFrom(st, last, { fresh = false } = {}) {
  const o = koOwed(st?.ko);
  if (!o || last?.type !== "consq" || last.hx) return false;
  const v = int(last.verdict), at = int(last.time);
  if (!fresh && o.roll?.at !== at) return false;
  // a new roll never replaces the check's roll already made and not written (author, 2026-12-02: as an avoidance's)
  if (fresh && o.roll && o.roll.at !== at) return false;
  if (o.roll && o.roll.v === v && o.roll.at === at) return false;
  st.ko = { ...st.ko, roll: { v, at } };
  return true;
}

/** The scene of the fall owed has ended already (its 19+ wakes the character at once): `chem.sceneAbs` past `need.scene` */
export const koLate = (st) => { const o = koOwed(st?.ko); return !!o && int(st?.chem?.sceneAbs) > o.scene; };

/** The 19+ button of «Записати наслідок»: «у кінці сцени» only while that scene goes on (dispatcher, 2026-12-02) */
export const wakeLabel = (late) => (late ? "Опритомніти з 1 ОЗ" : "Опритомніти з 1 ОЗ у кінці сцени");

/**
 * «Записати наслідок» of «Отримання наслідків» on the character's state (A6 and the check owed for a fall): the plan
 * written (writeConsq), the owed check answered (koDone; Fable 2: here, never in writeConsq, which «Медична допомога»
 * calls too). Rolled after the scene of the fall ended, 19+ wakes the character now (author, answer 1 — А): there is no
 * scene's end left to wake at. Mutates `st`. @returns {{ok:boolean, msg:string}}
 */
export function answerConsq(st, plan, name, hpNow) {
  const owed = koOwed(st.ko);
  let out;
  if (owed && plan.kind === "wake" && koLate(st)) {
    if (int(hpNow) <= 0) { st.hpCur = "1"; out = { ok: true, msg: "Сцена вже скінчилася: персонаж опритомнює з 1 ОЗ." }; }
    else out = { ok: true, msg: "Без наслідків." };
  } else out = writeConsq(st, plan, name);
  if (out.ok && owed) koDone(st);
  return out;
}

/* ---------------- A7 ---------------- */

/** The heal of a verdict: «Медична допомога» (and «Ремонт», wiki: the same) */
export const MED_DICE = { 1: "1d6", 2: "1d10", 3: "2d6" };

/**
 * How many times the patient may still be helped today (wiki «Відновлення ОЗ…»: once a day, twice with the healer's
 * «Медик»; a robot: «Мастак-ремонтник»). `mark` = the patient's flag {day, n}; `day` = the patient's day number.
 */
export function medLimit({ day, mark, perks = [], repair = false }) {
  const max = perks.includes(repair ? "Мастак-ремонтник" : "Медик") ? 2 : 1;
  const used = mark && int(mark.day) === int(day) ? int(mark.n) : 0;
  return { max, used, left: Math.max(0, max - used) };
}

/** The heal's formula: the verdict's dice, «Медик» +2, «Мастак-ремонтник» +1d6 (wiki «Перки») */
export function medFormula(verdict, { perks = [], repair = false } = {}) {
  const base = MED_DICE[verdict];
  if (!base) return "";
  if (repair) return perks.includes("Мастак-ремонтник") ? `${base} + 1d6` : base;
  return perks.includes("Медик") ? `${base} + 2` : base;
}

/** What a heal really adds: the roll cut to the room left up to the maximum («+7» rolled on 4 missing HP lands as +4; П2 tail, author 2026-11-22) */
export const healLanded = (hp, max, amount) => Math.max(0, Math.min(int(amount), int(max) - int(hp)));

/** The patient's next mark after one help */
export const nextMark = ({ day, mark }) => ({ day: int(day), n: (mark && int(mark.day) === int(day) ? int(mark.n) : 0) + 1 });

/** «Лікування наслідків» 9− / 10–14: the max HP drops by `n` while consequence `k` lasts (st.consRed; hpRed is the total) */
export function addConsRed(st, k, n) {
  st.consRed = { ...(st.consRed || {}) };
  st.consRed[k] = int(st.consRed[k]) + Math.max(0, int(n));
  st.hpRed = Math.max(0, int(st.hpRed)) + Math.max(0, int(n));
  return st;
}

/** A consequence gone (healed, cleared by hand): its loss of max HP goes with it. @returns {string[]} the slots freed */
export function pruneConsRed(st) {
  const out = [];
  const r = st?.consRed;
  if (!r || typeof r !== "object") return out;
  for (const k of Object.keys(r)) {
    if (String(st.cons?.[k] ?? "").trim()) continue;
    st.hpRed = Math.max(0, int(st.hpRed) - int(r[k]));
    delete r[k];
    out.push(k);
  }
  if (!Object.keys(r).length) delete st.consRed;
  return out;
}

/**
 * «Ремонт» (author, 2026-11-21: Foundry only for now, docs/decisions/html-backport.md): the wiki's «Ремонт роботів та інших
 * механізмів відбувається так само, але для цього потрібна перевірка ІН + Техніка» — a check type beside «Медична допомога»,
 * its results the same. Put on a fresh engine (character-actions.mjs logicFor).
 */
export function addRepair(L) {
  const T = L?.CHECK_TYPES;
  if (!T?.med || T.repair) return L;
  T.repair = { n: "Ремонт", a: "IN", s: "Техніка", i: "Коли хочеш відремонтувати робота чи інший механізм поза битвою. Витрать одиницю Припасів. ІН + Техніка.", d: T.med.d };
  const P = L.ROLL_PRESETS;
  if (Array.isArray(P) && !P.some((p) => p.t === "repair")) {
    const at = P.findIndex((p) => p.t === "med");
    P.splice(at >= 0 ? at + 1 : P.length, 0, { l: "Ремонт", t: "repair", g: "other" });
  }
  return L;
}

/* ---------------- П2: the patient chosen after the roll, paid at the moment of applying (author, 2026-11-22) ---------------- */

/** The means that pay for «Лікування наслідків» besides 2 Припаси (wiki: «один стимпак чи суперстимпак»; a machine — their analogues) */
export const TREAT_MEANS = { living: ["Стимпак", "Суперстимпак"], machine: ["Хотфікс", "Критфікс"] };

/**
 * What the healer can pay with (wiki «Відновлення ОЗ…»): «Медична допомога» / «Ремонт» — 1 Припас; «Лікування наслідків» — 2 Припаси
 * or one of the means in «Мотлох» (`st.other`, names through `drugOf`). `machine`: the patient's body (null = not known yet: any
 * means counts). @returns {{k:string, label:string, i?:number}[]} k: "sup" or the means' name; i: its row in st.other
 */
export function healCost(type, st, { machine = null, drugOf = (n) => n } = {}) {
  const sup = int(st?.supplies);
  if (type === "med" || type === "repair") return sup >= 1 ? [{ k: "sup", label: "1 Припас", n: 1 }] : [];
  if (type !== "treat") return [];
  const out = sup >= 2 ? [{ k: "sup", label: "2 Припаси", n: 2 }] : [];
  const fit = machine == null ? [...TREAT_MEANS.living, ...TREAT_MEANS.machine] : TREAT_MEANS[machine ? "machine" : "living"];
  for (const name of fit) {
    const i = (st?.other || []).findIndex((o) => drugOf(o?.n) === name && (isNaN(parseInt(o.q, 10)) || int(o.q) > 0));
    if (i >= 0) out.push({ k: name, label: name, i });
  }
  return out;
}

/**
 * Pay with `k` ("sup" or a means' name), taking what is there now (П-7: whatever vanished between the check and the payment is
 * not an error). @returns {string} what was spent, "" when nothing was there
 */
export function payHeal(type, st, k, { drugOf = (n) => n } = {}) {
  if (k === "sup") {
    const want = type === "treat" ? 2 : 1, had = int(st.supplies), n = Math.min(want, Math.max(0, had));
    st.supplies = had - n;
    return n ? `${n} ${n === 1 ? "Припас" : "Припаси"}` : "";
  }
  const i = (st.other || []).findIndex((o) => drugOf(o?.n) === k);
  if (i < 0) return "";
  const o = st.other[i], q = parseInt(o.q, 10);
  if (!isNaN(q)) { if (q <= 0) return ""; if (q - 1 <= 0) st.other.splice(i, 1); else o.q = String(q - 1); }
  return k;
}

/** «Лікування наслідків» by the verdict (wiki): 9− max HP −1d6; 10–14 treated and −1d6; 15–18 treated; 19+ treated and +1d6 HP */
export function treatPlan(verdict) {
  const v = int(verdict);
  return { red: v <= 1, treated: v >= 1, heal: v >= 3 };
}

/** The consequences the check treats: the untreated medium and heavy ones (a light one is treated with a medicament, no check) */
export function treatSlots(st) {
  return ["m", "m2", "h"].filter((k) => String(st?.cons?.[k] ?? "").trim() && !st?.consT?.[k])
    .map((k) => ({ k, label: SLOT_NAME[k], t: String(st.cons[k]).trim() }));
}

/**
 * The patient's side of «Лікування наслідків» on its state: treated mark, max HP −n, the current HP cut to the new maximum, a
 * maximum at 0 → doomed (A6's mark, `wake` kept). `L`: the patient's engine. @returns {{ok:boolean, msg?:string, doomed?:boolean}}
 */
export function applyTreat(st, L, slot, plan, n = 0, { compute } = {}) {
  if (!String(st.cons?.[slot] ?? "").trim()) return { ok: false, msg: "Цього наслідку в пацієнта вже немає." };
  if (plan.treated && st.consT?.[slot]) return { ok: false, msg: "Цей наслідок уже проліковано." };
  if (plan.treated) st.consT = { ...(st.consT || {}), [slot]: true };
  let doomed = false;
  if (plan.red && n > 0) {
    addConsRed(st, slot, n);
    const d = compute(st), max = L.hpMaxNow(d);
    if (L.curHp(d) > max) st.hpCur = String(Math.max(0, max));
    if (max <= 0) { st.ko = { ...(st.ko || {}), doomed: true }; doomed = true; }
  }
  return { ok: true, doomed };
}
