"""Realtime guards: snapshot coalescing, the per-connection byte budget, and non-finite moves."""
import asyncio
import json
from collections import Counter
from contextlib import closing

from lab.world import BYTES_PER_SECOND, LAG_LIMIT_MS, MSGS_PER_SECOND, Conn, Hub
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
