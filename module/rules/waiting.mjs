/**
 * «Чекаю на тебе» outside the chat (author, 2026-12-02; plan docs/plans/2026-12-02-player-reactions-wave2-plan.md, Fable's
 * verdict): what the game waits for this user to answer, derived from what already lies in the world (no data of its own,
 * no socket), so it survives F5 and is the same in every window. A pure module, no Foundry globals (tests/waiting.test.mjs).
 *
 * An item: {kind, key, actor, name, at, ...the kind's own fields}. `kind` names its provider (applications/waiting.mjs):
 * «dodge» — an enemy's attack waits for the avoidance (pending-attack.mjs); the next kind (a consequence at 0 HP) is one more
 * provider. `key` is unique within a kind; `at` orders the items, the newest first.
 */
import { openRows, rowTotal, rowDeal, ATTR_SHORT } from "./dodge.mjs";

/**
 * The attacks waiting on the cards (open rows: wait or rolled) whose actor this user answers for.
 * @param {{id:string, at:number, pend:object}[]} cards the cards with open rows
 * @param {(actorUuid:string) => boolean} owns
 */
export function dodgeWaits(cards, owns) {
  const out = [];
  for (const c of cards ?? []) {
    for (const [row, r] of openRows(c?.pend)) {
      if (!r?.actor || !owns(r.actor)) continue;
      out.push({
        kind: "dodge", key: `${c.id}|${row}`, actor: r.actor, name: String(r.name ?? ""), at: Number(c.at) || 0,
        msg: c.id, row, attr: c.pend.attr ?? "VP", status: r.status, verdict: r.verdict ?? null,
        src: String(c.pend.srcName ?? ""), total: rowTotal(c.pend, r), half: !!c.pend.half,
        // after the roll the card's own button, «Отримати половину: N» / «Отримати повну шкоду: N» (rowDeal)
        deal: r.status === "rolled" ? rowDeal(c.pend, r).label : "",
      });
    }
  }
  return out;
}

