"""Realtime guards: snapshot coalescing, the per-connection byte budget, and non-finite moves."""
import asyncio
import json
from collections import Counter
from contextlib import closing

from lab import snapcodec
from lab.world import BYTES_PER_SECOND, LAG_LIMIT_MS, MAX_STALE_TICKS, MSGS_PER_SECOND, Conn, Hub
from test_gateway import enter, recv_until


def conn() -> Conn:
    return Conn(ws=None, pid="p_test", code_id="c", token="t", nick="n", space="hall", x=0.0, z=0.0)


class FakeHub:
    def __init__(self):
        self.counters = Counter()
        self.detached = []

    async def detach(self, c, reason="closed"):
        self.detached.append((c.pid, reason))

    def note(self, kind, **detail):
        pass


# ---------------------------------------------------------------- outbound queue
def test_snapshot_keeps_only_the_newest_frame():
    hub, c = FakeHub(), conn()
    for i in range(5):
        Hub._queue(hub, c, f"frame{i}", True)
    assert c.queue.qsize() == 1 and c.snap == "frame4"
    Hub._queue(hub, c, "chat", False)
    assert c.queue.qsize() == 2          # control messages still queue behind the pending frame


def test_lagging_client_is_dropped_instead_of_fed_stale_snapshots():
    hub, c = FakeHub(), conn()
    c.rtt_ms = LAG_LIMIT_MS + 1

    async def run():
        Hub._queue(hub, c, "frame", True)
        await asyncio.sleep(0.01)

    asyncio.run(run())
    assert c.closed and c.queue.qsize() == 0 and hub.counters["lag_dropped"] == 1
    assert hub.detached == [("p_test", "lagging")]


def test_healthy_client_still_gets_snapshots():
    hub, c = FakeHub(), conn()
    c.rtt_ms = 120
    Hub._queue(hub, c, "frame", True)
    assert not c.closed and c.queue.qsize() == 1 and c.snap == "frame"


def test_stalled_reader_is_dropped_not_buffered():
    hub, c = FakeHub(), conn()
    for _ in range(c.queue.maxsize):
        Hub._queue(hub, c, "x", False)
    assert not c.closed
    Hub._queue(hub, c, "x", False)
    assert c.closed and hub.counters["send_overflow"] == 1


# ---------------------------------------------------------------- inbound budget
def test_message_count_budget():
    c = conn()
    assert all(Hub.rate_ok(c, 2000.0 + i / 1000.0, 64) for i in range(MSGS_PER_SECOND))
    assert not Hub.rate_ok(c, 2000.06, 64)


def test_message_byte_budget():
    c = conn()
    assert Hub.rate_ok(c, 3000.0, 8 * 1024 * 1024)        # one 8 MiB OC upload still fits
    assert not Hub.rate_ok(c, 3000.1, BYTES_PER_SECOND)   # two in one second do not
    assert Hub.rate_ok(c, 3002.0, 1024)                   # the window is time, not a running total


# ---------------------------------------------------------------- inbound validation
def test_non_finite_dir_is_rejected(gateway):
    _, code_a = gateway.new_code(label="dir-a")
    with closing(gateway.login(code_a)) as a_http:
        a, welcome = enter(gateway, a_http, "Dir A")
        try:
            x, z = welcome["you"]["x"], welcome["you"]["z"]
            a.send(json.dumps({"t": "move", "x": x, "z": z, "dir": 0.0, "anim": "walk", "seq": 1}))
            # 1e999 is valid JSON that becomes inf; NaN arrives the same way once parsed.
            a.send(f'{{"t":"move","x":{x},"z":{z},"dir":1e999,"anim":"walk","seq":2}}')
            assert recv_until(a, "error")["code"] == "bad_request"
        finally:
            a.close()


