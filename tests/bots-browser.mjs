import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const root = process.env.TEST_URL || "http://localhost:3002";
async function cook() {
  await expect(page.locator(".bot-radio")).not.toContainText(
    "Recette : en attente",
    { timeout: 20000 },
  );
  const text = await page.locator(".bot-radio").innerText();
  for (const name of [
    "Mozzarella",
    "Tomates",
    "Champignons",
    "Olives",
    "Poivrons",
    "Ananas",
    "Oignons",
    "Basilic",
  ])
    if (text.includes(name))
      await page.locator(".ingredient").filter({ hasText: name }).click();
  const quantity = Number(text.match(/(\d) pizzas?/)[1]);
  while (
    Number(await page.locator(".quantity-control strong").innerText()) !==
    quantity
  ) {
    const before = Number(
      await page.locator(".quantity-control strong").innerText(),
    );
    await page
      .getByRole("button", {
        name: before < quantity ? "Ajouter une pizza" : "Retirer une pizza",
      })
      .click();
    await expect(page.locator(".quantity-control strong")).toHaveText(
      String(before + (before < quantity ? 1 : -1)),
    );
  }
}
try {
  await page.goto(root);
  await page.locator("#nickname").fill("Solo Tester");
  await page
    .getByRole("button", { name: "Créer un salon →", exact: true })
    .click();
  await page.getByRole("button", { name: "Compléter avec des bots" }).click();
  await expect(page.locator(".player-row")).toHaveCount(3);
  await expect(page.getByText("🤖 Coéquipier automatique")).toHaveCount(2);
  await page
    .getByRole("button", { name: "Retirer Pizza Bot 1", exact: true })
    .click();
  await expect(page.locator(".player-row")).toHaveCount(2);
  await page.getByRole("button", { name: "Compléter avec des bots" }).click();
  await page
    .getByRole("button", { name: "Je suis prêt !", exact: true })
    .click();
  await page.getByRole("button", { name: "Lancer la mission →" }).click();
  await expect(page.locator(".phase-overlay")).toHaveCount(0, {
    timeout: 20000,
  });
  await cook();
  await expect(page.locator(".result-panel")).toContainText(
    "Commande parfaite",
    { timeout: 12000 },
  );
  await fs.mkdir("test-results", { recursive: true });
  await page.screenshot({
    path: "test-results/bots-solo-victoire.png",
    fullPage: true,
  });
  console.log(
    "PASS Chrome mobile : ajout/retrait, bon communiqué par un bot, cuisine humaine et victoire solo.",
  );
  await page
    .getByRole("button", { name: "Rejouer · Nouvelle commande ↻" })
    .click();
  await expect(page.getByText("✓ Prêt", { exact: true })).toHaveCount(2);
  await page
    .getByRole("button", { name: "Je suis prêt !", exact: true })
    .click();
  await page.getByRole("button", { name: "Lancer la mission →" }).click();
  await expect(page.locator(".phase-card h2")).toHaveText(
    "Tout le monde change de rôle !",
    { timeout: 65000 },
  );
  await expect(page.locator(".role-content h2")).toHaveText("Delivery Boss");
  await expect(page.locator(".phase-overlay")).toHaveCount(0, {
    timeout: 8000,
  });
  await expect(
    page.getByRole("button", { name: "Fermer cette publicité ×" }),
  ).toBeEnabled({ timeout: 25000 });
  await page.getByRole("button", { name: "Fermer cette publicité ×" }).click();
  await page.getByRole("button", { name: "Commander →", exact: true }).click();
  await expect(page.locator(".result-panel")).toContainText(
    "Commande parfaite",
    { timeout: 10000 },
  );
  assert.deepEqual(errors, []);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  console.log(
    "PASS Chrome : rejeu, bots prêts, rotation effective, cuisine reprise par un bot, publicité et validation humaine.",
  );
  await fs.writeFile(
    "test-results/bots-rapport.json",
    JSON.stringify(
      {
        passed: true,
        url: root,
        browser: "Google Chrome",
        checks: [
          "ajout et retrait",
          "solo à la cuisine",
          "informations bot partagées",
          "victoire solo",
          "rejeu",
          "rotation",
          "publicité",
          "validation humaine",
          "mobile sans débordement",
          "aucune erreur JS",
        ],
        finished: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
} catch (e) {
  await page.screenshot({
    path: "test-results/bots-echec.png",
    fullPage: true,
  });
  throw e;
} finally {
  await browser.close();
}
