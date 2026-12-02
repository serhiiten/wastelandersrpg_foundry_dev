/**
 * The system's Actor: default pictures and tokens, caravan folders, places on «Мапа Пустки».
 * Characters and caravans are run by the rules engine (module/rules) through their sheets;
 * the earlier per-item hooks (perk requirements, HP and armour bonuses, species feats) are gone.
 * @extends {Actor}
 */
import { mine } from "../helpers/main-window.mjs";
import { cargoHurtAt } from "../rules/caravan-adapter.mjs";
import { activeStates } from "../rules/states.mjs";
import { koFallPatch } from "../rules/battle-health.mjs";

/** The falls to 0 HP this window wrote (their Fate card is posted here, once: plan 2026-12-02-zero-hp-consequences) */
const KO_TAGS = new Set();

export class WastelandersActor extends Actor {
  /** Actor types whose tokens follow the rules below */
  static TOKEN_TYPES = ["character", "caravan", "enemy"];

  /**
   * How tokens look on the map (author, 2026-11-14): the name always shown under the token (the actor's own name),
   * the HP bar over it (bar2 is drawn at the top). Characters and caravans: linked, the bar shown to everyone.
   * Enemies: the bar shown to its owners only — the Gamemaster and Assistant GMs; their linking is left as it is.
   */
  static tokenRules(type, name) {
    const M = CONST.TOKEN_DISPLAY_MODES;
    // a caravan's second bar (at the bottom): «Запас ходу», with a notch per unit (module/canvas/token.mjs)
    const base = { name, displayName: M.ALWAYS, bar1: { attribute: type === "caravan" ? "range" : null }, bar2: { attribute: "hp" } };
    if (type === "enemy") return { ...base, displayBars: M.OWNER };
    return { ...base, actorLink: true, displayBars: M.ALWAYS };
  }

  /** A caravan's token picture by its transport, as on «Мапа Пустки» (author, 2026-11-14): brahmins — the caravan, «тачка» — the car */
  static caravanTokenSrc(vehicle) {
    return `systems/${game.system.id}/assets/caravan/${vehicle === "tachka" ? "car" : "caravan"}.webp`;
  }

  /** A token picture that is the system's own (default or a transport picture), so it may follow the transport */
  static isAutoCaravanTex(src) {
    return !src || src === "icons/svg/mystery-man.svg" || /\/assets\/caravan\/(caravan|car)\.webp$/.test(src) || /\/assets\/cartwheel\.png$/.test(src);
  }

  /** Bring a caravan's prototype token and its placed linked tokens to its transport picture (only where it is the auto one) */
  static async syncCaravanTexture(actor) {
    const src = WastelandersActor.caravanTokenSrc(actor.system.vehicle);
    const jobs = [];
    // the placed tokens and the prototype at once (the token on the map changes with the sheet)
    for (const scene of game.scenes) {
      const ups = scene.tokens.filter((t) => t.actorId === actor.id && t.actorLink && WastelandersActor.isAutoCaravanTex(t.texture.src) && t.texture.src !== src)
        .map((t) => ({ _id: t.id, "texture.src": src }));
      if (ups.length) jobs.push(scene.updateEmbeddedDocuments("Token", ups));
    }
    const up = {};
    if (WastelandersActor.isAutoCaravanTex(actor.prototypeToken.texture.src) && actor.prototypeToken.texture.src !== src) up["prototypeToken.texture.src"] = src;
    // the actor's own picture (the Actors list, the sheet) follows the transport too, while it is the system's (author, 2026-11-14)
    if (WastelandersActor.isAutoCaravanTex(actor.img) && actor.img !== src) up.img = src;
    if (Object.keys(up).length) jobs.push(actor.update(up));
    await Promise.all(jobs);
  }

  /** Kinds of a place («Мапа Пустки»): default name and token icon (assets/map/<kind>.svg) */
  static PLACE_NAMES = { town: "Поселення", danger: "Небезпечне місце", poi: "Точка інтересу" };

  static placeIconSrc(kind) {
    return `systems/${game.system.id}/assets/map/${kind in WastelandersActor.PLACE_NAMES ? kind : "town"}.svg`;
  }

  /** A picture that is the system's own (empty, Foundry's default or a place icon), so it may follow the place's kind */
  static isAutoPlaceTex(src) {
    return !src || src === "icons/svg/mystery-man.svg" || /\/assets\/map\/(town|danger|poi)\.svg$/.test(src);
  }

