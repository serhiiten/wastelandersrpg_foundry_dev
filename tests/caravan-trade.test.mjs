// Money and karma that move by themselves (author, 2026-11-21; A3, A13, A14 of Fable's analysis):
//   A3  a cargo row is bought in the window «Купити вантаж» (budget − price × quantity, or «Просто додати»; author 2026-12-15:
//       no row «not bought» any more), things from the gear catalogue beside it (outside the limit, half price); sold with
//       «Продати за N(к)» (×1,5 / ×2, damaged ×1,25 / ×1,5); «Продати все» sells every bought cargo row, no passengers;
//       a passenger's fare goes to the budget the same way; nothing is sold at ОЗ 0 (the cargo is destroyed)
//   A13 «Купити за N(к)» in the character's catalogue takes the price off the caps; an improvement past the two starting
//       ones costs 25(к)
//   A14 every change of the karma writes a card (+N green, −N red, the karmic aspect when it changes); Удача партії from
//       the УДЧ of the characters (wiki «Кістка Долі та Удача партії»)
// Run: node tests/caravan-trade.test.mjs
import { createCaravanLogic } from "../module/rules/caravan-logic.mjs";
import { createCaravanController, impCost, IMP_PRICE } from "../module/rules/caravan-controller.mjs";
import { caravanToState, rowCost, salePlan, stateToCaravan } from "../module/rules/caravan-adapter.mjs";
import { buildCaravanView } from "../module/sheets/caravan-view.mjs";
import { karmaCardHtml, saleCardHtml } from "../module/applications/caravan-trade.mjs";
import { partyLuckLine, partyLuckOf } from "../module/applications/party-luck.mjs";
import * as R from "../module/rules/core.mjs";
import { createLogic } from "../module/rules/logic.mjs";
import { createController } from "../module/rules/controller.mjs";

let failures = 0, checks = 0;
const eq = (got, want, msg) => { checks++; if (JSON.stringify(got) !== JSON.stringify(want)) { failures++; console.log(`FAIL ${msg}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`); } };
const ok = (v, msg) => eq(!!v, true, msg);

const caravan = (budget = 12) => {
  const L = createCaravanLogic({ S: null });
  const S = L.blankState();
  S.budget = budget;
  L.setS(S);
  const toasts = [];
  const C = createCaravanController(L, { toast: (m) => toasts.push(m) });
  return { L, C, S: () => L.getS(), toasts };
};

/* ---------- «Купити» (author, 2026-12-15): the window's «Купити за N(к)» and «Просто додати»; no row «not bought» ---------- */
{
  const { L, C, S, toasts } = caravan(12);
  eq(C.act("addCargo", { name: " Набої ", qty: "2", price: "5", note: "до Прімма", pay: "1" }), true, "bought for 10(к)");
  eq(S().cargo[0], { name: "Набої", kind: "cargo", price: "5", qty: "2", note: "до Прімма" }, "the row as typed, bought (no unpaid)");
  eq(S().budget, 2, "budget 12 − 5 × 2 = 2");
  ok(toasts.includes("Списано 10(к) з бюджету"), "the toast names the price");
  let v = buildCaravanView(S(), L);
  eq([v.cargo[0].sell, v.sellAll], [15, 15], "«Продати за 15(к)» (10 × 1,5) at once");
  ok(!("buy" in v.cargo[0]), "no «Купити за» on a card");
  // the budget falls short: refused, nothing added; «Просто додати»: added, the budget stays
  eq(C.act("addCargo", { name: "Сталь", price: "8", pay: "1" }), false, "8(к) with 2(к) in the budget: refused");
  eq([S().cargo.length, S().budget], [1, 2], "refused: nothing changed");
  eq(C.act("addCargo", { name: "Сталь", price: "8", qty: "", pay: "0" }), true, "«Просто додати»");
  eq([S().cargo[1].qty, S().budget], ["1", 2], "an empty quantity is 1, the budget stays");
  eq(C.act("addCargo", { price: "abc", qty: "-3" }), true, "typed rubbish: whole numbers ≥ 0");
  eq([S().cargo[2].price, S().cargo[2].qty], ["0", "0"], "«abc» → 0, «-3» → 0");
  eq(C.act("addCargo"), true, "with no data an empty row (the HTML sheet's «+ Рядок» without unpaid)");
  eq(S().cargo[3], { name: "", kind: "cargo", price: "", qty: "1", note: "" }, "the empty row");
  // an old row «not bought» (A3 of 2026-11-21) is read as bought: «Продати за», sold by «Продати все»
  S().cargo = [{ name: "Старе", kind: "cargo", price: "4", qty: "1", note: "", unpaid: true }];
  const actor = stateToCaravan(S());
  actor.items.forEach((it, k) => { it._id = `id${k}`; });
  const back = caravanToState(actor);
  eq(back.cargo[0].unpaid, undefined, "unpaid dropped when the actor is read");
  v = buildCaravanView(back, L);
  eq([v.cargo[0].sell, v.sellAll], [6, 6], "an old unpaid row sells as bought");
}

