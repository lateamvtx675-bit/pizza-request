import { test } from "node:test";
import assert from "node:assert/strict";
import { Game } from "../server/game.js";
function setup(humans = 1, bots = 3 - humans) {
  let now = 1000;
  const g = new Game({ now: () => now });
  const { r, p } = g.create("Human 1", "h1");
  g.action(r,p,'setDifficulty','chill');
  for (let i = 2; i <= humans; i++) g.join(r.code, `Human ${i}`, `h${i}`);
  for (let i = 0; i < bots; i++) g.action(r, p, "addBot");
  const advance = (ms) => {
    now += ms;
    g.tick();
  };
  return { g, r, p, advance };
}
function start(s) {
  s.r.players
    .filter((p) => !p.bot)
    .forEach((p) => s.g.action(s.r, p, "ready", true));
  s.g.start(s.r, s.p);
  if (!s.r.solo) s.r.roleOrder = s.r.players.map((p) => p.id);
  s.advance(10000);
  s.advance(3000);
}
test("hôte uniquement, limite 6, retrait lobby uniquement, bots prêts", () => {
  const s = setup(2, 1);
  const { g, r, p } = s;
  assert.throws(() => g.action(r, r.players[1], "addBot"), /hôte/);
  assert.throws(
    () => g.action(r, r.players[1], "removeBot", r.players[2].id),
    /hôte/,
  );
  assert.equal(r.players[2].ready, true);
  g.action(r, p, "removeBot", r.players[2].id);
  g.action(r, p, "fillBots");
  assert.equal(r.players.length, 3);
  while (r.players.length < 6) g.action(r, p, "addBot");
  assert.throws(() => g.action(r, p, "addBot"), /complet/);
  start(s);
  assert.throws(() => g.action(r, p, "removeBot", r.players[2].id), /lobby/);
});
test("solo : tous les boutons humains sont actifs, les bots préparent et gagnent sans attendre la rotation", () => {
  const s = setup();
  const { g, r, p, advance } = s;
  start(s);
  assert.deepEqual(g.role(r, p).controls, [
    "ingredients",
    "quantity",
    "address",
    "submit",
    "ad",
  ]);
  assert.deepEqual(r.teamBrief, {});
  advance(4000);
  assert.deepEqual(r.teamBrief, r.target);
  for (let i = 0; i < 12 && r.phase === "playing"; i++) advance(1500);
  assert.equal(r.win, true);
  assert.ok(r.events.some((e) => e.includes("transmis")));
  assert.ok(r.events.some((e) => e.includes("Pizza Bot")));
  assert.ok(r.remaining > 45000);
  assert.ok(r.botActivity.some((e) => e.includes("garniture")));
});
test("deux humains : les bots attendent les infos du lecteur, partage vérifié par rôle", () => {
  const s = setup(2, 1);
  const { g, r, p, advance } = s;
  start(s);
  advance(5000);
  assert.deepEqual(r.teamBrief, {});
  assert.equal(r.cart.address, null);
  assert.throws(() => g.action(r, r.players[1], "shareBrief"), /bon/);
  g.action(r, p, "shareBrief", { ingredients: ["fake"] });
  assert.deepEqual(r.teamBrief, r.target);
  const chef = r.players[1];
  for (const id of r.target.ingredients) g.action(r, chef, "ingredient", id);
  g.action(r, chef, "quantity", r.target.quantity);
  for (let i = 0; i < 4; i++) advance(1500);
  assert.equal(r.win, true);
});
test("pause déconnexion et rotation : aucun bot ne joue pendant les pauses, nouvelles permissions appliquées", () => {
  const s = setup(2, 1);
  const { g, r, p, advance } = s;
  start(s);
  g.disconnect("h1");
  advance(10000);
  assert.deepEqual(r.teamBrief, {});
  assert.equal(r.remaining, 90000);
  g.resume(r.code, p.token, "h-new");
  advance(4000);
  const initial = g.role(r, p).name;
  advance(41000);
  assert.equal(r.phase, "rotation");
  assert.notEqual(g.role(r, p).name, initial);
  const cart = structuredClone(r.cart);
  advance(3000);
  assert.deepEqual(r.cart, cart);
  assert.equal(r.remaining, 45000);
  advance(3000);
  advance(1500);
  assert.ok(g.role(r, p).controls.includes("ingredients"));
  const validatorBot = r.players.find(
    (p) => p.bot && g.role(r, p).knows.includes("recette"),
  );
  assert.ok(validatorBot);
});
test("solo : pause des bots conserve tous les boutons et aucune rotation ne retire les commandes", () => {
  const s = setup();
  const { g, r, p, advance } = s;
  start(s);
  g.action(r, p, "toggleBots");
  g.action(r, p, "address", 0);
  const cart = structuredClone(r.cart);
  advance(46000);
  assert.deepEqual(r.cart, { ...cart, quantity: cart.quantity + 1 });
  assert.equal(r.phase, "playing");
  assert.ok(g.role(r, p).controls.includes("submit"));
  assert.equal(r.rotated, false);
  g.action(r, p, "toggleBots");
  for (let i = 0; i < 15 && r.phase === "playing"; i++) advance(1400);
  assert.equal(r.win, true);
});
test("rejeu : bots prêts, informations et stats réinitialisées, seul un humain devient hôte", () => {
  const s = setup(2, 2);
  const { g, r, p } = s;
  start(s);
  g.finish(r, false, "Test");
  g.action(r, p, "replay");
  assert.ok(r.players.filter((p) => p.bot).every((p) => p.ready));
  assert.ok(r.players.filter((p) => !p.bot).every((p) => !p.ready));
  assert.deepEqual(r.teamBrief, {});
  const nextHuman = r.players[1];
  g.leave(r, p);
  assert.equal(r.hostId, nextHuman.id);
  g.leave(r, nextHuman);
  assert.equal(g.rooms.has(r.code), false);
});
test("un humain peut prendre une place de bot dans un lobby complet", () => {
  const { g, r } = setup(1, 5);
  const botCount = r.players.filter((p) => p.bot).length;
  g.join(r.code, "New friend", "new-human");
  assert.equal(r.players.length, 6);
  assert.equal(r.players.filter((p) => p.bot).length, botCount - 1);
});
