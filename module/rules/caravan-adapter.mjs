/**
 * Translation between a Foundry caravan actor and the HTML caravan sheet's state (S, its .json).
 *
 *   stateToCaravan(S)              → { name, system, items[] }   (items carry the engine's data)
 *   caravanToState(actor, opts)    → S                           ({ withIds } tags rows for planCaravanSync)
 *   planCaravanSync(actor, S)      → item operations + system to write a changed S back
 *
 * Upgrades become upgrade items (from the compendium by name) with active.value = how many times taken;
 * own upgrades, cargo and passengers become items too. Values Foundry has no field for travel in
 * system.engine (actor and items), so a .json round trip loses nothing.
 */
import { IMPS } from "./caravan.mjs";
import { createCaravanLogic } from "./caravan-logic.mjs";
import { cleanDefOv } from "./caravan-defence.mjs";
import { UNNAMED } from "./character-adapter.mjs";

const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
const int = (v, d = 0) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
};
const itemName = (n) => (String(n ?? "").trim() ? n : UNNAMED);
/** the row's own text when Foundry only trimmed it; empty for an unnamed row */
const rowText = (orig, stored) => {
  if (stored === UNNAMED && !String(orig ?? "").trim()) return orig ?? "";
  return orig != null && String(orig).trim() === String(stored ?? "").trim() ? orig : stored ?? "";
};
const norm = (s) => String(s || "").toLowerCase().replace(/\s*\(.*\)\s*$/, "").replace(/[^\p{L}\p{N}]/gu, "");

/** Caravan sheet keys of the «filled in by hand» locks ↔ Foundry `locked` keys */
const LOCKS = { name: "name", karma: "karma", budget: "budget", meeting: "meeting", lastJob: "lastJob", wentWrong: "wentWrong", imps: "upgrades", rep: "reputation" };
const MAPPED = new Set(["companyName", "luck", "karma", "karmaAspect", "reputation", "budget", "tachka", "hpCurrent", "moveCurrent",
  "supplies", "imp", "cargo", "counters", "story", "notes", "longHaul", "hpBonus", "armorBonus", "psiArmor", "defOv", "hpMaxOverride", "armorOverride", "armorType", "customImps", "manual"]);

/** S → actor data. Derived values (max HP, armor, range) are filled in for Foundry. */
export function stateToCaravan(S0) {
  const L = createCaravanLogic({ S: null });
  const S = L.normalize(clone(S0));
  const D = L.derived(S);
  const system = {
    karmicAspect: S.karmaAspect || "",
    reputation: S.reputation || "",
    karma: Math.max(-100, Math.min(100, int(S.karma))), // Foundry keeps karma within −100…+100 (author, 2026-11-13)
    luck: int(S.luck),
    budget: int(S.budget),
    caps: Math.max(0, int(S.budget)),
    vehicle: S.tachka ? "tachka" : "brahmin",
    armor: D.armor,
    armorType: S.armorType || "",
    hp: { value: int(S.hpCurrent), max: D.maxHP },
    range: { value: int(S.moveCurrent), max: D.maxMove },
    supplies: Math.max(0, int(S.supplies)),
    longHaul: !!S.longHaul,
    // max HP and armour = the rules' value + bonus (the final values are system.hp.max / system.armor above)
    hpBonus: int(S.hpBonus),
    armorBonus: int(S.armorBonus),
    psiArmor: Math.max(0, int(S.psiArmor)),
    defOv: cleanDefOv(S.defOv),
    story: { meeting: S.story.meeting || "", face: S.story.face || "", lastJob: S.story.lastJob || "", wentWrong: S.story.wentWrong || "" },
    locked: Object.fromEntries(Object.entries(LOCKS).map(([k, f]) => [f, !!S.manual?.[k]])),
    counters: (S.counters || []).map((c) => ({ name: c.name || "", size: int(c.size, 6), value: Math.max(0, int(c.value)) })),
    notes: S.notes || "",
    engine: {
      extra: Object.fromEntries(Object.entries(S).filter(([k]) => !MAPPED.has(k) && !k.startsWith("_"))),
      raw: { companyName: S.companyName, notes: S.notes, story: clone(S.story), reputation: S.reputation, counters: clone(S.counters) },
    },
  };
  const items = [];
  const push = (it, src) => {
    it.sort = (items.length + 1) * 100;
    if (src && "_fid" in src) it._id = src._fid;
    items.push(it);
  };
  IMPS.forEach((im) => {
    const n = int(S.imp?.[im.id]);
    if (n > 0) push({ type: "upgrade", name: im.name, system: { active: { value: n, max: im.max }, engine: { id: im.id } } }, S._impIds?.[im.id] != null ? { _fid: S._impIds[im.id] } : null);
  });
  (S.customImps || []).forEach((c) => {
    const { _fid, ...rest } = c;
    push({ type: "upgrade", name: itemName(c.name), system: { active: { value: 1, max: 1 }, engine: { custom: true, ...clone(rest) } } }, c);
  });
  (S.cargo || []).forEach((r) => {
    const { _fid, ...rest } = r;
    if (r.kind === "pass") push({ type: "passenger", name: itemName(r.name), system: { engine: clone(rest) } }, r);
    else push({ type: "cargo", name: itemName(r.name), system: { price: Math.max(0, int(r.price)), quantity: Math.max(0, int(r.qty, 1)), note: r.note || "", engine: clone(rest) } }, r);
  });
  return { name: S.companyName || "", system, items };
}

