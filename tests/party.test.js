import { test } from "node:test";
import assert from "node:assert/strict";
import { Game } from "../server/game.js";

function setup(n = 3) {
  let now = 1000;
  const game = new Game({ now: () => now });
  const { r, p } = game.create("Alice", "s1");
  if (n === 1) game.action(r, p, "fillBots");
  else
    for (let i = 1; i < n; i++) game.join(r.code, `Friend ${i}`, `s${i + 1}`);
  r.players.forEach((p) => game.action(r, p, "ready", true));
  game.start(r, p);
  const advance = (ms) => {
    now += ms;
    game.tick();
  };
  advance(10000);
  advance(3000);
  return { game, r, p, advance };
}

test("High Five : chaque joueur doit participer, un seul bonus de 5 s, aucun changement de panier", () => {
  const { game, r, p, advance } = setup();
  assert.throws(() => game.action(r, p, "highFive"), /10 secondes/);
  advance(10000);
  const cart = structuredClone(r.cart),
    remaining = r.remaining;
  game.action(r, p, "highFive");
  game.action(r, p, "highFive");
  assert.equal(r.boost.votes.length, 1);
  game.action(r, r.players[1], "highFive");
  assert.equal(r.remaining, remaining);
  game.action(r, r.players[2], "highFive");
  assert.equal(r.remaining, remaining + 5000);
  assert.equal(r.boost.used, true);
  assert.deepEqual(r.cart, cart);
  assert.throws(() => game.action(r, p, "highFive"), /déjà utilisé/);
  assert.equal(
    r.events.filter((e) => e.includes("réussi le High Five")).length,
    1,
  );
});

test("High Five expiré : zéro récompense, temporisation puis nouvel essai ; pauses figent la fenêtre", () => {
  const { game, r, p, advance } = setup();
  advance(10000);
  game.action(r, p, "highFive");
  advance(2000);
  game.disconnect("s2");
  const left = r.boost.left,
    remaining = r.remaining;
  advance(15000);
  assert.equal(r.boost.left, left);
  assert.equal(r.remaining, remaining);
  assert.throws(() => game.action(r, r.players[2], "highFive"), /pause/);
  game.resume(r.code, r.players[1].token, "resumed");
  advance(3000);
  assert.equal(r.boost.used, false);
  assert.deepEqual(r.boost.votes, []);
  assert.equal(r.boost.cooldown, 5000);
  assert.throws(() => game.action(r, p, "highFive"), /souffle/);
  advance(5000);
  game.action(r, p, "highFive");
  assert.equal(r.boost.left, 5000);
});

test("High Five solo : le bot répond à l’humain, jamais de bonus sans clic humain", () => {
  const { game, r, p, advance } = setup(1);
  advance(10000);
  assert.equal(r.boost.used, false);
  game.action(r, p, "highFive");
  advance(1200);
  assert.equal(r.boost.used, true);
  assert.equal(r.boost.gained, 5000);
  assert.equal(r.win, undefined);
});

test("réactions : liste fermée, limite de fréquence et expiration, sans toucher au panier ou au bon privé", () => {
  const { game, r, p, advance } = setup();
  const cart = structuredClone(r.cart);
  assert.throws(() => game.action(r, p, "signal", "__proto__"), /inconnue/);
  game.action(r, p, "signal", "help");
  assert.equal(r.reactions[0].playerId, p.id);
  assert.equal(r.reactions[0].text, "Au secours !");
  assert.throws(() => game.action(r, p, "signal", "wait"), /respirer/);
  assert.deepEqual(r.cart, cart);
  const other = r.players.find((p) => !game.role(r, p).knows.length);
  assert.equal(game.view(r, other).target, undefined);
  assert.deepEqual(game.view(r, other).role.private, {});
  advance(4000);
  assert.deepEqual(r.reactions, []);
});

