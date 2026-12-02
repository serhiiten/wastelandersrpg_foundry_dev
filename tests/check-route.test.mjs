// The check panel's small rules (author, 2026-11-22, package П1; module/rules/check-route.mjs).
// Run: node tests/check-route.test.mjs
import { dockAction, keepTargets, litPreset, presetIndexOf, presetKey, presetOfWeapon, routeOf, samePreset, skillOnOpen, unfinished, waitsForAction } from "../module/rules/check-route.mjs";
import * as Core from "../module/rules/core.mjs";
import { createLogic } from "../module/rules/logic.mjs";

let failures = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log("FAIL " + m); } };

// 1.5: a player's own character → the dock; the GM, someone else's character, no dock → the window
ok(routeOf({ isGM: false, owned: true, dockReady: true }) === "dock", "player, own character, dock → dock");
ok(routeOf({ isGM: true, owned: true, dockReady: true }) === "window", "GM → window");
ok(routeOf({ isGM: false, owned: false, dockReady: true }) === "window", "someone else's character → window");
ok(routeOf({ isGM: false, owned: true, dockReady: false }) === "window", "no dock (a scene without the map's dock) → window");
ok(routeOf() === "window", "nothing known → window");

// 1.3: the key is the name, not the index
ok(presetKey("preset", "СПР + Стрільба (бій на відстані)") === "preset:СПР + Стрільба (бій на відстані)", "preset key by name");
ok(presetKey("xpreset", " Псионік ") === "xpreset:Псионік", "perk key trimmed");
ok(presetKey("roll", "x") === null && presetKey("preset", "") === null, "not a ready check → null");
ok(presetOfWeapon("ranged") === 0 && presetOfWeapon("melee") === 1 && presetOfWeapon("grenade") === 2 && presetOfWeapon("explosive") === 2, "weapon kinds → presets");
ok(presetOfWeapon("psi") === null && presetOfWeapon(undefined) === null, "unknown kind → none pressed");

// 1.5 «Замінити?»: an attack with damage still to come
const atk = (verdict, extra = {}) => ({ type: "attack", verdict, time: 1, ...extra });
ok(unfinished(atk(1)) && unfinished(atk(2)) && unfinished(atk(3)), "attack 10+ without damage → unfinished");
ok(!unfinished(atk(0)), "failed attack → nothing to finish");
ok(!unfinished(atk(2, { dmg: { key: "w0" } })), "damage rolled → finished");
ok(!unfinished(atk(1), true), "effect applied instead of damage → finished");
ok(!unfinished({ type: "gen", verdict: 2 }) && !unfinished(null), "a plain check or none → finished");

// 1.4: when the targets go (answer А)
ok(!keepTargets({ type: "gen", verdict: 2 }), "plain check → targets cleared after the roll");
ok(!keepTargets({ type: "dodge", verdict: 0 }), "avoidance → cleared");
ok(!keepTargets({ type: "overcome", verdict: 1 }), "a standard action → cleared");
ok(keepTargets(atk(2)), "attack hit, damage to come → kept");
ok(!keepTargets(atk(0)), "attack failed → cleared");
ok(!keepTargets(atk(2, { dmg: { key: "w0" } })), "attack damage dealt → cleared");
ok(!keepTargets(atk(1), true), "attack effect applied → cleared");
ok(keepTargets({ type: "med", verdict: 2 }) && keepTargets({ type: "treat", verdict: 1 }) && keepTargets({ type: "repair", verdict: 0 }), "healing and repair keep theirs (П2)");
ok(keepTargets(null), "no roll → kept");

// П3 3.4: a grenade's failure — unfinished until thrown or written off by «Фух»; its targets are never needed
ok(unfinished(atk(0), false, true), "grenade failure, nothing thrown → unfinished");
ok(!unfinished(atk(0, { dmg: { key: "o0" } }), false, true), "grenade failure thrown → finished");
ok(!unfinished(atk(0, { fuh: "Витрачено: Граната." }), false, true), "grenade failure written off by «Фух» → finished");
ok(!keepTargets(atk(0), false, true), "grenade failure → targets cleared (its zone, not the targets)");

