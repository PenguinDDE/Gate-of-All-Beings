"""Packed frames (lab/snapcodec.py): layout, and the gateway really sending them.

A client declares `"snap": "b2"` in hello and gets one binary message per tick from each of the
two position streams instead of a JSON object (~7 bytes per player instead of ~70). Everything
else stays JSON.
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

from lab import snapcodec  # noqa: E402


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
    """Yield (bytes_or_str, parsed_or_None) for the two position streams until the timeout."""
    end = time.time() + timeout
    while time.time() < end:
        msg = sock.recv(timeout=max(0.05, end - time.time()))
        if not isinstance(msg, str):
            yield msg, None
            continue
        parsed = json.loads(msg)
        if parsed.get("t") in ("s", "npc_motion"):
            yield msg, parsed


# ---------------------------------------------------------------- layout
def test_player_frame_layout():
    frame = snapcodec.pack_players(7, 123456, [(1, 12.34, -5.67, 1.57, "run")])
    assert frame[:2] == snapcodec.MAGIC
    assert len(frame) == 11 + 7
    kind, seq, ms, rows = snapcodec.unpack(frame)
    assert (kind, seq, ms) == (snapcodec.PLAYERS, 7, 123456)
    slot, x, z, direction, anim = rows[0]
    assert (slot, anim) == (1, snapcodec.ANIMS.index("run"))
    assert abs(x / snapcodec.SCALE - 12.34) <= 0.026 and abs(z / snapcodec.SCALE + 5.67) <= 0.026
    assert abs(direction / 256 * 6.28318 - 1.57) <= 0.03


def test_motion_frame_layout():
    frame = snapcodec.pack_motion(9, 4242, [(4, 3.0, -4.0, 3.14, "retreat", 0.8)])
    assert len(frame) == 11 + 8
    kind, seq, ms, rows = snapcodec.unpack(frame)
    assert (kind, seq, ms) == (snapcodec.MOTION, 9, 4242)
    slot, x, z, direction, action, speed = rows[0]
    assert (slot, action, speed) == (4, snapcodec.ACTIONS.index("retreat"), 8)
    assert (x, z) == (60, -80)


def test_frame_wraps_and_clamps():
    kind, seq, ms, rows = snapcodec.unpack(snapcodec.pack_players(65536 + 3, 2 ** 32 + 5, [(0, 9999.0, -9999.0, 0.0, "idle")]))
    assert (seq, ms) == (3, 5)
    assert rows[0][1:3] == (32767, -32767), "far coordinates clamp instead of wrapping"


def test_bad_frame_is_rejected():
    for bad in (b"", b"XX" + bytes(12), snapcodec.pack_players(1, 1, [(0, 0, 0, 0, "idle")])[:-1]):
        with pytest.raises(ValueError):
            snapcodec.unpack(bad)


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
            if isinstance(msg, str):
                pytest.fail("a packed client must not get the JSON snapshot")
            kind, _seq, _ms, rows = snapcodec.unpack(msg)
            assert kind == snapcodec.PLAYERS
            for s_slot, got_x, got_z, _dir, anim in rows:
                if s_slot == slot and anim == snapcodec.ANIMS.index("walk"):
                    seen = (got_x / snapcodec.SCALE, got_z / snapcodec.SCALE)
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
            if parsed.get("t") != "s":
                continue
            assert isinstance(msg, str) and parsed["p"], "legacy clients keep the JSON frame"
            return
        raise AssertionError("no json snapshot")
    finally:
        sock.close()


def test_packed_client_gets_binary_npc_motion(gateway):
    sock, welcome = enter(gateway, snap="b2")
    try:
        slots = {n["id"]: n["slot"] for n in welcome["npcs"] if "slot" in n}
        assert slots, "seeded creatures carry slots, otherwise motion frames cannot be decoded"
        for msg, _parsed in frames(sock, 6.0):
            if isinstance(msg, str):
                pytest.fail("a packed client must not get the JSON npc_motion")
            kind, _seq, _ms, rows = snapcodec.unpack(msg)
            if kind != snapcodec.MOTION:
                continue
            assert rows
            assert rows[0][0] in slots.values(), "motion rows use the slots the npcs list handed out"
            assert rows[0][5] > 0 or rows[0][4] == snapcodec.ACTIONS.index("idle")
            return
        raise AssertionError("no motion frame")
    finally:
        sock.close()


def test_plain_client_keeps_json_npc_motion(gateway):
    sock, _welcome = enter(gateway)
    try:
        for msg, parsed in frames(sock, 6.0):
            if parsed and parsed.get("t") == "npc_motion":
                assert parsed["motions"] and isinstance(parsed["motions"][0][0], str)
                return
        raise AssertionError("no json npc_motion")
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


def test_move_frame_layout():
    data = snapcodec.pack_move(7, 1234, 12.34, -5.67, 1.57, "run")
    assert len(data) == 17
    kind, seq, _stamp, rows = snapcodec.unpack(data)
    assert (kind, seq) == (snapcodec.MOVE, 7)
    assert rows == [(247, -113, 63, 2)]
    move = snapcodec.read_move(data)
    assert (move["t"], move["anim"], move["seq"]) == ("move", "run", 7)
    assert move["x"] == pytest.approx(12.35) and move["z"] == pytest.approx(-5.65)
    for bad in (b"", b"S2", snapcodec.pack_players(1, 1, []), bytes(17)):
        with pytest.raises(ValueError):
            snapcodec.read_move(bad)


def test_packed_client_moves_with_frames(gateway):
    sock, welcome = enter(gateway, snap=snapcodec.VERSION)
    try:
        x, z = welcome["you"]["x"] + 0.006, welcome["you"]["z"]
        sock.send(snapcodec.pack_move(1, 0, x, z, 0.0, "walk"))
        for msg, _parsed in frames(sock, 5.0):
            if isinstance(msg, str):
                continue
            kind, _seq, _ms, rows = snapcodec.unpack(msg)
            mine = next((row for row in rows if kind == snapcodec.PLAYERS and row[0] == welcome["you"]["slot"]), None)
            # 加入后的第一帧可能已经落在 0.06 的位置容差内，但仍是 idle；等移动标志出现再核对位置。
            if mine and mine[4] == 1:
                assert abs(mine[1] / snapcodec.SCALE - x) < 0.06
                return
        pytest.fail("the move frame did not move the player")
    finally:
        sock.close()


def test_plain_client_may_not_send_frames(gateway):
    sock, welcome = enter(gateway)
    try:
        sock.send(snapcodec.pack_move(1, 0, welcome["you"]["x"], welcome["you"]["z"], 0.0, "idle"))
        assert recv_until(sock, "error")["code"] == "bad_frame"
    finally:
        sock.close()


def test_bad_frame_is_rejected(gateway):
    sock, _welcome = enter(gateway, snap=snapcodec.VERSION)
    try:
        sock.send(bytes([0x53, 0x32, 0x03, 0x00, 0x01]))
        assert recv_until(sock, "error")["code"] == "bad_frame"
    finally:
        sock.close()