  /** The token of a place: its name always shown, no bars, linked, neutral, not turning */
  static placeTokenRules(name, kind) {
    const M = CONST.TOKEN_DISPLAY_MODES;
    return {
      name, actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL, lockRotation: true, width: 1, height: 1,
      displayName: M.ALWAYS, displayBars: M.NONE, bar1: { attribute: null }, bar2: { attribute: null },
      texture: { src: WastelandersActor.placeIconSrc(kind) },
    };
  }

  /** A place's kind changed: its picture, prototype token and placed linked tokens take the new kind's icon (where it is a system icon) */
  static async syncPlaceTexture(actor) {
    const src = WastelandersActor.placeIconSrc(actor.system.kind);
    const jobs = [];
    for (const scene of game.scenes) {
      const ups = scene.tokens.filter((t) => t.actorId === actor.id && t.actorLink && WastelandersActor.isAutoPlaceTex(t.texture.src) && t.texture.src !== src)
        .map((t) => ({ _id: t.id, "texture.src": src }));
      if (ups.length) jobs.push(scene.updateEmbeddedDocuments("Token", ups));
    }
    const up = {};
    if (WastelandersActor.isAutoPlaceTex(actor.prototypeToken.texture.src) && actor.prototypeToken.texture.src !== src) up["prototypeToken.texture.src"] = src;
    if (WastelandersActor.isAutoPlaceTex(actor.img) && actor.img !== src) up.img = src;
    if (Object.keys(up).length) jobs.push(actor.update(up));
    await Promise.all(jobs);
  }

  /** @inheritdoc */
  async _preCreate(data, options, user) {
    await super._preCreate(data, options, user);

    // «Мапа Пустки»: a place's icon and token by its kind (handled apart from the HP-bar token types)
    if (this.type === "place") {
      const kind = this.system.kind;
      const name = this.name?.trim() && this.name !== "New Actor" ? this.name : WastelandersActor.PLACE_NAMES[kind] ?? "Місце";
      const img = WastelandersActor.isAutoPlaceTex(data.img) ? WastelandersActor.placeIconSrc(kind) : undefined;
      this.updateSource({ name, prototypeToken: WastelandersActor.placeTokenRules(name, kind), ...(img ? { img } : {}) });
      return;
    }

    const prototypeToken = WastelandersActor.TOKEN_TYPES.includes(this.type)
      ? { ...WastelandersActor.tokenRules(this.type, this.name),
        ...(this.type === "enemy" ? { actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE } : { disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }) }
      : { actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY, displayName: CONST.TOKEN_DISPLAY_MODES.ALWAYS };
    // a caravan's token shows its transport (unless a picture of its own was given)
    if (this.type === "caravan" && WastelandersActor.isAutoCaravanTex(data.prototypeToken?.texture?.src)) {
      prototypeToken.texture = { src: WastelandersActor.caravanTokenSrc(this.system.vehicle) };
    }
    // ...and so does its portrait
    const img = this.type === "caravan" && WastelandersActor.isAutoCaravanTex(data.img) ? WastelandersActor.caravanTokenSrc(this.system.vehicle) : undefined;

    // a new enemy is hidden from players unless it comes open (stress test, 2026-11-17: one made by a macro or the API was
    // visible at once): the players' access follows its «Видимий / Прихований», as the card's switch sets it
    const levels = CONST.DOCUMENT_OWNERSHIP_LEVELS;
    const ownership = this.type === "enemy"
      ? { ownership: { ...(this._source.ownership ?? {}), default: this.system.reveal ? levels.LIMITED : levels.NONE } }
      : {};

    this.updateSource({ prototypeToken, ...ownership, ...(img ? { img } : {}) });
  }

  /** «Create Actor» offers no «Місце»: places are made by the «Мапа Пустки» panel, on the map (author, 2026-11-14) */
  static async createDialog(data = {}, createOptions = {}, options = {}, renderOptions = {}) {
    if (!options?.types) options = { ...options, types: this.TYPES.filter((t) => t !== "place") };
    // choosing «Супротивник» opens the enemy form (module/applications/enemy-create.mjs) from `create` below; the marker tells
    // `create` the call comes from this dialog. Foundry's own dialog then renders the new actor's sheet; a cancelled form hands back
    // a stub that renders nothing, and the contract stays: the created document, or null.
    const doc = await super.createDialog(data, { ...createOptions, pustEnemyForm: true }, options, renderOptions);
    return doc?.pustCancelled ? null : doc;
  }

