"""Packed snapshot frames: layout, and the gateway really sending them to a client that asked.

A client declares `"snap": "b2"` in hello and gets one binary message per tick instead of a JSON
object (~7 bytes per player instead of ~70). Everything else stays JSON.
"""
from __future__ import annotations

import json
import struct
import sys
import time
from pathlib import Path

import httpx
import pytest
from websockets.sync.client import connect

SERVER = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER))

from lab.world import SNAP_MAGIC, pack_snapshot  # noqa: E402


def ws(gw, client):
    return connect(f"ws://127.0.0.1:{gw.port}/ws",
                   additional_headers={"Cookie": gw.cookie_header(client), "Origin": gw.base},
                   max_size=8 * 1024 * 1024, open_timeout=5)


def recv_until(sock, kind, timeout=5.0):
    end = time.time() + timeout
    while time.time() < end:
        msg = sock.recv(timeout=max(0.05, end - time.time()))
        if isinstance(msg, str) and json.loads(msg).get("t") == kind:
            return json.loads(msg)
    raise AssertionError(f"no {kind}")


def enter(gw, snap=None):
    _cid, code = gw.new_code()
    sock = ws(gw, gw.login(code))
    hello = {"t": "hello", "client": "test", "version": "1"}
    if snap:
        hello["snap"] = snap
    sock.send(json.dumps(hello))
    welcome = recv_until(sock, "welcome")
    sock.send(json.dumps({"t": "profile", "nick": "packer"}))
    return sock, welcome


def frames(sock, timeout=5.0):
    """Yield snapshot messages (str or bytes) until the timeout or the socket closes."""
    end = time.time() + timeout
    while time.time() < end:
        msg = sock.recv(timeout=max(0.05, end - time.time()))
        if not isinstance(msg, str):
            yield msg, None
            continue
        parsed = json.loads(msg)
        if parsed.get("t") == "s":
            yield msg, parsed


# ---------------------------------------------------------------- layout
def test_pack_snapshot_layout():
    frame = pack_snapshot(7, 123456, [(1, 250, -250, 64, 2)])
    assert frame[:2] == SNAP_MAGIC
    assert len(frame) == 10 + 7
    assert struct.unpack_from("<HIH", frame, 2) == (7, 123456, 1)
    assert struct.unpack_from("<BhhBB", frame, 10) == (1, 250, -250, 64, 2)


def test_pack_snapshot_wraps_large_values():
    frame = pack_snapshot(65536 + 3, 2 ** 32 + 5, [])
    assert struct.unpack_from("<HIH", frame, 2) == (3, 5, 0)


# ---------------------------------------------------------------- the real gateway
def test_packed_client_gets_binary_snapshots(gateway):
    sock, welcome = enter(gateway, snap="b2")
    try:
        slot = welcome["you"]["slot"]
        assert isinstance(slot, int)
        # A short hop from the spawn point: far enough to be seen, small enough that no obstacle is in the way.
        x, z = welcome["you"]["x"] + 0.006, welcome["you"]["z"]
        sock.send(json.dumps({"t": "move", "x": x, "z": z, "dir": 0.0, "anim": "walk", "seq": 1}))
        seen = None
        for msg, _parsed in frames(sock, 5.0):
            _seq, _ms, count = struct.unpack_from("<HIH", msg, 2)
            assert len(msg) == 10 + count * 7
            for i in range(count):
                s_slot, got_x, got_z, _dir, anim = struct.unpack_from("<BhhBB", msg, 10 + i * 7)
                if s_slot == slot and anim == 1:
                    seen = (got_x / 20.0, got_z / 20.0)
            if seen:
                break
        assert seen is not None, "walking should produce a frame for our slot"
        assert abs(seen[0] - x) <= 0.026 and abs(seen[1] - z) <= 0.026, "positions ride a 5 cm grid"
    finally:
        sock.close()


def test_plain_client_still_gets_json_snapshots(gateway):
    sock, _welcome = enter(gateway)
    try:
        for msg, parsed in frames(sock, 5.0):
            assert isinstance(msg, str) and parsed["p"], "legacy clients keep the JSON frame"
            return
        raise AssertionError("no json snapshot")
    finally:
        sock.close()


def test_slots_are_unique_and_released(gateway):
    one, welcome_one = enter(gateway, snap="b2")
    two, welcome_two = enter(gateway, snap="b2")
    try:
        assert welcome_one["you"]["slot"] != welcome_two["you"]["slot"]
        join = recv_until(one, "join")
        assert join["player"]["pid"] == welcome_two["pid"]
        assert join["player"]["slot"] == welcome_two["you"]["slot"], "a join carries the slot a frame will use"
    finally:
        two.close()
        one.close()
