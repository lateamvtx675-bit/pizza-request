import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { MISSIONS } from "../shared/missions.js";
const base = process.env.TEST_URL || "http://localhost:3000";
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
const states = [],
  errors = [];
function receive(i, payload) {
  try {
    if (payload.startsWith("42[")) {
      const [event, s] = JSON.parse(payload.slice(2));
      if (event === "state") states[i] = s;
    }
  } catch {}
}
for (const [i, p] of pages.entries()) {
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("websocket", (ws) =>
    ws.on("framereceived", (frame) => {
      if (typeof frame.payload === "string") receive(i, frame.payload);
    }),
  );
  p.on("response", async (r) => {
    if (r.url().includes("transport=polling"))
      try {
        for (const part of (await r.text()).split(String.fromCharCode(30)))
          receive(i, part);
      } catch {}
  });
}
async function waitState(i, test, timeout = 20000) {
  await expect
    .poll(() => Boolean(states[i] && test(states[i])), { timeout })
    .toBe(true);
}
async function noOverflow(p) {
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
}
try {
  await fs.mkdir("test-results", { recursive: true });
  await Promise.all(pages.map((p) => p.goto(base)));
  await pages[0].locator("#nickname").fill("Léa");
  await pages[0]
    .getByRole("button", { name: "Créer un salon →", exact: true })
    .click();
  await waitState(0, (s) => s.code);
  const code = states[0].code;
  for (let i = 1; i < 3; i++) {
    await pages[i]
      .getByRole("button", { name: "Rejoindre", exact: true })
      .click();
    await pages[i].locator("#nickname").fill(i === 1 ? "Max" : "Jo");
    await pages[i].locator("#room-code").fill(code);
    await pages[i]
      .getByRole("button", { name: "Rejoindre le salon →", exact: true })
      .click();
  }
  await waitState(0, (s) => s.players.length === 3);
  for (const p of pages)
    await p
      .getByRole("button", { name: "Je suis prêt !", exact: true })
      .click();
  await pages[0].getByRole("button", { name: "Lancer la mission →" }).click();
  await waitState(0, (s) => s.phase === "playing");
  const reader = states.findIndex((s) => s.role.knows.includes("recette"));
  const target = structuredClone(states[reader].role.private);
  for (let i = 0; i < 3; i++) {
    assert.equal(states[i].target, undefined);
    if (!states[i].role.knows.includes("recette"))
      assert.equal(states[i].role.private.ingredients, undefined);
  }
  const desk = await pages[0].locator(".desktop-window").boundingBox();
  const ticket = await pages[0].locator(".request-ticket").boundingBox();
  assert.ok(ticket.x > desk.x + desk.width, "Bon dans le panneau latéral");
  await pages[1]
    .getByRole("button", { name: "✉ Mon bon & mon rôle", exact: true })
    .click();
  await expect(pages[1].locator(".request-ticket")).toBeVisible();
  assert.ok(
    (await pages[1].locator(".request-ticket").boundingBox()).width > 270,
  );
  await pages[1].screenshot({
    path: "test-results/party-bon-mobile.png",
    fullPage: false,
  });
  await pages[1]
    .getByRole("button", { name: "Fermer mon bon", exact: true })
    .click();
  await pages[1]
    .getByRole("button", { name: "Réagir : Attendez !", exact: true })
    .click();
  for (const p of pages)
    await expect(p.locator(".reaction-stage")).toContainText(
      "Max : Attendez !",
    );
  console.log(
    "PASS 3 Chrome : bon latéral lisible, tiroir mobile, secrets préservés et réaction synchronisée.",
  );
  await expect(
    pages[0].getByRole("button", { name: "🙌 High Five !", exact: true }),
  ).toBeEnabled({ timeout: 15000 });
  const before = states[0].remaining;
  await Promise.all(
    pages.map((p) =>
      p.getByRole("button", { name: "🙌 High Five !", exact: true }).click(),
    ),
  );
  await waitState(0, (s) => s.boost.used);
  for (let i = 0; i < 3; i++)
    await waitState(i, (s) => s.boost.used && s.boost.votes.length === 3);
  assert.equal(states[0].boost.gained, 5000);
  assert.ok(states[0].remaining > before + 3000);
  const cook = states.findIndex((s) => s.role.controls.includes("ingredients"));
  await pages[cook]
    .locator(".ingredient")
    .filter({ hasText: "Tomates" })
    .click();
  for (const p of pages)
    await expect(p.locator(".activity-ribbon")).toContainText("ajoute Tomates");
  await pages[0].evaluate(() => scrollTo(0, 0));
  await pages[0].screenshot({
    path: "test-results/party-bureau-desktop.png",
    fullPage: true,
  });
  await noOverflow(pages[1]);
  console.log(
    "PASS High Five collectif : 3 mains réelles, +5 s une fois et auteur réel de la modification.",
  );
  await waitState(0, (s) => s.sabotage, 18000);
  for (const p of pages)
    await expect(p.locator(".virus-alert")).toContainText("Cart Goblin");
  assert.ok(
    ["ingredients", "quantity", "address"].includes(states[0].sabotage.field),
  );
  await pages[0].screenshot({
    path: "test-results/party-virus.png",
    fullPage: true,
  });
  console.log(
    "PASS Cart Goblin : sabotage serveur synchronisé et champ touché annoncé.",
  );
  await waitState(0, (s) => s.phase === "rotation", 40000);
  await waitState(0, (s) => s.phase === "playing", 12000);
  const currentReader = states.findIndex((s) =>
    s.role.knows.includes("recette"),
  );
  assert.notEqual(currentReader, reader);
  const chef = states.findIndex((s) => s.role.controls.includes("ingredients"));
  const captain = states.findIndex((s) => s.role.controls.includes("submit"));
  for (const item of MISSIONS.pizza.items) {
    if (
      target.ingredients.includes(item.id) !==
      states[chef].cart.ingredients.includes(item.id)
    )
      await pages[chef]
        .locator(".ingredient")
        .filter({ hasText: item.name })
        .click();
  }
  while (states[chef].cart.quantity !== target.quantity) {
    const before = states[chef].cart.quantity;
    await pages[chef]
      .getByRole("button", {
        name:
          before < target.quantity ? "Ajouter une pizza" : "Retirer une pizza",
        exact: true,
      })
      .click();
    await waitState(chef, (s) => s.cart.quantity !== before);
  }
  await pages[captain].locator("#address").selectOption(String(target.address));
  await pages[captain]
    .getByRole("button", { name: "Commander →", exact: true })
    .click();
  for (let i = 0; i < 3; i++) await waitState(i, (s) => s.phase === "result");
  assert.equal(states[0].win, true);
  assert.ok(states[0].stars >= 2);
  assert.equal(
    states[0].stars,
    states[0].wrong === 0 && states[0].remaining >= states[0].duration / 3
      ? 3
      : states[0].wrong <= 1
        ? 2
        : 1,
  );
  await expect(pages[0].locator(".performance")).toContainText(
    states[0].stars === 3 ? "Dream Team" : "Chaos Masters",
  );
  await pages[1].screenshot({
    path: "test-results/party-resultat-mobile.png",
    fullPage: true,
  });
  console.log(
    "PASS rotation : nouveau détenteur du bon, panier conservé, victoire synchronisée et étoiles calculées.",
  );
  await pages[0].getByRole("button", { name: /Manche suivante/ }).click();
  await pages[0]
    .getByRole("button", { name: "Exclure Max", exact: true })
    .click();
  await expect(pages[0].getByRole("dialog")).toContainText("Exclure Max");
  await pages[0]
    .getByRole("button", { name: "Confirmer l’exclusion", exact: true })
    .click();
  await expect(pages[1].locator("#nickname")).toBeVisible();
  await expect(pages[1].locator(".error-toast")).toContainText("exclu");
  await waitState(0, (s) => s.players.length === 2);
  await pages[1].locator("#nickname").fill("Reparti");
  await pages[1]
    .getByRole("button", { name: "Créer un salon →", exact: true })
    .click();
  await waitState(1, (s) => s.phase === "lobby" && s.players.length === 1);
  console.log(
    "PASS exclusion : confirmation hôte, retour accueil, place libérée et nouvelle création possible.",
  );
  // A human and a bot use the same cooperative rule; the bot never initiates it.
  await pages[0].getByRole("button", { name: "Quitter", exact: true }).click();
  await pages[0].locator("#nickname").fill("Solo Party");
  await pages[0]
    .getByRole("button", { name: "Créer un salon →", exact: true })
    .click();
  await pages[0]
    .getByRole("button", { name: "Compléter avec des bots" })
    .click();
  await pages[0]
    .getByRole("button", { name: "Je suis prêt !", exact: true })
    .click();
  await pages[0].getByRole("button", { name: "Lancer la mission →" }).click();
  await waitState(0, (s) => s.phase === "playing" && s.solo);
  await expect(
    pages[0].getByRole("button", { name: "🙌 High Five !", exact: true }),
  ).toBeEnabled({ timeout: 15000 });
  assert.equal(states[0].boost.used, false);
  await pages[0]
    .getByRole("button", { name: "🙌 High Five !", exact: true })
    .click();
  await waitState(0, (s) => s.boost.used, 6000);
  assert.equal(states[0].boost.votes.length, 2);
  await expect(pages[0].locator(".request-ticket .ticket-items")).toContainText(
    MISSIONS.pizza.items.find(
      (i) => i.id === states[0].teamBrief.ingredients[0],
    ).name,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS solo : le bot répond au High Five humain, bon transmis lisible, aucune erreur JavaScript.",
  );
  await fs.writeFile(
    "test-results/party-rapport.json",
    JSON.stringify(
      {
        passed: true,
        url: base,
        browser: "Google Chrome",
        sessions: 3,
        checks: [
          "bon latéral",
          "tiroir mobile",
          "confidentialité",
          "réactions synchronisées",
          "High Five 3 humains",
          "activité réelle",
          "rotation du bon",
          "victoire et étoiles",
          "High Five humain et bot",
          "virus synchronisé",
          "exclusion hôte",
          "aucune erreur JS",
        ],
        finished: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
} catch (e) {
  await pages[1].screenshot({
    path: "test-results/party-echec.png",
    fullPage: true,
  });
  throw e;
} finally {
  await browser.close();
}