def test_test_npcs_ride_the_ten_hz_motion_stream():
    """Admin-spawned NPCs move on the server tick, so they need the 10 Hz stream, not the 1 Hz npcs list."""
    from types import SimpleNamespace
    from lab.world import Hub
    hub = SimpleNamespace(creature_states={"n1": {"action": "retreat"}})
    rows = Hub.npc_motion_rows(hub, [
        {"id": "t_a", "source": "test", "x": 1.5, "z": -2.25, "heading": 0.5},
        {"id": "n1", "source": "lab", "kind": "creature", "x": 0, "z": 0, "speed": 1.2},
        {"id": "r1", "source": "r4"},                      # R4 actors jump per world tick, not per frame
        {"id": "t_b", "source": "test", "x": 0, "z": 0},
    ])
    assert [r[0] for r in rows] == ["t_a", "n1", "t_b"]
    assert rows[0][4] == "walk" and rows[0][5] > 0
    assert rows[1][4] == "retreat" and rows[1][5] == 1.2
    assert rows[2][3] == 0.0                             # heading defaults instead of crashing


def test_per_connection_entity_merge_preserves_stop_and_overwrites_npc():
    hub, c = FakeHub(), conn()
    c.packed = True
    # Tick 1: player slot 1 walks, NPC slot 0 at x=1.0
    Hub._queue_state(hub, c, 1, 100, [(1, 1.0, 0.0, 0.0, "walk")], [(0, 1.0, 0.0, 0.0, "walk", 0.8)])
    # Reliable control message queued in between
    Hub._queue(hub, c, '{"t":"pickup_ack","id":1}', False)
    # Tick 2: player slot 1 stops (idle), NPC slot 0 advances to x=2.0
    Hub._queue_state(hub, c, 2, 200, [(1, 1.5, 0.0, 0.0, "idle")], [(0, 2.0, 0.0, 0.0, "walk", 0.8)])
    # Tick 3: player slot 2 walks (slot 1 unchanged), NPC slot 0 advances to x=3.0
    Hub._queue_state(hub, c, 3, 300, [(2, 4.0, 1.0, 1.0, "walk")], [(0, 3.0, 0.0, 0.0, "walk", 0.8)])

    # Only 1 _SNAPSHOT marker + 1 reliable control message; NPC motion never bloats c.queue
    assert c.queue.qsize() == 2
    assert c.pending_seq == 3 and c.pending_ms == 300
    assert set(c.pending_players.keys()) == {1, 2}
    assert c.pending_players[1][4] == "idle"
    assert c.pending_players[2][4] == "walk"
    assert list(c.pending_motions.keys()) == [0]
    assert c.pending_motions[0][1] == 3.0


def test_stalled_packed_client_dropped_after_max_stale_ticks():
    hub, c = FakeHub(), conn()
    c.packed = True

    async def run():
        for i in range(MAX_STALE_TICKS + 1):
            Hub._queue_state(hub, c, i + 1, (i + 1) * 100, [(0, float(i), 0.0, 0.0, "walk")], [])
        await asyncio.sleep(0.01)

    asyncio.run(run())
    assert c.closed and hub.counters["lag_dropped"] == 1
    assert hub.detached == [("p_test", "lagging")]


