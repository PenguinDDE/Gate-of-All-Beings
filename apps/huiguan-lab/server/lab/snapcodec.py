"""Binary frames for the high-frequency position streams (protocol 1, opt-in with hello snap="b3").

One layout for every stream that sends a body's position ten times a second. A client that
announces `"snap": "b3"` gets combined `kind 4` (`STATE`) frames instead of JSON `s` and
`npc_motion`; older clients (including `"snap": "b2"`) fall back to JSON. Bodies are addressed
by a one byte slot that the JSON messages (welcome/join for players, npcs for bodies) hand out,
so a record is 7-8 bytes instead of a player id and a field name per number.

    header  magic "S2" | kind u8 | seq u16 | server ms u32 | count u16   (11 bytes)
    kind 1  players : slot u8, x i16, z i16, dir u8, anim u8            (7 bytes)
    kind 2  motion  : slot u8, x i16, z i16, dir u8, action u8, speed u8 (8 bytes)
    kind 3  move    : x i16, z i16, dir u8, anim u8                     (6 bytes, client to server)
    kind 4  state   : count u16 = player_count, followed by motion_count u16,
                      then player_count * 7-byte player records and
                      motion_count * 8-byte motion records (shared seq + server ms)

Little endian. Positions are 5 cm steps (SCALE) clamped to int16 instead of wrapping;
dir is 1/256 turn. Speed only has to show whether a body is moving. A client that asked for
b2 in hello sends its own moves as kind 3 instead of JSON.
"""
from __future__ import annotations

import math
import struct

MAGIC = b"S2"
VERSION = "b3"
SCALE = 20.0

PLAYERS = 1
MOTION = 2
MOVE = 3
STATE = 4

ANIMS = ("idle", "walk", "run")
ACTIONS = ("idle", "walk", "run", "retreat", "watch", "rest")
ACTION_INDEX = {name: i for i, name in enumerate(ACTIONS)}

_RECORD = {PLAYERS: 7, MOTION: 8, MOVE: 6}
_HEADER = struct.Struct("<2sBHIH")
_STATE_EXTRA = struct.Struct("<H")
_PLAYER = struct.Struct("<BhhBB")
_MOTION = struct.Struct("<BhhBBB")
_MOVE = struct.Struct("<hhBB")


def _coord(v: float) -> int:
    return max(-32767, min(32767, round(v * SCALE)))


def _turn(rad: float) -> int:
    return int(rad % math.tau / math.tau * 256) & 0xFF


def _kind_index(table: tuple[str, ...], name: str) -> int:
    return table.index(name) if name in table else 0


def pack_players(seq: int, stamp_ms: int, rows) -> bytes:
    out = bytearray(_HEADER.pack(MAGIC, PLAYERS, seq & 0xFFFF, stamp_ms & 0xFFFFFFFF, len(rows)))
    for slot, x, z, direction, anim in rows:
        out += _PLAYER.pack(slot & 0xFF, _coord(x), _coord(z), _turn(direction),
                            _kind_index(ANIMS, anim))
    return bytes(out)


def pack_motion(seq: int, stamp_ms: int, rows) -> bytes:
    out = bytearray(_HEADER.pack(MAGIC, MOTION, seq & 0xFFFF, stamp_ms & 0xFFFFFFFF, len(rows)))
    for slot, x, z, direction, action, speed in rows:
        out += _MOTION.pack(slot & 0xFF, _coord(x), _coord(z), _turn(direction),
                            _kind_index(ACTIONS, action), max(0, min(255, round(speed * 10))))
    return bytes(out)


def pack_move(seq: int, stamp_ms: int, x: float, z: float, direction: float, anim: str) -> bytes:
    return bytes(_HEADER.pack(MAGIC, MOVE, seq & 0xFFFF, stamp_ms & 0xFFFFFFFF, 1)
                 + _MOVE.pack(_coord(x), _coord(z), _turn(direction), _kind_index(ANIMS, anim)))