/* ---------- «Річ із довідника» (author, 2026-12-15): outside the cargo's limit, half price, not in «Продати все» ---------- */
{
  const { L, C, S, toasts } = caravan(30);
  const cat = R.catalogAll(false);
  const egg = cat.find((e) => e.n === "Яйце Пазура Смерті");
  const boost = cat.find((e) => e.n === "Бустер");
  ok(egg && boost && egg.price === 25 && boost.price === 2, "the catalogue's prices (25(к), 2(к))");
  S().cargo = [{ name: "Вода", kind: "cargo", price: "4", qty: "2", note: "" }];
  const cargoBefore = L.derived().cargoVal;
  eq(C.act("gd-add", { id: egg.id, pay: "1" }), true, "«Купити за 25(к)»");
  eq([S().budget, S().goods], [5, [{ name: "Яйце Пазура Смерті", price: "25", qty: "1" }]], "30 − 25; the thing in S.goods");
  eq(C.act("gd-add", { id: egg.id, pay: "1" }), false, "the second egg: 25(к) with 5(к), refused");
  eq(S().goods[0].qty, "1", "refused: nothing changed");
  eq(C.act("gd-add", { id: boost.id }), true, "«Додати» for free");
  eq(C.act("gd-add", { id: boost.id }), true, "the same thing again…");
  eq([S().goods[1].qty, S().budget], ["2", 5], "…adds to its quantity; the budget stays");
  ok(toasts.includes("«Бустер» у вантажі"), "the free add says so");
  C.setField("goods.1.qty", "3");
  eq(S().goods[1].qty, "3", "the quantity typed");
  C.setField("goods.1.qty", "0");
  eq(S().goods[1].qty, "1", "a quantity below 1 is 1");
  C.setField("goods.1.qty", "3");
  eq(L.derived().cargoVal, cargoBefore, "the cargo's limit («Вантаж N / M») does not count the things");
  eq(C.act("gd-add", { id: "nope" }), false, "an id not in the catalogue");
  let v = buildCaravanView(S(), L);
  eq(v.goods.map((g) => [g.name, g.sale, g.sell, g.full, g.many]), [["Яйце Пазура Смерті", 12, 12, 25, false], ["Бустер", 3, 3, 6, true]], "half price rounded down: 25 → 12, 2 × 3 → 3");
  eq(v.sellAll, 12, "«Продати все»: only the cargo (4 × 2 × 1,5), not the things");
  eq(v.cargoSummary.sale, 12, "«Сума продажу»: only the cargo");
  // a sale: the half price to the budget, the thing gone, the card tagged «з довідника»
  const key = v.goods[0].key;
  const plan = C.act("cg-sell", { goods: "1", i: "0", key });
  eq([plan.total, plan.before, plan.after, plan.rows[0].cat], [12, 5, 17, true], "the egg sold for 12(к)");
  eq(S().goods.map((g) => g.name), ["Бустер"], "the egg gone");
  eq(C.act("cg-sell", { goods: "1", i: "0", key }), false, "the same button again: the row under it is another thing, nothing sold");
  ok(saleCardHtml("К", plan).includes('Яйце Пазура Смерті <span class="pust-trade-tag cat">з довідника</span>'), "the card's tag");
  const all = C.act("cg-sell", { all: "1" });
  eq([all.total, S().goods.length, S().cargo.length], [12, 1, 0], "«Продати все» sold the cargo, the thing stayed");
  // a thing worth 0 (1(к) at half → 0) has no «Продати»; ✕ removes it
  S().goods = [{ name: "Цілющий порошок", price: "1", qty: "1" }];
  v = buildCaravanView(S(), L);
  eq([v.goods[0].sale, v.goods[0].sell], [0, 0], "1(к) at half: 0, no button");
  eq(C.act("cg-sell", { goods: "1", i: "0" }), false, "a thing worth 0 is not sold");
  eq(C.act("gd-del", { i: "0" }), true, "✕");
  eq(S().goods, [], "removed");
  // ОЗ 0: nothing is sold, no buttons
  S().goods = [{ name: "Яйце Пазура Смерті", price: "25", qty: "1" }];
  S().hpCurrent = 0;
  eq(buildCaravanView(S(), L).goods[0].sell, 0, "ОЗ 0: no «Продати»");
  eq(C.act("cg-sell", { goods: "1", i: "0" }), false, "ОЗ 0: no sale");
  // the things survive the actor and back (system.engine.extra)
  S().hpCurrent = 5;
  const actor = stateToCaravan(S());
  eq(caravanToState(actor).goods, [{ name: "Яйце Пазура Смерті", price: "25", qty: "1" }], "kept through the actor");
  // the catalogue in the sheet: «Купити за N(к)» from the caravan's budget
  S().budget = 3;
  const cv = buildCaravanView(S(), L, { cat: true, catQ: "бустер" });
  const row = cv.catalog.groups.flatMap((g) => g.items).find((e) => e.n === "Бустер");
  eq([row.buy, row.buyShort], [2, false], "Бустер 2(к) with 3(к): «Купити за 2(к)»");
  const egg2 = buildCaravanView(S(), L, { cat: true, catQ: "яйце" }).catalog.groups.flatMap((g) => g.items).find((e) => e.n === "Яйце Пазура Смерті");
  eq([egg2.buyShort, egg2.buyTip], [true, "У бюджеті бракує 22(к): треба 25(к), є 3(к)"], "25(к) with 3(к): off, says what it lacks");
}