  /** @override — only the «Create Actor» dialog's enemy goes through the form; every other creation is Foundry's own */
  static async create(data, operation = {}) {
    if (operation?.pustEnemyForm) {
      const { pustEnemyForm, ...rest } = operation;
      if (!Array.isArray(data) && data?.type === "enemy" && game.user.isGM) {
        const { askEnemy } = await import("../applications/enemy-create.mjs");
        const typed = data.name && data.name !== this.defaultName({ type: "enemy", parent: rest.parent, pack: rest.pack }) ? data.name : "";
        return askEnemy({ name: typed, folder: data.folder });
      }
      return super.create(data, rest);
    }
    return super.create(data, operation);
  }

  /** @override */
  static getDefaultArtwork(actorData) {
    const data = super.getDefaultArtwork(actorData);

    const icons = {
      character: "systems/wastelanders-dev/assets/vault-boy.webp",
      caravan: "systems/wastelanders-dev/assets/cartwheel.png",
      enemy: "systems/wastelanders-dev/assets/daemon-skull.png",
      place: `systems/${game.system.id}/assets/map/town.svg`,
    };

    const defaultIcon = icons[actorData.type] || "icons/svg/mystery-man.svg";

    // Set the Default Token Image (Prototype Token)
    data.img = defaultIcon;
    data.texture.src = defaultIcon;

    return data;
  }

  /** @inheritdoc */
  async _preUpdate(changed, options, user) {
    const allowed = await super._preUpdate(changed, options, user);
    if (allowed === false) return false;
    // a character's token is named after the character: a new name renames the prototype token too
    if ((WastelandersActor.TOKEN_TYPES.includes(this.type) || this.type === "place") && typeof changed.name === "string" && changed.name.trim() && changed.name !== this.name) {
      foundry.utils.setProperty(changed, "prototypeToken.name", changed.name);
    }
    // the sheets save with recursive: false, which REPLACES whole objects: a prototypeToken carrying only a name (or a picture)
    // would wipe the rest of the prototype (disposition, nameplate, bars, link…) back to Foundry's defaults. Merge it onto the
    // current prototype instead (bug found 2026-11-14: every token came out hostile, without names and bars).
    if (options.recursive === false && changed.prototypeToken && typeof changed.prototypeToken === "object") {
      const part = foundry.utils.expandObject(changed.prototypeToken);
      changed.prototypeToken = foundry.utils.mergeObject(this.prototypeToken.toObject(), part, { inplace: false });
    }
    // a caravan: was its cargo already «suffering» before this update? (see _onUpdate)
    if (this.type === "caravan") options.pustCargoHurt = cargoHurtAt(this.system.hp?.value, this.system.hp?.max);
    // a player's character falls to 0 HP (author, 2026-12-02; plan docs/plans/2026-12-02-zero-hp-consequences-plan.md, Fable's
    // verdicts): in this very write the check of «Отримання наслідків» is owed and a Fate token given — one place for every
    // way the HP change (damage, the sheet, the token's bar, states, chems). Only this window runs it, so F5 and a second
    // window add nothing. Nested only, never a dotted key beside `system` (Fable 1). An unlinked token's actor is left out
    // (its marks would live in the delta, the source reads game.actors); an import passes `pustNoKo`.
    if (this.type === "character" && !this.isToken && this.hasPlayerOwner && !options.pustNoKo && changed.system && typeof changed.system === "object") {
      try {
        const r = koFallPatch(changed.system, this._source.system, { whole: options.recursive === false });
        if (r) {
          foundry.utils.mergeObject(changed.system, r.patch);
          const tag = foundry.utils.randomID();
          KO_TAGS.add(tag);
          options.pustKoFall = { ...r.fate, tag };
          (await import("../applications/fate-card.mjs")).noteKoFate(this.id);
        }
      } catch (err) { console.warn("Пустельники | 0 ОЗ", err); }
    }
  }

  /** @inheritdoc */
  async _onCreate(data, options, userId) {
    super._onCreate(data, options, userId);
    // a new caravan gets a folder of its own, named after it (author, 2026-11-14) — for its crew to join
    if (this.type === "caravan" && game.user.id === userId) WastelandersActor.caravanFolder(this);
  }

