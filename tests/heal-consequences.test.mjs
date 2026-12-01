// A treated consequence goes by itself (author, 2026-11-15; wiki «Відновлення ОЗ та лікування наслідків»): light at the
// end of the next scene (or the next day), moderate at the end of the next session, heavy at the end of the second
// session after the treatment; an untreated one stays. Run: node tests/heal-consequences.test.mjs
import * as Rc from "../module/rules/core.mjs";
import { createLogic } from "../module/rules/logic.mjs";

let failures = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { failures++; console.log("FAIL " + msg); } };

const make = (cons, consT) => {
  const st = Rc.blankState();
  st.species = "human";
  st.cons = { l: "", m: "", m2: "", h: "", ...cons };
  st.consT = { l: false, m: false, m2: false, h: false, ...consT };
  const L = createLogic({ st, toast: () => {} });
  const end = (act) => L.chemAct(act, { dataset: {} });
  return { st, L, scene: () => end("chem-scene"), day: () => end("chem-day"), session: () => end("chem-session") };
};

// light: treated during a scene → still there at that scene's end → gone at the end of the next one
{
  const T = make({ l: "синець" }, { l: true });
  T.scene();
  ok(T.st.cons.l === "синець" && T.st.consT.l, "light: stays through the scene it was treated in");
  T.scene();
  ok(T.st.cons.l === "" && !T.st.consT.l, `light: gone at the end of the next scene (${T.st.cons.l})`);
  ok(/Легкий пролікований наслідок «синець» минув/.test(T.L.chem().last), `light: the log says so: ${T.L.chem().last}`);
}
// light: or the next day
{
  const T = make({ l: "синець" }, { l: true });
  T.day();
  ok(T.st.cons.l === "", "light: gone by the next day");
}
// light, untreated: stays
{
  const T = make({ l: "синець" }, {});
  T.scene(); T.scene(); T.day(); T.session();
  ok(T.st.cons.l === "синець", "light untreated: stays");
}
// moderate: the next session's end
{
  const T = make({ m: "зламана рука" }, { m: true });
  T.scene(); T.day(); T.scene();
  ok(T.st.cons.m === "зламана рука", "moderate: stays through scenes and days");
  T.session();
  ok(T.st.cons.m === "зламана рука", "moderate: stays through the session it was treated in");
  T.scene(); T.day();
  T.session();
  ok(T.st.cons.m === "" && !T.st.consT.m, "moderate: gone at the end of the next session");
}
// moderate, the second slot, treated just before the session's end: still the next session
{
  const T = make({ m2: "струс" }, { m2: true });
  T.session();
  ok(T.st.cons.m2 === "струс", "second moderate: not at the end of the treatment's session");
  T.session();
  ok(T.st.cons.m2 === "", "second moderate: gone at the end of the next session");
}
// heavy: the end of the second session after the treatment
{
  const T = make({ h: "кулі в легенях" }, { h: true });
  T.session();
  ok(T.st.cons.h === "кулі в легенях", "heavy: stays through the treatment's session");
  T.session();
  ok(T.st.cons.h === "кулі в легенях", "heavy: stays through the first session after");
  T.session();
  ok(T.st.cons.h === "" && !T.st.consT.h, "heavy: gone at the end of the second session after");
}
// the treatment taken back (the tick cleared): the clock goes too
{
  const T = make({ m: "вивих" }, { m: true });
  T.scene();
  ok(!!T.st.consAt?.m, "moderate: the clock started");
  T.st.consT.m = false;
  T.scene();
  ok(!T.st.consAt?.m, "the tick cleared: the clock is gone");
  T.session(); T.session();
  ok(T.st.cons.m === "вивих", "untreated again: stays");
}

// the playtest's path (2026-12-01): the tick «проліковано» on the sheet, then the GM's group ends, the character saved to a
// Foundry actor and read back between every step (character-adapter: consAt lives in system.engine.extra), as runAction does
{
  const { stateToActor, actorToState, mergeSystem, planSync } = await import("../module/rules/character-adapter.mjs");
  const H = await import("../module/rules/battle-health.mjs");
  const { GROUP_END } = await import("../module/rules/group-end.mjs");
  const J = (o) => JSON.parse(JSON.stringify(o));
  const st0 = Rc.blankState();
  st0.species = "human"; st0.name = "Т";
  st0.cons = { l: "Синець", m: "Перелом", m2: "", h: "Опік" };
  st0.consT = { l: false, m: false, m2: false, h: false };
  const actor = J(stateToActor(st0));
  actor.items.forEach((it, i) => (it._id = "i" + i));
  const run = (fn) => {
    const st = actorToState(J(actor), { withIds: true });
    const L = createLogic({ st, toast: () => {} });
    fn(st, L);
    H.pruneConsRed(st);
    actor.system = mergeSystem(actor.system, planSync(actor, st).system);
    return actorToState(J(actor));
  };
  const end = (kind) => run((st, L) => { L[GROUP_END[kind].fn](); H.dropSituational(st, L); H.sceneEndHealth(st, L, Rc.compute(st)); });
  run((st) => { st.consT = { ...st.consT, l: true, m: true, h: true }; });
  let s = end("scene");
  ok(s.cons.l === "Синець" && s.cons.m && s.cons.h, "saved: all stay at the end of the treatment's scene");
  s = end("scene");
  ok(s.cons.l === "" && s.cons.m === "Перелом", "saved: light gone at the end of the next scene");
  s = end("session");
  ok(s.cons.m === "Перелом" && s.cons.h === "Опік", "saved: moderate and heavy stay through the treatment's session");
  s = end("session");
  ok(s.cons.m === "" && s.cons.h === "Опік", "saved: moderate gone at the end of the next session");
  s = end("session");
  ok(s.cons.h === "" && !s.consT.h, "saved: heavy gone at the end of the second session after the treatment");
}

