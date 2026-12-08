import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { Room, Server } from "@colyseus/core";
import { schema, t } from "@colyseus/schema";
import { WebSocketTransport } from "@colyseus/ws-transport";

export const ROOM = "lab_flat_probe";
const STEP = 0.25;
const BORDER = 8;
const INPUT_MS = 40;

const Player = schema({
  x: t.float32(),
  z: t.float32(),
  connected: t.boolean(),
}, "ProbePlayer");
const FlatState = schema({ players: t.map(Player) }, "ProbeState");

const axis = (n) => n === -1 || n === 0 || n === 1;
const clamp = (n) => Math.max(-BORDER, Math.min(BORDER, n));

class FlatRoom extends Room {
  maxClients = 6;
  state = new FlatState();
  nextInput = new Map();

  onCreate() {
    this.onMessage("step", (client, move) => {
      const player = this.state.players.get(client.sessionId);
      if (!player?.connected || !move || !axis(move.dx) || !axis(move.dz)) return;
      const now = performance.now();
      if (now < (this.nextInput.get(client.sessionId) ?? 0)) return;
      this.nextInput.set(client.sessionId, now + INPUT_MS);
      const length = Math.hypot(move.dx, move.dz) || 1;
      player.x = clamp(player.x + move.dx * STEP / length);
      player.z = clamp(player.z + move.dz * STEP / length);
    });
  }

  onJoin(client) {
    this.state.players.set(client.sessionId, new Player({ x: 0, z: 0, connected: true }));
  }

  onDrop(client) {
    const player = this.state.players.get(client.sessionId);
    if (player) player.connected = false;
    this.allowReconnection(client, 8);
  }

  onReconnect(client) {
    const player = this.state.players.get(client.sessionId);
    if (player) player.connected = true;
  }

  onLeave(client) {
    this.nextInput.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
  }
}

export async function startProbe(port = 0) {
  const http = createServer();
  const transport = new WebSocketTransport({ server: http, maxPayload: 4096 });
  const server = new Server({ transport, greet: false, gracefullyShutdown: false });
  server.define(ROOM, FlatRoom);
  // Deliberately no configurable hostname or operational LAB integration.
  await server.listen(port, "127.0.0.1");
  const address = http.address();
  if (!address || address.address !== "127.0.0.1") {
    await server.gracefullyShutdown(false);
    throw new Error("The Colyseus prototype must bind only to IPv4 loopback");
  }
  return { url: "ws://127.0.0.1:" + address.port, stop: () => server.gracefullyShutdown(false) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const probe = await startProbe(25670);
  console.log("Colyseus isolated flat probe: " + probe.url);
  const close = async () => { await probe.stop(); };
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
}