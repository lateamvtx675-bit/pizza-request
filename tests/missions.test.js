import { test } from "node:test";
import assert from "node:assert/strict";
import { Game, rolesFor } from "../server/game.js";
import { MISSIONS } from "../shared/missions.js";
function room({
  mission = "pizza",
  difficulty = "rush",
  humans = 1,
  rounds = 3,
} = {}) {
  let now = 1000;
  const g = new Game({ now: () => now });
  const { r, p } = g.create("Human 1", "h1");
  g.action(r, p, "setMission", mission);
  g.action(r, p, "setDifficulty", difficulty);
  g.action(r, p, "setRounds", rounds);
  for (let i = 2; i <= humans; i++) g.join(r.code, `Human ${i}`, `h${i}`);
  if (humans === 1) g.action(r, p, "fillBots");
  const advance = (ms) => {
    now += ms;
    g.tick();
  };
  const start = () => {
    r.players
      .filter((p) => !p.bot)
      .forEach((p) => g.action(r, p, "ready", true));
    g.start(r, p);
    advance(10000);
    advance(3000);
  };
  return { g, r, p, advance, start };
}
test("2 participants minimum : deux humains ou un humain et un bot, jamais un humain seul", () => {
  const { g, r, p } = room();
  assert.equal(r.players.length, 2);
  g.action(r, p, "removeBot", r.players[1].id);
  g.action(r, p, "ready", true);
  assert.throws(() => g.start(r, p), /2 à 6/);
  for (const n of [1, 2]) {
    const s = room({ humans: n });
    s.start();
    assert.equal(s.r.phase, "playing");
  }
  for (const control of ["ingredients", "quantity", "address", "submit", "ad"])
    assert.equal(
      rolesFor(2).filter((r) => r.controls.includes(control)).length,
      1,
    );
});
test("chaque mission génère une cible réalisable avec ses propres articles, sans fuite privée", () => {
  for (const mission of Object.values(MISSIONS)) {
    for (let i = 0; i < 8; i++) {
      const { g, r, p, start } = room({ mission: mission.id });
      start();
      assert.ok(
        r.target.ingredients.every((id) =>
          mission.items.some((item) => item.id === id),
        ),
      );
      assert.ok(mission.addresses[r.target.address]);
      assert.equal(g.view(r, p).target, undefined);
      const kinds = r.target.ingredients.map(
        (id) => mission.items.find((i) => i.id === id).kind,
      );
      if (mission.id === "movie") {
        assert.equal(kinds.filter((k) => k === "film").length, 1);
        assert.ok(kinds.filter((k) => k === "snack").length >= 1);
      }
      if (mission.id === "parcel") {
        assert.equal(kinds.filter((k) => k === "object").length, 1);
        assert.equal(kinds.filter((k) => k === "box").length, 1);
        assert.equal(kinds.filter((k) => k === "protection").length, 1);
      }
      const invalid = Object.values(MISSIONS).find((m) => m.id !== mission.id)
        .items[0].id;
      assert.throws(() => g.action(r, p, "ingredient", invalid), /Ingrédient/);
    }
  }
});
test("Rush : les bots aident, mais sans sélection humaine la manche se perd", () => {
  const { g, r, p, start, advance } = room();
  start();
  for (let i = 0; i < 10; i++) advance(1000);
  assert.deepEqual(r.cart.ingredients, []);
  for (let i = 10; i < 59; i++) advance(1000);
  assert.equal(r.phase, "playing");
  assert.notDeepEqual(r.cart.ingredients, r.target.ingredients);
  assert.equal(r.lastSubmitted, null);
  advance(1000);
  assert.equal(r.phase, "result");
  assert.equal(r.win, false);
  assert.equal(r.score.losses, 1);
  assert.equal(g.view(r, p).remaining, 0);
});
test("Rush : mauvaise validation coûte 8 secondes, validation humaine exacte gagne", () => {
  const { g, r, p, start, advance } = room();
  start();
  g.action(r, p, "submit");
  assert.equal(r.remaining, 52000);
  assert.equal(r.wrong, 1);
  advance(1800);
  for (const id of r.target.ingredients) g.action(r, p, "ingredient", id);
  g.action(r, p, "quantity", r.target.quantity);
  g.action(r, p, "address", r.target.address);
  g.action(r, p, "submit");
  assert.equal(r.win, true);
  assert.equal(r.score.wins, 1);
});
test("série 3 manches : missions enchaînées, 60/50/40 s, pénalités 8/9/10, score réel puis nouvelle série", () => {
  const s = room();
  const { g, r, p, start } = s;
  for (let i = 0; i < 3; i++) {
    start();
    assert.equal(r.round, i + 1);
    assert.equal(r.mission, ["pizza", "movie", "parcel"][i]);
    assert.equal(r.duration, [60000, 50000, 40000][i]);
    assert.equal(r.penalty, [8000, 9000, 10000][i]);
    g.finish(r, i !== 1, "Test");
    g.finish(r, true, "Doublon ignoré");
    if (i < 2) g.action(r, p, "replay");
  }
  assert.deepEqual(r.score, { wins: 2, losses: 1 });
  assert.equal(r.history.length, 3);
  assert.equal(r.history[1].win, false);
  g.action(r, p, "replay");
  assert.equal(r.round, 0);
  assert.deepEqual(r.score, { wins: 0, losses: 0 });
  assert.deepEqual(r.history, []);
});
test("5 manches : chrono strictement décroissant pour Rush et Chill, préférences verrouillées en jeu", () => {
  for (const difficulty of ["rush", "chill"]) {
    const { g, r, p, start } = room({ difficulty, rounds: 5 });
    let previous = Infinity;
    for (let i = 0; i < 5; i++) {
      start();
      assert.ok(r.duration < previous);
      previous = r.duration;
      assert.throws(() => g.action(r, p, "setRounds", 3), /lobby/);
      assert.throws(() => g.action(r, p, "setMission", "movie"), /lobby/);
      g.finish(r, true, "Test");
      if (i < 4) g.action(r, p, "replay");
    }
    assert.equal(r.duration, difficulty === "rush" ? 40000 : 70000);
  }
});
test("l’hôte choisit, tous les humains se remettent prêts, une mission inconnue est refusée", () => {
  const { g, r, p } = room({ humans: 2 });
  g.action(r, p, "ready", true);
  g.action(r, r.players[1], "ready", true);
  assert.throws(() => g.action(r, r.players[1], "setMission", "movie"), /hôte/);
  assert.throws(() => g.action(r, p, "setMission", "unknown"), /inconnue/);
  g.action(r, p, "setMission", "movie");
  assert.ok(r.players.every((p) => !p.ready));
});
test("Chill : le bot unique peut encore compléter et valider les trois missions", () => {
  for (const mission of Object.keys(MISSIONS)) {
    const { r, start, advance } = room({ difficulty: "chill", mission });
    start();
    for (let i = 0; i < 30 && r.phase === "playing"; i++) advance(1400);
    assert.equal(r.win, true, mission);
  }
});
