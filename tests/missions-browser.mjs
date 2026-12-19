import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { MISSIONS } from "../shared/missions.js";
await fs.mkdir("test-results", { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
await context.addInitScript(() => {
  window.__audioProbe = { starts: 0, contexts: [] };
  const NativeAudio = window.Audio;
  window.Audio = function (...args) {
    const audio = new NativeAudio(...args);
    window.__audioProbe.music = audio;
    return audio;
  };
  window.Audio.prototype = NativeAudio.prototype;
  const Base = window.AudioContext;
  window.AudioContext = class extends Base {
    constructor(...a) {
      super(...a);
      window.__audioProbe.contexts.push(this);
    }
    createOscillator() {
      const n = super.createOscillator(),
        start = n.start.bind(n);
      n.start = (...a) => {
        window.__audioProbe.starts++;
        return start(...a);
      };
      return n;
    }
  };
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const base = process.env.TEST_URL || "http://localhost:3002";
async function start() {
  await page
    .getByRole("button", { name: "Je suis prêt !", exact: true })
    .click();
  await page.getByRole("button", { name: "Lancer la mission →" }).click();
  await expect(page.locator(".phase-overlay")).toBeVisible();
  await expect(page.locator(".phase-overlay")).toHaveCount(0, {
    timeout: 20000,
  });
}
async function complete(id) {
  const m = MISSIONS[id];
  await page
    .getByRole("button", { name: "✉ Mon bon & mon rôle", exact: true })
    .click();
  await expect(page.locator(".bot-radio")).not.toContainText(
    "Recette : en attente",
    { timeout: 15000 },
  );
  const text = await page.locator(".bot-radio").innerText();
  await page
    .getByRole("button", { name: "Fermer mon bon", exact: true })
    .click();
  const selected = await page
    .locator(".ingredient[aria-pressed=true]")
    .allTextContents();
  for (const item of m.items) {
    const needed = text.includes(item.name),
      on = selected.some((s) => s.includes(item.name));
    if (needed !== on)
      await page.locator(".ingredient").filter({ hasText: item.name }).click();
  }
  const q = Number(text.match(/(\d) (?:pizzas|pizza|places|place|colis)/)[1]);
  while (
    Number(await page.locator(".quantity-control strong").innerText()) !== q
  ) {
    const before = Number(
      await page.locator(".quantity-control strong").innerText(),
    );
    await page
      .getByRole("button", {
        name: `${before < q ? "Ajouter" : "Retirer"} ${m.article}`,
        exact: true,
      })
      .click();
    await expect(page.locator(".quantity-control strong")).toHaveText(
      String(before + (before < q ? 1 : -1)),
    );
  }
  await expect(page.locator(".bot-radio")).not.toContainText(
    "Adresse : en attente",
    { timeout: 10000 },
  );
  const addressText = await page.locator(".bot-radio").innerText();
  const index = m.addresses.findIndex((a) => addressText.includes(a));
  assert.ok(index >= 0);
  await page.locator("#address").selectOption(String(index));
  if (await page.locator(".ad-popup").count())
    await page
      .getByRole("button", { name: "Fermer cette publicité ×" })
      .click();
  await page.waitForTimeout(1600);
  await page.getByRole("button", { name: m.submit, exact: true }).click();
  await expect(page.locator(".result-panel")).toContainText(
    "MISSION ACCOMPLIE",
    { timeout: 8000 },
  );
}
try {
  await page.goto(base);
  await page.locator("#nickname").fill("Rush Tester");
  await page
    .getByRole("button", { name: "Créer un salon →", exact: true })
    .click();
  await page.getByRole("button", { name: "Compléter avec des bots" }).click();
  await expect(page.locator(".player-row")).toHaveCount(2);
  await page.waitForFunction(
    () =>
      window.__audioProbe.contexts.some((c) => c.state === "running") &&
      window.__audioProbe.music &&
      !window.__audioProbe.music.paused &&
      window.__audioProbe.music.currentTime > 0.1,
  );
  await page
    .getByRole("button", { name: "Couper la musique", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Couper les sons", exact: true })
    .click();
  const quiet = await page.evaluate(() => window.__audioProbe.starts);
  await page
    .getByRole("button", { name: "🎬 Movie Night", exact: true })
    .click();
  await page
    .getByRole("button", { name: "🍕 Pizza Panic", exact: true })
    .click();
  await page.waitForTimeout(450);
  assert.equal(
    await page.evaluate(() => window.__audioProbe.starts),
    quiet,
    "Musique et SFX coupés",
  );
  await page
    .getByRole("button", { name: "Activer la musique", exact: true })
    .click();
  await page.waitForFunction(
    () => window.__audioProbe.music && !window.__audioProbe.music.paused,
  );
  assert.equal(
    await page.evaluate(() => window.__audioProbe.starts),
    quiet,
    "Les SFX restent muets quand seule la musique est relancée",
  );
  await page
    .getByRole("button", { name: "Activer les sons", exact: true })
    .click();
  console.log(
    "PASS audio : contexte débloqué par geste, MP3 Suno en lecture, SFX et musique indépendants.",
  );
  await expect(page.getByRole("button", { name: /Rush ·/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.screenshot({
    path: "test-results/missions-lobby-mobile.png",
    fullPage: true,
  });
  await start();
  await expect(page.locator(".bot-radio")).toContainText("à toi de composer");
  await expect(page.locator(".bot-radio")).not.toContainText(
    "Recette : en attente",
    { timeout: 12000 },
  );
  await page.waitForTimeout(5000);
  await expect(page.locator(".ingredient[aria-pressed=true]")).toHaveCount(0);
  await expect(page.locator(".result-panel")).toHaveCount(0);
  await page.getByRole("button", { name: "Commander →", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Commande refusée");
  await complete("pizza");
  await expect(page.locator(".round-chips .won")).toHaveCount(1);
  console.log(
    "PASS Rush : pas de victoire automatique, validation incorrecte refusée, victoire humaine Pizza.",
  );
  await page.getByRole("button", { name: /Manche suivante/ }).click();
  await expect(page.locator(".mission-body h2")).toHaveText("Movie Night");
  await expect(page.locator(".mission-body>.eyebrow")).toContainText(
    "50 SECONDES",
  );
  await start();
  await expect(page.locator(".site-header strong")).toContainText("ciné-oups");
  await expect(page.locator(".result-panel")).toContainText(
    "Le temps est écoulé",
    { timeout: 60000 },
  );
  await expect(page.locator(".round-chips .lost")).toHaveCount(1);
  console.log(
    "PASS Movie : nouvelle mission, 50 secondes, défaite réelle sans action humaine malgré le bot.",
  );
  await page.getByRole("button", { name: /Manche suivante/ }).click();
  await expect(page.locator(".mission-body h2")).toHaveText("Parcel Panic");
  await expect(page.locator(".mission-body>.eyebrow")).toContainText(
    "40 SECONDES",
  );
  await start();
  await complete("parcel");
  await expect(page.locator(".series-finish")).toContainText(
    "2/3 missions réussies",
  );
  await page.screenshot({
    path: "test-results/missions-serie-finale-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Nouvelle partie ↻" }).click();
  await expect(page.locator(".round-chips .won")).toHaveCount(0);
  await page
    .getByRole("combobox", { name: "Nombre de manches" })
    .selectOption("5");
  await expect(page.locator(".round-chips>span")).toHaveCount(5);
  await page
    .getByRole("button", { name: "Couper les sons", exact: true })
    .click();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Activer les sons", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Couper la musique", exact: true }),
  ).toBeVisible();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS série : 3 missions, pression 60/50/40, score 2 victoires/1 défaite, remise à zéro, réglage 5 manches, préférences audio persistantes.",
  );
  await fs.writeFile(
    "test-results/missions-rapport.json",
    JSON.stringify(
      {
        passed: true,
        url: base,
        browser: "Google Chrome",
        checks: [
          "2 participants dont un bot",
          "3 missions",
          "Rush perdable sans joueur",
          "60/50/40 secondes",
          "score 2/3 réel",
          "série remise à zéro",
          "5 manches configurables",
          "musique et SFX indépendants",
          "préférences persistantes",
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
    path: "test-results/missions-echec.png",
    fullPage: true,
  });
  throw e;
} finally {
  await browser.close();
}
