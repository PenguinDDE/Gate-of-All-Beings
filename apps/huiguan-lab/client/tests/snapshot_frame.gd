extends SceneTree
# Packed frames (server/lab/snapcodec.py): "S2", kind u8, seq u16, server ms u32, count u16,
# then 7 bytes per player (slot, x i16, z i16, dir u8, anim u8) or 8 per moving body
# (slot, x i16, z i16, dir u8, action u8, speed u8); positions in 5 cm, dir in 1/256 turn.
const WORLD = preload("res://scripts/lab_world.gd")

var failures: Array = []

func frame(kind: int, seq: int, ms: int, rows: Array) -> PackedByteArray:
	var record := 7 if kind == 1 else 8
	var out := PackedByteArray()
	out.resize(11 + rows.size() * record)
	out.encode_u8(0, 0x53)
	out.encode_u8(1, 0x32)
	out.encode_u8(2, kind)
	out.encode_u16(3, seq)
	out.encode_u32(5, ms)
	out.encode_u16(9, rows.size())
	for i in rows.size():
		var r: Array = rows[i]
		var at := 11 + i * record
		out.encode_u8(at, int(r[0]))
		out.encode_s16(at + 1, int(r[1]))
		out.encode_s16(at + 3, int(r[2]))
		out.encode_u8(at + 5, int(r[3]))
		out.encode_u8(at + 6, int(r[4]))
		if record == 8:
			out.encode_u8(at + 7, int(r[5]))
	return out


func check(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func world():
	var w = WORLD.new()
	w.me_pid = "p_me"
	w.slot_pids = {0: "p_me", 1: "p_other"}
	w.upsert_player({"pid": "p_other", "x": 0.0, "z": 0.0, "slot": 1})
	return w


func _initialize() -> void:
	var w = world()
	w.apply_frame_bytes(frame(1, 1, 5000, [[0, 250, 400, 64, 1], [1, 500, -250, 128, 2]]))
	check(w.authoritative_position.is_equal_approx(Vector2(12.5, 20.0)), "own position from a 5 cm grid")
	var samples: Array = w.players["p_other"]["samples"]
	check(samples.size() == 1, "one sample for the other player")
	if samples.size() == 1:
		check(is_equal_approx(float(samples[0][1]), 25.0) and is_equal_approx(float(samples[0][2]), -12.5), "other position")
		check(is_equal_approx(float(samples[0][3]), TAU / 2.0), "heading is a 1/256 turn")
	check(w.players["p_other"]["anim"] == "run", "animation index 2 is run")

	w.apply_frame_bytes(frame(1, 2, 6000, [[7, 250, 400, 0, 0]]))
	check(w.players["p_other"]["samples"].size() == 1, "unknown slot is ignored")
	check(w.authoritative_position.is_equal_approx(Vector2(12.5, 20.0)), "unknown slot moves nobody")

	var before: int = w.players["p_other"]["samples"].size()
	w.apply_frame_bytes(frame(1, 3, 7000, [[1, 100, 100, 0, 0]]).slice(0, 13))
	w.apply_frame_bytes(PackedByteArray([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a]))
	check(w.players["p_other"]["samples"].size() == before, "truncated or foreign frames change nothing")

	w.apply_frame_bytes(frame(1, 4, 4294967290, [[1, 200, 200, 0, 0]]))
	var old_stamp := float(w.players["p_other"]["samples"][-1][0])
	w.apply_frame_bytes(frame(1, 5, 5, [[1, 300, 300, 0, 0]]))
	var new_stamp := float(w.players["p_other"]["samples"][-1][0])
	check(new_stamp > old_stamp, "server time keeps increasing across the uint32 wrap")

	# A moving body rides the same header: 8 byte records, id resolved through the npcs mapping.
	w.set_npcs([{"id": "n_1", "species": "Spirit", "x": 1.0, "z": 2.0, "slot": 4}])
	w.apply_frame_bytes(frame(2, 6, 8000, [[4, 300, 400, 0, 1, 8]]))
	var npc: Dictionary = w.npc_view["n_1"]
	var track: Array = npc.get("samples", [])
	check(track.size() == 1, "one motion sample for the body")
	if track.size() == 1:
		check(is_equal_approx(float(track[0][1]), 15.0) and is_equal_approx(float(track[0][2]), 20.0), "body position")
		check(str(track[0][4]) == "walk" and is_equal_approx(float(track[0][5]), 0.8), "action and speed per second")
	w.set_npcs([])
	check(w.npc_slot_ids.is_empty(), "slot mapping dies with the body")

	# Combined kind 4 STATE frame: 13-byte header + 7B player rows + 8B motion rows.
	var combined := PackedByteArray()
	combined.resize(13 + 7 + 8)
	combined.encode_u8(0, 0x53)
	combined.encode_u8(1, 0x32)
	combined.encode_u8(2, 4)
	combined.encode_u16(3, 10)
	combined.encode_u32(5, 9000)
	combined.encode_u16(9, 1)
	combined.encode_u16(11, 1)
	combined.encode_u8(13, 1)
	combined.encode_s16(14, 340)
	combined.encode_s16(16, -120)
	combined.encode_u8(18, 64)
	combined.encode_u8(19, 1)
	combined.encode_u8(20, 4)
	combined.encode_s16(21, 360)
	combined.encode_s16(23, 440)
	combined.encode_u8(25, 128)
	combined.encode_u8(26, 3)
	combined.encode_u8(27, 12)
	w.set_npcs([{"id": "n_1", "species": "Spirit", "x": 1.0, "z": 2.0, "slot": 4}])
	var before_p: int = w.players["p_other"]["samples"].size()
	w.apply_frame_bytes(combined)
	check(w.players["p_other"]["samples"].size() == before_p + 1, "kind 4 updates player samples")
	check(w.npc_view["n_1"].get("samples", []).size() == 1, "kind 4 updates npc motion samples")

	# The move frame the client sends back is the same header with one 6 byte body.
	var move: PackedByteArray = w.frame_move(9, 1.25, -2.5, 3.14159, "walk")
	check(move.size() == 17 and move[2] == 3, "move frame header")
	check(move.decode_u16(3) == 9 and move.decode_u16(9) == 1, "move frame carries its seq")
	check(move.decode_s16(11) == 25 and move.decode_s16(13) == -50, "move frame is a 5 cm grid")
	check(move[15] == 127 and move[16] == 1, "move frame names half a turn and walk: dir=%d anim=%d" % [move[15], move[16]])

	if failures.is_empty():
		print("snapshot_frame ok")
		quit(0)
	else:
		push_error("snapshot_frame failed: " + ", ".join(failures))
		quit(1)