// 2026-12-02 (mockup 2В; Fable Ж3): the ready check of an avoidance / the check owed, by kind and attribute, on the real list
{
  Core.setRandom(Core.mulberry32(1));
  const L = createLogic({ st: Core.rollCharacter(null), ui: {} });
  const P = L.ROLL_PRESETS;
  ok(P[presetIndexOf(P, "dodge", "VP")]?.l === "ВП — фізична шкода", "dodge ВП → «ВП — фізична шкода»");
  ok(P[presetIndexOf(P, "dodge", "IN")]?.l === "ІН — психічна шкода", "dodge ІН → «ІН — психічна шкода»");
  ok(P[presetIndexOf(P, "dodge", "VTR")]?.l === "ВТР — отрута, радіація", "dodge ВТР → «ВТР — отрута, радіація»");
  ok(P[presetIndexOf(P, "consq", "VTR")]?.l === "Отримання наслідків", "consq → «Отримання наслідків», any attribute");
  ok(presetIndexOf(P, "dodge", "SPR") === null, "dodge on СПР: no ready check");
  ok(presetIndexOf(P, "attack", "SPR") === null && presetIndexOf(P, "gen", "VP") === null, "other kinds: none");
}

// 2026-12-02 (mockup 1А; Fable): a result still waiting for the user's action
ok(!waitsForAction({ last: null }), "nothing rolled: nothing held");
ok(waitsForAction({ last: atk(1) }), "an attack's damage not rolled: held");
ok(!waitsForAction({ last: atk(1, { dmg: { total: 5 } }) }), "its damage dealt: not held");
ok(waitsForAction({ last: atk(1, { dmg: { total: 5 } }), split: true }), "a split not sent: held");
ok(waitsForAction({ last: { type: "med", verdict: 2, time: 1 } }), "healing not applied: held");
ok(!waitsForAction({ last: { type: "med", verdict: 2, time: 1, hx: "Вилікувано." } }), "healing applied: not held");
ok(waitsForAction({ last: { type: "dodge", verdict: 1, time: 1 }, dodgeOpen: true }), "an avoidance of another open row: held");
ok(!waitsForAction({ last: { type: "dodge", verdict: 1, time: 1 } }), "an avoidance done (or of the item itself): not held");
ok(!waitsForAction({ last: { type: "gen", verdict: 1, time: 1 } }), "a plain check: not held");

// 2026-12-02 (idea 1; Fable Ж2): the same avoidance / check owed opened again keeps its result
const dl = { type: "dodge", verdict: 1, time: 7 }, pend = { msg: "m", row: "r0" };
ok(samePreset({ preset: { type: "dodge", attr: "VP" }, last: dl, pend, sent: { ...pend, time: 7 }, rowOpen: true }), "the avoidance sent to this open row: same");
ok(!samePreset({ preset: { type: "dodge" }, last: dl, pend, sent: { ...pend, time: 7 }, rowOpen: false }), "its row closed: a new one");
ok(!samePreset({ preset: { type: "dodge" }, last: dl, pend, sent: { ...pend, time: 6 }, rowOpen: true }), "an older roll sent: a new one");
ok(!samePreset({ preset: { type: "dodge" }, last: dl, pend: { msg: "m", row: "r1" }, sent: { ...pend, time: 7 }, rowOpen: true }), "another row: a new one");
ok(!samePreset({ preset: { type: "dodge" }, last: dl, pend, sent: null, rowOpen: true }), "never sent: a new one");
ok(!samePreset({ preset: { type: "dodge" }, last: { type: "attack", verdict: 1, time: 7 }, pend, sent: { ...pend, time: 7 }, rowOpen: true }), "another check in the panel: a new one");
ok(samePreset({ preset: { type: "consq" }, last: { type: "consq", verdict: 1, time: 5 }, koTime: 5 }), "the check owed, its kept roll: same");
ok(!samePreset({ preset: { type: "consq" }, last: { type: "consq", verdict: 1, time: 5, hx: "Записано." }, koTime: 5 }), "written already: a new one");
ok(!samePreset({ preset: { type: "consq" }, last: { type: "consq", verdict: 1, time: 5 }, koTime: null }), "nothing kept (a second fall): a new one");
ok(!samePreset({ preset: { type: "consq" }, last: { type: "consq", verdict: 1, time: 5 }, koTime: 4 }), "another roll kept: a new one");
ok(!samePreset({ preset: { attr: "VP" }, last: dl }), "a sheet's attribute: never the same");

