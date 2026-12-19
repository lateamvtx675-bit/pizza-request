import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { Game, INGREDIENTS, ADDRESSES } from "./game.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const app = express(),
  http = createServer(app),
  io = new Server(http, {
    maxHttpBufferSize: 16384,
    cors: process.env.CLIENT_ORIGIN
      ? {
          origin: process.env.CLIENT_ORIGIN.split(",").map((s) => s.trim()),
          methods: ["GET", "POST"],
        }
      : undefined,
  });
const game = new Game();
app.get("/api/health", (_, res) => res.json({ ok: true }));
if (process.argv.includes("--production"))
  app.use(express.static(path.join(root, "dist")));
else {
  const { createServer } = await import("vite");
  const vite = await createServer({
    root,
    server: { middlewareMode: true, host: "0.0.0.0" },
    appType: "spa",
  });
  app.use(vite.middlewares);
}
if (process.argv.includes("--production"))
  app.get("*", (_, res) => res.sendFile(path.join(root, "dist/index.html")));
function broadcast(r) {
  for (const p of r.players)
    if (p.connected && !p.bot) io.to(p.socketId).emit("state", game.view(r, p));
}
io.on("connection", (socket) => {
  let seat = null;
  let cursorAt = 0;
  let windowStart = 0,
    actions = 0;
  const guard =
    (fn) =>
    (data = {}, ack = () => {}) => {
      if (typeof ack !== "function") ack = () => {};
      try {
        const now = Date.now();
        if (now - windowStart > 1000) {
          windowStart = now;
          actions = 0;
        }
        if (++actions > 40) throw Error("Doucement sur les clics !");
        fn(data, ack);
      } catch (e) {
        ack({ ok: false, error: e.message });
      }
    };
  socket.emit("catalog", { ingredients: INGREDIENTS, addresses: ADDRESSES });
  socket.on(
    "enter",
    guard((d, ack) => {
      if (seat && !seat.r.players.includes(seat.p)) seat = null;
      if (seat) throw Error("Tu es déjà dans un salon.");
      let result;
      if (d.mode === "resume")
        result = game.resume(String(d.code), d.token, socket.id);
      else if (d.mode === "create") result = game.create(d.name, socket.id);
      else result = game.join(d.code, d.name, socket.id);
      seat = result;
      if (result.previousSocket && result.previousSocket !== socket.id) {
        const old = io.sockets.sockets.get(result.previousSocket);
        old?.emit("replaced");
        old?.disconnect(true);
        result.p.connected = true;
      }
      ack({
        ok: true,
        code: result.r.code,
        token: result.p.token,
        id: result.p.id,
      });
      broadcast(result.r);
    }),
  );
  socket.on(
    "action",
    guard((d, ack) => {
      if (
        !seat ||
        seat.p.socketId !== socket.id ||
        !seat.r.players.includes(seat.p)
      )
        throw Error("Rejoins un salon.");
      game.tick();
      const kicked =
        d.type === "kick" ? seat.r.players.find((p) => p.id === d.value) : null;
      game.action(seat.r, seat.p, d.type, d.value);
      if (kicked)
        io.to(kicked.socketId).emit("kicked", {
          message:
            "L’hôte t’a exclu du salon. Tu peux rejoindre une autre brigade.",
        });
      broadcast(seat.r);
      ack({ ok: true });
    }),
  );
  socket.on("cursor", (d) => {
    if (
      !seat ||
      seat.p.socketId !== socket.id ||
      !seat.r.players.includes(seat.p) ||
      Date.now() - cursorAt < 60
    )
      return;
    cursorAt = Date.now();
    const { r, p } = seat;
    if (
      r.phase !== "playing" ||
      !Number.isFinite(d?.x) ||
      !Number.isFinite(d?.y)
    )
      return;
    r.cursors[p.id] = {
      x: Math.min(1, Math.max(0, d.x)),
      y: Math.min(1, Math.max(0, d.y)),
    };
    broadcast(r);
  });
  socket.on("leave", (_, ack) => {
    if (seat) {
      const { r, p } = seat;
      game.leave(r, p);
      broadcast(r);
      seat = null;
    }
    if (typeof ack === "function") ack({ ok: true });
  });
  socket.on("disconnect", () => {
    game.disconnect(socket.id);
    if (seat) broadcast(seat.r);
  });
});
setInterval(() => {
  game.tick();
  for (const r of game.rooms.values()) broadcast(r);
}, 100);
const port = Number(process.env.PORT) || 3000;
http.listen(port, "0.0.0.0", () =>
  console.log(
    `Pizza Panique : http://localhost:${port} (réseau : port ${port})`,
  ),
);
