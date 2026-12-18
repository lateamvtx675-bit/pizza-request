import { randomInt, randomUUID } from "node:crypto";
import { MISSIONS, DEFAULT_MISSION } from "../shared/missions.js";

export const INGREDIENTS = [
  { id: "mozza", name: "Mozzarella", icon: "🧀" },
  { id: "tomate", name: "Tomates", icon: "🍅" },
  { id: "champignon", name: "Champignons", icon: "🍄" },
  { id: "olive", name: "Olives", icon: "🫒" },
  { id: "poivron", name: "Poivrons", icon: "🫑" },
  { id: "ananas", name: "Ananas", icon: "🍍" },
  { id: "oignon", name: "Oignons", icon: "🧅" },
  { id: "basilic", name: "Basilic", icon: "🌿" },
];
export const ADDRESSES = [
  "12, rue du Canapé · Canapéville",
  "8, allée des Chaussettes · Canapéville",
  "42, avenue du Frigo · Canapéville",
  "3, impasse du Wi-Fi · Canapéville",
];
export const COLORS = [
  "#8056d9",
  "#e87332",
  "#24966b",
  "#da5185",
  "#397ecb",
  "#9c7829",
];
const copy = (x) => structuredClone(x);
export function rolesFor(n) {
  const role = (name, controls, knows) => ({ name, controls, knows });
  if (n === 2)
    return [
      role("Order Whisperer", ["address", "submit", "ad"], ["recette"]),
      role("Kitchen Boss", ["ingredients", "quantity"], ["adresse"]),
    ];
  if (n === 3)
    return [
      role("Order Whisperer", [], ["recette", "adresse"]),
      role("Kitchen Boss", ["ingredients", "quantity"], []),
      role("Delivery Boss", ["address", "submit", "ad"], []),
    ];
  if (n === 4)
    return [
      role("Order Whisperer", [], ["recette", "adresse"]),
      role("Kitchen Boss", ["ingredients", "quantity"], []),
      role("GPS Wizard", ["address"], []),
      role("Click Captain", ["submit", "ad"], []),
    ];
  const base = [
    role("Order Whisperer", [], ["recette", "adresse"]),
    role("Topping Artist", ["ingredients"], []),
    role("Pizza Counter", ["quantity"], []),
    role("GPS Wizard", ["address"], []),
    role("Click Captain", ["submit", "ad"], []),
  ];
  return n === 5
    ? base
    : [
        role("Recipe Keeper", [], ["recette"]),
        role("Address Keeper", [], ["adresse"]),
        ...base.slice(1),
      ];
}
export class Game {
  settings(r) {
    const stage = r.phase === "lobby" ? r.round : Math.max(0, r.round - 1);
    const base =
      r.difficulty === "rush" ? Math.min(this.roundMs, 60000) : this.roundMs;
    return {
      duration: Math.max(
        1000,
        Math.round((base - (20000 * stage) / (r.roundLimit - 1)) / 1000) * 1000,
      ),
      penalty: (r.difficulty === "rush" ? 8000 : 5000) + stage * 1000,
    };
  }
  constructor({
    now = () => Date.now(),
    roundMs = 90000,
    briefMs = 10000,
    countMs = 3000,
    rotateMs = 6000,
    disconnectMs = 60000,
    random = randomInt,
  } = {}) {
    Object.assign(this, {
      now,
      roundMs,
      briefMs,
      countMs,
      rotateMs,
      disconnectMs,
      random,
    });
    this.rooms = new Map();
  }
  create(name, socketId) {
    let code;
    do {
      code = Array.from(
        { length: 5 },
        () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[randomInt(32)],
      ).join("");
    } while (this.rooms.has(code));
    const r = {
      code,
      players: [],
      hostId: null,
      phase: "lobby",
      updated: this.now(),
      lastTick: this.now(),
      events: [],
      cursors: {},
      round: 0,
      mission: "pizza",
      difficulty: "rush",
      roundLimit: 3,
      missionRotation: true,
      score: { wins: 0, losses: 0 },
      history: [],
    };
    this.rooms.set(code, r);
    try {
      return this.join(code, name, socketId);
    } catch (e) {
      this.rooms.delete(code);
      throw e;
    }
  }
  join(code, name, socketId) {
    const r = this.rooms.get(String(code).trim().toUpperCase());
    if (!r) throw Error("Ce salon est introuvable. Vérifie le code.");
    name = String(name ?? "")
      .trim()
      .replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 18)
      throw Error("Choisis un pseudo de 2 à 18 caractères.");
    if (r.phase !== "lobby") throw Error("La partie a déjà commencé.");
    if (
      r.players.some(
        (p) => p.name.toLocaleLowerCase("fr") === name.toLocaleLowerCase("fr"),
      )
    )
      throw Error("Ce pseudo est déjà pris dans le salon.");
    if (r.players.length >= 6) {
      const bot = r.players.find((p) => p.bot);
      if (!bot) throw Error("Ce salon est complet (6 joueurs).");
      this.leave(r, bot);
    }
    const p = {
      id: randomUUID(),
      token: randomUUID(),
      name,
      socketId,
      connected: true,
      ready: false,
      color: COLORS.find((c) => !r.players.some((p) => p.color === c)),
    };
    r.players.push(p);
    r.hostId ??= p.id;
    r.updated = this.now();
    return { r, p };
  }
  resume(code, token, socketId) {
    const r = this.rooms.get(code);
    const p = r?.players.find((p) => p.token === token);
    if (!p) throw Error("Cette place a expiré. Rejoins un salon.");
    const previousSocket = p.socketId;
    p.socketId = socketId;
    p.connected = true;
    p.disconnectedAt = null;
    r.updated = this.now();
    r.lastTick = this.now();
    return { r, p, previousSocket };
  }
  log(r, text) {
    r.events.push(text);
    r.events = r.events.slice(-30);
    if (r.players.some((p) => p.bot && text.startsWith(`${p.name} `))) {
      r.botActivity ??= [];
      r.botActivity.push(text);
      r.botActivity = r.botActivity.slice(-4);
    }
  }
  addBot(r, host) {
    if (r.hostId !== host.id || host.bot || r.phase !== "lobby")
      throw Error("Seul l’hôte peut gérer les bots dans le lobby.");
    if (r.players.length >= 6) throw Error("Le salon est complet.");
    let number = 1;
    while (
      r.players.some((p) => p.name.toLowerCase() === `pizza bot ${number}`)
    )
      number++;
    const { p } = this.join(
      r.code,
      `Pizza Bot ${number}`,
      `bot:${randomUUID()}`,
    );
    p.bot = true;
    p.ready = true;
    return p;
  }
  shareBrief(r, p) {
    const role = this.role(r, p);
    if (!role.knows.length)
      throw Error("Ton rôle n’a pas de bon à transmettre.");
    let changed = false;
    if (role.knows.includes("recette") && !r.teamBrief.ingredients) {
      r.teamBrief.ingredients = copy(r.target.ingredients);
      r.teamBrief.quantity = r.target.quantity;
      changed = true;
    }
    if (role.knows.includes("adresse") && r.teamBrief.address === undefined) {
      r.teamBrief.address = r.target.address;
      changed = true;
    }
    if (changed) this.log(r, `${p.name} a transmis son bon à la brigade.`);
  }
  botTurn(r) {
    if (
      r.phase !== "playing" ||
      r.botsPaused ||
      r.players.some((p) => !p.connected)
    )
      return;
    for (const p of r.players) {
      if (!p.bot || this.now() < p.nextBotAt || r.phase !== "playing") continue;
      p.nextBotAt =
        this.now() +
        (r.difficulty === "rush" ? 2400 : 1400) +
        Math.max(0, r.round - 1) * 350;
      const role = this.role(r, p),
        brief = r.teamBrief;
      // Un bot ne lit que son propre bon et les informations transmises à l’équipe.
      if (role.knows.length) this.action(r, p, "shareBrief");
      const controls = role.controls;
      if (r.ad && controls.includes("ad")) {
        this.action(r, p, "closeAd");
        continue;
      }
      if (
        controls.includes("ingredients") &&
        brief.ingredients &&
        !(r.solo && r.difficulty === "rush")
      ) {
        const extra = r.cart.ingredients.find(
          (id) => !brief.ingredients.includes(id),
        );
        const missing = brief.ingredients.find(
          (id) => !r.cart.ingredients.includes(id),
        );
        if (extra || missing) {
          this.action(r, p, "ingredient", extra || missing);
          continue;
        }
      }
      if (
        controls.includes("quantity") &&
        brief.quantity !== undefined &&
        r.cart.quantity !== brief.quantity
      ) {
        this.action(r, p, "quantity", brief.quantity);
        continue;
      }
      if (
        controls.includes("address") &&
        brief.address !== undefined &&
        r.cart.address !== brief.address
      ) {
        this.action(r, p, "address", brief.address);
        continue;
      }
      if (
        controls.includes("submit") &&
        !(r.solo && r.difficulty === "rush") &&
        !r.ad &&
        this.now() - r.lastSubmit >= 1500 &&
        this.now() - r.cartChangedAt >= 1800 &&
        brief.ingredients &&
        brief.quantity === r.cart.quantity &&
        brief.address === r.cart.address &&
        JSON.stringify(brief.ingredients) === JSON.stringify(r.cart.ingredients)
      )
        this.action(r, p, "submit");
    }
  }
  start(r, p) {
    if (r.hostId !== p.id) throw Error("Seul l’hôte peut lancer.");
    if (r.phase !== "lobby") throw Error("La manche est déjà lancée.");
    if (r.players.length < 2 || r.players.some((p) => !p.connected || !p.ready))
      throw Error("Il faut 2 à 6 participants connectés et tous prêts.");
    const mission = MISSIONS[r.mission] || DEFAULT_MISSION;
    const pool = [...mission.items];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const previous = r.target;
    r.target = {
      ingredients: pool
        .slice(
          0,
          randomInt(
            Math.min(4, (r.difficulty === "rush" ? 3 : 2) + r.round),
            5,
          ),
        )
        .map((i) => i.id)
        .sort(),
      quantity: randomInt(1, 4),
      address: randomInt(mission.addresses.length),
    };
    if (r.mission === "movie")
      r.target.ingredients = [
        pool.find((i) => i.kind === "film").id,
        ...pool
          .filter((i) => i.kind === "snack")
          .slice(0, r.round > 0 ? 2 : randomInt(1, 3))
          .map((i) => i.id),
      ].sort();
    if (r.mission === "parcel")
      r.target.ingredients = [
        pool.find((i) => i.kind === "object").id,
        pool.find((i) => i.kind === "box").id,
        ...pool
          .filter((i) => i.kind === "protection")
          .slice(
            0,
            r.round >= 2
              ? 2
              : r.difficulty === "rush" || r.round > 0
                ? 1
                : randomInt(0, 2),
          )
          .map((i) => i.id),
      ].sort();
    if (previous && JSON.stringify(previous) === JSON.stringify(r.target))
      r.target.quantity = (r.target.quantity % 3) + 1;
    r.cart = { ingredients: [], quantity: 1, address: null };
    r.lastSubmitted = null;
    Object.assign(r, this.settings(r));
    r.remaining = r.duration;
    r.phase = "briefing";
    r.phaseLeft = this.briefMs;
    r.rotated = false;
    r.solo = r.players.filter((p) => !p.bot).length === 1;
    r.rotation = 0;
    r.roleOrder = r.players.map((p) => p.id);
    for (let i = r.roleOrder.length - 1; i > 0; i--) {
      const j = this.random(i + 1);
      [r.roleOrder[i], r.roleOrder[j]] = [r.roleOrder[j], r.roleOrder[i]];
    }
    r.botsPaused = false;
    r.botActivity = [];
    r.promoDone = false;
    r.adDone = false;
    r.ad = false;
    r.wrong = 0;
    r.lastSubmit = -Infinity;
    r.events = [];
    r.stats = {};
    r.teamBrief = {};
    r.notice = undefined;
    r.cartChangedAt = this.now();
    r.players.forEach((p, i) => {
      p.nextBotAt = this.now() + this.briefMs + this.countMs + 1600 + i * 350;
    });
    r.cursors = {};
    r.round++;
    r.lastTick = this.now();
    this.log(r, "La brigade prend son service.");
  }
  role(r, p) {
    if (r.solo) {
      if (!p.bot)
        return {
          name: (MISSIONS[r.mission] || DEFAULT_MISSION).soloRole,
          controls: ["ingredients", "quantity", "address", "submit", "ad"],
          knows: [],
        };
      const bots = r.roleOrder
        .map((id) => r.players.find((p) => p.id === id))
        .filter((p) => p.bot);
      const roles = rolesFor(bots.length + 1).slice(1);
      const role =
        bots.length === 1
          ? {
              name: "Buddy Bot",
              controls: ["ingredients", "quantity", "address", "submit", "ad"],
              knows: ["recette", "adresse"],
            }
          : roles[bots.indexOf(p)];
      if (role.controls.includes("ingredients")) role.knows.push("recette");
      if (
        role.controls.includes("address") &&
        !roles.some((role) => role.knows.includes("adresse"))
      )
        role.knows.push("adresse");
      return {
        ...role,
        name:
          (MISSIONS[r.mission] || DEFAULT_MISSION).roleNames[role.name] ||
          role.name,
      };
    }
    const role = rolesFor(r.players.length)[
      (r.roleOrder.indexOf(p.id) + r.rotation) % r.players.length
    ];
    return {
      ...role,
      name:
        (MISSIONS[r.mission] || DEFAULT_MISSION).roleNames[role.name] ||
        role.name,
    };
  }
  finish(r, win, reason) {
    if (r.phase === "result") return;
    r.phase = "result";
    r.win = win;
    r.reason = reason;
    r.ad = false;
    r.prepared = copy(r.cart);
    r.score[win ? "wins" : "losses"]++;
    r.history.push({
      round: r.round,
      mission: r.mission,
      win,
      remaining: r.remaining,
      wrong: r.wrong,
    });
    this.log(r, win ? (MISSIONS[r.mission] || DEFAULT_MISSION).win : reason);
  }
  action(r, p, type, value) {
    r.updated = this.now();
    if (
      [
        "setDifficulty",
        "setMission",
        "setRounds",
        "setMissionRotation",
      ].includes(type)
    ) {
      if (p.id !== r.hostId || p.bot || r.phase !== "lobby")
        throw Error("Seul l’hôte peut choisir dans le lobby.");
      if (type === "setDifficulty") {
        if (!["rush", "chill"].includes(value)) throw Error("Niveau inconnu.");
        r.difficulty = value;
      } else if (type === "setMission") {
        if (!Object.hasOwn(MISSIONS, value)) throw Error("Mission inconnue.");
        r.mission = value;
      } else if (type === "setRounds") {
        if (r.round !== 0 || ![3, 5].includes(value))
          throw Error("Choisis 3 ou 5 manches avant la série.");
        r.roundLimit = value;
      } else {
        if (typeof value !== "boolean") throw Error("Choix invalide.");
        r.missionRotation = value;
      }
      r.players.forEach((p) => (p.ready = !!p.bot));
      return;
    }
    if (type === "addBot" || type === "fillBots") {
      this.addBot(r, p);
      if (type === "fillBots") while (r.players.length < 2) this.addBot(r, p);
      return;
    }
    if (type === "removeBot") {
      if (r.hostId !== p.id || p.bot || r.phase !== "lobby")
        throw Error("Seul l’hôte peut retirer un bot dans le lobby.");
      const bot = r.players.find((x) => x.id === value && x.bot);
      if (!bot) throw Error("Bot introuvable.");
      this.leave(r, bot);
      return;
    }
    if (type === "ready") {
      if (r.phase !== "lobby") throw Error("Le lobby est fermé.");
      p.ready = !!value;
      return;
    }
    if (type === "start") return this.start(r, p);
    if (type === "replay") {
      if (r.hostId !== p.id || r.phase !== "result")
        throw Error("Seul l’hôte peut relancer après le résultat.");
      r.phase = "lobby";
      if (r.round >= r.roundLimit) {
        r.round = 0;
        r.score = { wins: 0, losses: 0 };
        r.history = [];
      } else if (r.missionRotation) {
        const ids = Object.keys(MISSIONS);
        r.mission = ids[(ids.indexOf(r.mission) + 1) % ids.length];
      }
      r.players.forEach((p) => (p.ready = !!p.bot));
      r.teamBrief = {};
      r.notice = undefined;
      r.cursors = {};
      return;
    }
    if (r.phase !== "playing" || r.players.some((p) => !p.connected))
      throw Error("La partie est en pause.");
    if (type === "toggleBots") {
      if (!r.solo || p.bot || p.id !== r.hostId)
        throw Error("Cette commande est réservée au joueur solo.");
      r.botsPaused = !r.botsPaused;
      this.log(
        r,
        `${p.name} a ${r.botsPaused ? "mis les bots en pause" : "relancé les bots"}.`,
      );
      return;
    }
    if (type === "shareBrief") {
      if (!r.players.some((p) => p.bot))
        throw Error("Le partage de bon est réservé aux parties avec bots.");
      return this.shareBrief(r, p);
    }
    const permission = {
      ingredient: "ingredients",
      quantity: "quantity",
      address: "address",
      submit: "submit",
      closeAd: "ad",
    }[type];
    if (!permission || !this.role(r, p).controls.includes(permission))
      throw Error("Ton rôle ne contrôle pas cette action.");
    if (type === "ingredient") {
      if (
        !(MISSIONS[r.mission] || DEFAULT_MISSION).items.some(
          (i) => i.id === value,
        )
      )
        throw Error("Ingrédient inconnu.");
      const a = r.cart.ingredients;
      const i = a.indexOf(value);
      i < 0 ? a.push(value) : a.splice(i, 1);
      a.sort();
    }
    if (type === "quantity") {
      if (!Number.isInteger(value) || value < 1 || value > 4)
        throw Error("Quantité invalide.");
      if (r.cart.quantity === value) return;
      r.cart.quantity = value;
    }
    if (type === "address") {
      if (
        !Number.isInteger(value) ||
        !(MISSIONS[r.mission] || DEFAULT_MISSION).addresses[value]
      )
        throw Error("Adresse invalide.");
      if (r.cart.address === value) return;
      r.cart.address = value;
    }
    if (type === "closeAd") {
      if (!r.ad) return;
      r.ad = false;
      this.log(r, `${p.name} a chassé la publicité.`);
      return;
    }
    if (type === "submit") {
      if (r.ad) throw Error("Ferme la publicité avant de commander.");
      if (this.now() - r.lastSubmit < 1500)
        throw Error("Un instant, le four réfléchit…");
      r.lastSubmit = this.now();
      r.lastSubmitted = copy(r.cart);
      const ok =
        r.target.quantity === r.cart.quantity &&
        r.target.address === r.cart.address &&
        JSON.stringify(r.target.ingredients) ===
          JSON.stringify(r.cart.ingredients);
      if (ok)
        this.finish(r, true, (MISSIONS[r.mission] || DEFAULT_MISSION).win);
      else {
        r.wrong++;
        r.remaining = Math.max(0, r.remaining - r.penalty);
        this.log(
          r,
          `${p.name} a envoyé une commande refusée (−${r.penalty / 1000} s).`,
        );
        r.notice = {
          id: randomUUID(),
          text: "Commande refusée : vérifiez votre bon !",
          kind: "error",
        };
        if (!r.remaining) this.finish(r, false, "Le temps est écoulé.");
      }
      return;
    }
    const key = `${p.id}:${type}`;
    r.cartChangedAt = this.now();
    r.stats[key] = (r.stats[key] || 0) + 1;
    const verb = {
      ingredient: "a modifié la garniture",
      quantity: "a changé la quantité",
      address: "a changé l’adresse",
    }[type];
    this.log(r, `${p.name} ${verb}.`);
  }
  disconnect(socketId) {
    for (const r of this.rooms.values()) {
      const p = r.players.find((p) => p.socketId === socketId);
      if (p) {
        p.connected = false;
        p.disconnectedAt = this.now();
        delete r.cursors[p.id];
        r.updated = this.now();
      }
    }
  }
  leave(r, p) {
    r.players = r.players.filter((x) => x !== p);
    delete r.cursors[p.id];
    if (r.hostId === p.id)
      r.hostId = (
        r.players.find((x) => !x.bot && x.connected) ||
        r.players.find((x) => !x.bot)
      )?.id;
    if (!["lobby", "result"].includes(r.phase))
      this.finish(
        r,
        false,
        `${p.name} a quitté la brigade. Rejouez avec l’équipe restante.`,
      );
    if (!r.players.some((p) => !p.bot)) this.rooms.delete(r.code);
  }
  tick() {
    const now = this.now();
    for (const r of this.rooms.values()) {
      for (const p of [...r.players])
        if (!p.connected && now - p.disconnectedAt >= this.disconnectMs)
          this.leave(r, p);
      if (now - r.updated > 30 * 60 * 1000) {
        this.rooms.delete(r.code);
        continue;
      }
      const dt = Math.max(0, now - r.lastTick);
      r.lastTick = now;
      if (r.players.some((p) => !p.connected)) continue;
      if (["briefing", "countdown", "rotation"].includes(r.phase)) {
        r.phaseLeft -= dt;
        if (r.phaseLeft <= 0) {
          if (r.phase === "briefing") {
            r.phase = "countdown";
            r.phaseLeft = this.countMs;
          } else r.phase = "playing";
        }
        continue;
      }
      if (r.phase !== "playing") continue;
      r.remaining = Math.max(0, r.remaining - dt);
      if (!r.remaining) {
        this.finish(r, false, "Le temps est écoulé.");
        continue;
      }
      const elapsed = r.duration - r.remaining;
      if (!r.promoDone && elapsed >= r.duration * 0.2) {
        r.promoDone = true;
        r.cart.quantity = Math.min(4, r.cart.quantity + 1);
        r.notice = {
          id: randomUUID(),
          text: `Promo surprise : vérifiez la quantité de ${(MISSIONS[r.mission] || DEFAULT_MISSION).plural} dans le panier !`,
          kind: "promo",
        };
        this.log(r, `La promotion a modifié la quantité du panier.`);
      }
      if (!r.solo && !r.rotated && r.remaining <= r.duration / 2) {
        r.rotated = true;
        r.rotation = (r.rotation + 1) % r.players.length;
        r.phase = "rotation";
        r.phaseLeft = this.rotateMs;
        r.cursors = {};
        this.log(r, "Les rôles ont tourné. Le panier est conservé.");
        continue;
      }
      if (!r.adDone && elapsed >= (r.duration * 2) / 3) {
        r.adDone = true;
        r.ad = true;
        this.log(r, "Une publicité s’est invitée sur le bureau.");
      }
      this.botTurn(r);
    }
  }
  view(r, p) {
    const v = {
      code: r.code,
      hostId: r.hostId,
      phase: r.phase,
      round: r.round,
      roundLimit: r.roundLimit,
      score: r.score,
      history: r.history,
      missionRotation: r.missionRotation,
      players: r.players.map(({ id, name, color, connected, ready, bot }) => ({
        id,
        name,
        color,
        connected,
        ready,
        bot: !!bot,
      })),
      selfId: p.id,
      remaining:
        r.remaining ??
        (r.difficulty === "rush"
          ? Math.min(this.roundMs, 60000)
          : this.roundMs),
      duration: r.phase === "lobby" ? this.settings(r).duration : r.duration,
      mission: r.mission,
      difficulty: r.difficulty,
      penalty: r.phase === "lobby" ? this.settings(r).penalty : r.penalty,
      phaseLeft: r.phaseLeft ?? 0,
      paused: r.players.filter((p) => !p.connected).map((p) => p.name),
      cart: r.cart,
      ad: r.ad,
      wrong: r.wrong ?? 0,
      notice: r.notice,
      cursors: r.cursors,
      teamBrief: r.teamBrief,
      solo: !!r.solo,
      botsPaused: !!r.botsPaused,
      botActivity: r.botActivity || [],
    };
    if (!["lobby", "result"].includes(r.phase)) {
      v.owners = Object.fromEntries(
        r.players.flatMap((player) =>
          this.role(r, player).controls.map((c) => [c, player.name]),
        ),
      );
      const role = this.role(r, p);
      v.role = {
        ...role,
        private: {
          ...(role.knows.includes("recette")
            ? { ingredients: r.target.ingredients, quantity: r.target.quantity }
            : {}),
          ...(role.knows.includes("adresse")
            ? { address: r.target.address }
            : {}),
        },
      };
    }
    if (r.phase === "result") {
      Object.assign(v, {
        target: r.target,
        lastSubmitted: r.lastSubmitted,
        prepared: r.prepared,
        win: r.win,
        reason: r.reason,
        events: r.events,
        highlights: Object.entries(r.stats)
          .map(([k, n]) => {
            const [id, type] = k.split(":");
            const name =
              r.players.find((p) => p.id === id)?.name ?? "Un joueur";
            return `${name} ${type === "quantity" ? "a changé la quantité" : type === "address" ? "a changé l’adresse" : "a modifié la garniture"} ${n} fois.`;
          })
          .sort((a, b) => b.length - a.length)
          .slice(0, 4),
      });
    }
    return v;
  }
}