  /** Characters, enemies and caravans: the core status «Unconscious» exactly while HP are 0 or less
   *  (an unlinked enemy token's actor carries it on that token only) */
  async syncUnconscious() {
    if (!WastelandersActor.TOKEN_TYPES.includes(this.type) || !this.isOwner) return;
    // one at a time per actor (author, 2026-11-17: two updates in a row — the damage and the next change — each saw no
    // status yet and both added one; Волті lay «Unconscious» twice)
    const key = this.uuid;
    const prev = WastelandersActor.#uncQueue.get(key) ?? Promise.resolve();
    const job = prev.then(() => this.#syncUnconscious()).catch((err) => console.warn(err));
    WastelandersActor.#uncQueue.set(key, job);
    return job;
  }
  static #uncQueue = new Map();

  /** The status as the HP say; copies of it (two windows of one user, or an older race) are removed, the oldest stays */
  async #syncUnconscious() {
    const hp = Number(this.system.hp?.value);
    if (!Number.isFinite(hp)) return;
    const down = hp <= 0;
    const effs = this.effects.filter((e) => e.statuses?.has("unconscious"))
      .sort((x, y) => (x._stats?.createdTime ?? 0) - (y._stats?.createdTime ?? 0) || x.id.localeCompare(y.id));
    if (down && !effs.length) return this.toggleStatusEffect("unconscious", { active: true });
    const extra = down ? effs.slice(1) : effs;
    if (!extra.length) return;
    // another window of the same user may be removing the same copies: what is gone already is skipped
    const ids = extra.map((e) => e.id).filter((id) => this.effects.has(id));
    if (ids.length) await this.deleteEmbeddedDocuments("ActiveEffect", ids).catch(() => {});
  }

  /** An enemy's card «Видимий / Прихований» and its tokens' Hide go together (author, 2026-11-15): every token of a
   *  linked enemy on every scene, an unlinked one's own token */
  static async syncEnemyTokens(actor, open) {
    const toks = actor.isToken ? [actor.token] : game.scenes.contents.flatMap((s) => s.tokens.filter((t) => t.actorLink && t.actorId === actor.id));
    const byScene = new Map();
    for (const t of toks) if (t && t.hidden === open) byScene.set(t.parent, [...(byScene.get(t.parent) ?? []), { _id: t.id, hidden: !open }]);
    for (const [scene, upd] of byScene) await scene.updateEmbeddedDocuments("Token", upd);
  }

  /** The caravan's own Actors folder (flagged with its id): created in the folder it was made in, the caravan moved in */
  static async caravanFolder(actor) {
    const sys = game.system.id;
    let folder = game.folders.find((f) => f.type === "Actor" && f.getFlag(sys, "caravan") === actor.id);
    // an adventure import (the quick start) makes the actors before the folders: the caravan's folder named in its
    // source doesn't exist yet, and it is the caravan's own one, so make none
    const src = actor._source?.folder;
    if (!folder && src && !game.folders.has(src)) return;
    if (!folder) {
      const parent = actor.folder;
      const deep = parent && parent.depth >= (CONST.FOLDER_MAX_DEPTH ?? 4);
      folder = await Folder.create({
        name: actor.name || "Караван", type: "Actor", color: "#4a453d",
        folder: deep ? parent.folder?.id ?? null : parent?.id ?? null,
        flags: { [sys]: { caravan: actor.id } },
      });
    }
    // the caravan may have been renamed while the folder was being made (a new sheet rolls or takes a name at once)
    if (folder && actor.name?.trim() && folder.name !== actor.name) await folder.update({ name: actor.name });
    if (folder && actor.folder?.id !== folder.id) await actor.update({ folder: folder.id });
  }

