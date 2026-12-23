// Battle backgrounds by place (module/rules/battle-backgrounds.mjs). Run: node tests/battle-backgrounds.test.mjs
import { readFileSync, readdirSync, existsSync } from "node:fs";
import * as B from "../module/rules/battle-backgrounds.mjs";

let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.log("FAIL " + msg); } };
const root = new URL("..", import.meta.url);

// the table is the terminal's, row for row
const src = readFileSync(new URL("module/rules/terminal.mjs", root), "utf8");
const m = /const places = \[([\s\S]*?)\];/.exec(src);
const terminalPlaces = m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : [];
ok(terminalPlaces.length === 36, "terminal has 36 places: " + terminalPlaces.length);
ok(JSON.stringify(terminalPlaces) === JSON.stringify(B.PLACE_NAMES), "PLACE_NAMES = the terminal's places");

// every row: its own key, found by its own name (and by the generators' shapes of it)
const keys = B.BATTLE_BACKGROUNDS.map((b) => b.key);
ok(new Set(keys).size === 36, "36 distinct keys");
ok(keys[0] === "11" && keys[5] === "16" && keys[6] === "21" && keys[35] === "66", "keys are 2d6 numbers: " + keys.join(","));
B.PLACE_NAMES.forEach((n, i) => ok(B.placeBgKey(n) === B.keyOf(i), `name → key: ${n} → ${B.placeBgKey(n)}`));
for (const t of ["Сховище 47", "Сховище номер (d100)", "Сховище номер(d100)", "сховище 3", "Сховище (d100)"]) ok(B.placeBgKey(t) === "23", "vault: " + t);
ok(B.placeBgKey("  мотель   з БАРОМ ") === "54", "case and spaces");
ok(B.placeBgKey("Водойма, що світиться від радіації") === "64", "comma kept");
ok(B.placeBgKey("Руїни вежі") === null && B.placeBgKey("") === null && B.placeBgKey(null) === null, "no match → null");
ok(B.placeBgKey("Сховище 47 і ферма") === null, "a longer text is not a place");

// the choice
ok(B.wantedBg(undefined, "Ферма") === "11" && B.wantedBg("auto", "Сховище 13") === "23", "auto → the place's");
ok(B.wantedBg("auto", "Руїни вежі") === B.SAND && B.wantedBg("auto", "") === B.SAND, "auto, no match → sand");
ok(B.wantedBg("54", "Ферма") === "54" && B.wantedBg("sand", "Ферма") === B.SAND, "a manual choice wins");
ok(B.wantedBg("99", "Ферма") === "11", "a bad flag counts as auto");

