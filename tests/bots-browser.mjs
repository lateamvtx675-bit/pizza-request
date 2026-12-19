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
  await expect(page.locator(".player-row")).toHaveCount(2);
  await expect(page.getByText("🤖 Coéquipier automatique")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Retirer Pizza Bot 1", exact: true })
    .click();
  await expect(page.locator(".player-row")).toHaveCount(1);
  await page.getByRole("button", { name: "Compléter avec des bots" }).click();
  await page.getByRole("button", { name: /Chill ·/ }).click();
  await page
    .getByRole("button", { name: "Je suis prêt !", exact: true })
    .click();
  await page.getByRole("button", { name: "Lancer la mission →" }).click();
  await expect(page.locator(".phase-overlay")).toBeVisible();
  await expect(page.locator(".phase-overlay")).toHaveCount(0, {
    timeout: 20000,
  });
  await page
    .getByRole("button", { name: "✉ Mon bon & mon rôle", exact: true })
    .click();
  await expect(page.locator(".role-content h2")).toHaveText(/Solo/);
  await expect(
    page.getByRole("button", { name: "Mettre les bots en pause" }),
  ).toBeEnabled({ timeout: 20000 });
  await expect(
    page.getByRole("button", { name: "Commander →", exact: true }),
  ).toBeEnabled();
  await expect(page.locator("#address")).toBeEnabled();
  await page.getByRole("button", { name: "Mettre les bots en pause" }).click();
  await expect(
    page.getByRole("button", { name: "Relancer les bots" }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Fermer mon bon", exact: true })
    .click();
  await page.locator("#address").selectOption("0");
  await page.waitForTimeout(1700);
  await expect(page.locator("#address")).toHaveValue("0");
  await page
    .getByRole("button", { name: "✉ Mon bon & mon rôle", exact: true })
    .click();
  await page.getByRole("button", { name: "Relancer les bots" }).click();
  await page
    .getByRole("button", { name: "Fermer mon bon", exact: true })
    .click();
  await expect(page.locator(".bot-radio")).toContainText(
    "a modifié la garniture",
    { timeout: 15000 },
  );
  await expect(page.locator(".result-panel")).toContainText(
    "MISSION ACCOMPLIE",
    { timeout: 20000 },
  );
  await fs.mkdir("test-results", { recursive: true });
  await page.screenshot({
    path: "test-results/bots-solo-victoire.png",
    fullPage: true,
  });
  console.log(
    "PASS Chrome : tous les boutons actifs immédiatement, pause/reprise des bots, modification humaine de l’adresse et victoire automatique avant rotation.",
  );
  await page
    .getByRole("button", { name: /Manche suivante|Nouvelle partie/ })
    .click();
  await page
    .getByRole("button", { name: "Je suis prêt !", exact: true })
    .click();
  await page.getByRole("button", { name: "Lancer la mission →" }).click();
  await expect(page.locator(".phase-overlay")).toBeVisible();
  await expect(page.locator(".phase-overlay")).toHaveCount(0, {
    timeout: 20000,
  });
  await expect(page.locator(".role-content h2")).toHaveText(/Solo/);
  await expect(page.locator(".result-panel")).toContainText(
    "MISSION ACCOMPLIE",
    { timeout: 40000 },
  );
  console.log(
    "PASS Chrome : rejeu puis victoire sans aucun clic humain dans le faux site.",
  );
  assert.deepEqual(errors, []);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  console.log(
    "PASS Chrome : contrôles solo permanents, activité réelle des bots, aide automatique et rejeu.",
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
          "tous les boutons actifs dès le départ",
          "informations bot partagées",
          "victoire solo",
          "rejeu",
          "pause et reprise des bots",
          "victoire automatique avant rotation",
          "adresse humaine modifiable immédiatement",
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