// the visible countdown (author, 2026-12-01; Fable's verdict; docs/plans/2026-12-01-treated-countdown.md): treatedDue says
// what the next end does, and healTreated takes the consequence off by the same function — on every step of random walks
{
  const will = (kind, d) => (d.unit === "scene" ? kind !== "scene" || d.left === 0 : kind === "session" && d.left === 0);
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const STEPS = ["scene", "scene", "scene", "day", "session", "session", "reset", "untick", "tick"];
  let walks = 0, ends = 0;
  for (const k of ["l", "m", "m2", "h"]) {
    for (let w = 0; w < 60; w++) {
      const T = make({ [k]: "рана" }, { [k]: true });
      for (let i = 0; i < rnd(4); i++) T.L.chemAct("chem-session", { dataset: {} }); // start in a later session
      walks++;
      for (let i = 0; i < 14 && T.st.cons[k]; i++) {
        const step = STEPS[rnd(STEPS.length)];
        if (step === "reset") { T.L.chemAct("chem-reset", { dataset: {} }); continue; }
        if (step === "untick") { T.st.consT[k] = false; continue; }
        if (step === "tick") { T.st.consT[k] = true; continue; }
        const d = T.L.treatedDue(k);
        const want = d ? will(step, d) : false;
        T[step]();
        ends++;
        const gone = T.st.cons[k] === "";
        ok(gone === want, `${k} walk ${w} step ${i} ${step}: due ${JSON.stringify(d)}, gone ${gone}`);
        if (d) ok(T.L.treatedDueText(d).startsWith("зникне наприкінці "), `${k}: the text «${T.L.treatedDueText(d)}»`);
      }
    }
  }
  ok(walks === 240 && ends > 1000, `countdown walks ${walks}, ends ${ends}`);
}
// the texts, keyed by (unit, left)
{
  const { L } = make({}, {});
  const t = (unit, left) => L.treatedDueText({ unit, left });
  ok(t("scene", 1) === "зникне наприкінці наступної сцени (або наступного дня)", "text: scene 1");
  ok(t("scene", 0) === "зникне наприкінці цієї сцени", "text: scene 0");
  ok(t("session", 2) === "зникне наприкінці другої сесії після цієї", "text: session 2");
  ok(t("session", 1) === "зникне наприкінці наступної сесії", "text: session 1");
  ok(t("session", 0) === "зникне наприкінці цієї сесії", "text: session 0");
  ok(L.treatedDueText(null) === "", "text: none");
  ok(L.treatedDue("m") === null, "due: nothing treated");
}
// the sheet's status rows: the short mark (mockup Б, 2026-12-02), the whole sentence in the tooltip; untreated: neither
{
  const T = make({ l: "а", m: "б", h: "в", m2: "" }, { l: true, m: true, h: true });
  const H = "⌛︎ ";
  const rows = () => T.L.statusChips(Rc.compute(T.st)).filter((x) => /наслідок:/.test(x[1]));
  const want = (r, text, tip) => ok(r && r[1] === text && r[2] === tip, `row «${r?.[1]}» / «${r?.[2]}» ≠ «${text}» / «${tip}»`);
  let r = rows();
  want(r[0], `Легкий наслідок: а (${H}до кінця наст. сцени)`, "Проліковано: зникне наприкінці наступної сцени (або наступного дня).");
  want(r[1], `Середній наслідок: б (${H}до кінця наст. сесії)`, "Проліковано: зникне наприкінці наступної сесії.");
  want(r[2], `Тяжкий наслідок: в (${H}до кінця 2-ї сесії)`, "Проліковано: зникне наприкінці другої сесії після цієї.");
  T.scene(); T.session();
  r = rows();
  want(r[0], `Середній наслідок: б (${H}до кінця сесії)`, "Проліковано: зникне наприкінці цієї сесії.");
  want(r[1], `Тяжкий наслідок: в (${H}до кінця наст. сесії)`, "Проліковано: зникне наприкінці наступної сесії.");
  const U = make({ l: "а" }, { l: true }); U.scene();
  ok(U.L.statusChips(Rc.compute(U.st)).some((x) => x[1] === `Легкий наслідок: а (${H}до кінця сцени)`), "light, its last scene: «до кінця сцени»");
  const N = make({ m: "б" }, {});
  const n = N.L.statusChips(Rc.compute(N.st)).find((x) => /наслідок:/.test(x[1]));
  ok(n && n[1] === "Середній наслідок: б" && n.length === 2, `untreated: no mark, no tooltip (${JSON.stringify(n)})`);
}
// a fresh tick: light «next scene», moderate «next session», heavy «second session after this»
{
  const T = make({ l: "а", m: "б", h: "в" }, { l: true, m: true, h: true });
  ok(JSON.stringify([T.L.treatedDue("l"), T.L.treatedDue("m"), T.L.treatedDue("h")]) === JSON.stringify([{ unit: "scene", left: 1 }, { unit: "session", left: 1 }, { unit: "session", left: 2 }]), "due right after the tick");
  T.scene();
  ok(T.L.treatedDue("l").left === 0 && T.L.treatedDue("m").left === 1 && T.L.treatedDue("h").left === 2, "after the treatment's scene: light «цієї сцени», the others unchanged");
}
// «Скинути лічильники» keeps what is left (the playtest's likely cause: session 1 against a stamp of session 4 never came)
{
  const T = make({ m: "вивих", h: "опік" }, {});
  T.session(); T.session(); T.session(); // session 4
  T.st.consT.m = true; T.st.consT.h = true;
  T.scene(); // the stamps: session 4
  ok(T.L.treatedDue("m").left === 1 && T.L.treatedDue("h").left === 2, "before the reset: 1 and 2 sessions");
  T.L.chemAct("chem-reset", { dataset: {} });
  ok(T.L.chem().session === 1, "reset: session 1");
  ok(T.L.treatedDue("m").left === 1 && T.L.treatedDue("h").left === 2, `after the reset: still 1 and 2 (${JSON.stringify(T.st.consAt)})`);
  T.session();
  ok(T.st.cons.m === "вивих" && T.st.cons.h === "опік", "after the reset: one session — both stay");
  T.session();
  ok(T.st.cons.m === "" && T.st.cons.h === "опік", "after the reset: moderate gone at the end of the next session");
  T.session();
  ok(T.st.cons.h === "", "after the reset: heavy gone at the end of the second session");
}
// a new consequence written into a slot drops the old clock (rules/battle-health.mjs writeConsq)
{
  const { writeConsq } = await import("../module/rules/battle-health.mjs");
  const st = { cons: { l: "", m: "", m2: "", h: "" }, consT: { m: false }, consAt: { m: { scene: 3, session: 1 } } };
  writeConsq(st, { kind: "slot", k: "m" }, "Перелом");
  ok(!st.consAt.m, "writeConsq: the old clock gone");
}