/** actor data → S (what the HTML caravan sheet would save) */
export function caravanToState(actor, { withIds = false } = {}) {
  const L = createCaravanLogic({ S: null });
  const s = actor.system || {};
  const eng = s.engine || {};
  const S = L.blankState();
  Object.assign(S, clone(eng.extra) || {});
  const raw = eng.raw || {};
  S.companyName = rowText(raw.companyName, actor.name || "");
  if (S.companyName === UNNAMED) S.companyName = "";
  S.luck = int(s.luck);
  S.karma = int(s.karma);
  S.karmaAspect = s.karmicAspect || L.aspectFor(S.karma);
  S.reputation = rowText(raw.reputation, s.reputation);
  S.budget = int(s.budget);
  S.tachka = s.vehicle === "tachka";
  S.hpCurrent = int(s.hp?.value);
  S.moveCurrent = int(s.range?.value);
  S.supplies = int(s.supplies);
  S.longHaul = !!s.longHaul;
  S.armorType = s.armorType || "";
  S.hpBonus = int(s.hpBonus);
  S.armorBonus = int(s.armorBonus);
  S.psiArmor = Math.max(0, int(s.psiArmor));
  S.defOv = cleanDefOv(s.defOv);
  const st = s.story || {};
  S.story = Object.fromEntries(["meeting", "face", "lastJob", "wentWrong"].map((k) => [k, rowText(raw.story?.[k], st[k])]));
  S.notes = rowText(raw.notes, s.notes);
  S.manual = Object.fromEntries(Object.entries(LOCKS).map(([k, f]) => [k, !!s.locked?.[f]]));
  S.counters = (s.counters || []).map((c, i) => ({ name: rowText(raw.counters?.[i]?.name, c.name), size: int(c.size, 6), value: int(c.value) }));

  S.imp = L.blankImps();
  S.customImps = [];
  S.cargo = [];
  if (withIds) S._impIds = {};
  const items = [...(actor.items || [])].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  for (const it of items) {
    const sys = it.system || {};
    const e = clone(sys.engine) || {};
    if (withIds && it._id) e._fid = it._id;
    if (it.type === "upgrade") {
      if (e.custom) {
        const { custom, ...rest } = e;
        S.customImps.push({ ...rest, name: rowText(rest.name, it.name), desc: rest.desc ?? "" });
        continue;
      }
      const im = IMPS.find((x) => x.id === e.id) || IMPS.find((x) => norm(x.name) === norm(it.name) || (x.alt && norm(x.alt) === norm(it.name)));
      if (!im) continue;
      S.imp[im.id] = Math.max(0, Math.min(im.max, int(sys.active?.value, 1)));
      if (withIds) S._impIds[im.id] = it._id;
    } else if (it.type === "cargo") {
      const price = int(e.price, NaN) === int(sys.price) || (String(e.price ?? "") === "" && !int(sys.price)) ? e.price : String(int(sys.price));
      const qty = int(e.qty, NaN) === int(sys.quantity, 1) ? e.qty : String(int(sys.quantity, 1));
      // «не оплачено» (A3) is gone from Foundry (author, 2026-12-15): an old row with `unpaid` is read as bought; the shared
      // normalize() of the HTML sheet still keeps the key, Foundry drops it here
      const { unpaid, ...row } = e;
      S.cargo.push({ ...row, name: rowText(e.name, it.name), kind: "cargo", price: price ?? "", qty: qty ?? "1", note: rowText(e.note, sys.note) });
    } else if (it.type === "passenger") {
      S.cargo.push({ kind: "pass", price: "", qty: "1", note: "", ...e, name: rowText(e.name, it.name) });
    }
  }
  // the HTML sheet's «Далека доставка» for the whole caravan becomes the tick of every cargo row — only when no row has its
  // own tick (the HTML sheet writes longHaul beside the rows' ticks since stage 3 of the backport, 2026-11-19)
  if (S.longHaul && !S.cargo.some((r) => r.far)) {
    S.cargo.forEach((r) => { if (r.kind !== "pass") r.far = true; });
    S.longHaul = false;
  }
  return S;
}

