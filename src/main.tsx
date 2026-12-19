import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { socket } from "./socket";
import "./style.css";
import { MISSIONS, DEFAULT_MISSION } from "../shared/missions.js";
import { gameAudio, type SoundName } from "./audio";
import {
  RhythmLock,
  BossBattle,
  type VirusState,
  type BossState,
} from "./cyber";

type Player = {
  id: string;
  name: string;
  color: string;
  ready: boolean;
  connected: boolean;
  bot: boolean;
};
type Cart = { ingredients: string[]; quantity: number; address: number | null };
type Role = {
  name: string;
  controls: string[];
  knows: string[];
  private: Partial<Cart>;
};
type State = {
  code: string;
  hostId: string;
  selfId: string;
  phase: string;
  round: number;
  players: Player[];
  remaining: number;
  phaseLeft: number;
  paused: string[];
  cart: Cart;
  role?: Role;
  ad: boolean;
  wrong: number;
  notice?: { id: string; text: string; kind: string };
  cursors: Record<string, { x: number; y: number }>;
  owners?: Record<string, string>;
  win?: boolean;
  reason?: string;
  target?: Cart;
  lastSubmitted?: Cart;
  prepared?: Cart;
  events?: string[];
  highlights?: string[];
  teamBrief?: Partial<Cart>;
  solo?: boolean;
  botsPaused?: boolean;
  botActivity?: string[];
  boost?: {
    used: boolean;
    left: number;
    cooldown: number;
    votes: string[];
    gained: number;
  };
  reactions?: {
    id: string;
    playerId: string;
    icon: string;
    text: string;
    left: number;
  }[];
  liveAction?: {
    id: string;
    playerId: string;
    icon: string;
    text: string;
    left: number;
  };
  stars?: number;
  sabotage?: { id: string; field: string; detail: string; left: number };
  virus?: VirusState | null;
  virusSummary?: {
    success: boolean;
    hits: number;
    needed: number;
    misses: number;
  };
  boss?: BossState | null;
  mission?: string;
  difficulty?: "rush" | "chill";
  duration?: number;
  penalty?: number;
  roundLimit?: number;
  score?: { wins: number; losses: number };
  missionRotation?: boolean;
  history?: {
    round: number;
    mission: string;
    win: boolean;
    remaining: number;
    wrong: number;
    stars?: number;
  }[];
};
type Catalog = {
  ingredients: { id: string; name: string; icon: string }[];
  addresses: string[];
};
const baseLabels: Record<string, string> = {
  ingredients: "les ingrédients",
  quantity: "le nombre de pizzas",
  address: "l’adresse de livraison",
  submit: "le bouton Commander",
  ad: "les fenêtres publicitaires",
};
const storage = "pizza-request-seat";
function Pizza({ small = false }: { small?: boolean }) {
  return (
    <div className={`pizza ${small ? "small" : ""}`} aria-hidden="true">
      <div className="pizza-cheese">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <i key={n} className={`pep pep${n}`} />
        ))}
        <b className="leaf l1" />
        <b className="leaf l2" />
        <b className="leaf l3" />
        <span className="eye e1" />
        <span className="eye e2" />
        <span className="smile" />
      </div>
    </div>
  );
}
function App() {
  const [state, setState] = useState<State | null>(null),
    [catalog, setCatalog] = useState<Catalog>({
      ingredients: [],
      addresses: [],
    });
  const theme = MISSIONS[state?.mission || "pizza"] || DEFAULT_MISSION;
  const unit = (quantity: number) =>
    quantity === 1 ? theme.unit : theme.plural;
  const labels: Record<string, string> = {
    ...baseLabels,
    ingredients: theme.selection.toLowerCase(),
    quantity: `le nombre de ${theme.plural}`,
    address: theme.destination.toLowerCase(),
    submit: `le bouton ${theme.submit.replace(" →", "")}`,
  };
  useEffect(() => {
    document.title = `Pizza Request — ${theme.title}`;
  }, [theme.title]);
  const [connected, setConnected] = useState(false),
    [name, setName] = useState(""),
    [code, setCode] = useState(
      new URLSearchParams(location.search).get("salon") || "",
    ),
    [join, setJoin] = useState(
      !!new URLSearchParams(location.search).get("salon"),
    );
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [muted, setMuted] = useState(
      localStorage.getItem("pizza-muted") === "true",
    ),
    [musicMuted, setMusicMuted] = useState(gameAudio.musicMuted),
    [copied, setCopied] = useState(false),
    [roleOpen, setRoleOpen] = useState(true),
    [mobileTicketOpen, setMobileTicketOpen] = useState(false),
    [kickTarget, setKickTarget] = useState<Player | null>(null),
    [toast, setToast] = useState("");
  const stateRef = useRef<State | null>(null),
    prevRef = useRef<State | null>(null),
    leavingRef = useRef(false),
    toastTimer = useRef<number>(0);
  stateRef.current = state;
  function sound(name: SoundName = "click") {
    gameAudio.sfx(name);
  }
  useEffect(() => {
    const unlock = () => {
      void gameAudio.unlock();
    };
    const visibility = () => gameAudio.visibility();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  function flash(message: string) {
    setToast((current) =>
      [
        ...current.split("\n").filter((line) => line && line !== message),
        message,
      ]
        .slice(-3)
        .join("\n"),
    );
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 6500);
  }
  useEffect(() => {
    if (!mobileTicketOpen || window.innerWidth > 720) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileTicketOpen(false);
    };
    window.addEventListener("keydown", close);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", close);
    };
  }, [mobileTicketOpen]);
  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      const saved = sessionStorage.getItem(storage);
      if (saved) {
        try {
          socket.emit(
            "enter",
            { mode: "resume", ...JSON.parse(saved) },
            (r: any) => {
              if (r.ok) leavingRef.current = false;
              if (!r.ok) {
                sessionStorage.removeItem(storage);
                setState(null);
                setError(r.error);
              }
            },
          );
        } catch {
          sessionStorage.removeItem(storage);
        }
      }
    };
    const onState = (s: State) => {
      if (leavingRef.current) return;
      const prev = prevRef.current;
      const selected = MISSIONS[s.mission || "pizza"] || DEFAULT_MISSION;
      setCatalog({
        ingredients: selected.items,
        addresses: selected.addresses,
      });
      if (s.notice?.id && s.notice.id !== prev?.notice?.id) {
        flash(s.notice.text);
        sound(
          s.notice.kind === "error"
            ? "error"
            : s.notice.kind === "virus"
              ? "virus"
              : s.notice.kind === "boost"
                ? "boost"
                : "promo",
        );
      }
      if (s.phase === "rotation" && prev?.phase !== "rotation") {
        setRoleOpen(true);
        sound("rotation");
      }
      if (s.phase !== prev?.phase) setMobileTicketOpen(false);
      if (s.virus?.id !== prev?.virus?.id) setMobileTicketOpen(false);
      if (s.phase === "result" && prev?.phase !== "result")
        sound(s.win ? "win" : "lose");
      if (s.phase === "boss-result" && prev?.phase !== "boss-result")
        sound(s.boss?.win ? "win" : "lose");
      if (s.phase === "boss" && prev?.phase !== "boss") sound("start");
      if (
        s.phase === "countdown" &&
        (prev?.phase !== "countdown" ||
          Math.ceil(s.phaseLeft / 1000) !== Math.ceil(prev.phaseLeft / 1000))
      )
        sound("countdown");
      if (s.phase === "playing" && prev?.phase === "countdown") sound("start");
      if (
        s.phase === "playing" &&
        s.remaining <= 10000 &&
        Math.ceil(s.remaining / 1000) !==
          Math.ceil((prev?.remaining ?? 0) / 1000)
      )
        sound("tick");
      if (s.ad && !prev?.ad) sound("ad");
      if (
        s.reactions?.some(
          (r) => !prev?.reactions?.some((old) => old.id === r.id),
        )
      )
        sound("signal");
      if (
        prev?.cart &&
        s.cart &&
        JSON.stringify(prev.cart) !== JSON.stringify(s.cart)
      )
        sound("cart");
      prevRef.current = s;
      setState(s);
    };
    const onDisconnect = () => setConnected(false);
    const onReplaced = () => {
      leavingRef.current = true;
      sessionStorage.removeItem(storage);
      setState(null);
      setError("Ta place est ouverte dans une autre fenêtre.");
    };
    const onKicked = (data: { message: string }) => {
      leavingRef.current = true;
      sessionStorage.removeItem(storage);
      setState(null);
      stateRef.current = null;
      prevRef.current = null;
      setMobileTicketOpen(false);
      setKickTarget(null);
      setJoin(false);
      setCode("");
      setToast("");
      setError(data.message);
      sound("error");
    };
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("state", onState);
    socket.on("catalog", setCatalog);
    socket.on("replaced", onReplaced);
    socket.on("kicked", onKicked);
    socket.connect();
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("state", onState);
      socket.off("catalog", setCatalog);
      socket.off("replaced", onReplaced);
      socket.off("kicked", onKicked);
      socket.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(""), 7000);
    return () => clearTimeout(t);
  }, [error]);
  const enter = (mode: string) => {
    if (busy) return;
    setBusy(true);
    setError("");
    sound();
    socket
      .timeout(7000)
      .emit("enter", { mode, name, code }, (err: any, r: any) => {
        setBusy(false);
        if (err) {
          setError("Le serveur ne répond pas. Réessaie.");
          return;
        }
        if (!r.ok) {
          setError(r.error);
          return;
        }
        leavingRef.current = false;
        sessionStorage.setItem(
          storage,
          JSON.stringify({ code: r.code, token: r.token }),
        );
      });
  };
  const act = (type: string, value?: unknown) => {
    if (!connected) return;
    sound();
    socket.timeout(5000).emit("action", { type, value }, (err: any, r: any) => {
      if (err)
        setError("Connexion interrompue. Réessaie après la reconnexion.");
      else if (!r.ok) {
        setError(r.error);
        sound("error");
      }
    });
  };
  const leave = () => {
    leavingRef.current = true;
    socket.emit("leave", {}, () => {});
    sessionStorage.removeItem(storage);
    setState(null);
    prevRef.current = null;
    setToast("");
  };
  const copyInvite = async () => {
    const url = `${location.origin}/?salon=${state?.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError(`Lien à partager : ${url}`);
    }
  };
  const me = state?.players.find((p) => p.id === state.selfId),
    host = state?.selfId === state?.hostId;
  const can = (c: string) =>
    !!state?.role?.controls.includes(c) &&
    state.phase === "playing" &&
    !state.virus &&
    state.paused.length === 0 &&
    connected;
  const owner = (c: string) =>
    state?.solo ? "Toi + les bots" : state?.owners?.[c] || "";
  const ingredientNames = (ids: string[]) =>
    ids
      .map((id) => catalog.ingredients.find((i) => i.id === id)?.name || id)
      .join(", ");
  const order = (c: Cart | null | undefined) =>
    c ? (
      <>
        <strong>
          {c.quantity} {unit(c.quantity)}
        </strong>
        <span>{ingredientNames(c.ingredients) || "Aucun ingrédient"}</span>
        <span>
          {c.address === null ? "Aucune adresse" : catalog.addresses[c.address]}
        </span>
      </>
    ) : (
      <span>Aucune commande envoyée</span>
    );
  const phase = state?.phase;
  const inBoss = !!phase?.startsWith("boss");
  const brief = { ...state?.teamBrief, ...state?.role?.private };
  const ticket = (
    <div className="request-ticket" aria-label="Bon demandé">
      <div className="ticket-heading">
        <span>✦ BON DEMANDÉ</span>
        <small>
          {state?.role?.knows.length
            ? "TES INFOS PRIVÉES"
            : state?.teamBrief?.ingredients ||
                state?.teamBrief?.address !== undefined
              ? "INFOS TRANSMISES"
              : "À DEMANDER À L’ÉQUIPE"}
        </small>
      </div>
      <div className="ticket-quantity">
        <span>{theme.icon}</span>
        <strong>
          {brief.quantity !== undefined
            ? `${brief.quantity} ${unit(brief.quantity)}`
            : "Quantité ?"}
        </strong>
      </div>
      <div className="ticket-items">
        {brief.ingredients ? (
          brief.ingredients.map((id) => {
            const item = catalog.ingredients.find((i) => i.id === id);
            return (
              <span key={id}>
                <b>{item?.icon}</b>
                {item?.name}
              </span>
            );
          })
        ) : (
          <p className="ticket-missing">
            La sélection est sur le bon d’un coéquipier. Demande-lui !
          </p>
        )}
      </div>
      <div className="ticket-address">
        <span>📍 {theme.destination}</span>
        <strong>
          {brief.address !== undefined && brief.address !== null
            ? catalog.addresses[brief.address]
            : "Ton équipe connaît la destination."}
        </strong>
      </div>
      <small className="ticket-footnote">
        {state?.role?.knows.length
          ? "Annonce ces infos à voix haute. Le panier, lui, est partagé."
          : "Ce bon rassemble seulement les infos qui t’ont été transmises."}
      </small>
    </div>
  );
  return (
    <div className="app">
      <header className="topbar">
        <a
          className="brand"
          href="/"
          onClick={(e) => {
            e.preventDefault();
            if (!state) sound();
          }}
        >
          <span className="brand-icon">↖</span> PIZZA <b>REQUEST</b>
        </a>
        <div className="top-actions">
          <span className={`connection ${connected ? "on" : ""}`}>
            {connected ? "En ligne" : "Reconnexion…"}
          </span>
          <button
            className="icon-button"
            aria-label={muted ? "Activer les sons" : "Couper les sons"}
            title={muted ? "Activer les sons" : "Couper les sons"}
            onClick={() => {
              gameAudio.setEffectsMuted(!muted);
              setMuted(!muted);
              if (muted) sound();
            }}
          >
            {muted ? "♪ ×" : "♪"}
          </button>
          <button
            className="icon-button"
            aria-label={musicMuted ? "Activer la musique" : "Couper la musique"}
            title={
              musicMuted
                ? "Activer la musique chill"
                : "Couper la musique chill"
            }
            onClick={() => {
              gameAudio.setMusicMuted(!musicMuted);
              setMusicMuted(!musicMuted);
              void gameAudio.unlock();
            }}
          >
            {musicMuted ? "♫ ×" : "♫"}
          </button>
          {state && (
            <button className="text-button" onClick={leave}>
              Quitter
            </button>
          )}
        </div>
      </header>
      {error && (
        <div className="error-toast" role="alert">
          {error}
          <button aria-label="Fermer le message" onClick={() => setError("")}>
            ×
          </button>
        </div>
      )}
      {!state ? (
        <main className="landing">
          <div className="hero-copy">
            <span className="eyebrow">
              <i /> LE PARTY GAME QUI DÉRAPE
            </span>
            <h1>
              Une tâche simple.
              <br />
              Vos potes
              <br />
              <em>aux commandes.</em>
            </h1>
            <p className="hero-description">
              Un ordi. Des rôles secrets. Trois manches sous pression.
              <br />
              Parlez-vous, cliquez… et priez pour la pizza.
            </p>
            <div className="tags">
              <span>☺ 2–6 participants · bots possibles</span>
              <span>◷ Rush : 60 → 50 → 40 s</span>
              <span>↗ Chacun son écran</span>
            </div>
            <div className="mini-how">
              <span>
                01 <b>Réunis tes potes</b>
              </span>
              <span>
                02 <b>Répartissez le bazar</b>
              </span>
              <span>
                03 <b>Faites livrer !</b>
              </span>
            </div>
          </div>
          <section className="welcome-window">
            <div className="window-bar">
              <span>
                <i /> nouvelle_partie.exe
              </span>
              <span>— □ ×</span>
            </div>
            <div className="welcome-art">
              <span className="sticker sticker-left">MISSION N° 01</span>
              <Pizza />
              <span className="sticker sticker-right">
                CHAUD
                <br />
                DEVANT !
              </span>
              <div className="fake-cursor">
                ↖ <span>ton pote</span>
              </div>
            </div>
            <div className="welcome-form">
              <span className="eyebrow">CE SOIR, C’EST VOUS LE SERVICE</span>
              <h2>
                Pizza Panic<span>™</span>
              </h2>
              <p>La commande est simple. L’équipe, moins.</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  enter(join ? "join" : "create");
                }}
              >
                <label htmlFor="nickname">Ton petit nom</label>
                <input
                  id="nickname"
                  autoComplete="nickname"
                  placeholder="Ex. Capitaine Mozza"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  minLength={2}
                  maxLength={18}
                  required
                />
                {join && (
                  <>
                    <label htmlFor="room-code">Code du salon</label>
                    <input
                      id="room-code"
                      className="code-input"
                      placeholder="ABCDE"
                      value={code}
                      onChange={(e) => setCode(e.target.value.toUpperCase())}
                      maxLength={5}
                      minLength={5}
                      required
                    />
                  </>
                )}
                <button
                  className="button primary wide"
                  disabled={!connected || busy}
                >
                  {busy
                    ? "Un instant…"
                    : join
                      ? "Rejoindre le salon →"
                      : "Créer un salon →"}
                </button>
              </form>
              <div className="or">
                <span />
                ou
                <span />
              </div>
              <button
                className="button secondary wide"
                onClick={() => setJoin(!join)}
              >
                {join ? "Créer mon propre salon" : "Rejoindre"}
              </button>
              <p className="micro">
                Sans compte · Sans téléchargement · Entre amis
              </p>
            </div>
          </section>
          <div className="landing-foot">
            <span>⌁ À savourer ensemble, en personne ou sur Discord.</span>
            <span>100 % fictif. 0 € débité. Beaucoup de fromage.</span>
          </div>
        </main>
      ) : (
        <main className={`room-page ${phase === "lobby" ? "lobby-page" : ""}`}>
          <div className="room-heading">
            <div>
              <span className="eyebrow">
                {inBoss
                  ? "FINAL BOSS · BLACKOUT CREW"
                  : phase === "lobby"
                    ? "LE CALME AVANT LA COMMANDE"
                    : `MANCHE ${state.round}/${state.roundLimit} · ${theme.title.toUpperCase()}`}
              </span>
              <h1>
                {inBoss
                  ? "La brigade contre-attaque."
                  : phase === "lobby"
                    ? "La brigade se rassemble."
                    : phase === "result"
                      ? state.win
                        ? "Bien joué, les artistes !"
                        : "On retente le coup ?"
                      : "Ça va bien se passer."}
                <span className="heading-star">✳</span>
              </h1>
            </div>
            <div className="room-code">
              <span>SALON</span>
              <strong>{state.code}</strong>
            </div>
          </div>
          <div className="match-progress" aria-label="Progression de la série">
            <div className="round-chips">
              {Array.from({ length: state.roundLimit ?? 3 }, (_, i) => {
                const played = state.history?.find((h) => h.round === i + 1);
                return (
                  <span
                    key={i}
                    className={
                      played
                        ? played.win
                          ? "won"
                          : "lost"
                        : (phase === "lobby"
                              ? state.round + 1
                              : state.round) ===
                            i + 1
                          ? "current"
                          : ""
                    }
                  >
                    {played ? (played.win ? "✓" : "×") : i + 1}{" "}
                    <small>Manche {i + 1}</small>
                  </span>
                );
              })}
            </div>
            <strong>
              {state.score?.wins ?? 0} réussie
              {(state.score?.wins ?? 0) > 1 ? "s" : ""} ·{" "}
              {state.score?.losses ?? 0} ratée
              {(state.score?.losses ?? 0) > 1 ? "s" : ""}
            </strong>
          </div>
          {phase === "lobby" ? (
            <div className="lobby-grid">
              <section className="panel">
                <div className="panel-title">
                  <h2>
                    La brigade <small>{state.players.length}/6</small>
                  </h2>
                  <span>☺</span>
                </div>
                <div className="player-list">
                  {state.players.map((p, i) => (
                    <div className="player-row" key={p.id}>
                      <span className="avatar" style={{ background: p.color }}>
                        {p.name[0].toUpperCase()}
                      </span>
                      <div>
                        <strong>
                          {p.name}{" "}
                          {p.id === state.selfId && <small>(toi)</small>}
                        </strong>
                        <span>
                          {p.id === state.hostId
                            ? "♛ Hôte"
                            : p.bot
                              ? "🤖 Coéquipier automatique"
                              : "Commis de compétition"}
                        </span>
                      </div>
                      <span className={`ready-tag ${p.ready ? "yes" : ""}`}>
                        {!p.connected
                          ? "Absent"
                          : p.ready
                            ? "✓ Prêt"
                            : "En cuisine…"}
                      </span>
                      <span className="player-index">0{i + 1}</span>
                      {host && !p.bot && p.id !== state.selfId && (
                        <button
                          className="kick-player"
                          aria-label={`Exclure ${p.name}`}
                          onClick={() => setKickTarget(p)}
                        >
                          Exclure
                        </button>
                      )}
                      {host && p.bot && (
                        <button
                          className="remove-bot"
                          aria-label={`Retirer ${p.name}`}
                          onClick={() => act("removeBot", p.id)}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                  {Array.from(
                    { length: Math.max(0, 2 - state.players.length) },
                    (_, i) => (
                      <div className="empty-seat" key={i}>
                        + Un pote manque à l’appel
                      </div>
                    ),
                  )}
                </div>
                <div className="bot-lobby">
                  <strong>🤖 Il manque du monde ?</strong>
                  <p>
                    Les bots complètent la brigade. En solo, tu gardes tous les
                    boutons. En Rush, tu composes la sélection et tu valides ;
                    en Chill, ils peuvent tout préparer pour toi.
                  </p>
                  {host ? (
                    <button
                      className="button secondary wide"
                      disabled={state.players.length >= 6}
                      onClick={() =>
                        act(state.players.length < 2 ? "fillBots" : "addBot")
                      }
                    >
                      {state.players.length < 2
                        ? "Compléter avec des bots"
                        : "Ajouter un bot"}
                    </button>
                  ) : (
                    <small>L’hôte peut ajouter des bots.</small>
                  )}
                </div>
                <div className="invite">
                  <p>
                    Chacun rejoint depuis son propre téléphone ou ordinateur.
                  </p>
                  <div className="invite-link">
                    {location.origin}/?salon={state.code}
                  </div>
                  <button
                    className="button secondary wide"
                    onClick={copyInvite}
                  >
                    {copied
                      ? "✓ Lien copié !"
                      : "↗ Copier le lien d’invitation"}
                  </button>
                </div>
              </section>
              <section className="panel mission-card">
                <div className="mission-art">
                  {theme.id === "pizza" ? (
                    <Pizza small />
                  ) : (
                    <div className="mission-mascot">{theme.icon}</div>
                  )}
                  <span>{theme.title.toUpperCase()}</span>
                </div>
                <div className="mission-body">
                  <span className="eyebrow">
                    MANCHE {state.round + 1}/{state.roundLimit} ·{" "}
                    {state.duration! / 1000} SECONDES
                  </span>
                  <h2>{theme.title}</h2>
                  <p>{theme.intro}</p>
                  <div
                    className="mission-picker"
                    aria-label="Choix de la mission"
                  >
                    {Object.values(MISSIONS).map((m) => (
                      <button
                        key={m.id}
                        disabled={!host}
                        aria-pressed={theme.id === m.id}
                        onClick={() => act("setMission", m.id)}
                      >
                        {m.icon}
                        <span>{m.title}</span>
                      </button>
                    ))}
                  </div>
                  <div
                    className="difficulty-picker"
                    aria-label="Choix du niveau"
                  >
                    <button
                      disabled={!host}
                      aria-pressed={state.difficulty === "rush"}
                      onClick={() => act("setDifficulty", "rush")}
                    >
                      🔥 Rush · 60→40 s
                    </button>
                    <button
                      disabled={!host}
                      aria-pressed={state.difficulty === "chill"}
                      onClick={() => act("setDifficulty", "chill")}
                    >
                      🌿 Chill · 90→70 s
                    </button>
                  </div>
                  <p className="difficulty-detail">
                    {state.difficulty === "rush"
                      ? "À toi de composer la sélection et de valider. Les bots ne gagnent plus à ta place en solo."
                      : "Aide complète des bots en solo pour s’entraîner."}{" "}
                    Pénalité : −{state.penalty! / 1000} s. Chaque manche est
                    plus difficile.
                  </p>
                  <div className="series-settings">
                    <label>
                      Manches{" "}
                      <select
                        aria-label="Nombre de manches"
                        disabled={!host || state.round > 0}
                        value={state.roundLimit}
                        onChange={(e) =>
                          act("setRounds", Number(e.target.value))
                        }
                      >
                        <option value={3}>3 manches</option>
                        <option value={5}>5 manches</option>
                      </select>
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={!!state.missionRotation}
                        disabled={!host}
                        onChange={(e) =>
                          act("setMissionRotation", e.target.checked)
                        }
                      />
                      Changer de mission à chaque manche
                    </label>
                  </div>
                  <ol className="rules">
                    <li>
                      <b>Lis ton rôle secret.</b> Tu sais des choses que les
                      autres ignorent.
                    </li>
                    <li>
                      <b>Parlez-vous à voix haute.</b> En personne ou sur
                      Discord, à vous de jouer.
                    </li>
                    <li>
                      <b>Surveille le chrono.</b> {state.duration! / 1000}{" "}
                      secondes. En solo, tous les boutons restent disponibles ;
                      à plusieurs, les rôles tournent à mi-parcours.
                    </li>
                  </ol>
                  <button
                    className={`button wide ${me?.ready ? "ready-button" : "primary"}`}
                    onClick={() => act("ready", !me?.ready)}
                  >
                    {me?.ready ? "✓ Je suis prêt · Annuler" : "Je suis prêt !"}
                  </button>
                  {host ? (
                    <button
                      className="button orange wide"
                      disabled={
                        state.players.length < 2 ||
                        state.players.some((p) => !p.ready || !p.connected)
                      }
                      onClick={() => act("start")}
                    >
                      Lancer la mission →
                    </button>
                  ) : (
                    <p className="micro">
                      L’hôte lance dès que tout le monde est prêt.
                    </p>
                  )}
                  <p className="micro">
                    {state.players.length < 2
                      ? "2 participants minimum. Un humain + un bot suffit."
                      : "Tous prêts ? Le fromage n’attend pas."}
                  </p>
                </div>
              </section>
            </div>
          ) : phase === "result" ? (
            <section
              className={`result-panel panel ${state.win ? "victory" : ""}`}
            >
              {state.win && (
                <div className="confetti" aria-hidden="true">
                  {Array.from({ length: 24 }, (_, i) => (
                    <i key={i} style={{ "--n": i } as React.CSSProperties} />
                  ))}
                </div>
              )}
              <div className="result-banner">
                <span className="result-emoji">
                  {state.win ? theme.icon : "⏰"}
                </span>
                <div>
                  <span className="eyebrow">
                    {state.win ? "MISSION ACCOMPLIE" : "MISSION RATÉE"}
                  </span>
                  <h2>{state.reason}</h2>
                  <p>
                    {state.win
                      ? "La communication a meilleur goût avec du fromage."
                      : "Un petit débrief, et on remet le four en route ?"}
                  </p>
                </div>
              </div>
              <div
                className="performance"
                aria-label={`${state.stars ?? 0} étoiles sur 3`}
              >
                <span aria-hidden="true">
                  {[1, 2, 3].map((n) => (
                    <b
                      key={n}
                      className={n <= (state.stars ?? 0) ? "earned" : ""}
                    >
                      ★
                    </b>
                  ))}
                </span>
                <strong>
                  {state.stars === 3
                    ? "Dream Team"
                    : state.stars === 2
                      ? "Chaos Masters"
                      : state.win
                        ? "Last Second Heroes"
                        : "Certified Chaos"}
                </strong>
                <small>
                  {state.win
                    ? "3 ★ : zéro erreur et au moins un tiers du chrono restant. 2 ★ : une erreur maximum."
                    : "Cette fois, c’est le chaos qui a gagné. On prend notre revanche ?"}
                </small>
              </div>
              {state.round === (state.roundLimit ?? 3) && (
                <div className="series-finish">
                  <strong>
                    Missions terminées · {state.score?.wins}/{state.roundLimit}{" "}
                    missions réussies
                  </strong>
                  <p>
                    La Blackout Crew bloque la sortie. Un dernier combat pour
                    reprendre le bureau !
                  </p>
                </div>
              )}
              <div className="result-stats">
                <div>
                  <b>{(state.remaining / 1000).toFixed(1)} s</b>
                  <span>restantes</span>
                </div>
                <div>
                  <b>{state.wrong}</b>
                  <span>
                    validation{state.wrong > 1 ? "s" : ""} incorrecte
                    {state.wrong > 1 ? "s" : ""}
                  </span>
                </div>
              </div>

              <div className="order-compare">
                <article>
                  <span className="eyebrow">LE BON ATTENDU</span>
                  {order(state.target)}
                </article>
                <article>
                  <span className="eyebrow">DERNIÈRE COMMANDE ENVOYÉE</span>
                  {order(state.lastSubmitted)}
                </article>
                {!state.lastSubmitted && (
                  <article>
                    <span className="eyebrow">PANIER PRÉPARÉ À LA FIN</span>
                    {order(state.prepared)}
                  </article>
                )}
              </div>
              <div className="debrief">
                <h3>Le petit débrief de la brigade</h3>
                {state.virusSummary && (
                  <p>
                    👾 Verrouillage{" "}
                    {state.virusSummary.success
                      ? "repoussé"
                      : "levé par le secours"}{" "}
                    : {state.virusSummary.hits}/{state.virusSummary.needed}{" "}
                    notes, {state.virusSummary.misses} erreurs.
                  </p>
                )}
                {state.highlights?.map((t, i) => (
                  <p key={i}>↳ {t}</p>
                ))}
                <details>
                  <summary>Journal de la manche</summary>
                  {state.events?.map((t, i) => (
                    <p key={i}>{t}</p>
                  ))}
                </details>
              </div>
              {host ? (
                <button
                  className="button primary"
                  onClick={() =>
                    act(
                      state.round >= (state.roundLimit ?? 3)
                        ? "startBoss"
                        : "replay",
                    )
                  }
                >
                  {state.round < (state.roundLimit ?? 3)
                    ? `Manche suivante · ${state.round + 1}/${state.roundLimit} →`
                    : "Affronter la Blackout Crew →"}
                </button>
              ) : (
                <p>En attente de l’hôte pour rejouer…</p>
              )}
            </section>
          ) : inBoss && state.boss ? (
            <BossBattle
              boss={state.boss}
              phase={phase!}
              phaseLeft={state.phaseLeft}
              paused={state.paused.length > 0 || !connected}
              host={host}
              missionScore={state.score?.wins ?? 0}
              roundLimit={state.roundLimit ?? 3}
              selfId={state.selfId}
              players={state.players}
              onAction={act}
              onKick={(id) =>
                setKickTarget(state.players.find((p) => p.id === id) || null)
              }
            />
          ) : (
            <>
              <div className="game-toolbar">
                <div className="crew">
                  {state.players.map((p) => (
                    <span
                      key={p.id}
                      title={p.name}
                      className={`crew-chip ${p.id === state.selfId ? "is-me" : ""}`}
                    >
                      <i style={{ background: p.color }} />
                      {p.name}
                      {!p.connected ? " · absent" : ""}
                      {host && !p.bot && p.id !== state.selfId && (
                        <button
                          className="crew-kick"
                          aria-label={`Exclure ${p.name}`}
                          onClick={() => setKickTarget(p)}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <div
                  className={`timer ${state.remaining <= 15000 ? "urgent" : ""}`}
                  role="timer"
                >
                  <span>◷</span>{" "}
                  {String(Math.ceil(state.remaining / 1000)).padStart(2, "0")}
                  <small>sec</small>
                </div>
              </div>
              <section
                className={`party-bar ${state.boost?.used ? "boost-done" : ""}`}
                aria-label="Actions d’équipe"
              >
                <div className="boost-main">
                  <button
                    className="high-five"
                    disabled={
                      phase !== "playing" ||
                      state.paused.length > 0 ||
                      !connected ||
                      state.boost?.used ||
                      !!state.boost?.votes.includes(state.selfId) ||
                      (state.boost?.cooldown ?? 0) > 0 ||
                      (state.duration ?? 60000) - state.remaining < 10000
                    }
                    onClick={() => act("highFive")}
                  >
                    <span>🙌</span>
                    {state.boost?.used
                      ? "+5 s sauvées !"
                      : state.boost?.votes.includes(state.selfId)
                        ? "Main levée !"
                        : "High Five !"}
                  </button>
                  <div className="boost-copy">
                    <strong>
                      {state.boost?.used
                        ? "La brigade a frappé ensemble."
                        : state.boost?.left
                          ? `Tous ensemble ! ${Math.ceil(state.boost.left / 1000)} s`
                          : (state.boost?.cooldown ?? 0) > 0
                            ? `On retente dans ${Math.ceil(state.boost!.cooldown / 1000)} s…`
                            : "Toutes les mains = +5 secondes"}
                    </strong>
                    <small>
                      {state.boost?.used
                        ? "Un seul bonus par manche. À vous de finir !"
                        : (state.duration ?? 60000) - state.remaining < 10000
                          ? "Disponible après 10 secondes de jeu."
                          : "Chacun clique dans les 5 s. Les bots participent aussi."}
                    </small>
                    <div className="high-five-hands">
                      {state.players.map((p) => (
                        <span
                          key={p.id}
                          title={p.name}
                          className={
                            state.boost?.votes.includes(p.id) ? "raised" : ""
                          }
                          style={
                            { "--player-color": p.color } as React.CSSProperties
                          }
                        >
                          {state.boost?.votes.includes(p.id) ? "🙌" : "·"}
                          <small>{p.name}</small>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
                <div
                  className="reaction-buttons"
                  aria-label="Réactions rapides"
                >
                  {[
                    { value: "ready", icon: "👌", text: "C’est prêt !" },
                    { value: "wait", icon: "✋", text: "Attendez !" },
                    { value: "help", icon: "🛟", text: "Au secours !" },
                    { value: "oops", icon: "🙈", text: "Oups…" },
                  ].map((r) => (
                    <button
                      key={r.value}
                      title={r.text}
                      aria-label={`Réagir : ${r.text}`}
                      disabled={
                        phase !== "playing" ||
                        state.paused.length > 0 ||
                        !connected
                      }
                      onClick={() => act("signal", r.value)}
                    >
                      <span>{r.icon}</span>
                      <small>{r.text}</small>
                    </button>
                  ))}
                </div>
                <div className="reaction-stage" aria-live="polite">
                  {state.reactions?.slice(-3).map((r) => {
                    const player = state.players.find(
                      (p) => p.id === r.playerId,
                    );
                    return (
                      <span
                        key={r.id}
                        className="reaction-bubble"
                        style={{ borderColor: player?.color }}
                      >
                        <b>{r.icon}</b> {player?.name} : {r.text}
                      </span>
                    );
                  })}
                </div>
              </section>
              <div className="game-grid">
                <section
                  className="desktop-window"
                  onPointerMove={(e) => {
                    if (e.pointerType !== "mouse" || phase !== "playing")
                      return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    socket.emit("cursor", {
                      x: (e.clientX - rect.left) / rect.width,
                      y: (e.clientY - rect.top) / rect.height,
                    });
                  }}
                >
                  <div className="window-bar">
                    <span>
                      <i /> {theme.domain}
                    </span>
                    <span>— □ ×</span>
                  </div>
                  <div className="browser-url">
                    <span>← &nbsp; ↻</span>
                    <span>♧ {theme.domain} / simulation</span>
                    <span>☆</span>
                  </div>
                  <div className="pizza-site">
                    {state.sabotage && (
                      <div
                        className="virus-alert"
                        aria-label="Alerte Cart Goblin"
                        key={state.sabotage.id}
                      >
                        <span className="virus-face" aria-hidden="true">
                          👾
                        </span>
                        <div>
                          <small>FAUX VIRUS DU JEU</small>
                          <strong>Cart Goblin a encore frappé !</strong>
                          <p>{state.sabotage.detail}</p>
                          <small>
                            Vérifiez votre bon et réparez le panier. Le virus
                            est parti, les dégâts restent !
                          </small>
                        </div>
                      </div>
                    )}
                    <div
                      className="activity-ribbon"
                      key={state.liveAction?.id || "idle"}
                    >
                      <span>{state.liveAction?.icon || theme.icon}</span>
                      <p>
                        {state.liveAction ? (
                          <>
                            <b
                              style={{
                                color: state.players.find(
                                  (p) => p.id === state.liveAction?.playerId,
                                )?.color,
                              }}
                            >
                              {
                                state.players.find(
                                  (p) => p.id === state.liveAction?.playerId,
                                )?.name
                              }
                            </b>{" "}
                            {state.liveAction.text}
                          </>
                        ) : state.remaining <= 15000 ? (
                          "Dernière ligne droite ! Vérifiez, respirez… cliquez !"
                        ) : (
                          "Un seul panier. Plusieurs mains. Qu’est-ce qui pourrait mal se passer ?"
                        )}
                      </p>
                    </div>
                    <div className="site-header">
                      <strong>
                        {theme.brand}
                        <i>®</i>
                      </strong>
                      <span>{theme.subtitle}</span>
                      <span className="open-badge">● {theme.status}</span>
                    </div>
                    <div
                      className="site-intro"
                      style={{ background: theme.tint }}
                    >
                      <span className="eyebrow">À PARTAGER. OU PAS.</span>
                      <h2>{theme.compose}</h2>
                      <div className="pizza-stamp">
                        100 %<br />
                        <b>FICTIF</b>
                      </div>
                    </div>
                    <div className="site-form">
                      <section
                        className={
                          state.sabotage?.field === "ingredients"
                            ? "sabotaged-control"
                            : ""
                        }
                      >
                        <div className="control-title">
                          <h3>
                            <span>01</span> {theme.selection}
                          </h3>
                          <small>{owner("ingredients")} contrôle</small>
                        </div>
                        <div className="ingredient-grid">
                          {catalog.ingredients.map((i) => (
                            <button
                              key={i.id}
                              className={`ingredient ${state.cart.ingredients.includes(i.id) ? "selected" : ""}`}
                              disabled={!can("ingredients")}
                              onClick={() => act("ingredient", i.id)}
                              aria-pressed={state.cart.ingredients.includes(
                                i.id,
                              )}
                            >
                              <span>{i.icon}</span>
                              {i.name}
                              <i>
                                {state.cart.ingredients.includes(i.id)
                                  ? "✓"
                                  : "+"}
                              </i>
                            </button>
                          ))}
                        </div>
                      </section>
                      <section
                        className={`quantity-row ${state.sabotage?.field === "quantity" ? "sabotaged-control" : ""}`}
                      >
                        <div className="control-title">
                          <h3>
                            <span>02</span> {theme.quantity}
                          </h3>
                          <small>{owner("quantity")} contrôle</small>
                        </div>
                        <div className="quantity-control">
                          <button
                            aria-label={`Retirer ${theme.article}`}
                            disabled={
                              !can("quantity") || state.cart.quantity <= 1
                            }
                            onClick={() =>
                              act("quantity", state.cart.quantity - 1)
                            }
                          >
                            −
                          </button>
                          <strong key={state.cart.quantity}>
                            {state.cart.quantity}
                          </strong>
                          <button
                            aria-label={`Ajouter ${theme.article}`}
                            disabled={
                              !can("quantity") || state.cart.quantity >= 4
                            }
                            onClick={() =>
                              act("quantity", state.cart.quantity + 1)
                            }
                          >
                            +
                          </button>
                          <span>{unit(state.cart.quantity)}</span>
                        </div>
                      </section>
                      <section
                        className={
                          state.sabotage?.field === "address"
                            ? "sabotaged-control"
                            : ""
                        }
                      >
                        <div className="control-title">
                          <h3>
                            <span>03</span> {theme.destination}
                          </h3>
                          <small>{owner("address")} contrôle</small>
                        </div>
                        <label className="sr-only" htmlFor="address">
                          {theme.destination}
                        </label>
                        <select
                          id="address"
                          disabled={!can("address")}
                          value={state.cart.address ?? ""}
                          onChange={(e) =>
                            act("address", Number(e.target.value))
                          }
                        >
                          <option value="" disabled>
                            {theme.placeholder}
                          </option>
                          {catalog.addresses.map((a, i) => (
                            <option value={i} key={a}>
                              {a}
                            </option>
                          ))}
                        </select>
                      </section>
                      <section className="basket">
                        <div>
                          <h3>♧ Votre panier</h3>
                          <p key={state.cart.ingredients.join()}>
                            {state.cart.quantity} {unit(state.cart.quantity)} ·{" "}
                            {ingredientNames(state.cart.ingredients) ||
                              "Sélection à composer"}
                          </p>
                          <p>
                            {state.cart.address === null
                              ? "Adresse à renseigner"
                              : catalog.addresses[state.cart.address]}
                          </p>
                        </div>
                        <span>
                          0 €<small>pour de faux</small>
                        </span>
                      </section>
                      <button
                        className="button orange wide order-button"
                        disabled={!can("submit") || state.ad}
                        onClick={() => act("submit")}
                      >
                        {theme.submit}
                      </button>
                      <div className="checkout-note">
                        <span>{owner("submit")} a le dernier clic.</span>
                        <span>Aucun paiement réel.</span>
                      </div>
                    </div>
                  </div>
                  {Object.entries(state.cursors)
                    .filter(([id]) => id !== state.selfId)
                    .map(([id, c]) => {
                      const p = state.players.find((p) => p.id === id);
                      return (
                        p && (
                          <div
                            className="remote-cursor"
                            key={id}
                            style={{
                              left: `${c.x * 100}%`,
                              top: `${c.y * 100}%`,
                              color: p.color,
                            }}
                          >
                            ➤
                            <span style={{ background: p.color }}>
                              {p.name}
                            </span>
                          </div>
                        )
                      );
                    })}
                  {state.ad && (
                    <div className="ad-overlay">
                      <div className="ad-popup">
                        <span className="eyebrow">
                          PUBLICITÉ PAS TRÈS CIBLÉE
                        </span>
                        <span className="ad-icon">🧦</span>
                        <h2>
                          Des chaussettes
                          <br />
                          pour vos pizzas !
                        </h2>
                        <p>Enfin une croûte qui n’a plus froid.</p>
                        <button
                          className="button primary"
                          disabled={!can("ad")}
                          onClick={() => act("closeAd")}
                        >
                          Fermer cette publicité ×
                        </button>
                        <small>
                          Seul {owner("submit")} peut fermer la fenêtre.
                        </small>
                      </div>
                    </div>
                  )}
                </section>
                <aside
                  id="my-role"
                  className={`role-panel ${roleOpen ? "expanded" : ""} ${mobileTicketOpen ? "mobile-open" : ""}`}
                >
                  <button
                    className="role-toggle"
                    onClick={() => {
                      setRoleOpen(window.innerWidth <= 720 ? true : !roleOpen);
                      setMobileTicketOpen(!mobileTicketOpen);
                    }}
                  >
                    <span>✦ TON BON & TON RÔLE</span>
                    <b className="desktop-role-icon">{roleOpen ? "−" : "+"}</b>
                    <b className="mobile-role-icon">
                      {mobileTicketOpen ? "Fermer ×" : "Ouvrir ↗"}
                    </b>
                  </button>
                  {roleOpen && (
                    <div className="role-content">
                      <div
                        className="role-avatar"
                        style={{ background: me?.color }}
                      >
                        {state.role?.knows.length ? "✉" : "↖"}
                      </div>
                      <span className="eyebrow">
                        {me?.name}, À TOI DE JOUER
                      </span>
                      <h2>{state.role?.name}</h2>
                      <div className="role-section private">
                        <h3>Tu sais…</h3>
                        {ticket}
                      </div>
                      <div className="role-section">
                        <h3>Tu contrôles…</h3>
                        {state.role?.controls.length ? (
                          <ul>
                            {state.role.controls
                              .filter((c) => c !== "ad")
                              .map((c) => (
                                <li key={c}>{labels[c]}</li>
                              ))}
                            {state.role.controls.includes("ad") && (
                              <li>les pubs à fermer</li>
                            )}
                          </ul>
                        ) : (
                          <p>
                            La communication ! Guide les autres avec ton bon de
                            commande.
                          </p>
                        )}
                      </div>
                      <p className="role-tip">
                        {state.solo
                          ? state.difficulty === "rush"
                            ? "Tu gardes toutes les commandes. Compose la sélection et valide avant la fin : les bots ne font pas ces deux étapes en Rush."
                            : "Tu gardes toutes les commandes. Tu peux mettre les bots en pause pour jouer toi-même."
                          : `↻ À ${Math.round((state.duration ?? 60000) / 2000)} secondes restantes, chacun récupère le rôle de son voisin. Le panier reste en place.`}
                      </p>
                      <p className="micro">
                        Parlez en personne ou sur Discord.
                      </p>
                    </div>
                  )}
                  {state.players.some((p) => p.bot) && (
                    <section
                      className="bot-radio"
                      aria-label="Bon transmis à la brigade"
                    >
                      <div>
                        <strong>🤖 Le bon de la brigade</strong>
                        <small>
                          {state.solo
                            ? state.difficulty === "rush"
                              ? "Rush : à toi de composer la sélection ET de valider. Les bots gèrent la quantité, la destination et la publicité."
                              : "Chill : tous les boutons sont actifs. Les bots peuvent préparer et valider pour toi."
                            : "Les bots annoncent leurs infos ici. Transmets ton bon si tu en as un."}
                        </small>
                      </div>
                      <p>
                        {state.teamBrief?.ingredients
                          ? `${state.teamBrief.quantity} ${unit(state.teamBrief.quantity!)} · ${ingredientNames(state.teamBrief.ingredients)}`
                          : "Recette : en attente du lecteur du bon…"}
                      </p>
                      {state.solo && (
                        <>
                          <button
                            className="button secondary"
                            disabled={
                              phase !== "playing" || state.paused.length > 0
                            }
                            onClick={() => act("toggleBots")}
                          >
                            {state.botsPaused
                              ? "Relancer les bots"
                              : "Mettre les bots en pause"}
                          </button>
                          <small>
                            {state.botsPaused
                              ? "Bots en pause : à toi de jouer, le chrono continue."
                              : state.difficulty === "rush"
                                ? "Ton travail : la sélection ci-dessous, puis le dernier clic. Sans toi, la manche est perdue."
                                : "Bots en action : ils suivent le bon et réparent le panier."}
                          </small>
                        </>
                      )}
                      {state.botActivity?.map((message, i) => (
                        <p key={`${i}:${message}`} className="bot-activity">
                          ↳ {message}
                        </p>
                      ))}
                      <p>
                        {state.teamBrief?.address !== undefined &&
                        state.teamBrief.address !== null
                          ? `📍 ${catalog.addresses[state.teamBrief.address]}`
                          : "Adresse : en attente du lecteur du bon…"}
                      </p>
                      {!!state.role?.knows.length && (
                        <button
                          className="button primary"
                          disabled={
                            phase !== "playing" || state.paused.length > 0
                          }
                          onClick={() => act("shareBrief")}
                        >
                          Transmettre mon bon aux bots
                        </button>
                      )}
                    </section>
                  )}
                </aside>
              </div>
              {["briefing", "countdown", "rotation"].includes(phase!) && (
                <div className="phase-overlay">
                  <div className="phase-card">
                    <span className="eyebrow">
                      {phase === "rotation"
                        ? "CHANGEMENT DE SERVICE"
                        : "LA BRIGADE SE PRÉPARE"}
                    </span>
                    {phase === "countdown" ? (
                      <div
                        className="count-number"
                        key={Math.ceil(state.phaseLeft / 1000)}
                      >
                        {Math.max(1, Math.ceil(state.phaseLeft / 1000))}
                      </div>
                    ) : (
                      <>
                        <h2>
                          {phase === "rotation"
                            ? "Tout le monde change de rôle !"
                            : "Lis ton rôle secret."}
                        </h2>
                        <p>
                          {phase === "rotation"
                            ? "Le panier est conservé. Le chrono est en pause."
                            : "Repère ce que tu contrôles et ce que tu sais."}
                        </p>
                        <strong className="phase-role">
                          {state.role?.name}
                        </strong>
                        <p>
                          {state.role?.controls.length
                            ? `Tu contrôles ${state.role.controls
                                .filter((c) => c !== "ad")
                                .map((c) => labels[c])
                                .join(", ")}.`
                            : "Guide l’équipe : toi seul détiens ces informations."}
                        </p>
                        <div className="phase-private">
                          {state.role?.private.quantity && (
                            <p>
                              <b>
                                {state.role.private.quantity}{" "}
                                {unit(state.role.private.quantity)}
                              </b>{" "}
                              ·{" "}
                              {ingredientNames(
                                state.role.private.ingredients || [],
                              )}
                            </p>
                          )}
                          {state.role?.private.address !== undefined && (
                            <p>
                              📍{" "}
                              {catalog.addresses[state.role.private.address!]}
                            </p>
                          )}
                          {!state.role?.knows.length && (
                            <p>Demande le bon de commande à tes coéquipiers.</p>
                          )}
                        </div>
                        <span className="micro">
                          {phase === "rotation" ? "Reprise" : "Départ"} dans{" "}
                          {Math.ceil(state.phaseLeft / 1000)} s
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
          {state.virus && phase === "playing" && (
            <RhythmLock
              virus={state.virus}
              remaining={state.remaining}
              round={state.round}
              paused={state.paused.length > 0 || !connected}
              onAction={act}
            />
          )}
          {state.paused.length > 0 && (
            <div className="pause-overlay">
              <div className="phase-card">
                <span className="eyebrow">ON GARDE LA PIZZA AU CHAUD</span>
                <h2>Partie en pause</h2>
                <p>{state.paused.join(", ")} doit se reconnecter.</p>
                <p>
                  Sa place et son rôle sont conservés pendant 60 secondes.
                  Après, la manche se termine et l’équipe peut rejouer.
                </p>
                <small>Le temps de jeu est suspendu.</small>
              </div>
            </div>
          )}
        </main>
      )}
      {state && phase === "playing" && (
        <button
          className="mobile-role-button"
          aria-label={
            mobileTicketOpen ? "Fermer mon bon" : "✉ Mon bon & mon rôle"
          }
          onClick={() => {
            setRoleOpen(true);
            setMobileTicketOpen(!mobileTicketOpen);
          }}
        >
          {mobileTicketOpen
            ? "✕ Fermer mon bon"
            : `✉ ${brief.quantity !== undefined ? `${brief.quantity} ${unit(brief.quantity)} · ` : ""}Mon bon & mon rôle`}
        </button>
      )}
      {mobileTicketOpen && state && phase === "playing" && (
        <button
          className="ticket-backdrop"
          aria-label="Fermer le panneau"
          onClick={() => setMobileTicketOpen(false)}
        />
      )}
      {kickTarget && state && host && (
        <div className="kick-overlay">
          <section
            className="kick-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kick-title"
          >
            <span className="eyebrow">GESTION DE LA BRIGADE</span>
            <h2 id="kick-title">Exclure {kickTarget.name} ?</h2>
            <p>
              {phase === "lobby" || phase === "result"
                ? "Cette personne retournera à l’accueil. Les autres restent dans le salon."
                : "La manche s’arrêtera pour ne pas laisser un rôle sans joueur. Vous pourrez relancer avec la brigade restante."}
            </p>
            <div>
              <button
                className="button secondary"
                autoFocus
                onClick={() => setKickTarget(null)}
              >
                Annuler
              </button>
              <button
                className="button orange"
                onClick={() => {
                  act("kick", kickTarget.id);
                  setKickTarget(null);
                }}
              >
                Confirmer l’exclusion
              </button>
            </div>
          </section>
        </div>
      )}
      {toast && state && phase !== "result" && (
        <div className="notice" role="status">
          {toast}
          <button aria-label="Masquer l’annonce" onClick={() => setToast("")}>
            ×
          </button>
        </div>
      )}
      <footer className="footer">
        <span>
          Pizza Request <b>Une bonne idée. Plusieurs mauvaises mains.</b>
        </span>
        <span>PIZZA REQUEST · ÉDITION ENTRE POTES</span>
      </footer>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
