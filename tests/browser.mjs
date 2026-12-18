import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
await fs.mkdir("test-results", { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const contexts = await Promise.all([
  browser.newContext({ viewport: { width: 1440, height: 1000 } }),
  browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  }),
  browser.newContext({ viewport: { width: 1280, height: 950 } }),
]);
const pages = await Promise.all(contexts.map((c) => c.newPage()));
const errors = [];
for (const p of pages) p.on("pageerror", (e) => errors.push(e.message));
const state = (p) => p.evaluate(() => window.qaState);
async function attach(p) {
  await p.evaluate(async () => {
    const { socket } = await import("/src/socket.ts");
    window.qaSocket = socket;
    socket.on("state", (s) => (window.qaState = s));
  });
}
const waitPhase = (p, phase, timeout = 100000) =>
  p.waitForFunction((phase) => window.qaState?.phase === phase, phase, {
    timeout,
  });
const send = (p, type, value) =>
  p.evaluate(
    ({ type, value }) =>
      new Promise((resolve) =>
        window.qaSocket.emit("action", { type, value }, resolve),
      ),
    { type, value },
  );
const log = (s) => console.log(new Date().toISOString(), s);
try {
  await Promise.all(
    pages.map(async (p) => {
      await p.goto("http://localhost:3000");
      await attach(p);
    }),
  );
  await pages[0].screenshot({
    path: "test-results/01-accueil-desktop.png",
    fullPage: true,
  });
  await pages[1].screenshot({
    path: "test-results/02-accueil-mobile.png",
    fullPage: true,
  });
  await pages[0].locator("#nickname").fill("Léa");
  await pages[0]
    .getByRole("button", { name: "Créer un salon →", exact: true })
    .click();
  await pages[0].waitForFunction(() => window.qaState?.code);
  const code = (await state(pages[0])).code;
  for (let i = 1; i < 3; i++) {
    await pages[i]
      .getByRole("button", { name: "Rejoindre", exact: true })
      .click();
    await pages[i].locator("#nickname").fill(["", "Max", "Jo"][i]);
    await pages[i].locator("#room-code").fill(code);
    await pages[i]
      .getByRole("button", { name: "Rejoindre le salon →" })
      .click();
    await pages[i].waitForFunction(
      (n) => window.qaState?.players.length === n,
      i + 1,
    );
  }
  await pages[0].waitForFunction(() => window.qaState?.players.length === 3);
  await pages[0].screenshot({
    path: "test-results/03-lobby.png",
    fullPage: true,
  });
  await pages[0].getByRole("button", { name: /Chill ·/ }).click();
  for (const p of pages)
    await p
      .getByRole("button", { name: "Je suis prêt !", exact: true })
      .click();
  await pages[0].getByRole("button", { name: "Lancer la mission →" }).click();
  await waitPhase(pages[0], "playing");
  const first = await Promise.all(pages.map(state));
  const readerIndex = first.findIndex((s) => s.role.knows.includes("recette"));
  const firstChef = first.findIndex((s) =>
    s.role.controls.includes("ingredients"),
  );
  const firstValidator = first.findIndex((s) =>
    s.role.controls.includes("submit"),
  );
  assert.equal(new Set(first.map((s) => s.role.name)).size, 3);
  assert.ok(first[readerIndex].role.private.ingredients);
  assert.equal(first[firstChef].role.private.ingredients, undefined);
  assert.equal(first[firstValidator].role.private.address, undefined);
  assert.ok(
    first.every(
      (s) => s.target === undefined && s.players.every((p) => !p.token),
    ),
  );
  const refused = await send(pages[readerIndex], "quantity", 3);
  assert.equal(refused.ok, false);
  assert.match(refused.error, /rôle/);
  log("3 sessions, rôles distincts et permission serveur vérifiés.");
  await pages[firstChef]
    .getByRole("button", { name: "Ajouter une pizza" })
    .click();
  await pages[0].waitForFunction(() => window.qaState.cart.quantity === 2);
  await pages[2].waitForFunction(() => window.qaState.cart.quantity === 2);
  await pages[firstValidator]
    .getByRole("button", { name: "Commander →", exact: true })
    .click();
  await pages[0].waitForFunction(() => window.qaState.wrong === 1);
  assert.ok((await state(pages[0])).remaining < 85000);
  const double = await send(pages[firstValidator], "submit");
  assert.equal(double.ok, false);
  log(
    "Panier synchronisé, commande refusée, pénalité et double clic vérifiés.",
  );
  await pages[1].evaluate(() => window.qaSocket.disconnect());
  await pages[0].waitForFunction(() => window.qaState.paused.length === 1);
  const paused = (await state(pages[0])).remaining;
  await new Promise((r) => setTimeout(r, 1600));
  assert.equal((await state(pages[0])).remaining, paused);
  await pages[1].evaluate(() => window.qaSocket.connect());
  await pages[0].waitForFunction(() => window.qaState.paused.length === 0);
  assert.equal((await state(pages[1])).selfId, first[1].selfId);
  assert.equal((await state(pages[1])).role.name, first[1].role.name);
  log("Pause et reconnexion à la même place vérifiées.");
  // Une vraie actualisation de page doit aussi restaurer la place.
  await pages[1].reload();
  await attach(pages[1]);
  await pages[1].waitForFunction(() => window.qaState?.selfId);
  assert.equal((await state(pages[1])).selfId, first[1].selfId);
  await pages[1].screenshot({
    path: "test-results/04-partie-mobile.png",
    fullPage: true,
  });
  const reader = first[readerIndex].role.private;
  await pages[0].waitForFunction(
    () => window.qaState?.phase === "rotation",
    null,
    { timeout: 60000 },
  );
  const rotation = await state(pages[0]);
  const cartAtRotate = rotation.cart;
  const timeAtRotate = rotation.remaining;
  assert.notEqual(rotation.role.name, first[0].role.name);
  await new Promise((r) => setTimeout(r, 1200));
  assert.equal((await state(pages[0])).remaining, timeAtRotate);
  assert.deepEqual((await state(pages[0])).cart, cartAtRotate);
  await pages[0].screenshot({
    path: "test-results/05-rotation.png",
    fullPage: true,
  });
  await waitPhase(pages[0], "playing");
  log("Rotation réelle et pause de lecture vérifiées.");
  await pages[0].waitForFunction(() => window.qaState?.ad, null, {
    timeout: 40000,
  });
  const current = await Promise.all(pages.map(state));
  const validator = current.findIndex((s) =>
    s.role.controls.includes("submit"),
  );
  const chef = current.findIndex((s) =>
    s.role.controls.includes("ingredients"),
  );
  assert.equal((await send(pages[chef], "closeAd")).ok, false);
  await pages[validator]
    .getByRole("button", { name: "Fermer cette publicité ×" })
    .click();
  await pages[0].waitForFunction(() => !window.qaState.ad);
  for (const i of (await state(pages[chef])).cart.ingredients)
    if (!reader.ingredients.includes(i))
      await send(pages[chef], "ingredient", i);
  for (const i of reader.ingredients)
    if (!(await state(pages[chef])).cart.ingredients.includes(i))
      await send(pages[chef], "ingredient", i);
  while ((await state(pages[chef])).cart.quantity !== reader.quantity) {
    const q = (await state(pages[chef])).cart.quantity;
    await pages[chef]
      .getByRole("button", {
        name: q < reader.quantity ? "Ajouter une pizza" : "Retirer une pizza",
      })
      .click();
    await pages[chef].waitForFunction(
      (expected) => window.qaState.cart.quantity === expected,
      q + (q < reader.quantity ? 1 : -1),
    );
  }
  const delivery = current.findIndex((s) =>
    s.role.controls.includes("address"),
  );
  await pages[delivery]
    .locator("#address")
    .selectOption(String(reader.address));
  await pages[0].screenshot({
    path: "test-results/06-panier-desktop.png",
    fullPage: true,
  });
  await pages[validator]
    .getByRole("button", { name: "Commander →", exact: true })
    .click();
  await waitPhase(pages[0], "result");
  const result = await state(pages[0]);
  assert.equal(result.win, true);
  assert.equal(result.wrong, 1);
  assert.ok(result.events.some((e) => e.includes("promotion")));
  assert.ok(result.events.some((e) => e.includes("publicité")));
  assert.deepEqual(result.target, result.lastSubmitted);
  await pages[0].screenshot({
    path: "test-results/07-victoire.png",
    fullPage: true,
  });
  log("Promotion, publicité et victoire exacte vérifiées.");
  assert.equal((await send(pages[1], "replay")).ok, false);
  await pages[0]
    .getByRole("button", { name: /Manche suivante|Nouvelle partie/ })
    .click();
  await waitPhase(pages[0], "lobby");
  for (const p of pages)
    await p
      .getByRole("button", { name: "Je suis prêt !", exact: true })
      .click();
  await pages[0].getByRole("button", { name: "Lancer la mission →" }).click();
  await waitPhase(pages[0], "playing");
  assert.equal((await state(pages[0])).round, 2);
  assert.equal((await state(pages[0])).wrong, 0);
  log("Rejouer vérifié, attente de la défaite au vrai chrono.");
  await waitPhase(pages[0], "result", 110000);
  assert.equal((await state(pages[0])).win, false);
  assert.equal((await state(pages[0])).remaining, 0);
  await pages[1].screenshot({
    path: "test-results/08-defaite-mobile.png",
    fullPage: true,
  });
  for (const p of pages)
    assert.equal(
      await p.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      ),
      false,
      "Pas de débordement horizontal",
    );
  assert.deepEqual(errors, []);
  log("Défaite à zéro et absence d’erreurs JavaScript vérifiées.");
  await fs.writeFile(
    "test-results/rapport.json",
    JSON.stringify(
      {
        passed: true,
        browser: "Google Chrome",
        sessions: 3,
        mobile: "390 × 844",
        checks: [
          "salon",
          "rôles privés",
          "synchronisation",
          "refus serveur",
          "validation incorrecte −5 s",
          "anti double clic",
          "pause",
          "reconnexion socket",
          "rechargement page",
          "rotation 45 s",
          "promotion",
          "publicité",
          "victoire",
          "rejouer hôte uniquement",
          "défaite au chrono",
          "absence de débordement",
          "absence d’erreurs JavaScript",
        ],
        finished: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
} catch (e) {
  for (let i = 0; i < pages.length; i++) {
    console.log(
      "ÉTAT ÉCHEC",
      i,
      JSON.stringify(await state(pages[i]).catch(() => null)),
    );
    await pages[i]
      .screenshot({ path: `test-results/echec-${i}.png`, fullPage: true })
      .catch(() => {});
  }
  throw e;
} finally {
  await browser.close();
}