def pack_state(seq: int, stamp_ms: int, players, motions) -> bytes:
    """Pack players and NPC motions into a single B2 STATE frame sharing seq and stamp_ms."""
    out = bytearray(_HEADER.pack(MAGIC, STATE, seq & 0xFFFF, stamp_ms & 0xFFFFFFFF, len(players)))
    out += _STATE_EXTRA.pack(len(motions))
    for slot, x, z, direction, anim in players:
        out += _PLAYER.pack(slot & 0xFF, _coord(x), _coord(z), _turn(direction),
                            _kind_index(ANIMS, anim))
    for slot, x, z, direction, action, speed in motions:
        out += _MOTION.pack(slot & 0xFF, _coord(x), _coord(z), _turn(direction),
                            _kind_index(ACTIONS, action), max(0, min(255, round(speed * 10))))
    return bytes(out)


def unpack_state(data: bytes) -> tuple[int, int, list[tuple], list[tuple]]:
    """Decode a kind 4 STATE frame into (seq, stamp_ms, player_rows, motion_rows)."""
    try:
        magic, kind, seq, stamp_ms, player_count = _HEADER.unpack_from(data, 0)
    except struct.error as exc:
        raise ValueError("short b2 frame") from exc
    if magic != MAGIC or kind != STATE:
        raise ValueError("not a b2 state frame")
    header_end = _HEADER.size + _STATE_EXTRA.size
    if len(data) < header_end:
        raise ValueError("short b2 state frame")
    (motion_count,) = _STATE_EXTRA.unpack_from(data, _HEADER.size)
    expected = header_end + player_count * _RECORD[PLAYERS] + motion_count * _RECORD[MOTION]
    if len(data) != expected:
        raise ValueError("truncated b2 state frame")
    offset = header_end
    player_rows = []
    for _ in range(player_count):
        player_rows.append(_PLAYER.unpack_from(data, offset))
        offset += _RECORD[PLAYERS]
    motion_rows = []
    for _ in range(motion_count):
        motion_rows.append(_MOTION.unpack_from(data, offset))
        offset += _RECORD[MOTION]
    return seq, stamp_ms, player_rows, motion_rows


def unpack(data: bytes) -> tuple[int, int, int, list[tuple] | tuple[list[tuple], list[tuple]]]:
    """Decode a frame back to (kind, seq, stamp_ms, rows) — used by tests and offline tooling."""
    try:
        magic, kind, seq, stamp_ms, count = _HEADER.unpack_from(data, 0)
    except struct.error as exc:
        raise ValueError("short b2 frame") from exc
    if magic != MAGIC:
        raise ValueError("not a b2 frame")
    if kind == STATE:
        seq, stamp_ms, player_rows, motion_rows = unpack_state(data)
        return STATE, seq, stamp_ms, (player_rows, motion_rows)
    if kind not in _RECORD:
        raise ValueError("not a b2 frame")
    size = _HEADER.size
    record = {PLAYERS: _PLAYER, MOTION: _MOTION, MOVE: _MOVE}[kind]
    if len(data) != size + count * _RECORD[kind]:
        raise ValueError("truncated b2 frame")
    rows = [record.unpack_from(data, size + i * _RECORD[kind]) for i in range(count)]
    return kind, seq, stamp_ms, rows


def read_move(data: bytes) -> dict:
    """A kind 3 frame as the JSON-shaped move message the handlers already understand."""
    kind, seq, _stamp, rows = unpack(data)
    if kind != MOVE or not rows:
        raise ValueError("not a move frame")
    x, z, direction, anim = rows[0]
    return {"t": "move", "x": x / SCALE, "z": z / SCALE, "dir": direction / 256 * math.tau,
            "anim": ANIMS[anim] if anim < len(ANIMS) else "idle", "seq": seq}


def assign_slot(table: dict[str, int], key: str) -> int:
    """Stable byte per body inside one space: reused only after the body left the table."""
    slot = table.get(key)
    if slot is None:
        used = set(table.values())
        slot = next((i for i in range(len(table) + 1) if i not in used), 255)
        table[key] = slot
    return slot
