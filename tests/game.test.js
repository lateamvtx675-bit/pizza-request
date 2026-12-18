import { test } from "node:test";
import assert from "node:assert/strict";
import { Game, rolesFor, INGREDIENTS, ADDRESSES } from "../server/game.js";
function setup(n = 3) {
  let now = 1000;
  const g = new Game({ now: () => now });
  const { r, p } = g.create("Joueur 1", "s1");
  g.action(r,p,'setDifficulty','chill');
  for (let i = 2; i <= n; i++) g.join(r.code, `Joueur ${i}`, `s${i}`);
  r.players.forEach((p) => g.action(r, p, "ready", true));
  g.start(r, p);
  r.roleOrder = r.players.map((p) => p.id); // Ordre stable pour isoler les règles de chaque test.
  const advance = (ms) => {
    now += ms;
    g.tick();
  };
  advance(10000);
  advance(3000);
  return { g, r, p, advance };
}
test("répartition 3 à 6 : chaque commande a exactement un responsable, informations complètes", () => {
  for (let n = 2; n <= 6; n++) {
    const roles = rolesFor(n);
    assert.equal(roles.length, n);
    for (const key of ["ingredients", "quantity", "address", "submit", "ad"])
      assert.equal(roles.filter((r) => r.controls.includes(key)).length, 1);
    for (const key of ["recette", "adresse"])
      assert.equal(roles.filter((r) => r.knows.includes(key)).length, 1);
  }
});
test("tirage des rôles : permutation contrôlable, hôte sans privilège, rotation conserve cette attribution", () => {
  function draw(random) {
    const g = new Game({ random });
    const { r, p } = g.create("Host", "h");
    g.join(r.code, "Friend 1", "f1");
    g.join(r.code, "Friend 2", "f2");
    r.players.forEach((p) => g.action(r, p, "ready", true));
    g.start(r, p);
    return { g, r, p };
  }
  const a = draw((max) => max - 1),
    b = draw(() => 0);
  assert.deepEqual(
    a.r.roleOrder,
    a.r.players.map((p) => p.id),
  );
  assert.ok(a.g.role(a.r, a.p).knows.includes("recette"));
  assert.ok(b.g.role(b.r, b.p).controls.includes("submit"));
  assert.equal(new Set(b.r.roleOrder).size, 3);
  assert.equal(new Set(b.r.players.map((p) => b.g.role(b.r, p).name)).size, 3);
  const before = b.g.role(b.r, b.p).name;
  b.r.rotation = 1;
  assert.notEqual(b.g.role(b.r, b.p).name, before);
});
test("cible réalisable et secrets absents des vues non autorisées", () => {
  for (let n = 3; n <= 6; n++) {
    const { g, r } = setup(n);
    assert.ok(
      r.target.ingredients.length >= 2 && r.target.ingredients.length <= 4,
    );
    assert.ok(
      r.target.ingredients.every((id) => INGREDIENTS.some((i) => i.id === id)),
    );
    assert.ok(r.target.quantity >= 1 && r.target.quantity <= 3);
    assert.ok(ADDRESSES[r.target.address]);
    for (const p of r.players) {
      const v = g.view(r, p);
      assert.equal(v.target, undefined);
      assert.equal(v.players[0].token, undefined);
      if (!v.role.knows.includes("recette"))
        assert.equal(v.role.private.ingredients, undefined);
      if (!v.role.knows.includes("adresse"))
        assert.equal(v.role.private.address, undefined);
    }
  }
});
test("refus serveur, quantité invalide, validation refusée et anti double clic", () => {
  const { g, r, p } = setup();
  assert.throws(() => g.action(r, p, "quantity", 2), /rôle/);
  assert.throws(() => g.action(r, r.players[1], "quantity", 5), /invalide/);
  g.action(r, r.players[2], "submit");
  assert.equal(r.wrong, 1);
  assert.equal(r.remaining, 85000);
  assert.throws(() => g.action(r, r.players[2], "submit"), /instant/);
  assert.equal(r.wrong, 1);
});
test("promotion réparable, rotation conserve le panier, pause sans décompte puis publicité", () => {
  const { g, r, advance } = setup();
  advance(18000);
  assert.equal(r.cart.quantity, 2);
  g.action(r, r.players[1], "quantity", 1);
  const before = structuredClone(r.cart);
  advance(27000);
  assert.equal(r.phase, "rotation");
  assert.deepEqual(r.cart, before);
  const old = g.role(r, r.players[0]);
  assert.ok(old.controls.includes("ingredients"));
  advance(6000);
  assert.equal(r.phase, "playing");
  assert.equal(r.remaining, 45000);
  advance(15000);
  assert.equal(r.ad, true);
  assert.throws(() => g.action(r, r.players[2], "closeAd"), /rôle/);
  const validator = r.players.find((p) =>
    g.role(r, p).controls.includes("submit"),
  );
  g.action(r, validator, "closeAd");
  assert.equal(r.ad, false);
  assert.equal(r.events.filter((e) => e.includes("promotion")).length, 1);
});
test("victoire exacte, résultat et nouvelle cible après un passage par le lobby", () => {
  const { g, r, p } = setup();
  r.cart = structuredClone(r.target);
  g.action(r, r.players[2], "submit");
  assert.equal(r.win, true);
  const v = g.view(r, p);
  assert.deepEqual(v.target, r.target);
  assert.deepEqual(v.lastSubmitted, r.target);
  g.action(r, p, "replay");
  assert.equal(r.phase, "lobby");
  assert.ok(r.players.every((p) => !p.ready));
  r.players.forEach((p) => g.action(r, p, "ready", true));
  g.start(r, p);
  assert.equal(r.round, 2);
  assert.equal(r.wrong, 0);
  assert.deepEqual(r.cart, { ingredients: [], quantity: 1, address: null });
});
test("déconnexion fige le jeu, reconnexion récupère la place et le rôle", () => {
  const { g, r, p, advance } = setup();
  const role = g.role(r, p);
  g.disconnect("s1");
  advance(20000);
  assert.equal(r.remaining, 90000);
  const resumed = g.resume(r.code, p.token, "new-s1");
  assert.equal(resumed.p, p);
  assert.deepEqual(g.role(r, p), role);
  advance(1000);
  assert.equal(r.remaining, 89000);
});
test("départ définitif transfère l’hôte et termine une manche sans rôle orphelin", () => {
  const { g, r, p, advance } = setup();
  g.disconnect("s1");
  advance(60000);
  assert.equal(r.phase, "result");
  assert.equal(r.win, false);
  assert.notEqual(r.hostId, p.id);
  assert.equal(r.players.length, 2);
});
test("zéro seconde termine en défaite, même après pénalité", () => {
  const { g, r, advance } = setup();
  advance(89000);
  assert.equal(r.phase, "rotation");
  advance(6000);
  advance(1000);
  assert.equal(r.phase, "result");
  assert.equal(r.win, false);
  assert.equal(r.remaining, 0);
});
test("codes, pseudonymes, bornes du lobby et nettoyage", () => {
  let now = 0;
  const g = new Game({ now: () => now });
  assert.throws(() => g.join("FAUX", "Bob", "b"), /introuvable/);
  const { r, p } = g.create("Bob", "a");
  assert.throws(() => g.join(r.code, "bob", "b"), /déjà pris/);
  assert.throws(() => g.start(r, p), /2 à 6/);
  for (let n = 2; n <= 6; n++) g.join(r.code, `Nom ${n}`, `s${n}`);
  assert.throws(() => g.join(r.code, "Sept", "s7"), /complet/);
  now = 31 * 60 * 1000;
  g.tick();
  assert.equal(g.rooms.size, 0);
});