def test_24_players_24_npcs_with_slow_connection_isolation():
    class FakeWS:
        def __init__(self, delay: float = 0.0):
            self.delay = delay
            self.frames: list[bytes] = []
            self.texts: list[str] = []

        async def send_bytes(self, data: bytes) -> None:
            if self.delay:
                await asyncio.sleep(self.delay)
            self.frames.append(data)

        async def send_text(self, data: str) -> None:
            if self.delay:
                await asyncio.sleep(self.delay)
            self.texts.append(data)

    async def run():
        hub = FakeHub()
        conns = []
        wss = []
        for idx in range(24):
            ws = FakeWS(delay=0.04 if idx == 23 else 0.0)
            c = Conn(ws=ws, pid=f"p_{idx}", code_id="c", token="t", nick=f"n{idx}",
                     space="hall", x=0.0, z=0.0, packed=True)
            conns.append(c)
            wss.append(ws)

        writers = [asyncio.create_task(Hub.writer(hub, c)) for c in conns]
        try:
            npc_rows = [(s, float(s), 0.0, 0.0, "walk", 0.8) for s in range(24)]
            for tick in range(1, 11):
                p_rows = [(s, float(tick) * 0.1, float(s), 0.0, "idle" if tick == 5 and s == 0 else "walk")
                          for s in range(24)]
                m_rows = [(s, float(s) + tick * 0.05, 0.0, 0.0, "walk", 0.8) for s in range(24)]
                for c in conns:
                    Hub._queue_state(hub, c, tick, tick * 100, p_rows, m_rows)
                    if tick == 5:
                        Hub._queue(hub, c, json.dumps({"t": "pickup_ack", "tick": 5}), False)
                await asyncio.sleep(0.005)
            await asyncio.sleep(0.15)
        finally:
            for c in conns:
                c.closed = True
                try:
                    c.queue.put_nowait("")
                except asyncio.QueueFull:
                    pass
            await asyncio.gather(*writers, return_exceptions=True)

        # Fast connections: every tick merged cleanly or flushed, at most 10 combined STATE frames,
        # reliable pickup_ack preserved, and stop (idle) on slot 0 observed.
        for ws in wss[:23]:
            assert 1 <= len(ws.frames) <= 10
            assert len(ws.texts) == 1 and json.loads(ws.texts[0])["t"] == "pickup_ack"
            for raw in ws.frames:
                kind, _seq, _ms, (p_decoded, m_decoded) = snapcodec.unpack(raw)
                assert kind == snapcodec.STATE
                assert len(p_decoded) == 24 and len(m_decoded) == 24

        # Slow connection: never overflowed c.queue, preserved reliable ack, and received merged frames.
        slow_ws = wss[23]
        assert hub.counters["send_overflow"] == 0
        assert len(slow_ws.texts) == 1 and json.loads(slow_ws.texts[0])["t"] == "pickup_ack"
        assert len(slow_ws.frames) >= 1 and len(slow_ws.frames) < 10
        kind, _seq, _ms, (p_last, m_last) = snapcodec.unpack(slow_ws.frames[-1])
        assert kind == snapcodec.STATE and len(p_last) == 24 and len(m_last) == 24
        assert conns[0].snap == ""

    asyncio.run(run())


def test_write_timeout_detaches_connection(monkeypatch):
    import lab.world as world_mod

    class HangWS:
        async def send_bytes(self, _data: bytes) -> None:
            await asyncio.sleep(1.0)

        async def send_text(self, _data: str) -> None:
            await asyncio.sleep(1.0)

    monkeypatch.setattr(world_mod, "WRITE_TIMEOUT_S", 0.05)

    async def run():
        hub = FakeHub()
        c = Conn(ws=HangWS(), pid="p_hang", code_id="c", token="t", nick="n",
                 space="hall", x=0.0, z=0.0, packed=True)
        Hub._queue_state(hub, c, 1, 100, [(0, 1.0, 0.0, 0.0, "walk")], [])
        await Hub.writer(hub, c)
        await asyncio.sleep(0.01)
        assert c.closed
        assert hub.counters["write_timeouts"] == 1
        assert ("p_hang", "write_timeout") in hub.detached

    asyncio.run(run())


def test_write_lag_ticks_reset_only_after_send_completes():
    class GateWS:
        def __init__(self):
            self.gate = asyncio.Event()
            self.frames = []

        async def send_bytes(self, data: bytes) -> None:
            await self.gate.wait()
            self.frames.append(data)

        async def send_text(self, data: str) -> None:
            await self.gate.wait()

    async def run():
        hub = FakeHub()
        ws = GateWS()
        c = Conn(ws=ws, pid="p_lag", code_id="c", token="t", nick="n",
                 space="hall", x=0.0, z=0.0, packed=True)
        writer_task = asyncio.create_task(Hub.writer(hub, c))
        Hub._queue_state(hub, c, 1, 100, [(0, 1.0, 0.0, 0.0, "walk")], [])
        await asyncio.sleep(0.01)  # writer is now blocked inside ws.send_bytes
        Hub._queue_state(hub, c, 2, 200, [(0, 2.0, 0.0, 0.0, "walk")], [])
        Hub._queue_state(hub, c, 3, 300, [(0, 3.0, 0.0, 0.0, "walk")], [])
        assert c.write_lag_ticks == 1, "write_lag_ticks must stay non-zero while send is blocked"
        ws.gate.set()
        await asyncio.sleep(0.02)
        assert c.write_lag_ticks == 0, "write_lag_ticks resets only after send completes"
        assert len(ws.frames) == 2
        c.closed = True
        c.queue.put_nowait("")
        await writer_task

    asyncio.run(run())