// 2026-12-02 (mockup 1А; reviewer's вада 2): what the dock's «Зробити перевірку» does
const IT = { kind: "dodge", msg: "m", row: "r0", actor: "A" };
ok(dockAction({ rendered: false, it: null }) === "toggle", "nothing waits, closed: the plain panel opens");
ok(dockAction({ rendered: true, it: null }) === "close", "nothing waits, open: closes");
ok(dockAction({ rendered: false, it: IT }) === "open", "an attack waits, closed: its avoidance opens");
ok(dockAction({ rendered: false, it: IT, held: true }) === "asWas", "a result to act on, closed: the panel as it was");
ok(dockAction({ rendered: true, it: IT, shows: true }) === "close", "open on the waiting avoidance: closes");
ok(dockAction({ rendered: true, it: IT, sameActor: true, held: true }) === "close", "open as it was (an unfinished result): closes");
ok(dockAction({ rendered: true, it: IT, sameActor: true, keeps: true }) === "close", "«Інша перевірка» after the rolled avoidance: closes, no redraw");
ok(dockAction({ rendered: true, it: IT, sameActor: true }) === "open", "open on another check, the attack not rolled: opens its avoidance");
ok(dockAction({ rendered: true, it: { ...IT, status: "rolled" }, sameActor: true }) === "close", "another kind chosen after the avoidance rolled (result gone): closes");
ok(dockAction({ rendered: true, it: { ...IT, kind: "consq", status: "rolled" }, sameActor: true }) === "open", "a consequence rolled, not written: opens to write it");
ok(dockAction({ rendered: false, it: { ...IT, status: "rolled" } }) === "open", "closed, the avoidance rolled: opens it (its result)");
ok(dockAction({ rendered: true, it: IT, sameActor: false, held: true, keeps: true }) === "open", "another character shown: opens the waiting one");

// check-nits вада 1: an avoidance opened after an attack starts without its skill (the wiki: ВП, ІН or ВТР alone)
ok(skillOnOpen("dodge", undefined, "Стрільба") === "", "avoidance after «ВП 0 + Стрільба»: no skill");
ok(skillOnOpen("consq", undefined, "Герць") === "", "the check owed: no skill");
ok(skillOnOpen("dodge", "Атлетика", "Стрільба") === "Атлетика", "a skill given with it stays");
ok(skillOnOpen("med", undefined, "Медицина") === "Медицина" && skillOnOpen(undefined, undefined, "Стрільба") === "Стрільба", "other kinds keep the skill");
// on the real engine: the attack's preset, then the avoidance as the panel's preset() sets it
{
  Core.setRandom(Core.mulberry32(2));
  const L = createLogic({ st: Core.rollCharacter(null), ui: {} });
  L.rollerClick({ tagName: "BUTTON", dataset: { r: "preset", v: "0" } });
  ok(L.R.skill === "Стрільба", "attack preset: Стрільба");
  L.R.type = "dodge"; L.applyTypeDefaults("dodge"); L.R.attr = "VP";
  ok(L.R.skill === "Стрільба", "the engine's dodge defaults alone keep the skill (why the panel resets it)");
  L.R.skill = skillOnOpen("dodge", undefined, L.R.skill);
  ok(L.R.skill === "" && L.ROLL_PRESETS[presetIndexOf(L.ROLL_PRESETS, "dodge", L.R.attr)].s === "", "avoidance: as its ready check, no skill");
}

// check-nits вада 3: the lit ready check
ok(litPreset("dodge", "preset:ВП — фізична шкода", "preset:ІН — психічна шкода") === "preset:ВП — фізична шкода", "avoidance with a ready check: that one");
ok(litPreset("dodge", null, "preset:ВП — фізична шкода") === null, "avoidance on УДЧ / СПР: none lit, not the one pressed before");
ok(litPreset("attack", null, "preset:СПР + Стрільба (бій на відстані)") === "preset:СПР + Стрільба (бій на відстані)", "an attack: the one pressed");
ok(litPreset("gen", null, undefined) === null, "nothing pressed: none");

console.log(failures ? `check-route: ${failures} of ${checks} FAILED` : `check-route: all ${checks} passed`);
process.exit(failures ? 1 : 0);