test("activité partagée : auteur réel et article réellement modifié, expiration et remise à zéro", () => {
  const { game, r, advance } = setup();
  const p = r.players.find((p) =>
    game.role(r, p).controls.includes("ingredients"),
  );
  game.action(r, p, "ingredient", "tomate");
  assert.equal(r.liveAction.playerId, p.id);
  assert.equal(r.liveAction.text, "ajoute Tomates.");
  advance(3500);
  assert.equal(r.liveAction, null);
  game.finish(r, false, "Test");
  game.action(r, r.players[0], "replay");
  r.players.forEach((p) => game.action(r, p, "ready", true));
  game.start(r, r.players[0]);
  assert.deepEqual(r.reactions, []);
  assert.equal(r.boost.used, false);
});

test("étoiles : uniquement les victoires et vraies erreurs/secondes déterminent la note", () => {
  for (const [win, wrong, remaining, stars] of [
    [true, 0, 30000, 3],
    [true, 0, 3000, 2],
    [true, 1, 30000, 2],
    [true, 2, 2000, 1],
    [false, 0, 0, 0],
  ]) {
    const { game, r } = setup();
    r.remaining = remaining;
    r.wrong = wrong;
    game.finish(r, win, "Test");
    assert.equal(r.stars, stars);
    assert.equal(r.history[0].stars, stars);
    assert.equal(game.view(r, r.players[0]).stars, stars);
  }
});

test("Cart Goblin : chaque mission et chaque champ restent réparables, cible intacte et un seul sabotage", () => {
  for (const mission of ["pizza", "movie", "parcel"])
    for (let choice = 0; choice < 3; choice++) {
      const { game, r, p, advance } = setup();
      // Restart in the requested mission before its first timed perturbation.
      game.finish(r, false, "Test");
      game.action(r, p, "replay");
      game.action(r, p, "setMission", mission);
      r.players.forEach((p) => game.action(r, p, "ready", true));
      game.start(r, p);
      advance(10000);
      advance(3000);
      game.random = (n) => (n === 3 ? choice : 0);
      const target = structuredClone(r.target);
      r.cart = structuredClone(target);
      advance(r.duration * 0.2);
      assert.equal(
        r.sabotage.field,
        ["ingredients", "quantity", "address"][choice],
      );
      assert.deepEqual(r.target, target);
      assert.notDeepEqual(r.cart, target);
      assert.ok(r.cart.quantity >= 1 && r.cart.quantity <= 4);
      assert.ok(r.cart.address >= 0 && r.cart.address < 4);
      const owner = (control) =>
        r.players.find((p) => game.role(r, p).controls.includes(control));
      for (const id of new Set([...target.ingredients, ...r.cart.ingredients]))
        if (target.ingredients.includes(id) !== r.cart.ingredients.includes(id))
          game.action(r, owner("ingredients"), "ingredient", id);
      game.action(r, owner("quantity"), "quantity", target.quantity);
      game.action(r, owner("address"), "address", target.address);
      assert.deepEqual(r.cart, target);
      assert.equal(
        r.events.filter((e) => e.startsWith("Cart Goblin :")).length,
        1,
      );
      game.action(r, owner("submit"), "submit");
      assert.equal(r.win, true);
    }
});

test("exclusion : hôte seulement, pas soi-même, jeton invalidé et actions de l’exclu refusées", () => {
  const { game, r, p } = setup();
  const target = r.players[1];
  assert.throws(() => game.action(r, target, "kick", r.players[2].id), /hôte/);
  assert.throws(() => game.action(r, p, "kick", p.id), /autre joueur/);
  assert.throws(() => game.action(r, p, "kick", "unknown"), /autre joueur/);
  game.action(r, p, "kick", target.id);
  assert.equal(r.players.length, 2);
  assert.equal(r.phase, "result");
  assert.equal(r.win, false);
  assert.equal(r.hostId, p.id);
  assert.throws(() => game.resume(r.code, target.token, "back"), /expiré/);
  assert.throws(
    () => game.action(r, target, "signal", "help"),
    /plus dans ce salon/,
  );
  game.action(r, p, "replay");
  r.players.forEach((p) => game.action(r, p, "ready", true));
  game.start(r, p);
  assert.equal(r.phase, "briefing");
});
