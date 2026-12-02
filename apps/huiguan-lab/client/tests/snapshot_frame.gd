extends SceneTree
# Packed snapshot frames (server/lab/world.py pack_snapshot): "S2", seq u16, server ms u32,
# count u16, then 7 bytes per player: slot, x i16, z i16, dir u8, anim u8; positions in 5 cm.
const WORLD = preload("res://scripts/lab_world.gd")

var failures: Array = []

func frame(seq: int, ms: int, rows: Array) -> PackedByteArray:
	var out := PackedByteArray()
	out.resize(10 + rows.size() * 7)
	out.encode_u8(0, 0x53)
	out.encode_u8(1, 0x32)
	out.encode_u16(2, seq)
	out.encode_u32(4, ms)
	out.encode_u16(8, rows.size())
	for i in rows.size():
		var r: Array = rows[i]
		var at := 10 + i * 7
		out.encode_u8(at, int(r[0]))
		out.encode_s16(at + 1, int(r[1]))
		out.encode_s16(at + 3, int(r[2]))
		out.encode_u8(at + 5, int(r[3]))
		out.encode_u8(at + 6, int(r[4]))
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
	w.apply_snapshot_bytes(frame(1, 5000, [[0, 250, 400, 64, 1], [1, 500, -250, 128, 2]]))
	check(w.authoritative_position.is_equal_approx(Vector2(12.5, 20.0)), "own position from a 5 cm grid")
	var samples: Array = w.players["p_other"]["samples"]
	check(samples.size() == 1, "one sample for the other player")
	if samples.size() == 1:
		check(is_equal_approx(float(samples[0][1]), 25.0) and is_equal_approx(float(samples[0][2]), -12.5), "other position")
		check(is_equal_approx(float(samples[0][3]), TAU / 2.0), "heading is a 1/256 turn")
	check(w.players["p_other"]["anim"] == "run", "animation index 2 is run")

	w.apply_snapshot_bytes(frame(2, 6000, [[7, 250, 400, 0, 0]]))
	check(w.players["p_other"]["samples"].size() == 1, "unknown slot is ignored")
	check(w.authoritative_position.is_equal_approx(Vector2(12.5, 20.0)), "unknown slot moves nobody")

	var before: int = w.players["p_other"]["samples"].size()
	w.apply_snapshot_bytes(frame(3, 7000, [[1, 100, 100, 0, 0]]).slice(0, 12))
	w.apply_snapshot_bytes(PackedByteArray([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09]))
	check(w.players["p_other"]["samples"].size() == before, "truncated or foreign frames change nothing")

	w.apply_snapshot_bytes(frame(4, 4294967290, [[1, 200, 200, 0, 0]]))
	var old_stamp := float(w.players["p_other"]["samples"][-1][0])
	w.apply_snapshot_bytes(frame(5, 5, [[1, 300, 300, 0, 0]]))
	var new_stamp := float(w.players["p_other"]["samples"][-1][0])
	check(new_stamp > old_stamp, "server time keeps increasing across the uint32 wrap")

	if failures.is_empty():
		print("snapshot_frame ok")
		quit(0)
	else:
		push_error("snapshot_frame failed: " + ", ".join(failures))
		quit(1)
