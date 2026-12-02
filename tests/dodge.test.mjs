// «Уникнення шкоди» bound to an enemy's attack (A1; author, 2026-11-20; module/rules/dodge.mjs): the attribute by damage type,
// the verdict's result (wiki «Стандартні дії»), the rows of a record and the answers that fit them.
// Run: node tests/dodge.test.mjs
import * as D from "../module/rules/dodge.mjs";

let failures = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log("FAIL " + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

// the wiki: ВП from physical damage, ІН from psychic, ВТР from radiation and poisons
eq(["phys", "laser", "fire", "cryo", "electric"].map(D.dodgeAttr), ["VP", "VP", "VP", "VP", "VP"], "physical and energy → ВП");
eq(D.dodgeAttr("psi"), "IN", "psychic → ІН");
eq([D.dodgeAttr("poison"), D.dodgeAttr("rad")], ["VTR", "VTR"], "poison, radiation → ВТР");

// 9− full, 10–14 half, 15+ none
eq([0, 1, 2, 3].map(D.dodgeOutcome), ["full", "half", "none", "none"], "the verdicts' results");

// the rows: one an actor, its hits merged
const rows = D.pendRows([
  { uuid: "Scene.s.Token.a", actor: "Actor.v", name: "Волті", hits: [0] },
  { uuid: "Actor.v", actor: "Actor.v", name: "Волті", hits: [1] },
  { uuid: "Scene.s.Token.b", actor: "Actor.b", name: "Бабай" },
]);
eq(Object.keys(rows), ["r0", "r1"], "one row an actor");
eq(rows.r0.hits, [0, 1], "the same actor's hits merged");
eq([rows.r0.status, rows.r1.status, rows.r1.hits], ["wait", "wait", [0]], "rows start waiting, one hit by default");

// the answers
const w = rows.r0;
let a = D.answerRow(w, { op: "rolled", verdict: 2 });
eq([a.row.status, a.deal], ["none", null], "15–18 closes the row by itself, nothing dealt");
a = D.answerRow(w, { op: "rolled", verdict: 3 });
eq(a.row.status, "none", "19+ closes too");
ok(/Посиленням/.test(D.rowText(a.row)), "19+ reminds of the aspect with a free invoke");
a = D.answerRow(w, { op: "rolled", verdict: 1 });
eq([a.row.status, a.row.verdict, a.deal], ["rolled", 1, null], "10–14 waits for the button");
const up = D.answerRow(a.row, { op: "rolled", verdict: 2, same: true });
eq(up.row.status, "none", "an aspect after the roll lifts it to 15+: closed, nothing dealt");
// Fable Ж1 (2026-12-02): a new roll never rerolls a row already rolled; only the same roll changed (an aspect) does
eq(D.answerRow(a.row, { op: "rolled", verdict: 2 }), null, "a new roll over a rolled row: refused");
eq(D.answerRow(a.row, { op: "rolled", verdict: 0, same: true }).row.verdict, 0, "the same roll, its verdict changed: taken");
eq(D.answerRow(w, { op: "rolled", verdict: 1, same: true }).row.status, "rolled", "same on a waiting row: an ordinary roll");
const ap = D.answerRow(a.row, { op: "apply" });
eq([ap.row.status, ap.deal], ["half", "half"], "the button on 10–14: half");
eq(D.answerRow(D.answerRow(w, { op: "rolled", verdict: 0 }).row, { op: "apply" }).deal, "full", "the button on 9−: full");
eq(D.answerRow(w, { op: "apply" }), null, "no button before a roll");
eq([D.answerRow(w, { op: "take" }).deal, D.answerRow(w, { op: "gm" }).row.by], ["full", "gm"], "«Прийняти» and «Без уникнення»: full");
eq(D.answerRow(w, { op: "cancel" }).deal, null, "«Скасувати»: nothing dealt");
eq(D.answerRow(ap.row, { op: "gm" }), null, "a closed row takes no answer (a second press, a late request)");
eq(D.answerRow(w, { op: "bogus" }), null, "an unknown answer does nothing");
eq(D.answerRow(w, { op: "rolled" }), null, "a roll without a verdict does nothing");

// the menu's states land only with the damage (author, 2026-11-20)
eq([D.statesLand("full"), D.statesLand("half"), D.statesLand(null)], [true, true, false], "states with the damage only");

// open rows, totals
const pend = { hits: [{ data: { total: 9 } }, { data: { total: 4 } }], rows: { r0: { ...w, hits: [0, 1] }, r1: { ...rows.r1, status: "none" } } };
eq(D.openRows(pend).map(([id]) => id), ["r0"], "open rows");
eq(D.rowTotal(pend, pend.rows.r0), 13, "a row's total over its hits");
{
  const two = { hits: [{ data: { total: 3 } }, { data: { total: 3 } }], rows: { r0: { hits: [0, 1] } } };
  eq(D.rowDeal(two, two.rows.r0, 1).n, 4, "10–14: each part halved and rounded up (2 + 2)");
  eq(D.rowDeal(two, two.rows.r0, 0).label, "Отримати повну шкоду: 6", "9−: the full damage");
  const h = { half: true, hits: [{ data: { total: 12 } }], rows: { r0: { hits: [0] } } };
  eq(D.rowDeal(h, h.rows.r0, 1).label, "Отримати: 0 (½ + ½)", "the menu's ½ with 10–14: nothing");
  eq(D.rowDeal(h, h.rows.r0, 0).label, "Отримати половину: 6", "the menu's ½ with 9−: half");
}
ok(D.rowText({ status: "wait" }).includes("чекає"), "waiting row's text");

// an aspect on the avoidance settles it (author, 2026-12-01): the damage lands at once unless 15+
const r0 = { type: "dodge", time: 5, verdict: 0 };
ok(D.aspectSettles(r0, { ...r0, verdict: 1, aspect: { v: 7 } }), "aspect lifts 9− to 10–14: settles, half lands");
ok(D.aspectSettles(r0, { ...r0, aspect: { v: 2 } }), "aspect that changed nothing: settles, full lands");
ok(!D.aspectSettles(r0, { ...r0, verdict: 2, aspect: { v: 9 } }), "aspect lifts to 15+: the row closes by itself, no apply");
ok(!D.aspectSettles({ ...r0, aspect: { v: 1 } }, { ...r0, aspect: { v: 1 } }), "no new aspect: nothing");
ok(!D.aspectSettles(r0, { ...r0, time: 6, aspect: { v: 3 } }), "another roll: nothing");
ok(!D.aspectSettles({ ...r0, type: "gen" }, { ...r0, type: "gen", aspect: { v: 3 } }), "not an avoidance: nothing");
// the card's «Уникнути» rolls at once, but not twice for the same row
ok(D.dodgeRollsNow(null, "m", "r0"), "nothing sent: roll");
ok(!D.dodgeRollsNow({ msg: "m", row: "r0" }, "m", "r0"), "this row's roll already sent: no new roll");
ok(D.dodgeRollsNow({ msg: "m", row: "r0" }, "m2", "r0"), "another card: roll");
// Fable Б2 (2026-12-02): the record outlives the panel, so the roll sent must still be the panel's result
const sent = { msg: "m", row: "r0", time: 7 };
ok(!D.dodgeRollsNow(sent, "m", "r0", { type: "dodge", time: 7 }), "the same roll still shown: no new roll");
ok(D.dodgeRollsNow(sent, "m", "r0", { type: "attack", time: 9 }), "another check rolled since: roll");
ok(D.dodgeRollsNow(sent, "m", "r0", { type: "dodge", time: 9 }), "another avoidance since: roll");
ok(D.dodgeRollsNow(sent, "m", "r0", null), "no result in the panel: roll");
ok(D.dodgeRollsNow(sent, "m", "r1", { type: "dodge", time: 7 }), "another row: roll");
ok(D.dodgeRollsNow(null, "m", "r0", { type: "dodge", time: 7 }), "nothing sent: roll");

// the row a roll answers (Fable Б3 / Ж1)
const W = { msg: "m2", row: "r0" };
eq(D.dodgeTarget({ fresh: true, time: 9, bound: { msg: "m", row: "r0", status: "wait" }, waiting: W }), { msg: "m", row: "r0" }, "a new roll: the bound row while it waits");
eq(D.dodgeTarget({ fresh: true, time: 9, bound: { msg: "m", row: "r0", status: "rolled" }, waiting: W }), W, "the bound row rolled already: the newest waiting one");
eq(D.dodgeTarget({ fresh: true, time: 9, bound: { msg: "m", row: "r0", status: "rolled" }, waiting: null }), null, "nothing waits: the roll answers nothing (no reroll)");
eq(D.dodgeTarget({ fresh: true, time: 9, bound: null, waiting: W }), W, "nothing bound: the newest waiting");
eq(D.dodgeTarget({ fresh: false, time: 7, sent, bound: { msg: "m2", row: "r0", status: "wait" }, waiting: W }), { msg: "m", row: "r0" }, "an aspect: the row the roll was sent to, not the newer attack");
eq(D.dodgeTarget({ fresh: false, time: 8, sent, bound: { msg: "m", row: "r0", status: "rolled" } }), null, "an aspect on a roll never sent: nowhere");

// ▶ and «Кінець сцени» (author, 2026-12-01): a rolled row lands at its result, a row never rolled is taken back
const mixed = { rows: { r0: { status: "wait" }, r1: { status: "rolled", verdict: 1 }, r2: { status: "rolled", verdict: 0 }, r3: { status: "half" } } };
eq(D.rolledRows(mixed).map(([id]) => id), ["r1", "r2"], "only the rolled open rows are settled");
eq(D.answerRow(mixed.rows.r1, { op: "apply" }).deal, "half", "a rolled 10–14 settles at half");
eq(D.answerRow(mixed.rows.r2, { op: "apply" }).deal, "full", "a rolled 9− settles in full");

// a roll that answers nothing (dispatcher, 2026-12-02, reviewer's вада 1): no aspect, no token, the line says why
const ATK = "Цей кидок не йде в атаку: її вже кинуто.", KO = "Цей кидок не рахується: наслідки вже кинуто.";
const dg = { type: "dodge", verdict: 1, time: 9 };
eq(D.deadRollNote({ last: dg, sent: { time: 7 }, boundStatus: "rolled" }), ATK, "an avoidance after «Інша перевірка», its row rolled: dead");
eq(D.deadRollNote({ last: dg, sent: { time: 7 }, boundStatus: "half" }), ATK, "its row settled: dead");
eq(D.deadRollNote({ last: dg, sent: { time: 9 }, boundStatus: "rolled" }), "", "the roll sent to the row: counts (aspect allowed)");
eq(D.deadRollNote({ last: dg, sent: { time: 7 }, boundStatus: "wait" }), "", "the row still waits: counts");
eq(D.deadRollNote({ last: dg, sent: null, boundStatus: null }), "", "an avoidance with no attack bound: an ordinary check");
eq(D.deadRollNote({ last: { type: "attack", verdict: 1, time: 9 }, sent: { time: 7 }, boundStatus: "rolled" }), "", "another kind: counts");
eq(D.deadRollNote({ last: { type: "consq", verdict: 1, time: 9 }, koTime: 5 }), KO, "a second consequence roll, the first kept: dead");
eq(D.deadRollNote({ last: { type: "consq", verdict: 1, time: 5 }, koTime: 5 }), "", "the kept consequence roll itself: counts");
eq(D.deadRollNote({ last: { type: "consq", verdict: 1, time: 9 }, koTime: null }), "", "nothing kept: counts");
eq(D.deadRollNote({ last: null, koTime: 5 }), "", "no roll: nothing");

console.log(`dodge: ${checks - failures}/${checks} passed`);
if (failures) process.exit(1);