/**
 * S → the HTML caravan sheet's state (its .json). Since stage 3 of the backport (2026-11-19) the HTML sheet has the same
 * bonuses and defences: the file carries `hpBonus`, `armorBonus`, `psiArmor`, `defOv`, and beside them the old keys for an
 * older HTML sheet — `hpMaxOverride` / `armorOverride` as the absolute max HP / armour (null when the bonus is 0) and
 * `longHaul` on when any cargo row is far. A reader takes an old key over the bonus when they disagree (`normalize`).
 */
export function caravanHtmlState(S0) {
  const L = createCaravanLogic({ S: null });
  const S = clone(S0);
  const D = L.derived(S);
  return {
    ...S,
    hpBonus: int(S.hpBonus),
    armorBonus: int(S.armorBonus),
    psiArmor: Math.max(0, int(S.psiArmor)),
    defOv: cleanDefOv(S.defOv),
    hpMaxOverride: int(S.hpBonus) ? D.maxHP : null,
    armorOverride: int(S.armorBonus) ? D.armor : null,
    longHaul: (S.cargo || []).some((r) => r.kind !== "pass" && r.far),
  };
}

/**
 * Foundry only (author, 2026-11-14): «далека доставка» and «пошкоджено» are ticks of each cargo row (row.far, row.hurt),
 * not of the whole caravan. The cargo suffers when the caravan takes MORE than half its HP of damage (half rounded up).
 */
export const cargoHurtAt = (hp, max) => int(hp) > 0 && int(max) - int(hp) > Math.ceil(int(max) / 2);
/** A cargo row's sale price: normal ×1.5, long ×2; damaged ×1.25 / ×1.5; rounded up. Passengers: their fare as is. */
export function rowSale(r) {
  const v = Math.max(0, int(r.price)) * Math.max(0, int(r.qty, 1));
  if (r.kind === "pass") return v;
  return Math.ceil(v * (r.far ? (r.hurt ? 1.5 : 2) : r.hurt ? 1.25 : 1.5));
}

/** What a row is, for «Продати» (A3): the button carries it, and a row that no longer matches (sold by a double click or by
 *  another user, the rows moved up) is not sold in its place */