// files
ok(B.bgSrc("wastelanders-dev", "54") === "systems/wastelanders-dev/assets/maps/battle/p54.webp", "src");
ok(B.bgSrc("wastelanders", B.SAND) === "systems/wastelanders/assets/maps/battle-sand.webp", "sand src");
ok(B.bgThumb("x", "11") === "systems/x/assets/maps/battle/p11-thumb.webp", "thumb");
ok(B.isOwnBackground("") && B.isOwnBackground(null), "none counts as ours");
ok(B.isOwnBackground("systems/wastelanders/assets/maps/battle/p66.webp") && B.isOwnBackground("systems/wastelanders-dev/assets/maps/battle-sand.webp"), "ours, any system id");
ok(!B.isOwnBackground("worlds/w/maps/cave.webp") && !B.isOwnBackground("systems/x/assets/maps/battle/p77.webp") && !B.isOwnBackground("systems/x/assets/maps/pustka.webp"), "the GM's own picture isn't ours");
ok(B.bgKeyOfSrc("systems/wastelanders/assets/maps/battle/p54.webp") === "54" && B.bgKeyOfSrc("systems/x/assets/maps/battle-sand.webp?123") === "sand", "key of a picture");
ok(B.bgKeyOfSrc("worlds/w/cave.webp") === null && B.bgKeyOfSrc("") === null, "not ours → null");
ok(B.bgName("auto") === "Авто за місцем" && B.bgName("sand") === "Стандартний (пісок)" && B.bgName("23") === "Сховище", "names");
ok(B.BATTLE_BACKGROUNDS.every((b) => /^#[0-9a-f]{6}$/i.test(b.color)), "every background has an edge colour");

// the files are shipped (once made)
const dir = new URL("assets/maps/battle/", root);
if (existsSync(dir)) for (const k of keys) {
  ok(existsSync(new URL(`p${k}.webp`, dir)), `file p${k}.webp`);
  ok(existsSync(new URL(`p${k}-thumb.webp`, dir)), `file p${k}-thumb.webp`);
}
ok(existsSync(new URL("assets/maps/battle-sand-thumb.webp", root)), "sand thumb");

// settlement cards and interiors (author, 2026-11-25)
const towns = B.TOWN_BACKGROUNDS, ints = B.INTERIOR_BACKGROUNDS;
ok(towns.length === 20 && ints.length === 4, `20 cards, 4 interiors: ${towns.length}, ${ints.length}`);
const allKeys = [...keys, ...towns.map((b) => b.key), ...ints.map((b) => b.key), B.SAND, B.AUTO, B.OWN];
ok(new Set(allKeys).size === allKeys.length, "every key unique, also against sand / auto / own");
ok(towns.every((b) => b.key === `town:${b.slug}` && /^[a-z0-9-]+$/.test(b.slug)) && ints.every((b) => b.key === `interior:${b.slug}`), "keys town:<slug> / interior:<slug>");
ok([...towns, ...ints].every((b) => /^#[0-9a-f]{6}$/i.test(b.color)), "every card / interior has an edge colour");
ok(B.BG_GROUPS.map((g) => g.name).join("|") === "Місця|Поселення|Інтер'єри" && B.BG_GROUPS[0].list.length === 36, "three groups in order");
ok(B.bgSrc("x", "town:new-reno") === "systems/x/assets/maps/towns/new-reno.webp" && B.bgThumb("x", "interior:bar") === "systems/x/assets/maps/interiors/bar-thumb.webp", "card / interior files");
ok(B.bgKeyOfSrc("systems/wastelanders/assets/maps/towns/glow.webp?v=2") === "town:glow" && B.bgKeyOfSrc("systems/x/assets/maps/interiors/casino.webp") === "interior:casino", "key of a card / interior picture");
ok(B.bgKeyOfSrc("systems/x/assets/maps/towns/atlantis.webp") === null && !B.isOwnBackground("systems/x/assets/maps/towns/atlantis.webp"), "an unknown card isn't ours");
ok(B.isOwnBackground("systems/x/assets/maps/towns/den.webp") && B.isOwnBackground("systems/x/assets/maps/interiors/clinic.webp"), "cards / interiors are ours (auto may replace them)");
ok(B.bgName("town:fort") === "Форт" && B.bgName("interior:shop") === "Крамниця" && B.bgName("own") === "Власна картинка", "names");
ok(B.bgGroup("town:hub") === "towns" && B.bgGroup("interior:bar") === "interiors" && B.bgGroup("54") === "places" && B.bgGroup("sand") === "sand" && B.bgGroup("auto") === null, "groups");
// auto never picks a card or an interior, a manual choice keeps it
for (const p of ["Нью-Рино", "Бар", "Казино", "Хаб", "Ден"]) ok(B.wantedBg("auto", p) === B.SAND, "auto, no card: " + p);
ok(B.wantedBg("town:hub", "Ферма") === "town:hub" && B.wantedBg("interior:bar", "") === "interior:bar", "a chosen card / interior stays");
// the choices of a scene kind: a «Мапа» scene has no auto, a battle scene no «own»
ok(B.isBgChoiceFor("battle", "auto") && !B.isBgChoiceFor("battle", "own") && B.isBgChoiceFor("battle", "town:den"), "battle choices");
ok(B.isBgChoiceFor("map", "own") && !B.isBgChoiceFor("map", "auto") && B.isBgChoiceFor("map", "11") && B.isBgChoiceFor("map", "sand") && B.isBgChoiceFor("map", "interior:bar") && !B.isBgChoiceFor("map", "town:x"), "map choices");
// a «Мапа» scene's size: a card 2000 × 1500 / 50, a battle map 4000 × 3000 / 100
ok(JSON.stringify(B.bgMapSize("town:vaults")) === '{"width":2000,"height":1500,"grid":50}', "card size");
for (const k of ["interior:bar", "23", "sand"]) ok(JSON.stringify(B.bgMapSize(k)) === '{"width":4000,"height":3000,"grid":100}', "battle map size: " + k);

// the names and slugs are the generators' (workspace tools/, outside the repo: checked when it is there)
const cardsPy = new URL("../tools/town_bg/cards.py", root), isoDir = new URL("../tools/iso_bg/", root);
if (existsSync(cardsPy)) {
  const gen = [...readFileSync(cardsPy, "utf8").matchAll(/slug="([^"]+)"[\s\S]*?title="([^"]+)"/g)].map((x) => `${x[1]}=${x[2]}`);
  ok(JSON.stringify(gen) === JSON.stringify(towns.map((b) => `${b.slug}=${b.name}`)), "cards = tools/town_bg/cards.py: " + gen.join(", "));
}
const edges = new URL("../tools/iso_town/out/webp/edges.json", root);
if (existsSync(edges)) ok(JSON.stringify(JSON.parse(readFileSync(edges, "utf8")).map((e) => [e.slug, e.title, e.edge])) === JSON.stringify(towns.map((b) => [b.slug, b.name, b.color])), "card colours = tools/iso_town edges.json");
if (existsSync(new URL("make.py", isoDir))) {
  // the slugs from make.py, each one's name from the docstring of its scene file
  const m2 = /INTERIORS = \(([^)]+)\)/.exec(readFileSync(new URL("make.py", isoDir), "utf8"));
  const title = (slug) => /^"""(.+?)"""/.exec(readFileSync(new URL(`s${slug}.py`, isoDir), "utf8"))?.[1];
  const gen = m2 ? [...m2[1].matchAll(/'([a-z]+)'/g)].map((x) => `${x[1]}=${title(x[1])}`) : [];
  ok(JSON.stringify(gen) === JSON.stringify(ints.map((b) => `${b.slug}=${b.name}`)), "interiors = tools/iso_bg: " + gen.join(", "));
}
// shipped: always (the files are in the repo)
for (const [dir, list] of [["towns", towns], ["interiors", ints]]) for (const b of list) {
  ok(existsSync(new URL(`assets/maps/${dir}/${b.slug}.webp`, root)), `file ${dir}/${b.slug}.webp`);
  ok(existsSync(new URL(`assets/maps/${dir}/${b.slug}-thumb.webp`, root)), `file ${dir}/${b.slug}-thumb.webp`);
}

// the isometric pictures (author, 2026-12-23): sizes. The scene is 4000 × 3000 stretched ×2 from 2000 × 1500; another size
// would shift nothing but blur or squeeze the picture under the ready zones
const size = (p) => { const b = readFileSync(new URL(p, root)); const t = b.toString("ascii", 12, 16);
  return (t === "VP8L" ? [1 + (b.readUInt32LE(21) & 0x3fff), 1 + ((b.readUInt32LE(21) >> 14) & 0x3fff)]
    : t === "VP8X" ? [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]
    : t === "VP8 " ? [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff] : []).join("x"); };
const pictures = [...keys.map((k) => `battle/p${k}`), ...ints.map((b) => `interiors/${b.slug}`), "battle-sand"];
for (const b of towns) ok(size(`assets/maps/towns/${b.slug}.webp`) === "2000x1500" && size(`assets/maps/towns/${b.slug}-thumb.webp`) === "160x120", `card sizes: ${b.slug}`);
ok(pictures.length === 41, "41 pictures");
for (const p of pictures) {
  ok(size(`assets/maps/${p}.webp`) === "2000x1500", `${p} 2000 × 1500: ${size(`assets/maps/${p}.webp`)}`);
  const thumb = p === "battle-sand" ? "400x300" : "160x120";
  ok(size(`assets/maps/${p}-thumb.webp`) === thumb, `${p}-thumb ${thumb}: ${size(`assets/maps/${p}-thumb.webp`)}`);
}

// the frame colour written into scenes = the table's: «Бойова мапа» and the four «Швидкий старт» battles
globalThis.CONST ??= { GRID_TYPES: { SQUARE: 1 } };
const { battleSceneData } = await import("../module/helpers/default-scene.mjs");
ok(battleSceneData("x").levels[0].background.color === B.SAND_COLOR, "«Бойова мапа» frame colour");
const qsDir = new URL("src/packs/quickstart/", root);
const qs = JSON.parse(readFileSync(new URL(encodeURIComponent(readdirSync(qsDir).find((f) => f.endsWith(".json"))), qsDir), "utf8"));
const SYS = JSON.parse(readFileSync(new URL("system.json", root), "utf8")).id; // the stable tree has its own id
ok(qs.scenes.length === 4, "4 quick-start scenes");
for (const s of qs.scenes) for (const l of s.levels) {
  const key = B.bgKeyOfSrc(l.background.src);
  ok(key === s.flags[SYS].battleBg && l.background.color === B.bgColor(key), `${s.name}: frame ${l.background.color} = ${B.bgColor(key)}`);
}

// the town's zones (author, 2026-12-23): eight, on whole cells, inside the picture, none overlapping, ids unique
const town = qs.scenes.find((s) => s.flags[SYS].battleBg === "44");
const zones = town.drawings.map((z) => ({ id: z._id, name: z.flags[SYS].battleZone.name, x: z.x, y: z.y, r: z.x + z.shape.width, b: z.y + z.shape.height }));
ok(zones.length === 8 && new Set(zones.map((z) => z.id)).size === 8 && zones.every((z) => /^[A-Za-z0-9]{16}$/.test(z.id)), "8 zones, own ids");
for (const z of zones) ok([z.x, z.y, z.r, z.b].every((v) => v % 100 === 0) && z.x >= 200 && z.y >= 200 && z.r <= 4200 && z.b <= 3200, `zone on the picture: ${z.name}`);
zones.forEach((a, i) => zones.slice(i + 1).forEach((c) => ok(a.r <= c.x || c.r <= a.x || a.b <= c.y || c.b <= a.y, `zones apart: ${a.name} / ${c.name}`)));

// the one-off repair of older worlds: only the old default colour of our own picture
const own = (k) => B.bgSrc("wastelanders", k);
ok(Object.keys(B.OLD_COLORS).length === 61, "61 old colours: 36 places, 4 interiors, sand, 20 cards");
ok(towns.every((b) => B.OLD_COLORS[b.key] && B.OLD_COLORS[b.key] !== b.color), "every card has its old colour, not the new one");
for (const [k, c] of Object.entries(B.OLD_COLORS)) {
  ok(B.repairedColor(own(k), c) === B.bgColor(k) && B.repairedColor(own(k), c.toUpperCase()) === B.bgColor(k), "old colour → new: " + k);
  ok(B.repairedColor(own(k), B.bgColor(k)) === null, "new colour stays: " + k);
}
ok(B.repairedColor(own("44"), "#123456") === null && B.repairedColor(own("44"), null) === null, "the GM's colour stays");
ok(B.repairedColor(own("44"), B.OLD_COLORS["13"]) === null, "another picture's old colour is the GM's choice");
ok(B.repairedColor("worlds/w/cave.webp", B.OLD_COLORS.sand) === null && B.repairedColor("", B.OLD_COLORS.sand) === null, "the GM's picture or none: untouched");
ok(B.repairedColor(own("town:den"), "#432618") === "#663821" && B.repairedColor(own("town:den"), "#123456") === null, "a photo card: old default → new, the GM's colour stays");

// the repair itself (module/helpers/battle-background.mjs) on a stand-in world
{
  let active = true; const store = { battleFrameVersion: 0 }; const ready = [];
  globalThis.Hooks = { on() {}, once: (n, f) => { if (n === "ready") ready.push(f); } };
  const scene = (...levels) => ({ writes: [], levels: levels.map(([src, color], i) => ({ toObject: () => ({ _id: "L" + i, background: { src, color } }) })), async updateEmbeddedDocuments(t, u) { this.writes.push([t, u]); } });
  const old = scene([own("44"), B.OLD_COLORS["44"]], [own("13"), "#abcdef"]), hand = scene([own("sand"), "#111111"]), gm = scene(["worlds/w/a.webp", "#c8ad7f"]);
  globalThis.game = { system: { id: "wastelanders" }, scenes: [old, hand, gm], users: { get activeGM() { return { isSelf: active }; } }, settings: { get: (_s, k) => store[k], set: async (_s, k, v) => { store[k] = v; } } };
  const H = await import("../module/helpers/battle-background.mjs");
  ok(ready.length === 1, "the repair runs on ready");
  active = false; await H.repairFrameColors();
  ok(!old.writes.length && store.battleFrameVersion === 0, "not the active GM: nothing");
  active = true; await H.repairFrameColors();
  ok(JSON.stringify(old.writes) === JSON.stringify([["Level", [{ _id: "L0", "background.color": B.bgColor("44") }]]]), "the old colour is repaired, colour only: " + JSON.stringify(old.writes));
  ok(!hand.writes.length && !gm.writes.length && store.battleFrameVersion === H.FRAME_VERSION && H.FRAME_VERSION === 2, "the GM's colours stay, the world is marked");
  await H.repairFrameColors();
  ok(old.writes.length === 1, "once per world");
  // a world already marked 1 (battle maps repaired, cards not yet): the cards follow, what is new or the GM's stays
  const card = scene([own("town:hub"), B.OLD_COLORS["town:hub"]]), cardHand = scene([own("town:hub"), "#123456"]), done = scene([own("44"), B.bgColor("44")]);
  globalThis.game.scenes = [card, cardHand, done]; store.battleFrameVersion = 1;
  await H.repairFrameColors(); await H.repairFrameColors();
  ok(JSON.stringify(card.writes) === JSON.stringify([["Level", [{ _id: "L0", "background.color": B.bgColor("town:hub") }]]]), "1 → 2: the card's old colour is repaired, once");
  ok(!cardHand.writes.length && !done.writes.length && store.battleFrameVersion === 2, "1 → 2: the GM's and the new colours stay, the world is marked 2");
}

console.log(failures ? `${failures} FAILED` : "battle-backgrounds: all ok");
process.exit(failures ? 1 : 0);
