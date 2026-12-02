"""Binary frames for the high-frequency position streams (protocol 1, opt-in with hello snap="b2").

One layout for every stream that sends a body's position ten times a second. A client that
announces `"snap": "b2"` gets these frames instead of the JSON `s` and `npc_motion` messages;
clients that do not stay on JSON. Bodies are addressed by a one byte slot that the JSON
messages (welcome/join for players, npcs for bodies) hand out, so a record is 7-8 bytes
instead of a player id and a field name per number.

    header  magic "S2" | kind u8 | seq u16 | server ms u32 | count u16   (11 bytes)
    kind 1  players : slot u8, x i16, z i16, dir u8, anim u8            (7 bytes)
    kind 2  motion  : slot u8, x i16, z i16, dir u8, action u8, speed u8 (8 bytes)

Little endian. Positions are 5 cm steps (SCALE) clamped to int16 instead of wrapping;
dir is 1/256 turn. Speed only has to show whether a body is moving.
"""
from __future__ import annotations

import math
import struct

MAGIC = b"S2"
VERSION = "b2"
SCALE = 20.0

PLAYERS = 1
MOTION = 2

ANIMS = ("idle", "walk", "run")
ACTIONS = ("idle", "walk", "run", "retreat", "watch", "rest")
ACTION_INDEX = {name: i for i, name in enumerate(ACTIONS)}

_RECORD = {PLAYERS: 7, MOTION: 8}
_HEADER = struct.Struct("<2sBHIH")
_PLAYER = struct.Struct("<BhhBB")
_MOTION = struct.Struct("<BhhBBB")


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


def unpack(data: bytes) -> tuple[int, int, int, list[tuple]]:
    """Decode a frame back to (kind, seq, stamp_ms, rows) — used by tests and offline tooling."""
    try:
        magic, kind, seq, stamp_ms, count = _HEADER.unpack_from(data, 0)
    except struct.error as exc:
        raise ValueError("short b2 frame") from exc
    if magic != MAGIC or kind not in _RECORD:
        raise ValueError("not a b2 frame")
    size = _HEADER.size
    record = _PLAYER if kind == PLAYERS else _MOTION
    if len(data) != size + count * _RECORD[kind]:
        raise ValueError("truncated b2 frame")
    rows = [record.unpack_from(data, size + i * _RECORD[kind]) for i in range(count)]
    return kind, seq, stamp_ms, rows


def assign_slot(table: dict[str, int], key: str) -> int:
    """Stable byte per body inside one space: reused only after the body left the table."""
    slot = table.get(key)
    if slot is None:
        used = set(table.values())
        slot = next((i for i in range(len(table) + 1) if i not in used), 255)
        table[key] = slot
    return slot