export const rowKey = (r) => [r.kind || "cargo", r.name || "", int(r.price), int(r.qty, 1), r.far ? 1 : 0, r.hurt ? 1 : 0].join("|");

/** What a cargo row costs to buy: price × quantity (an empty quantity is 1) */
export const rowCost = (r) => Math.max(0, int(r.price)) * Math.max(0, int(r.qty, 1));

/**
 * Foundry only (author, 2026-11-21; A3): what «Продати» sells. One row ({ i }) — a cargo row bought (not `unpaid`) or a
 * passenger's fare; the whole list ({ all: true }) — every cargo row bought, no passengers. Rows worth 0 are left alone.
 * @returns {{ rows: {i, name, pass, qty, price, far, hurt, sum}[], total: number }}
 */
export function salePlan(S, { i = -1, all = false } = {}) {
  const rows = [];
  (S.cargo || []).forEach((r, k) => {
    if (all ? r.kind === "pass" || r.unpaid : k !== i || (r.kind !== "pass" && r.unpaid)) return;
    const sum = rowSale(r);
    if (sum > 0) rows.push({ i: k, name: r.name || "", pass: r.kind === "pass", qty: Math.max(0, int(r.qty, 1)), price: Math.max(0, int(r.price)), far: !!r.far, hurt: !!r.hurt, sum });
  });
  return { rows, total: rows.reduce((t, r) => t + r.sum, 0) };
}

/**
 * Foundry only (author, 2026-12-15): things from the gear catalogue in the caravan (S.goods: { name, price, qty }, beside the
 * cargo, kept in system.engine.extra). They are outside the cargo's limit («Вантаж N / M»), have no «Далека» / «Пошк.», are
 * sold for half the catalogue's price × quantity, rounded down, and «Продати все» leaves them alone.
 */
export const goodSale = (g) => Math.floor((Math.max(0, int(g.price)) * Math.max(0, int(g.qty, 1))) / 2);
/** What a thing from the catalogue is, for its «Продати» (as rowKey) */
export const goodKey = (g) => ["good", g.name || "", int(g.price), int(g.qty, 1)].join("|");
/** «Продати за N(к)» of a thing from the catalogue ({ i }): the plan of salePlan, its row marked `cat` */
export function goodSalePlan(S, i) {
  const g = (S.goods || [])[i];
  const sum = g ? goodSale(g) : 0;
  const rows = sum > 0 ? [{ i, name: g.name || "", pass: false, cat: true, qty: Math.max(0, int(g.qty, 1)), price: Math.max(0, int(g.price)), far: false, hurt: false, sum }] : [];
  return { rows, total: sum };
}

/** Item types the caravan sheet manages */
export const CARAVAN_TYPES = ["upgrade", "cargo", "passenger"];

/**
 * What to change on a caravan actor so it matches S (read with caravanToState(actor, { withIds: true })).
 * @returns {{name, system, update[], create[], delete[]}} — update: items with their complete system data
 */
export function planCaravanSync(actor, S) {
  const data = stateToCaravan(S);
  const current = new Map((actor.items || []).map((i) => [i._id, i]));
  const keep = new Set();
  const update = [];
  const create = [];
  for (const it of data.items) {
    const cur = it._id && current.get(it._id);
    if (!cur) {
      delete it._id;
      create.push(it);
      continue;
    }
    keep.add(cur._id);
    const sys = { ...clone(cur.system), ...clone(it.system) };
    const rename = it.type !== "upgrade" || it.system.engine?.custom ? cur.name !== it.name : false;
    if (JSON.stringify(sys) !== JSON.stringify(cur.system) || rename || cur.sort !== it.sort) {
      update.push({ _id: cur._id, ...(rename ? { name: it.name } : {}), sort: it.sort, system: sys });
    }
  }
  const del = (actor.items || []).filter((i) => CARAVAN_TYPES.includes(i.type) && !keep.has(i._id)).map((i) => i._id);
  return { name: data.name, system: data.system, update, create, delete: del };
}
