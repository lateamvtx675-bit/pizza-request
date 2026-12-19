import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";

const base = process.env.TEST_URL || "http://localhost:3002";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const source = await fs.readFile(
  new URL("../src/doodle-groove.mp3", import.meta.url),
);
const digest = (data) => createHash("sha256").update(data).digest("hex");
const reports = [];
try {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1280, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    await context.addInitScript(() => {
      window.__audioProbe = { music: null, contexts: [], starts: 0 };
      const NativeAudio = window.Audio;
      window.Audio = function (...args) {
        const music = new NativeAudio(...args);
        window.__audioProbe.music = music;
        return music;
      };
      window.Audio.prototype = NativeAudio.prototype;
      const NativeContext = window.AudioContext;
      window.AudioContext = class extends NativeContext {
        constructor(...args) {
          super(...args);
          window.__audioProbe.contexts.push(this);
        }
        createOscillator() {
          const n = super.createOscillator(),
            start = n.start.bind(n);
          n.start = (...args) => {
            window.__audioProbe.starts++;
            return start(...args);
          };
          return n;
        }
      };
    });
    const page = await context.newPage(),
      errors = [],
      audioRequests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (/\.mp3(?:\?|$)/.test(r.url())) audioRequests.push(r.url());
    });
    await page.goto(base);
    assert.equal(await page.evaluate(() => window.__audioProbe.music), null);
    assert.equal(
      audioRequests.length,
      0,
      "Aucun chargement ni lecture avant le geste",
    );
    await page.locator("#nickname").click();
    await page.waitForFunction(() => {
      const m = window.__audioProbe.music;
      return m && !m.paused && m.readyState >= 2 && m.currentTime > 0.25;
    });
    const info = await page.evaluate(() => {
      const m = window.__audioProbe.music;
      return {
        src: m.currentSrc,
        duration: m.duration,
        loop: m.loop,
        volume: m.volume,
        error: m.error?.message,
      };
    });
    assert.ok(info.duration > 30);
    assert.equal(info.loop, true);
    assert.ok(info.volume > 0 && info.volume <= 0.25);
    assert.equal(info.error, undefined);
    const response = await context.request.get(info.src);
    assert.equal(response.status(), 200);
    assert.equal(
      digest(await response.body()),
      digest(source),
      "Le MP3 fourni est servi sans transformation",
    );
    await page.evaluate(() => {
      const { music, contexts } = window.__audioProbe,
        ctx = contexts[0];
      const source = ctx.createMediaElementSource(music),
        analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      window.__audioProbe.analyser = analyser;
    });
    await page.waitForFunction(() => {
      const a = window.__audioProbe.analyser,
        buffer = new Float32Array(a.fftSize);
      a.getFloatTimeDomainData(buffer);
      return buffer.some((sample) => Math.abs(sample) > 0.0001);
    });
    await page
      .getByRole("button", { name: "Couper la musique", exact: true })
      .click();
    assert.equal(
      await page.evaluate(() => window.__audioProbe.music.paused),
      true,
    );
    const position = await page.evaluate(
      () => window.__audioProbe.music.currentTime,
    );
    await page.waitForTimeout(300);
    assert.ok(
      Math.abs(
        (await page.evaluate(() => window.__audioProbe.music.currentTime)) -
          position,
      ) < 0.1,
    );
    const effectsBefore = await page.evaluate(() => window.__audioProbe.starts);
    await page.locator("#nickname").fill("Audio Check");
    await page.getByRole("button", { name: "Créer un salon →", exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => window.__audioProbe.starts))
      .toBeGreaterThan(effectsBefore);
    await page
      .getByRole("button", { name: "Couper les sons", exact: true })
      .click();
    const quiet = await page.evaluate(() => window.__audioProbe.starts);
    await page
      .getByRole("button", { name: "Activer la musique", exact: true })
      .click();
    await page.waitForFunction(() => !window.__audioProbe.music.paused);
    await page.waitForTimeout(200);
    assert.equal(
      await page.evaluate(() => window.__audioProbe.starts),
      quiet,
      "Relancer la musique ne réactive pas les SFX",
    );
    // Exercise the visibility handler without stealing focus from the user's browser.
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        get: () => true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.equal(
      await page.evaluate(() => window.__audioProbe.music.paused),
      true,
    );
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForFunction(() => !window.__audioProbe.music.paused);
    await page.evaluate(() => {
      const m = window.__audioProbe.music;
      m.currentTime = m.duration - 0.2;
    });
    await page.waitForFunction(
      () => {
        const m = window.__audioProbe.music;
        return !m.paused && m.currentTime > 0.05 && m.currentTime < 3;
      },
      null,
      { timeout: 10000 },
    );
    await page
      .getByRole("button", { name: "Couper la musique", exact: true })
      .click();
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Activer la musique", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Activer les sons", exact: true }),
    ).toBeVisible();
    await page.locator(".topbar").click({ position: { x: 2, y: 2 } });
    assert.equal(
      await page.evaluate(() => window.__audioProbe.music.paused),
      true,
      "Le premier geste respecte la préférence muette",
    );
    await page
      .getByRole("button", { name: "Activer la musique", exact: true })
      .click();
    await page.waitForFunction(
      () =>
        !window.__audioProbe.music.paused &&
        window.__audioProbe.music.currentTime > 0.1,
    );
    assert.deepEqual(errors, []);
    const device = mobile ? "mobile" : "ordinateur";
    reports.push({
      device,
      duration: info.duration,
      bytes: source.length,
      sha256: digest(source),
      passed: true,
    });
    console.log(
      `PASS ${device} : MP3 identique, signal décodé, boucle réelle, muets séparés, visibilité et préférences.`,
    );
    await context.close();
  }
  await fs.mkdir("test-results", { recursive: true });
  await fs.writeFile(
    "test-results/audio-rapport.json",
    JSON.stringify(
      {
        passed: true,
        url: base,
        browser: "Google Chrome",
        reports,
        finished: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
