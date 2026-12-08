extends Node
const ROOM = "lab_flat_probe"
var clients: Array[Colyseus.Client] = []
var first: Colyseus.Room
var second: Colyseus.Room
var first_id := ""
var stage := 0
var deadline := 0

func _ready() -> void:
	var url := "ws://127.0.0.1:25670"
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--endpoint="):
			url = arg.trim_prefix("--endpoint=")
	var local := RegEx.create_from_string("^ws://127\\.0\\.0\\.1:[0-9]{1,5}$")
	if local.search(url) == null:
		_fail("loopback endpoint required")
		return
	clients = [Colyseus.Client.new(url), Colyseus.Client.new(url)]
	first = clients[0].join_or_create(ROOM)
	if first == null:
		_fail("first client could not start")
		return
	first.error.connect(func(code, message): _fail(str(code) + " " + message))
	first.joined.connect(_join_peer)
	deadline = Time.get_ticks_msec() + 12500

func _join_peer() -> void:
	first_id = first.get_session_id()
	second = clients[1].join_or_create(ROOM)
	if second == null:
		_fail("second client could not start")
		return
	second.error.connect(func(code, message): _fail(str(code) + " " + message))

func _players(room: Colyseus.Room) -> Dictionary:
	var state: Variant = room.get_state()
	if state is Dictionary and state.get("players") is Dictionary:
		return state.get("players")
	return {}

func _process(_dt: float) -> void:
	if deadline > 0 and Time.get_ticks_msec() > deadline:
		_fail("Timed out at stage " + str(stage))
		return
	if second == null or not second.connected:
		return
	var peer: Dictionary = _players(second).get(first_id, {})
	if stage == 0 and peer.get("connected", false):
		if first.get_id() != second.get_id() or first_id == second.get_session_id():
			_fail("Room or session identity mismatch")
			return
		stage = 1
		first.send_message("step", {"dx": 1, "dz": 0})
	elif stage == 1 and is_equal_approx(float(peer.get("x", -100.0)), 0.25):
		stage = 2
		first.leave()
	elif stage == 2 and not _players(second).has(first_id):
		print("COLYSEUS_GODOT_LOOPBACK=true")
		second.leave()
		get_tree().quit(0)

func _fail(reason: String) -> void:
	printerr("COLYSEUS_GODOT_LOOPBACK=false: " + reason)
	get_tree().quit(1)