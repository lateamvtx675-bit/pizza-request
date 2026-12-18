import { randomInt, randomUUID } from "node:crypto";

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
  constructor({
    now = () => Date.now(),
    roundMs = 90000,
    briefMs = 10000,
    countMs = 3000,
    rotateMs = 6000,
    disconnectMs = 60000,
  } = {}) {
    Object.assign(this, {
      now,
      roundMs,
      briefMs,
      countMs,
      rotateMs,
      disconnectMs,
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
    if (r.players.length >= 6) throw Error("Ce salon est complet (6 joueurs).");
    if (
      r.players.some(
        (p) => p.name.toLocaleLowerCase("fr") === name.toLocaleLowerCase("fr"),
      )
    )
      throw Error("Ce pseudo est déjà pris dans le salon.");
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
  }
  start(r, p) {
    if (r.hostId !== p.id) throw Error("Seul l’hôte peut lancer.");
    if (r.phase !== "lobby") throw Error("La manche est déjà lancée.");
    if (r.players.length < 3 || r.players.some((p) => !p.connected || !p.ready))
      throw Error("Il faut 3 à 6 joueurs connectés et tous prêts.");
    const pool = [...INGREDIENTS];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const previous = r.target;
    r.target = {
      ingredients: pool
        .slice(0, randomInt(2, 5))
        .map((i) => i.id)
        .sort(),
      quantity: randomInt(1, 4),
      address: randomInt(ADDRESSES.length),
    };
    if (previous && JSON.stringify(previous) === JSON.stringify(r.target))
      r.target.quantity = (r.target.quantity % 3) + 1;
    r.cart = { ingredients: [], quantity: 1, address: null };
    r.lastSubmitted = null;
    r.remaining = this.roundMs;
    r.phase = "briefing";
    r.phaseLeft = this.briefMs;
    r.rotated = false;
    r.rotation = 0;
    r.promoDone = false;
    r.adDone = false;
    r.ad = false;
    r.wrong = 0;
    r.lastSubmit = -Infinity;
    r.events = [];
    r.stats = {};
    r.cursors = {};
    r.round++;
    r.lastTick = this.now();
    this.log(r, "La brigade prend son service.");
  }
  role(r, p) {
    return rolesFor(r.players.length)[
      (r.players.indexOf(p) + r.rotation) % r.players.length
    ];
  }
  finish(r, win, reason) {
    r.phase = "result";
    r.win = win;
    r.reason = reason;
    r.ad = false;
    r.prepared = copy(r.cart);
    this.log(r, win ? "La commande est acceptée. À table !" : reason);
  }
  action(r, p, type, value) {
    r.updated = this.now();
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
      r.players.forEach((p) => (p.ready = false));
      r.cursors = {};
      return;
    }
    if (r.phase !== "playing" || r.players.some((p) => !p.connected))
      throw Error("La partie est en pause.");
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
      if (!INGREDIENTS.some((i) => i.id === value))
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
      if (!Number.isInteger(value) || !ADDRESSES[value])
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
      if (ok) this.finish(r, true, "Commande parfaite !");
      else {
        r.wrong++;
        r.remaining = Math.max(0, r.remaining - 5000);
        this.log(r, `${p.name} a envoyé une commande refusée (−5 s).`);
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
      r.hostId = (r.players.find((x) => x.connected) || r.players[0])?.id;
    if (!["lobby", "result"].includes(r.phase))
      this.finish(
        r,
        false,
        `${p.name} a quitté la brigade. Rejouez avec l’équipe restante.`,
      );
    if (!r.players.length) this.rooms.delete(r.code);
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
      const elapsed = this.roundMs - r.remaining;
      if (!r.promoDone && elapsed >= 18000) {
        r.promoDone = true;
        r.cart.quantity = Math.min(4, r.cart.quantity + 1);
        r.notice = {
          id: randomUUID(),
          text: "Promo surprise : une pizza ajoutée au panier ! Vérifiez la quantité.",
          kind: "promo",
        };
        this.log(r, "La promotion a ajouté une pizza au panier.");
      }
      if (!r.rotated && r.remaining <= 45000) {
        r.rotated = true;
        r.rotation = 1;
        r.phase = "rotation";
        r.phaseLeft = this.rotateMs;
        r.cursors = {};
        this.log(r, "Les rôles ont tourné. Le panier est conservé.");
        continue;
      }
      if (!r.adDone && elapsed >= 60000) {
        r.adDone = true;
        r.ad = true;
        this.log(r, "Une publicité s’est invitée sur le bureau.");
      }
    }
  }
  view(r, p) {
    const v = {
      code: r.code,
      hostId: r.hostId,
      phase: r.phase,
      round: r.round,
      players: r.players.map(({ id, name, color, connected, ready }) => ({
        id,
        name,
        color,
        connected,
        ready,
      })),
      selfId: p.id,
      remaining: r.remaining ?? this.roundMs,
      phaseLeft: r.phaseLeft ?? 0,
      paused: r.players.filter((p) => !p.connected).map((p) => p.name),
      cart: r.cart,
      ad: r.ad,
      wrong: r.wrong ?? 0,
      notice: r.notice,
      cursors: r.cursors,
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
