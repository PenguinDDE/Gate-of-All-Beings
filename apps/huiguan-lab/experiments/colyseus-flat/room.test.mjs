import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { Client, CloseCode } from "@colyseus/sdk";
import { ROOM, startProbe } from "./server.mjs";

async function until(read, message) {
  const end = Date.now() + 6000;
  while (Date.now() < end) {
    if (read()) return;
    await sleep(20);
  }
  assert.fail(message);
}

test("flat probe: two clients see bounded state, dropped seat returns, intentional exit removes it", { timeout: 24000 }, async () => {
  const probe = await startProbe();
  const aClient = new Client(probe.url);
  const bClient = new Client(probe.url);
  let a, b;
  try {
    a = await aClient.joinOrCreate(ROOM);
    b = await bClient.joinOrCreate(ROOM);
    const aId = a.sessionId;
    const bId = b.sessionId;
    assert.equal(a.roomId, b.roomId);
    assert.notEqual(aId, bId);
    const other = () => b.state?.players?.get(aId);
    await until(() => other()?.connected === true && a.state?.players?.has(bId), "clients must see each other");
    a.send("step", { dx: 1, dz: 0 });
    await until(() => other()?.x === 0.25, "peer must see the server-computed step");
    a.send("step", { dx: 9999, dz: 0 });
    await sleep(130);
    assert.equal(other()?.x, 0.25);
    assert.equal(b.state?.players?.get(bId)?.x, 0);

    let dropped = false;
    let reconnected = false;
    a.onDrop(() => { dropped = true; });
    a.onReconnect(() => { reconnected = true; });
    // Use a non-consented close, not Room.leave(), to exercise the SDK's retry lifecycle.
    await sleep(a.reconnection.minUptime + 25);
    a.connection.close(CloseCode.MAY_TRY_RECONNECT);
    await until(() => dropped && reconnected && other()?.connected === true, "dropped SDK room must reconnect");
    assert.equal(a.sessionId, aId);
    assert.equal(a.roomId, b.roomId);
    assert.equal(other()?.x, 0.25);
    a.send("step", { dx: -1, dz: 0 });
    await until(() => other()?.x === 0, "peer must receive new movement after reconnect");
    await a.leave(true);
    a = undefined;
    await until(() => !other(), "intentional leave must remove the player");
  } finally {
    await Promise.allSettled([a?.leave(), b?.leave()]);
    await probe.stop();
  }
});