/* ---------- the window «Купити вантаж» (cargo-buy.mjs) ---------- */
{
  const { cargoBuyState, cargoBuyHtml } = await import("../module/applications/cargo-buy.mjs");
  const a = cargoBuyState({ price: "5", qty: "3", have: 40 });
  eq([a.cost, a.short, a.label], [15, false, "Купити за 15(к)"], "5 × 3 with 40(к)");
  ok(a.receipt.includes("5(к) × 3") && a.receipt.includes("40 → <b class=\"pust-spend-left\">25(к)</b>"), "the receipt: 5(к) × 3, 40 → 25(к)");
  const b = cargoBuyState({ price: "5", qty: "3", have: 10 });
  eq([b.short, b.lack, b.tip], [true, 5, "У бюджеті бракує 5(к)"], "15(к) with 10(к): short by 5");
  ok(b.receipt.includes("10(к): бракує 5(к)"), "the receipt says what it lacks");
  eq(cargoBuyState({ price: "", qty: "", have: 3 }).label, "Купити за 0(к)", "nothing typed: 0(к)");
  const html = cargoBuyHtml(7);
  ok(["Назва", "Кількість", "Ціна", "Примітка", "Тип, «Далека» і «Пошк.» поставите на картці."].every((t) => html.includes(t)), "the window's fields and hint");
}