// the end's message names the countdown (author, 2026-12-01, mockup В): the scene's end only the scene-counted, the session's
// only the session-counted; the group's card shows it (ownPart keeps it)
{
  const { ownPart } = await import("../module/rules/group-end.mjs");
  const T = make({ l: "синець", m: "вивих", h: "опік" }, { l: true, m: true, h: true });
  T.scene();
  let last = T.L.chem().last;
  ok(last.includes("Легкий пролікований наслідок «синець» зникне наприкінці цієї сцени."), `scene end: the light one's countdown «${last}»`);
  ok(!/Середній|Тяжкий/.test(last), `scene end: no session-counted ones «${last}»`);
  ok(ownPart(last).includes("зникне наприкінці цієї сцени"), "the group's card keeps it");
  T.session();
  last = T.L.chem().last;
  ok(last.includes("Середній пролікований наслідок «вивих» зникне наприкінці цієї сесії.") && last.includes("Тяжкий пролікований наслідок «опік» зникне наприкінці наступної сесії."), `session end: the countdown «${last}»`);
  ok(/Легкий пролікований наслідок «синець» минув/.test(last) && !/«синець» зникне/.test(last), `session end: the light one gone, not counted «${last}»`);
  T.day();
  ok(!/зникне наприкінці/.test(T.L.chem().last), `new day: no countdown lines «${T.L.chem().last}»`);
  const U = make({ m: "вивих" }, { m: true });
  U.L.chemAct("chem-scene", { dataset: {} });
  ok(!/зникне/.test(U.L.chem().last), "scene end: a session-counted one alone says nothing");
}

console.log(failures ? `FAIL (${failures})` : `OK (${checks} checks)`);
if (failures) process.exitCode = 1;
