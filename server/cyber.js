import { randomUUID } from "node:crypto";

const WORDS = [
  [
    "pizza",
    "bazar",
    "nuage",
    "robot",
    "pixel",
    "chausson",
    "canard",
    "clavier",
    "poulet",
    "bidule",
    "banane",
    "fusée",
  ],
  [
    "fromage",
    "parapluie",
    "papillon",
    "galaxie",
    "cornichon",
    "chaussette",
    "tornade",
    "moustache",
    "biscuit",
    "caravane",
    "pastèque",
    "grenouille",
  ],
  [
    "abracadabra",
    "croquemonsieur",
    "catastrophe",
    "hippopotame",
    "extraterrestre",
    "télécommande",
    "imprimante",
    "cybercanard",
    "pamplemousse",
    "tourbillon",
    "chocolatine",
    "synchronisation",
  ],
];
const normalize = (text) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr")
    .trim();
export const HACKERS = [
  {
    name: "CAPS LOCK",
    icon: "🤖",
    line: "ON VA VOUS FAIRE PERDRE VOS MOYENS.",
  },
  { name: "Lag Queen", icon: "👾", line: "Votre clavier a demandé un congé." },
  { name: "404", icon: "🦹", line: "Talent introuvable. Dernière chance !" },
];

/** Arcade-only simulation. All timers, scores and permissions live on the server. */
export class CyberArcade {
  constructor(game) {
    this.game = game;
  }
  startVirus(r) {
    const stage = Math.max(0, r.round - 1),
      humans = r.players.filter((p) => !p.bot).length;
    const interval = Math.max(1000, 1450 - stage * 100),
      needed = 3 + stage + Math.min(3, humans - 1);
    r.virus = {
      id: randomUUID(),
      beat: 0,
      hits: 0,
      needed,
      misses: 0,
      interval,
      window: Math.max(220, 360 - stage * 35),
      nextIn: 1600,
      left: 1600 + (needed + 3) * interval,
      attempts: {},
      botHits: 0,
      contributors: {},
      feedback: null,
    };
    r.virusSummary = null;
    this.game.log(
      r,
      "Cart Goblin a verrouillé le faux site. La rançon se paie en rythme !",
    );
  }
  pulse(r, p, value) {
    const v = r.virus;
    if (!v || r.phase !== "playing") throw Error("Aucune note à jouer.");
    if (!value || value.id !== v.id || value.beat !== v.beat)
      throw Error("Cette note est déjà passée.");
    if (v.attempts[p.id] === v.beat) throw Error("Attends la prochaine note.");
    v.attempts[p.id] = v.beat;
    const good = Math.abs(v.nextIn) <= v.window;
    v.feedback = {
      id: randomUUID(),
      player: p.name,
      good,
      text: good ? "Bien joué !" : v.nextIn > 0 ? "Trop tôt !" : "Trop tard !",
    };
    if (!good) {
      v.misses++;
      return;
    }
    v.hits++;
    v.beat++;
    v.nextIn = v.interval;
    v.contributors[p.id] = (v.contributors[p.id] || 0) + 1;
    if (p.bot) v.botHits++;
    if (v.hits >= v.needed) this.endVirus(r, true);
  }
  endVirus(r, success, penalty = true) {
    if (!r.virus) return;
    const v = r.virus;
    r.virusSummary = {
      success,
      hits: v.hits,
      needed: v.needed,
      misses: v.misses,
      contributors: { ...v.contributors },
    };
    r.virus = null;
    if (!success && penalty) r.remaining = Math.max(0, r.remaining - 3000);
    r.notice = {
      id: randomUUID(),
      kind: success ? "boost" : "error",
      text: success
        ? "Accès rétabli ! Vérifiez le panier : Cart Goblin l’a peut-être modifié."
        : "Le pare-feu de secours vous libère : −3 secondes. Vérifiez le panier !",
    };
    this.game.log(
      r,
      `Rythme ${success ? "réussi" : "raté"} : ${v.hits}/${v.needed} notes, ${v.misses} erreurs.`,
    );
  }
  tickVirus(r, dt) {
    const v = r.virus;
    if (!v) return;
    v.left = Math.max(0, v.left - dt);
    v.nextIn -= dt;
    if (!v.left) {
      this.endVirus(r, false);
      return;
    }
    while (v.nextIn < -v.window) {
      v.beat++;
      v.misses++;
      v.nextIn += v.interval;
    }
    const bot = r.players.find((p) => p.bot);
    if (
      bot &&
      !r.botsPaused &&
      v.botHits < Math.floor(v.needed / 3) &&
      Math.abs(v.nextIn) <= 90
    )
      this.pulse(r, bot, { id: v.id, beat: v.beat });
  }
  virusView(r, p) {
    const v = r.virus;
    if (!v) return null;
    const { attempts, contributors, ...safe } = v;
    return { ...safe, selfTried: attempts[p.id] === v.beat };
  }
  startBoss(r, host) {
    if (
      host.id !== r.hostId ||
      host.bot ||
      r.phase !== "result" ||
      r.round !== r.roundLimit
    )
      throw Error("Seul l’hôte peut lancer le boss après la dernière mission.");
    if (r.players.length < 2 || r.players.some((p) => !p.connected))
      throw Error("Il faut toute la brigade connectée.");
    const humans = r.players.filter((p) => !p.bot).length,
      maxHp = humans * (60 + r.roundLimit * 5);
    r.boss = {
      hp: maxHp,
      maxHp,
      shield: 100,
      remaining: r.difficulty === "rush" ? 45000 : 60000,
      duration: r.difficulty === "rush" ? 45000 : 60000,
      phase: 0,
      attackIn: 6500,
      botIn: 2200,
      botDamage: 0,
      words: {},
      stats: {},
      feedback: null,
      win: null,
      reason: null,
    };
    for (const p of r.players) {
      r.boss.stats[p.id] = {
        correct: 0,
        wrong: 0,
        chars: 0,
        damage: 0,
        combo: 0,
      };
      this.nextWord(r, p);
    }
    r.phase = "boss-briefing";
    r.phaseLeft = 8000;
    r.lastTick = this.game.now();
    this.game.log(
      r,
      "La Blackout Crew a intercepté la sortie. Combat de claviers !",
    );
  }
  nextWord(r, p) {
    const b = r.boss,
      list = WORDS[b.phase],
      old = b.words[p.id];
    let index = this.game.random(list.length);
    if (old?.text === list[index]) index = (index + 1) % list.length;
    b.words[p.id] = {
      id: randomUUID(),
      text: list[index],
      readyIn: 250,
      feedback: old?.feedback || null,
    };
  }
  word(r, p, value) {
    const b = r.boss,
      word = b?.words[p.id];
    if (r.phase !== "boss" || !word) throw Error("Le combat n’a pas commencé.");
    if (
      !value ||
      typeof value.text !== "string" ||
      value.text.length > 32 ||
      value.id !== word.id
    )
      throw Error("Ce mot est déjà passé. Lis le nouveau mot.");
    if (word.readyIn > 0) throw Error("Un instant, ton clavier recharge.");
    const stats = b.stats[p.id],
      good = normalize(value.text) === normalize(word.text);
    word.readyIn = 250;
    word.feedback = {
      id: randomUUID(),
      good,
      text: good ? "Touché !" : "Mot incorrect : corrige-le !",
    };
    if (!good) {
      stats.wrong++;
      stats.combo = 0;
      b.shield = Math.max(0, b.shield - 4);
      if (!b.shield)
        this.finishBoss(r, false, "La brigade a perdu son bouclier.");
      return;
    }
    stats.correct++;
    stats.chars += word.text.length;
    stats.combo++;
    const requested = stats.combo >= 4 ? 6 : 5;
    const damage = p.bot
      ? Math.min(requested, Math.floor(b.maxHp * 0.25) - b.botDamage, b.hp - 1)
      : Math.min(requested, b.hp);
    if (damage <= 0) return;
    b.hp -= damage;
    stats.damage += damage;
    if (p.bot) b.botDamage += damage;
    b.feedback = {
      id: randomUUID(),
      player: p.name,
      damage,
      hacker: HACKERS[b.phase].name,
    };
    const nextPhase = Math.min(2, Math.floor((1 - b.hp / b.maxHp) * 3));
    if (nextPhase !== b.phase) {
      b.phase = nextPhase;
      b.attackIn = Math.min(b.attackIn, 4500);
      for (const player of r.players) this.nextWord(r, player);
      this.game.log(
        r,
        `${HACKERS[b.phase].name} prend le relais : mots plus longs !`,
      );
    } else this.nextWord(r, p);
    if (!b.hp) this.finishBoss(r, true, "Blackout Crew repoussée !");
  }
  tickBoss(r, dt) {
    const b = r.boss;
    b.remaining = Math.max(0, b.remaining - dt);
    for (const word of Object.values(b.words))
      word.readyIn = Math.max(0, word.readyIn - dt);
    if (!b.remaining) {
      this.finishBoss(
        r,
        false,
        "Les hackers ont tenu jusqu’à la fin du chrono.",
      );
      return;
    }
    b.attackIn -= dt;
    while (b.attackIn <= 0 && r.phase === "boss") {
      b.shield = Math.max(
        0,
        b.shield - (9 + b.phase * 3 + (r.roundLimit === 5 ? 2 : 0)),
      );
      b.attackIn += 6500 - b.phase * 750;
      if (!b.shield)
        this.finishBoss(r, false, "La Blackout Crew a brisé votre bouclier.");
    }
    if (r.phase !== "boss") return;
    b.botIn -= dt;
    if (b.botIn <= 0) {
      b.botIn = 2200;
      const bot = r.players.find((p) => p.bot);
      if (
        bot &&
        !r.botsPaused &&
        b.botDamage < Math.floor(b.maxHp * 0.25) &&
        b.hp > 1
      )
        this.word(r, bot, {
          id: b.words[bot.id].id,
          text: b.words[bot.id].text,
        });
    }
  }
  finishBoss(r, win, reason) {
    if (!r.boss || r.phase === "boss-result") return;
    r.boss.win = win;
    r.boss.reason = reason;
    r.phase = "boss-result";
    this.game.log(r, reason);
  }
  bossView(r, p) {
    const b = r.boss;
    if (!b || !r.phase.startsWith("boss")) return null;
    const elapsed = Math.max(1000, b.duration - b.remaining);
    return {
      hp: b.hp,
      maxHp: b.maxHp,
      shield: b.shield,
      remaining: b.remaining,
      duration: b.duration,
      phase: b.phase,
      attackIn: b.attackIn,
      feedback: b.feedback,
      win: b.win,
      reason: b.reason,
      own: { ...b.words[p.id] },
      hackers: HACKERS,
      stats: r.players.map((player) => ({
        id: player.id,
        name: player.name,
        bot: !!player.bot,
        ...b.stats[player.id],
        wpm: Math.round(
          (b.stats[player.id]?.chars || 0) / 5 / (elapsed / 60000),
        ),
      })),
    };
  }
}