/* ---------- A3: sell ---------- */
{
  const { L, C, S, toasts } = caravan(0);
  const st = S();
  st.cargo = [
    { name: "Вода", kind: "cargo", price: "8", qty: "1", note: "", far: true },          // 16
    { name: "Набої", kind: "cargo", price: "5", qty: "2", note: "", hurt: true },        // 13 (12,5 ↑)
    { name: "Док", kind: "pass", price: "6", qty: "1", note: "" },                       // fare 6
    { name: "Нове", kind: "cargo", price: "4", qty: "1", note: "", unpaid: true },       // not bought
    { name: "", kind: "cargo", price: "", qty: "1", note: "" },                          // worth 0
  ];
  eq(salePlan(st, { all: true }).rows.map((r) => [r.name, r.sum]), [["Вода", 16], ["Набої", 13]], "«Продати все»: the bought cargo rows only");
  const v = buildCaravanView(st, L);
  // the view no longer looks at `unpaid` (author, 2026-12-15; Foundry drops the key when it reads the actor, salePlan — shared with
  // the HTML sheet — still skips such a row)
  eq(v.cargo.map((r) => r.sell), [16, 13, 6, 6, 0], "row buttons: sale price, fare, none for a row worth 0");
  const fare = C.act("cg-sell", { i: "2" });
  eq([fare.total, fare.before, fare.after, fare.rows[0].pass], [6, 0, 6, true], "the fare to the budget");
  eq(S().cargo.map((r) => r.name), ["Вода", "Набої", "Нове", ""], "the passenger's row is gone");
  const all = C.act("cg-sell", { all: "1" });
  eq([all.total, all.before, all.after], [29, 6, 35], "«Продати все»: 16 + 13 to the budget");
  eq(S().cargo.map((r) => r.name), ["Нове", ""], "sold rows gone, the rest stay");
  eq(C.act("cg-sell", { all: "1" }), false, "nothing more to sell");
  ok(toasts.includes("Продавати нічого"), "…says so");
  // the card
  const html = saleCardHtml("Караван <Тест>", all);
  ok(html.includes("Караван &lt;Тест&gt;</b>: продаж вантажу"), "card head, the name escaped");
  ok(html.includes("+29(к)") && html.includes("Бюджет: 6 → <b>35(к)</b>"), "card total and budget");
  ok(html.includes("Вода <span class=\"pust-trade-tag far\">далека</span>") && html.includes("Набої ×2 <span class=\"pust-trade-tag hurt\">пошк.</span>"), "card rows with their ticks");
  ok(saleCardHtml("К", fare).includes(": плата за проїзд") && saleCardHtml("К", fare).includes("Пасажир: Док"), "the fare's card");
}
{
  // a double click on «Продати» (or the GM and a player at once): the second press is for a row already gone, and the row
  // that moved up into its place is not sold (the reviewer's finding, 2026-11-21)
  const { L, C, S } = caravan(0);
  S().cargo = [
    { name: "Вода", kind: "cargo", price: "4", qty: "1", note: "" },
    { name: "Сталь", kind: "cargo", price: "10", qty: "1", note: "" },
    { name: "Док", kind: "pass", price: "6", qty: "1", note: "" },
  ];
  const key = buildCaravanView(S(), L).cargo[0].key;
  ok(C.act("cg-sell", { i: "0", key }), "the first press sells «Вода»");
  eq(C.act("cg-sell", { i: "0", key }), false, "the second press of the same button sells nothing");
  eq([S().cargo.map((r) => r.name), S().budget], [["Сталь", "Док"], 6], "«Сталь» and «Док» stay, the budget only from «Вода»");
}
{
  // ОЗ 0: the cargo is destroyed, nothing to sell (players remove it themselves: author's decision on F3)
  const { L, C, S } = caravan(0);
  S().cargo = [{ name: "Вода", kind: "cargo", price: "8", qty: "1", note: "" }];
  S().hpCurrent = 0;
  eq(C.act("cg-sell", { all: "1" }), false, "ОЗ 0: no sale");
  const v = buildCaravanView(S(), L);
  eq([v.cargo[0].sell, v.sellAll], [0, 0], "ОЗ 0: no buttons");
}