/** The providers' lists as one: no key twice (the first kept), the newest first; equal times keep their order */
export function mergeWaits(lists) {
  const seen = new Set(), all = [];
  for (const list of lists ?? []) for (const it of list ?? []) {
    const id = `${it.kind}:${it.key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    all.push(it);
  }
  return all.map((it, i) => [it, i]).sort((a, b) => (b[0].at - a[0].at) || (a[1] - b[1])).map(([it]) => it);
}

/** An item's identity and state: a change of status or verdict is a change (Fable: wait → rolled must redraw the strip) */
export const waitSig = (it) => `${it.kind}:${it.key}:${it.status ?? ""}:${it.verdict ?? ""}`;

/**
 * What changed since the last look.
 * - `prev` null: the first look after the game loaded (the baseline) — nothing is «added» and nothing «rose», so F5 or
 *   joining in the middle of a wait plays no sound;
 * - `added`: items whose key is new;
 * - `rose`: the kinds whose count went up from 0 (Fable: counted a kind at a time — damage may close an avoidance and bring
 *   0 HP at once, and a shared count 1 → 1 would leave the new kind silent).
 * @param {string[]|null} prev the last look's signatures @param {object[]} items
 * @returns {{changed:boolean, added:object[], rose:string[], sigs:string[]}}
 */
export function waitDiff(prev, items) {
  const sigs = (items ?? []).map(waitSig);
  if (!prev) return { changed: true, added: [], rose: [], sigs };
  const was = new Set(prev), wasKeys = new Set(prev.map((s) => s.split(":").slice(0, 2).join(":")));
  const changed = sigs.length !== prev.length || sigs.some((s) => !was.has(s));
  const added = (items ?? []).filter((it) => !wasKeys.has(`${it.kind}:${it.key}`));
  const count = (list) => list.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map());
  const before = count(prev.map((s) => s.split(":")[0])), after = count((items ?? []).map((it) => it.kind));
  const rose = [...after.keys()].filter((k) => !before.get(k));
  return { changed, added, rose, sigs };
}

/**
 * The checks of «Отримання наслідків» owed for a fall to 0 HP (author, 2026-12-02; plan 2026-12-02-zero-hp-consequences):
 * one item a character, `n` the checks owed (a second fall before the roll owes a second one, wiki «Друге дихання»).
 * @param {{uuid:string, id:string, name:string, ko:object}[]} actors the characters with a player owner
 * @param {(actorUuid:string) => boolean} owns
 */
export function consqWaits(actors, owns) {
  const out = [];
  for (const a of actors ?? []) {
    const need = a?.ko?.need, n = parseInt(need?.n, 10) || 0;
    if (n <= 0 || !a.uuid || !owns(a.uuid)) continue;
    const roll = a.ko.roll && typeof a.ko.roll === "object" ? a.ko.roll : null;
    out.push({
      kind: "consq", key: `${a.id}|${parseInt(need.at, 10) || 0}`, actor: a.uuid, name: String(a.name ?? ""),
      at: parseInt(need.at, 10) || 0, n, status: roll ? "rolled" : "wait", verdict: roll ? (parseInt(roll.v, 10) || 0) : null,
    });
  }
  return out;
}

/** How many answers the items ask: a consequence item may owe several checks */
export const waitCount = (items) => (items ?? []).reduce((s, it) => s + (it.kind === "consq" ? Math.max(1, it.n || 1) : 1), 0);

const few = (n, one, two, many) => (n % 10 === 1 && n % 100 !== 11 ? one : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? two : many);

/** The words under the dock's «Зробити перевірку» (author, 2026-12-02, mockup В): «Увага» and what waits */
export function dockLine(items) {
  const n = waitCount(items);
  if (!n) return "";
  // one attack rolled: the card's apply button by its name (dispatcher, 2026-12-02: «чекає уникнення» was untrue then)
  if (items.length === 1 && items[0].kind === "dodge" && items[0].deal) return `Атака по тобі · ${items[0].deal}`;
  if (items.every((it) => it.kind === "dodge")) return n === 1 ? "Атака по тобі · чекає уникнення" : `Атаки по тобі · чекають ${n}`;
  if (items.every((it) => it.kind === "consq")) {
    // rolled, not written: the strip's «Запиши наслідок» (the check is no longer what waits)
    if (n === 1 && items[0].status === "rolled") return "Нуль ОЗ · запиши наслідок";
    if (n === 1) return "Нуль ОЗ · чекає перевірка наслідків";
    return `Нуль ОЗ · ${few(n, "чекає", "чекають", "чекають")} ${n} ${few(n, "перевірка", "перевірки", "перевірок")} наслідків`;
  }
  return `Чекають на тебе: ${n}`;
}

/**
 * The item the strip over the panel answers (the reviewer of task 2 / Fable 6): the newest one whose own check isn't the
 * check the panel is on (an avoidance over «Отримання наслідків», the check owed over «Уникнення шкоди»), and how many more
 * of its kind wait. `checkOf(item)` — its provider's check (applications/waiting.mjs). @returns {{it:object|null, more:number}}
 */
export function pickWait(list, panelType, checkOf = (x) => x.kind) {
  const rest = (list ?? []).filter((x) => checkOf(x) !== panelType);
  const it = rest[0] ?? null;
  return { it, more: it ? rest.filter((x) => x.kind === it.kind).length - 1 : 0 };
}

/** «Ще N атак чекають на уникнення.» under a strip (the strip over another check; the avoidance's own strip, check-nits вада 2) */
export function dodgeMoreText(n) {
  return n > 0 ? `Ще ${n} ${few(n, "атака чекає", "атаки чекають", "атак чекають")} на уникнення.` : "";
}

/**
 * The other attacks waiting for this character's avoidance besides the one its panel is bound to (author, 2026-12-02,
 * check-nits вада 2, option А): the bound one rolled and not applied hid them — the dock said «чекають 2», the panel one.
 */
export function dodgesBesides(list, msg, row) {
  return (list ?? []).filter((x) => x.kind === "dodge" && !(x.msg === msg && x.row === row)).length;
}

/** The verdicts' names (logic.mjs VERDICTS) */
const VERDICT_NAME = ["Невдача", "Частковий успіх", "Успіх", "Критичний успіх"];

/** The strip over «Зробити перевірку» for a check of «Отримання наслідків» owed (author's texts, 2026-12-02) */
export function consqBar(it) {
  const rolled = it.status === "rolled";
  return {
    head: "Нуль ОЗ · ти вибуваєш зі сцени",
    text: rolled ? `Кинуто: ${VERDICT_NAME[it.verdict] ?? "результат"}. Запиши наслідок.` : "Отримання наслідків: перевірка ВТР",
    buttons: rolled
      ? [{ act: "write", label: "Записати наслідок", main: true, icon: "fa-pen", tip: "Відкрити «Отримання наслідків»: назва наслідку й слот" }]
      : [{ act: "roll", label: "Кинути ВТР", main: true, icon: "fa-dice", tip: "Кинути «Отримання наслідків» одразу: результат — у цій панелі" }],
    moreText: "", // one item a character (its `n` counts the checks), and the panel is one character's
  };
}

/** The strip over «Зробити перевірку» for an avoidance waiting while another check is open (author, 2026-12-02, mockup Б) */
export function dodgeBar(it, more = 0) {
  const a = ATTR_SHORT[it.attr] ?? "ВП";
  const rolled = it.status === "rolled";
  return {
    head: `Атака по тобі · уникнення ${a}`,
    who: it.src || "Ворог",
    dmg: it.total,
    half: it.half,
    act: rolled ? "apply" : "dodge",
    full: !rolled, // «Повністю» only before the roll (Fable 8)
    attr: a,
    more,
  };
}