  /** @inheritdoc */
  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);

    // the Fate token of a fall to 0 HP: its card from the window that wrote it (the sheet's own card is held back there)
    const ko = options.pustKoFall;
    if (ko?.tag && KO_TAGS.delete(ko.tag)) {
      import("../applications/fate-card.mjs").then(({ postFateChange }) => postFateChange(this, ko.was, ko.now, { why: "за падіння до 0 ОЗ" }))
        .catch((err) => console.warn("Пустельники | 0 ОЗ: картка жетона", err));
    }
    if (!mine(userId)) return; // the user's main window only (helpers/main-window.mjs)
    // 0 ОЗ: the token lies «Unconscious»; 1 or more: it gets up (author, 2026-11-14)
    this.syncUnconscious();
    // a state's aspect deleted (a player got up, put the fire out…): its record goes at once, so the same aspect added again
    // later is only an aspect, not the old state back (author, 2026-11-20; rules/states.mjs)
    if (foundry.utils.hasProperty(changed, "system.situational") || foundry.utils.hasProperty(changed, "system.aspects")) this.#sweepStates();
    // a renamed caravan renames its own folder (the sheet saves with recursive: false, so the name comes wrapped, not as a string)
    if (this.type === "caravan" && "name" in changed) {
      const folder = game.folders.find((f) => f.type === "Actor" && f.getFlag(game.system.id, "caravan") === this.id);
      if (folder && folder.name !== this.name && this.name.trim()) folder.update({ name: this.name });
    }
    // ...and the tokens already on the scenes follow
    if ((WastelandersActor.TOKEN_TYPES.includes(this.type) || this.type === "place") && "name" in changed) WastelandersActor.renameTokens(this);
    // an enemy's card renamed or given a picture by hand: its own token follows (playtest 2026-12-01)
    if (this.type === "enemy" && ("name" in changed || (options.pustImgToToken && "img" in changed))) {
      WastelandersActor.syncEnemyToken(this, { name: "name" in changed, img: !!options.pustImgToToken && "img" in changed });
    }
    // a place's kind changed: its icon follows
    if (this.type === "place" && foundry.utils.hasProperty(changed, "system.kind")) WastelandersActor.syncPlaceTexture(this);
    // a caravan's token picture follows its transport
    if (this.type === "caravan" && foundry.utils.hasProperty(changed, "system.vehicle")) WastelandersActor.syncCaravanTexture(this);
    // the caravan has just taken more than half its HP of damage: the cargo carried now is damaged (author, 2026-11-14);
    // cargo loaded later stays whole, and a repair doesn't undo the mark (each row's «Пошк.» tick can)
    if (this.type === "caravan" && options.pustCargoHurt === false && cargoHurtAt(this.system.hp?.value, this.system.hp?.max)) {
      const ups = this.items.filter((i) => i.type === "cargo" && !i.system.engine?.hurt).map((i) => ({ _id: i.id, "system.engine.hurt": true }));
      if (ups.length) {
        this.updateEmbeddedDocuments("Item", ups);
        ui.notifications?.warn(`${foundry.utils.escapeHTML(this.name)}: караван отримав понад половину ОЗ шкоди — вантаж пошкоджено`);
      }
    }
  }

  /** The states whose aspect is gone are dropped from `flags.<system>.states` (by the user who changed the aspects) */
  #sweepStates() {
    const sys = game.system.id;
    const flag = this.getFlag(sys, "states");
    if (!Array.isArray(flag) || !flag.length || !this.isOwner) return;
    const texts = this.type === "character" ? (this.system.situational ?? []).map((a) => a.name) : (this.system.aspects ?? []).map((a) => a.t);
    const keep = activeStates(flag, texts);
    if (keep.length === flag.length) return;
    this.update(keep.length ? { [`flags.${sys}.states`]: keep } : { [`flags.${sys}.states`]: _del }).catch((err) => console.warn(err));
  }

  /** Tokens of a character on every scene take the character's name */
  static async renameTokens(actor) {
    for (const scene of game.scenes) {
      // only linked tokens: unlinked ones (the battle generator's enemies) carry names of their own
      const ups = scene.tokens.filter((t) => t.actorId === actor.id && t.actorLink && t.name !== actor.name).map((t) => ({ _id: t.id, name: actor.name }));
      if (ups.length) await scene.updateEmbeddedDocuments("Token", ups);
    }
  }

  /**
   * An enemy's name or picture changed on its card (author, 2026-12-01): the token of that card takes it, namesakes don't.
   * A token's own actor (unlinked, the usual enemy on a scene): that one token. A world actor: its prototype token
   * (tokens placed later) and its linked tokens; its unlinked tokens keep their own names and faces.
   */
  static async syncEnemyToken(actor, { name = false, img = false } = {}) {
    const up = {};
    if (name && actor.name) up.name = actor.name;
    if (img && actor.img) up["texture.src"] = actor.img;
    if (actor.isToken) {
      const tok = actor.token;
      if (tok && Object.entries(up).some(([k, v]) => foundry.utils.getProperty(tok, k) !== v)) await tok.update(up);
      return;
    }
    const proto = {};
    for (const [k, v] of Object.entries(up)) if (foundry.utils.getProperty(actor.prototypeToken, k) !== v) proto[`prototypeToken.${k}`] = v;
    if (Object.keys(proto).length) await actor.update(proto);
    if (!img) return; // names of linked tokens: renameTokens
    for (const scene of game.scenes) {
      const ups = scene.tokens.filter((t) => t.actorId === actor.id && t.actorLink && t.texture.src !== actor.img).map((t) => ({ _id: t.id, "texture.src": actor.img }));
      if (ups.length) await scene.updateEmbeddedDocuments("Token", ups);
    }
  }
}