/* ---------- A13: improvements, 25(к) past the first two ---------- */
{
  const { L, C, S } = caravan(60);
  eq(IMP_PRICE, 25, "an improvement costs 25(к)");
  eq(impCost(S(), 0, "structure", 0), 0, "the first improvement is free");
  C.act("imp", { id: "structure", k: "0" });
  C.act("imp", { id: "trunk", k: "0" });
  eq(L.derived().impCount, 2, "two starting improvements");
  eq(impCost(S(), 2, "brahmins", 0), 25, "the third costs 25(к)");
  eq(impCost(S(), 2, "trunk", 0), 0, "taking one off costs nothing");
  eq(impCost(S(), 1, "trunk", 1), 0, "a second level as the second improvement is free");
  eq(impCost(S(), 2, null, 0), 25, "a custom one past two costs 25(к)");
  eq(C.act("imp", { id: "brahmins", k: "0", pay: "1" }), true, "bought");
  eq(S().budget, 35, "60 − 25");
  eq(C.act("imp", { id: "lead", k: "0", pay: "0" }), true, "taken for free");
  eq(S().budget, 35, "for free: the budget stays");
  S().budget = 10;
  eq(C.act("addCustomImp", { pay: "1" }), false, "10(к) for 25(к): refused");
  eq(S().customImps.length, 0, "refused: no custom improvement");
}

/* ---------- A13: «Купити за N(к)» in the character's catalogue ---------- */
{
  R.setRandom(R.mulberry32(7));
  const st = R.rollCharacter(null);
  const L = createLogic({ st });
  const toasts = [];
  const C = createController(st, L, { toast: (m) => toasts.push(m) });
  const e = R.catalogAll(false).find((x) => x.kind === "o" && (parseInt(x.price, 10) || 0) >= 2);
  const price = parseInt(e.price, 10);
  st.caps = price + 1;
  const n0 = st.other.length + st.weapons.length + st.armor.length;
  eq(C.act("cat-add", { id: e.id, pay: "1" }), true, `bought «${e.n}» for ${price}(к)`);
  eq(st.caps, 1, "the price off the caps");
  ok(st.other.length + st.weapons.length + st.armor.length >= n0, "the thing is in the gear");
  eq(C.act("cat-add", { id: e.id, pay: "1" }), false, "1(к) left: refused");
  eq(st.caps, 1, "refused: the caps stay");
  eq(C.act("cat-add", { id: e.id }), true, "«Додати» still adds for free");
  eq(st.caps, 1, "«Додати» spends nothing");
}

/* ---------- A14: the karma card ---------- */
{
  const up = karmaCardHtml("Ватага", 3, 5, "Прості волоцюги", "Гідні люди");
  ok(up.includes("pust-karmacard gain asp") && up.includes(": карма +2") && up.includes(">+5<"), "+2: green, the karma now");
  ok(up.includes("<s>Прості волоцюги</s> → <b>Гідні люди</b>"), "the aspect changed: old → new");
  const down = karmaCardHtml("Ватага", 0, -1, "Прості волоцюги", "Прості волоцюги");
  ok(down.includes("pust-karmacard loss\"") && down.includes(": карма −1") && !down.includes("Кармічний аспект"), "−1: red, no aspect line");
}

/* ---------- A14: Удача партії (wiki table) ---------- */
eq([-6, -4, -3, -2, -1, 0, 1, 2, 3, 4, 9].map(partyLuckOf), [-2, -2, -1, -1, 0, 0, 0, 1, 1, 2, 2], "the wiki's table");
eq(partyLuckLine([{ name: "Волті", v: 1 }, { name: "Бабай", v: 2 }]), "Волті 1 + Бабай 2 = +3 → +1", "the tooltip line");
eq(partyLuckLine([{ name: "А", v: -2 }, { name: "Б", v: -2 }]), "А (−2) + Б (−2) = −4 → −2", "negative УДЧ");

console.log(failures ? `${failures} of ${checks} checks FAILED` : `OK (${checks} checks)`);
process.exit(failures ? 1 : 0);
