import React, { useEffect, useRef, useState } from "react";
import { gameAudio } from "./audio";
import "./cyber.css";

export type VirusState = {
  id: string;
  beat: number;
  hits: number;
  needed: number;
  misses: number;
  interval: number;
  window: number;
  nextIn: number;
  left: number;
  selfTried: boolean;
  feedback: { id: string; player: string; good: boolean; text: string } | null;
};
export type BossState = {
  hp: number;
  maxHp: number;
  shield: number;
  remaining: number;
  duration: number;
  phase: number;
  attackIn: number;
  win: boolean | null;
  reason: string | null;
  own: {
    id: string;
    text: string;
    readyIn: number;
    feedback: { id: string; good: boolean; text: string } | null;
  };
  hackers: { name: string; icon: string; line: string }[];
  feedback: {
    id: string;
    player: string;
    damage: number;
    hacker: string;
  } | null;
  stats: {
    id: string;
    name: string;
    bot: boolean;
    correct: number;
    wrong: number;
    chars: number;
    damage: number;
    combo: number;
    wpm: number;
  }[];
};
type Action = (type: string, value?: unknown) => void;

function useCountdown(value: number, paused: boolean) {
  const [now, setNow] = useState(performance.now());
  const anchor = useRef({ value, paused, at: performance.now() });
  if (anchor.current.value !== value || anchor.current.paused !== paused)
    anchor.current = { value, paused, at: performance.now() };
  useEffect(() => {
    if (paused) return;
    let frame = 0;
    const tick = () => {
      setNow(performance.now());
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [paused]);
  return value - (paused ? 0 : Math.max(0, now - anchor.current.at));
}

export function RhythmLock({
  virus: v,
  remaining,
  round,
  paused,
  onAction,
}: {
  virus: VirusState;
  remaining: number;
  round: number;
  paused: boolean;
  onAction: Action;
}) {
  const next = useCountdown(v.nextIn, paused),
    previousFeedback = useRef("");
  useEffect(() => {
    if (v.feedback && previousFeedback.current !== v.feedback.id) {
      previousFeedback.current = v.feedback.id;
      gameAudio.sfx(v.feedback.good ? "cart" : "error");
    }
  }, [v.feedback]);
  const positions = [
    [27, 35],
    [72, 60],
    [42, 72],
    [68, 28],
    [28, 65],
    [52, 40],
    [72, 72],
    [30, 30],
  ];
  const position = positions[v.beat % positions.length],
    ready = Math.abs(next) <= v.window;
  return (
    <div className="rhythm-overlay">
      <section
        className="rhythm-lock"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rhythm-title"
      >
        <div className="cyber-window-bar">
          <span>👾 cart-goblin.exe</span>
          <strong>FAUX SITE VERROUILLÉ</strong>
        </div>
        <div className="rhythm-heading">
          <span className="cyber-sticker">👾</span>
          <div>
            <span className="eyebrow">RANÇON : DU RYTHME, PAS DE L’ARGENT</span>
            <h2 id="rhythm-title">Votre panier est en otage.</h2>
            <p>
              Clique quand le grand cercle rejoint le petit. Toute la brigade
              peut jouer !
            </p>
          </div>
        </div>
        <div className="rhythm-hud">
          <strong>
            {v.hits}/{v.needed} notes
          </strong>
          <span>
            Manche {round} · ±{v.window} ms
          </span>
          <b>Mission : {Math.ceil(remaining / 1000)} s</b>
        </div>
        <div className={`rhythm-arena ${ready ? "in-time" : ""}`}>
          <div className="rhythm-grid" aria-hidden="true" />
          <button
            key={v.beat}
            className={`rhythm-note ${ready ? "hit-window" : ""}`}
            aria-label="Frapper la note"
            autoFocus
            disabled={paused || v.selfTried}
            onClick={() => onAction("pulse", { id: v.id, beat: v.beat })}
            style={
              {
                left: `${position[0]}%`,
                top: `${position[1]}%`,
                "--approach": Math.max(
                  0.7,
                  1 + (Math.max(0, next) / v.interval) * 2,
                ),
              } as React.CSSProperties
            }
          >
            <span className="approach-ring" aria-hidden="true" />
            <b>{v.beat + 1}</b>
            <small>
              {v.selfTried ? "Raté…" : ready ? "CLIQUE !" : "Attends…"}
            </small>
          </button>
        </div>
        <div className="rhythm-feedback" aria-live="polite">
          {v.feedback ? (
            <span
              key={v.feedback.id}
              className={v.feedback.good ? "good" : "bad"}
            >
              {v.feedback.player} : {v.feedback.text}
            </span>
          ) : (
            "Souris, toucher, ou Entrée sur le cercle. Le chrono continue !"
          )}
        </div>
        <div className="rhythm-bottom">
          <span>
            🔓 Libération dans {Math.max(0, Math.ceil(v.left / 1000))} s max.
          </span>
          <span>
            {v.misses} erreur{v.misses > 1 ? "s" : ""}
          </span>
        </div>
        <small className="cyber-disclaimer">
          Simulation : seuls les boutons du jeu sont bloqués. Vos fichiers ne
          sont jamais touchés.
        </small>
      </section>
    </div>
  );
}

export function BossBattle({
  boss: b,
  phase,
  phaseLeft,
  paused,
  host,
  missionScore,
  roundLimit,
  onAction,
  onKick,
  players,
  selfId,
}: {
  boss: BossState;
  phase: string;
  phaseLeft: number;
  paused: boolean;
  host: boolean;
  missionScore: number;
  roundLimit: number;
  onAction: Action;
  onKick: (id: string) => void;
  players: { id: string; name: string; bot: boolean }[];
  selfId: string;
}) {
  const [text, setText] = useState(""),
    [pending, setPending] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    timer = useRef<number>(0),
    previous = useRef("");
  useEffect(() => {
    setText("");
    setPending(false);
  }, [b.own.id]);
  useEffect(() => {
    if (phase === "boss" && !paused)
      input.current?.focus({ preventScroll: window.innerWidth > 720 });
  }, [phase, paused]);
  useEffect(() => {
    if (b.own.feedback && previous.current !== b.own.feedback.id) {
      previous.current = b.own.feedback.id;
      gameAudio.sfx(b.own.feedback.good ? "cart" : "error");
    }
  }, [b.own.feedback]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const result = phase === "boss-result",
    briefing = phase === "boss-briefing",
    me = b.stats.find((p) => p.id === selfId);
  return (
    <section
      className={`boss-panel ${!result && !briefing ? "boss-live" : ""} ${result && b.win ? "boss-victory" : ""} ${b.shield <= 30 && !result ? "boss-danger" : ""}`}
      aria-label="Combat contre la Blackout Crew"
    >
      <div className="cyber-window-bar">
        <span>⚡ FINAL BOSS · BLACKOUT CREW</span>
        <strong>
          {result
            ? "RÉSULTAT"
            : briefing
              ? "PRÉPARATION"
              : `${Math.ceil(b.remaining / 1000)} s`}
        </strong>
      </div>
      <div className="boss-title">
        <span className="eyebrow">LES HACKERS ONT INTERCEPTÉ LA SORTIE</span>
        <h2>{result ? b.reason : "Une dernière tâche. Sauver le bureau."}</h2>
        <p>
          {result
            ? `${missionScore}/${roundLimit} missions réussies · ${b.win ? "boss vaincu" : "revanche à prendre"}`
            : "Tape ton mot puis Entrée. Chaque mot juste frappe les hackers. Les mots s’allongent à chaque adversaire !"}
        </p>
      </div>
      <div className="hacker-team">
        {b.hackers.map((h, i) => (
          <article
            key={h.name}
            className={`${i === b.phase && !result ? "active" : ""} ${i < b.phase || b.win ? "defeated" : ""}`}
          >
            <span>{i < b.phase || b.win ? "💫" : h.icon}</span>
            <strong>{h.name}</strong>
            <small>
              {i < b.phase || b.win
                ? "REPOUSSÉ"
                : i === b.phase
                  ? "À L’ATTAQUE"
                  : "EN EMBUSCADE"}
            </small>
          </article>
        ))}
      </div>
      <div className="boss-gauges">
        <div>
          <label>
            Blackout Crew{" "}
            <b>
              {b.hp}/{b.maxHp} PV
            </b>
          </label>
          <progress aria-label="Vie des hackers" max={b.maxHp} value={b.hp} />
        </div>
        <div>
          <label>
            Bouclier de la brigade <b>{b.shield}%</b>
          </label>
          <progress
            aria-label="Bouclier de la brigade"
            max={100}
            value={b.shield}
          />
        </div>
      </div>
      {result ? (
        <>
          <div className={`boss-verdict ${b.win ? "good" : "bad"}`}>
            <span>{b.win ? "🏆" : "💥"}</span>
            <strong>
              {b.win
                ? "Vous avez repris le contrôle !"
                : "La Blackout Crew gagne cette fois."}
            </strong>
            <small>
              {(b.remaining / 1000).toFixed(1)} s restantes · Les statistiques
              ci-dessous viennent de vos vraies frappes.
            </small>
          </div>
          <div className="boss-scoreboard">
            {b.stats.map((p) => (
              <article key={p.id}>
                <strong>
                  {p.bot ? "🤖 " : ""}
                  {p.name}
                </strong>
                <b>
                  {p.correct} mots · {p.damage} dégâts
                </b>
                <small>
                  {p.wrong} erreurs · {p.wpm} mots/min normalisés
                </small>
              </article>
            ))}
          </div>
          {host ? (
            <button
              className="button primary wide"
              onClick={() => onAction("replay")}
            >
              Nouvelle partie ↻
            </button>
          ) : (
            <p className="micro">L’hôte peut lancer une nouvelle série.</p>
          )}
        </>
      ) : briefing ? (
        <div className="boss-brief">
          <span>⌨️</span>
          <h3>Tout le monde a un clavier. Tout le monde attaque.</h3>
          <p>
            Ton mot est personnel. Les accents et les majuscules sont tolérés.
            Une faute coûte 4 points de bouclier. Les bots aident, mais ne
            peuvent pas gagner à votre place.
          </p>
          <strong>Début du combat dans {Math.ceil(phaseLeft / 1000)} s</strong>
        </div>
      ) : (
        <>
          <div className="hacker-taunt">
            « {b.hackers[b.phase].line} »{" "}
            <small>
              Prochaine attaque dans {Math.ceil(b.attackIn / 1000)} s
            </small>
          </div>
          <form
            className="boss-word-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim() || pending || paused || b.own.readyIn > 0)
                return;
              onAction("bossWord", { id: b.own.id, text });
              setPending(true);
              clearTimeout(timer.current);
              timer.current = window.setTimeout(() => setPending(false), 350);
            }}
          >
            <label htmlFor="boss-word">TON MOT À TAPER</label>
            <strong className="boss-target" data-word-id={b.own.id}>
              {b.own.text}
            </strong>
            <div>
              <input
                id="boss-word"
                ref={input}
                value={text}
                onChange={(e) => setText(e.target.value)}
                disabled={paused}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={32}
                placeholder="Tape ici, puis Entrée…"
                aria-describedby="boss-word-help"
              />
              <button
                className="button orange"
                disabled={
                  paused || pending || b.own.readyIn > 0 || !text.trim()
                }
                type="submit"
              >
                Frapper ↵
              </button>
            </div>
            <p
              id="boss-word-help"
              className={`boss-personal-feedback ${b.own.feedback?.good ? "good" : ""}`}
            >
              {b.own.feedback?.text ||
                "Chaque bon mot retire de la vie aux hackers. Quatre mots de suite renforcent tes coups."}
            </p>
          </form>
          <div className="boss-live-hit" aria-live="polite">
            {b.feedback ? (
              <span key={b.feedback.id}>
                ⚡ {b.feedback.player} inflige {b.feedback.damage} dégâts à{" "}
                {b.feedback.hacker} !
              </span>
            ) : (
              "La brigade attend son premier coup…"
            )}
          </div>
          <div className="boss-personal-stats">
            <span>{me?.correct || 0} mots justes</span>
            <span>Combo ×{me?.combo || 0}</span>
            <span>{me?.damage || 0} dégâts</span>
          </div>
        </>
      )}
      {host && !result && (
        <details className="boss-admin">
          <summary>Gérer la brigade</summary>
          {players
            .filter((p) => !p.bot && p.id !== selfId)
            .map((p) => (
              <button
                key={p.id}
                className="kick-player"
                onClick={() => onKick(p.id)}
              >
                Exclure {p.name}
              </button>
            ))}
        </details>
      )}
      <small className="cyber-disclaimer">
        Combat fictif dans le jeu. Aucun piratage réel, aucun paiement.
      </small>
    </section>
  );
}
