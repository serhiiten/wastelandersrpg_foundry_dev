// «Чекаю на тебе» outside the chat (author, 2026-12-02; module/rules/waiting.mjs): the attacks that wait for this user,
// their order, what counts as a change, when the sound may play, the dock's words and the strip's data.
// Run: node tests/waiting.test.mjs
import { dodgeWaits, mergeWaits, waitDiff, waitSig, dockLine, dodgeBar, consqWaits, consqBar, waitCount, pickWait, dodgeMoreText, dodgesBesides } from "../module/rules/waiting.mjs";

let failures = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log("FAIL " + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

const hit = (total) => ({ data: { total, type: "phys" }, head: "Ніж" });
const card = (id, at, rows, extra = {}) => ({ id, at, pend: { v: 1, hits: [hit(6)], attr: "VP", srcName: "Рейдер", rows, ...extra } });
const row = (actor, status = "wait", extra = {}) => ({ uuid: `Scene.s.Token.${actor}`, actor: `Actor.${actor}`, name: actor, hits: [0], status, ...extra });
const mine = (u) => u === "Actor.volti" || u === "Actor.shram";

// the rows of this user's characters only; closed rows never; the newest card first as given
const cards = [
  card("m2", 200, { r0: row("volti"), r1: row("bandit") }),
  card("m1", 100, { r0: row("shram", "rolled", { verdict: 1 }), r1: row("volti", "full") }),
];
const w = dodgeWaits(cards, mine);
eq(w.map((x) => x.key), ["m2|r0", "m1|r0"], "own open rows only");
eq(w.map((x) => [x.status, x.total, x.attr, x.src]), [["wait", 6, "VP", "Рейдер"], ["rolled", 6, "VP", "Рейдер"]], "the row's state");
eq(dodgeWaits(cards, () => true).length, 3, "the GM owns every row (Fable 6)");
eq(dodgeWaits([], mine), [], "no cards");
eq(dodgeWaits([card("m3", 1, { r0: row("volti", "cancel") })], mine), [], "a cancelled row waits for nobody");
eq(dodgeWaits([card("m4", 1, { r0: row("volti") }, { hits: [hit(4), hit(3)], rows: { r0: row("volti", "wait", { hits: [0, 1] }) } })], mine)[0].total, 7, "a two-part blast: both parts");

// merged: newest first, a key once
const m = mergeWaits([[{ kind: "dodge", key: "a", at: 1 }, { kind: "dodge", key: "b", at: 3 }], [{ kind: "hp0", key: "a", at: 2 }, { kind: "dodge", key: "a", at: 9 }]]);
eq(m.map((x) => `${x.kind}:${x.key}`), ["dodge:b", "hp0:a", "dodge:a"], "merge: newest first, no key twice");
eq(mergeWaits([[{ kind: "k", key: "x", at: 5 }, { kind: "k", key: "y", at: 5 }]]).map((x) => x.key), ["x", "y"], "equal times keep their order");

// the baseline after loading: silent
const it = (key, status = "wait", kind = "dodge", verdict = null) => ({ kind, key, status, verdict, at: 1 });
let d = waitDiff(null, [it("a")]);
eq([d.changed, d.added.length, d.rose], [true, 0, []], "baseline (F5, joining mid-wait): no sound");
// 0 → 1: rose; 1 → 2: added, no rise
d = waitDiff([], [it("a")]);
eq([d.changed, d.added.map((x) => x.key), d.rose], [true, ["a"], ["dodge"]], "0 → 1 rises");
d = waitDiff([waitSig(it("a"))], [it("a"), it("b")]);
eq([d.added.map((x) => x.key), d.rose], [["b"], []], "1 → 2: added, no rise");
// a status change is a change (Fable 1), not an addition
d = waitDiff([waitSig(it("a"))], [it("a", "rolled", "dodge", 1)]);
eq([d.changed, d.added.length, d.rose], [true, 0, []], "wait → rolled: changed");
d = waitDiff([waitSig(it("a"))], [it("a")]);
eq(d.changed, false, "nothing new: unchanged");
// one replaced by another at once (1 → 1): added, no rise of that kind
d = waitDiff([waitSig(it("a"))], [it("b")]);
eq([d.changed, d.added.map((x) => x.key), d.rose], [true, ["b"], []], "1 → 1 replaced: no rise");
// a kind at a time (Fable 5): the avoidance closes and 0 HP comes at once — the new kind rises
d = waitDiff([waitSig(it("a"))], [it("c", "wait", "hp0")]);
eq(d.rose, ["hp0"], "rise counted per kind");
// everything answered
d = waitDiff([waitSig(it("a"))], []);
eq([d.changed, d.added.length, d.rose], [true, 0, []], "all answered: changed, silent");

// the dock's words (mockup В)
eq([dockLine([]), dockLine([it("a")]), dockLine([it("a"), it("b")]), dockLine([it("a"), it("c", "wait", "hp0")])],
  ["", "Атака по тобі · чекає уникнення", "Атаки по тобі · чекають 2", "Чекають на тебе: 2"], "dock line");
// after the roll: the card's apply button by its name (10–14 on 6 → half 3; 9− → full 6)
eq([w[1].deal, w[0].deal], ["Отримати половину: 3", ""], "deal: the rolled row's apply button, none before the roll");
eq(dockLine([w[1]]), "Атака по тобі · Отримати половину: 3", "dock line after the roll");
eq(dockLine([w[1], w[0]]), "Атаки по тобі · чекають 2", "two attacks, one rolled: the count");

// the strip's data (mockup Б): «Повністю» only before the roll (Fable 8)
eq(dodgeBar(w[0], 1), { head: "Атака по тобі · уникнення ВП", who: "Рейдер", dmg: 6, half: false, act: "dodge", full: true, attr: "ВП", more: 1 }, "strip, waiting");
eq([dodgeBar(w[1]).act, dodgeBar(w[1]).full], ["apply", false], "strip, rolled: apply, no «Повністю»");
eq(dodgeBar({ ...w[0], attr: "IN", src: "" }).head, "Атака по тобі · уникнення ІН", "strip: the attribute");
eq(dodgeBar({ ...w[0], src: "" }).who, "Ворог", "strip: a nameless attacker");

/* ---------- the check owed for a fall to 0 HP (plan 2026-12-02-zero-hp-consequences) ---------- */
{
  const ch = (id, ko, name = id) => ({ uuid: `Actor.${id}`, id, name, ko });
  const cs = consqWaits([
    ch("volti", { need: { n: 1, at: 300, scene: 2 } }),
    ch("shram", { need: { n: 2, at: 100, scene: 2 }, roll: { v: 1, at: 150 } }),
    ch("bandit", { need: { n: 1, at: 50, scene: 2 } }),
    ch("babai", { wake: true }),
    ch("dead", null),
  ], mine);
  eq(cs.map((x) => [x.key, x.status, x.verdict, x.n]), [["volti|300", "wait", null, 1], ["shram|100", "rolled", 1, 2]], "consqWaits: own characters that owe, the roll's state");
  eq(consqWaits([ch("bandit", { need: { n: 1, at: 50 } })], () => true).length, 1, "consqWaits: the GM owns all");
  // the roll is a change of the same key; a second fall is a new key
  const a = consqWaits([ch("volti", { need: { n: 1, at: 300 } })], mine)[0];
  const b = consqWaits([ch("volti", { need: { n: 1, at: 300 }, roll: { v: 0, at: 310 } })], mine)[0];
  let dd = waitDiff([waitSig(a)], [b]);
  eq([dd.changed, dd.added.length, dd.rose], [true, 0, []], "consq: rolled is a change, no sound");
  // the avoidance closes and the character falls in one step: the dodge goes, consq rises (Fable: by kind)
  dd = waitDiff([waitSig({ kind: "dodge", key: "m|r0", status: "wait" })], [a]);
  eq(dd.rose, ["consq"], "consq rises while the dodge goes in the same step");
  // the dock's words
  eq(dockLine([a]), "Нуль ОЗ · чекає перевірка наслідків", "dock: one check");
  eq(dockLine([{ ...a, n: 2 }]), "Нуль ОЗ · чекають 2 перевірки наслідків", "dock: two checks of one character");
  eq(dockLine([{ ...a, n: 5 }]), "Нуль ОЗ · чекають 5 перевірок наслідків", "dock: five");
  eq(dockLine([b]), "Нуль ОЗ · запиши наслідок", "dock: rolled, not written");
  eq(dockLine([w[0], { ...a, n: 2 }]), "Чекають на тебе: 3", "dock: mixed, the checks counted");
  eq(waitCount([w[0], { ...a, n: 2 }]), 3, "waitCount: a consequence item counts its checks");
  // the strip
  eq([consqBar(a).head, consqBar(a).text, consqBar(a).buttons.map((x) => x.act)], ["Нуль ОЗ · ти вибуваєш зі сцени", "Отримання наслідків: перевірка ВТР", ["roll"]], "strip: before the roll");
  eq([consqBar(b).text, consqBar(b).buttons.map((x) => x.act)], ["Кинуто: Невдача. Запиши наслідок.", ["write"]], "strip: after the roll, no second roll");
}

{
  // the strip's item (the reviewer: no test for it): the newest one whose check isn't the panel's
  const dd = { kind: "dodge", key: "m|r0", at: 300 }, cq = { kind: "consq", key: "v|1", at: 200 }, d2 = { kind: "dodge", key: "m|r1", at: 100 };
  const L = [dd, cq, d2];
  eq([pickWait(L, "consq").it.key, pickWait(L, "consq").more], ["m|r0", 1], "pickWait: an attack over «Отримання наслідків», one more attack");
  eq([pickWait(L, "dodge").it.key, pickWait(L, "dodge").more], ["v|1", 0], "pickWait: the check owed over «Уникнення шкоди»");
  eq(pickWait(L, "attack").it.key, "m|r0", "pickWait: over another check the newest");
  eq(pickWait([cq], "consq"), { it: null, more: 0 }, "pickWait: the panel already on it — no strip");
  eq(dockLine([{ kind: "consq", key: "x", n: 21, status: "wait" }]), "Нуль ОЗ · чекає 21 перевірка наслідків", "dock: 21 — the verb agrees");
}

// check-nits вада 2 (option А): the avoidance's own strip counts the other attacks waiting; the words as the strip over
// another check said them (pending-attack.mjs)
{
  ok(dodgeMoreText(0) === "", "none besides: no line");
  ok(dodgeMoreText(1) === "Ще 1 атака чекає на уникнення.", "1 → атака чекає");
  ok(dodgeMoreText(3) === "Ще 3 атаки чекають на уникнення.", "3 → атаки чекають");
  ok(dodgeMoreText(5) === "Ще 5 атак чекають на уникнення.", "5 → атак чекають");
  ok(dodgeMoreText(11) === "Ще 11 атак чекають на уникнення." && dodgeMoreText(21) === "Ще 21 атака чекає на уникнення.", "11 / 21");
  const L2 = [
    { kind: "dodge", msg: "X", row: "r0", status: "rolled" },
    { kind: "dodge", msg: "Y", row: "r0", status: "wait" },
    { kind: "consq", msg: null, row: null },
  ];
  ok(dodgesBesides(L2, "X", "r0") === 1, "X rolled and bound, Y waiting: 1 more (the bug: the panel showed none)");
  ok(dodgesBesides(L2, "Y", "r0") === 1 && dodgesBesides(L2, "Z", "r0") === 2, "the check owed is not counted");
  ok(dodgesBesides([{ kind: "dodge", msg: "X", row: "r1" }], "X", "r0") === 1, "another row of the same card counts");
  ok(dodgesBesides(null, "X", "r0") === 0, "nothing waiting");
}

console.log(failures ? `${failures} of ${checks} checks FAILED` : `${checks}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
