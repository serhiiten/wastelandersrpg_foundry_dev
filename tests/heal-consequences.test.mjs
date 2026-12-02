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

// Гідра й Меланжева кислота (author, 2026-12-02; docs/plans/2026-12-02-hydra-melange-plan.md): the chosen untreated consequence
// is healed at once — light gone, moderate by the end of the next scene (or the next day), heavy by the end of this session;
// the same treatedDue for the text and the taking off; only untreated ones; none — the dose still goes (addiction)
{
  const mk = (cons, consT = {}, perks = []) => {
    const toasts = [];
    const st = Rc.blankState();
    st.species = "human";
    st.perks = perks.map((n) => ({ n }));
    st.cons = { l: "", m: "", m2: "", h: "", ...cons };
    st.consT = { l: false, m: false, m2: false, h: false, ...consT };
    const L = createLogic({ st, toast: (m) => m && toasts.push(m) });
    const end = (act) => L.chemAct(act, { dataset: {} });
    const use = (cons, drug = "Гідра", q = "3") => {
      let i = st.other.findIndex((o) => o.n === drug);
      if (i < 0) { st.other.push({ n: drug, q, note: "" }); i = st.other.length - 1; }
      if (cons !== undefined) st.other[i].cons = cons;
      L.useItem(i);
      return L.chem().last;
    };
    return { st, L, toasts, use, scene: () => end("chem-scene"), day: () => end("chem-day"), session: () => end("chem-session") };
  };
  const J = (x) => JSON.stringify(x);
  // light: gone at once
  {
    const T = mk({ l: "синець" });
    const last = T.use("l");
    ok(T.st.cons.l === "" && !T.st.consT.l && !T.st.consAt?.l, "hydra light: gone at once");
    ok(last.startsWith("Гідра. Легкий наслідок «синець» минув — слот вільний."), `hydra light: the message «${last}»`);
  }
  // moderate: by the end of the next scene
  {
    const T = mk({ m: "вивих" });
    const last = T.use("m");
    ok(last.includes("Середній наслідок «вивих» вилікувано — перейменуй його. Він зникне наприкінці наступної сцени (або наступного дня)."), `hydra moderate: the message «${last}»`);
    ok(T.st.consT.m && T.st.consAt.m?.fast && J(T.L.treatedDue("m")) === J({ unit: "scene", left: 1 }), `hydra moderate: treated, fast, next scene (${J(T.st.consAt)})`);
    T.scene();
    ok(T.st.cons.m === "вивих" && J(T.L.treatedDue("m")) === J({ unit: "scene", left: 0 }), "hydra moderate: stays through the scene of use, «цієї сцени»");
    ok(T.L.chem().last.includes("Середній пролікований наслідок «вивих» зникне наприкінці цієї сцени."), `hydra moderate: the scene end's countdown «${T.L.chem().last}»`);
    T.scene();
    ok(T.st.cons.m === "" && !T.st.consT.m && !T.st.consAt?.m, "hydra moderate: gone at the end of the next scene");
  }
  // moderate: «Новий день» and «Кінець сесії» in the scene of use (endScene(true) first) take it off
  {
    const T = mk({ m: "вивих" }); T.use("m"); T.day();
    ok(T.st.cons.m === "", "hydra moderate: gone by the next day (author: yes, П1)");
    const U = mk({ m: "вивих" }); U.use("m"); U.session();
    ok(U.st.cons.m === "", "hydra moderate: gone at the session's end");
  }
  // the second moderate («Міцний»)
  {
    const T = mk({ m2: "струс" }, {}, ["Міцний"]);
    ok(Rc.compute(T.st).medSlots > 1, "Міцний: two moderate slots");
    T.use("m2");
    ok(T.st.consAt.m2?.fast && T.L.treatedDue("m2").unit === "scene", "hydra second moderate: by the next scene");
    T.scene(); T.scene();
    ok(T.st.cons.m2 === "", "hydra second moderate: gone");
    const N = mk({ m2: "струс", m: "вивих" });
    ok(J(N.L.fastHealSlots()) === J(["m"]), "no Міцний: the second moderate slot is not offered");
  }
  // heavy: by the end of this session
  {
    const T = mk({ h: "опік" });
    const last = T.use("h");
    ok(last.includes("Тяжкий наслідок «опік» вилікувано — перейменуй його. Він зникне наприкінці цієї сесії."), `hydra heavy: the message «${last}»`);
    const d = T.L.treatedDue("h");
    ok(d && J(d) === J({ unit: "session", left: 0 }), `hydra heavy: due not null, this session (${J(d)})`);
    T.scene(); T.day(); T.scene();
    ok(T.st.cons.h === "опік", "hydra heavy: scenes and days don't take it off");
    T.session();
    ok(T.st.cons.h === "" && !T.st.consT.h, "hydra heavy: gone at the session's end");
  }
  // «Скинути лічильники» keeps what is left, the scene-counted fast moderate too
  {
    const T = mk({ m: "вивих", h: "опік" });
    T.session(); T.session(); // session 3
    T.use("m"); T.use("h");
    T.L.chemAct("chem-reset", { dataset: {} });
    ok(J(T.L.treatedDue("m")) === J({ unit: "scene", left: 1 }) && J(T.L.treatedDue("h")) === J({ unit: "session", left: 0 }), `reset: hydra's clocks kept (${J(T.st.consAt)})`);
    T.scene();
    ok(T.st.cons.m === "вивих" && T.st.cons.h === "опік", "reset: one scene — both stay");
    T.session();
    ok(T.st.cons.m === "" && T.st.cons.h === "", "reset: both gone at the session's end");
  }
  // the choice: several untreated, nothing chosen — refused before anything is spent
  {
    const T = mk({ l: "синець", m: "вивих", h: "опік" });
    T.st.other.push({ n: "Гідра", q: "2", note: "" });
    const snap = J({ q: "2", uses: T.L.chem().uses, used: T.L.chem().used, add: T.L.chem().addictions });
    T.L.useItem(T.st.other.length - 1);
    ok(T.toasts.includes("Обери в рядку, який наслідок лікує Гідра."), `refusal: the toast (${J(T.toasts)})`);
    ok(J({ q: T.st.other.at(-1).q, uses: T.L.chem().uses, used: T.L.chem().used, add: T.L.chem().addictions }) === snap, "refusal: dose, counters, addictions untouched");
    ok(T.st.cons.l && T.st.cons.m && T.st.cons.h && !T.st.consT.m, "refusal: nothing healed");
    const o = T.L.fastHealOptions(T.st.other.at(-1));
    ok(o[0].v === "" && o[0].n === "наслідок…" && o[0].sel && o.length === 4, `options: placeholder first (${J(o)})`);
    ok(o[2].n === "середній: вивих", `options: «середній: вивих» (${o[2].n})`);
  }
  // one untreated: chosen by itself, the list shows it selected; the row's choice is cleared after use
  {
    const T = mk({ m: "вивих", h: "опік" }, { h: true });
    const o = T.L.fastHealOptions({});
    ok(o.length === 1 && o[0].v === "m" && o[0].sel, `one untreated: the list holds it, selected (${J(o)})`);
    T.st.other.push({ n: "Гідра", q: "2", note: "", cons: "h" }); // stale: points to a treated slot
    T.L.useItem(0);
    ok(T.st.consAt.m?.fast && !T.st.consAt.h?.fast, "stale choice on a treated slot: the only untreated one is healed");
    ok(!("cons" in T.st.other[0]) && T.st.other[0].q === "1", "the row's choice cleared, one dose spent");
  }
  // only untreated ones (author: no, П3): a normally treated one is not offered and not sped up
  {
    const T = mk({ m: "вивих" }, { m: true });
    T.scene();
    const stamp = J(T.st.consAt.m);
    ok(T.L.fastHealOptions({}) === null && J(T.L.fastHealSlots()) === "[]", "treated: not offered");
    const last = T.use("m");
    ok(J(T.st.consAt.m) === stamp && T.L.treatedDue("m").unit === "session", "treated: the normal clock stays");
    ok(last.includes("Немає наслідку, який могла б вилікувати Гідра."), `none to heal: the information «${last}»`);
  }
  // none to heal (author: no, П5): the dose still goes, with the addiction roll
  {
    const T = mk({});
    const last = T.use(undefined, "Гідра", "2");
    ok(T.st.other[0].q === "1", "none to heal: the dose is spent");
    ok(/Немає наслідку, який могла б вилікувати Гідра\./.test(last) && /Кидок на залежність/.test(last), `none to heal: the information and the addiction roll «${last}»`);
    ok(!T.toasts.some((t) => /Обери|Немає/.test(t)), "none to heal: no refusal toast");
  }
  // a second dose in the same scene heals another one (author: yes, П2)
  {
    const T = mk({ m: "вивих", h: "опік" });
    T.use("m"); T.use("h");
    ok(T.st.consAt.m?.fast && T.st.consAt.h?.fast, "second dose in the scene: the other one healed too");
  }
  // Меланжева кислота: the same, plus its reminder about the incurable addiction
  {
    const T = mk({ m: "голоси в голові" });
    const last = T.use("m", "Меланжева кислота");
    ok(last.startsWith("Меланжева кислота. Середній наслідок «голоси в голові» вилікувано") && last.includes("Також притлумлює невиліковну залежність"), `melange: «${last}»`);
    ok(T.L.fastHealLabel(Rc.DRUGS["Меланжева кислота"], "Меланжева кислота") === "Наслідок від психічної шкоди, який вилікує Меланжева кислота", "melange: the list's tooltip");
    ok(T.L.fastHealLabel(Rc.DRUGS["Гідра"], "Гідра") === "Наслідок від фізичної шкоди, який вилікує Гідра", "hydra: the list's tooltip");
    ok(!Rc.DRUGS["Гідра"].info && /^Обери один наслідок фізичної шкоди/.test(Rc.DRUGS["Гідра"].d), "hydra: the description in d, no reminder");
  }
  // a stale choice «m2» without «Міцний»: one other untreated — that one; two — refused
  {
    const T = mk({ m: "вивих" });
    T.use("m2");
    ok(T.st.consAt.m?.fast && !T.st.consAt.m2, "stale m2 without Міцний, one other: the moderate one healed");
    const U = mk({ m: "вивих", h: "опік" });
    U.use("m2");
    ok(U.toasts.includes("Обери в рядку, який наслідок лікує Гідра.") && !U.st.consT.m && U.st.other[0].q === "3", "stale m2 without Міцний, two others: refused, nothing spent");
  }
  // Меланжева кислота on a light and a heavy one
  {
    const T = mk({ l: "тремор", h: "параноя" });
    let last = T.use("l", "Меланжева кислота");
    ok(T.st.cons.l === "" && last.startsWith("Меланжева кислота. Легкий наслідок «тремор» минув — слот вільний."), `melange light: «${last}»`);
    last = T.use("h", "Меланжева кислота");
    ok(last.includes("Тяжкий наслідок «параноя» вилікувано — перейменуй його. Він зникне наприкінці цієї сесії."), `melange heavy: «${last}»`);
    T.scene(); ok(T.st.cons.h === "параноя", "melange heavy: stays through the scene");
    T.session(); ok(T.st.cons.h === "", "melange heavy: gone at the session's end");
  }
  // the sheet's fields (controller setField, as the Foundry sheet writes them): erased name → a new one → the tick: normal clock
  {
    const { createController } = await import("../module/rules/controller.mjs");
    const T = mk({ m: "вивих" });
    T.use("m");
    const C = createController(T.st, T.L, {});
    C.setField("cons.m", ""); C.setField("cons.m", "струс"); C.setField("consT.m", true, { type: "checkbox" });
    ok(!T.st.consAt?.m && J(T.L.treatedDue("m")) === J({ unit: "session", left: 1 }), `setField: erased, new, ticked — no fast mark (${J(T.st.consAt)})`);
    const U = mk({ h: "опік" }); U.use("h");
    const CU = createController(U.st, U.L, {});
    CU.setField("consT.h", false, { type: "checkbox" });
    ok(!U.st.consAt?.h, "setField: the tick cleared — the stamp gone");
  }
  // random walks over the fast clock: the text says what the next end does, on every step («untick» as the sheet does it)
  {
    const will = (kind, d) => (d.unit === "scene" ? kind !== "scene" || d.left === 0 : kind === "session" && d.left === 0);
    let seed = 11;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    const STEPS = ["scene", "scene", "day", "session", "reset", "untick", "tick"];
    let ends = 0;
    for (const k of ["m", "m2", "h"]) {
      for (let w = 0; w < 40; w++) {
        const T = mk({ [k]: "рана" }, {}, ["Міцний"]);
        for (let i = 0; i < rnd(3); i++) T.session();
        for (let i = 0; i < rnd(3); i++) T.scene();
        T.use(k);
        for (let i = 0; i < 12 && T.st.cons[k]; i++) {
          const step = STEPS[rnd(STEPS.length)];
          if (step === "reset") { T.L.chemAct("chem-reset", { dataset: {} }); continue; }
          if (step === "untick") { T.st.consT[k] = false; if (T.st.consAt) delete T.st.consAt[k]; continue; }
          if (step === "tick") { T.st.consT[k] = true; continue; }
          const d = T.L.treatedDue(k);
          const want = d ? will(step, d) : false;
          T[step](); ends++;
          ok((T.st.cons[k] === "") === want, `hydra ${k} walk ${w} step ${i} ${step}: due ${J(d)}`);
        }
      }
    }
    ok(ends > 200, `hydra walks: ${ends} ends`);
  }
  // saved to a Foundry actor and read back between every step: the fast mark lives in system.engine.extra; an untick through
  // the actor drops the stamp (actorToState), so a new tick counts the normal way
  {
    const { stateToActor, actorToState, mergeSystem, planSync } = await import("../module/rules/character-adapter.mjs");
    const st0 = Rc.blankState();
    st0.species = "human"; st0.name = "Т";
    st0.cons = { l: "", m: "вивих", m2: "", h: "опік" };
    st0.consT = { l: false, m: false, m2: false, h: false };
    st0.other = [{ n: "Гідра", q: "3", note: "" }];
    const actor = JSON.parse(JSON.stringify(stateToActor(st0)));
    actor.items.forEach((it, i) => (it._id = "i" + i));
    const run = (fn) => {
      const st = actorToState(JSON.parse(JSON.stringify(actor)), { withIds: true });
      const L = createLogic({ st, toast: () => {} });
      fn(st, L);
      const p = planSync(actor, st);
      actor.system = mergeSystem(actor.system, p.system);
      for (const u of p.update || []) { const it = actor.items.find((x) => x._id === u._id); if (it) Object.assign(it, JSON.parse(JSON.stringify(u))); }
      return actorToState(JSON.parse(JSON.stringify(actor)));
    };
    let s = run((st, L) => { st.other[0].cons = "m"; L.useItem(0); });
    ok(s.consT.m && s.consAt?.m?.fast, `saved: the fast mark survives the actor (${J(s.consAt)})`);
    s = run((st, L) => L.chemAct("chem-scene", { dataset: {} }));
    ok(s.cons.m === "вивих", "saved: stays through the scene of use");
    s = run((st, L) => { st.other[0].cons = "h"; L.useItem(0); });
    ok(s.consAt?.h?.fast, "saved: heavy fast too");
    // untick the heavy one on the actor, then tick it again: the normal clock
    actor.system.consequences.treated.heavy = false;
    s = actorToState(JSON.parse(JSON.stringify(actor)));
    ok(!s.consAt?.h, "saved: an unticked slot has no stamp when read");
    run(() => {});
    actor.system.consequences.treated.heavy = true;
    s = run(() => {});
    ok(!s.consAt?.h?.fast, "saved: ticked again — no fast mark");
    s = run((st, L) => L.chemAct("chem-scene", { dataset: {} }));
    ok(s.cons.m === "" && s.cons.h === "опік", "saved: moderate gone at the next scene's end, heavy on the normal clock");
  }
}

console.log(failures ? `FAIL (${failures})` : `OK (${checks} checks)`);
if (failures) process.exitCode = 1;
