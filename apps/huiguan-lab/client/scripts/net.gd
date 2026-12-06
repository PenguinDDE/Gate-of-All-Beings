extends Node
## WebSocket client for the LAB realtime protocol (JSON text frames, protocol 1).
## In the browser the session cookie rides on the same-origin wss:// handshake.
## Native clients exchange a test code for the same session and keep its cookie in memory.

signal message(msg: Dictionary)
signal state_changed(state: String, detail: String)
signal account_link_prompt(match_code: String)
signal account_link_result(ok: bool)
signal admission_changed(snapshot: Dictionary, note: String)
signal account_notice(text: String)

const VERSION := "lab-client-2.2.2-minigames"
const SiteDomains = preload("res://scripts/site_domains.gd")
const BrowserLogin = preload("res://scripts/native_browser_login.gd")
const AndroidBrowserLogin = preload("res://scripts/native_android_browser_login.gd")
## Device sign-in (常驻登录): issued by the Hall only for accounts with a verified email.
const DEVICE_FILE := "user://lab_account_device.json"
const REDEEM_ATTEMPTS := 4
var socket := WebSocketPeer.new()
var packed := true                 # prefer b2 both ways; falls back to JSON on an old gateway
var _bin_seen := false             # proof this gateway answers in b2
var _packed_at := 0.0              # when hello went out, so a silent gateway is noticed
var url := ""
var cookie := ""
var state := "idle"
var _retry_at := 0.0
var _retries := 0
var _ping_at := 0.0
var _ping_sent := {}
var rtt_ms := 0.0
var stopped := false
var account_approval_url := ""
var account_match_code := ""
var account_flow := 0
var admission := {}
var _admission_due := 0
var _admission_busy := false
var _admission_flow := 0
var _admission_autojoin := false
var _admission_reconnect := false
var _hall_native := false
var _browser_login: Variant
var _browser_flow := 0
var direct_login_url := ""   # the browser page the game opened; can be reopened or copied
var direct_deadline_ms := 0
var remember_state := ""     # last device sign-in answer: on / email_unverified / unavailable


func _ready() -> void:
	set_process(true)
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--lab-url="):
			url = arg.trim_prefix("--lab-url=")
		elif arg.begins_with("--lab-cookie="):
			cookie = arg.trim_prefix("--lab-cookie=")
	if url == "" and OS.has_feature("web"):
		var loc = JavaScriptBridge.get_interface("location")
		var scheme := "wss://" if str(loc.protocol) == "https:" else "ws://"
		url = scheme + str(loc.host) + "/ws"
	if url == "":
		url = SiteDomains.LAB_LOCAL_WS if OS.has_feature("editor") else SiteDomains.LAB_DIRECT_WS


func connect_to_server() -> void:
	if not OS.has_feature("web"):
		if cookie.is_empty():
			if has_device_sign_in():
				resume_device()
			else:
				require_login("")
			return
		_start_admission(true)
		return
	_open_socket()


func _open_socket() -> void:
	stopped = false
	packed = true
	_bin_seen = false
	_ping_sent.clear()
	socket = WebSocketPeer.new()
	socket.inbound_buffer_size = 4 * 1024 * 1024
	socket.outbound_buffer_size = 4 * 1024 * 1024
	socket.max_queued_packets = 4096
	if cookie != "" and not OS.has_feature("web"):
		socket.handshake_headers = PackedStringArray(["Cookie: " + cookie, "Origin: " + http_base()])
	var err := socket.connect_to_url(url)
	_set_state("connecting", url if err == OK else "connect error %d" % err)


func close() -> void:
	_browser_flow += 1
	if _browser_login:
		_browser_login.stop()
		_browser_login = null
	_admission_flow += 1
	_admission_busy = false
	_admission_due = 0
	admission.clear()
	stopped = true
	socket.close(1000, "bye")
	_set_state("idle")


func http_base() -> String:
	return url.trim_suffix("/ws").replace("wss://", "https://").replace("ws://", "http://")


func require_login(detail: String) -> void:
	close()
	cookie = ""
	_hall_native = false
	_retries = 0
	_set_state("login", detail)


func _native_request(base: String, path: String, method: HTTPClient.Method, headers: PackedStringArray, body := "", timeout := 8.0) -> Array:
	var http := HTTPRequest.new()
	http.timeout = timeout
	http.max_redirects = 0
	add_child(http)
	var response: Array = []
	if http.request(base + path, headers, method, body) == OK:
		response = await http.request_completed
	http.queue_free()
	return response


func can_direct_native(base: String) -> bool:
	var supported := OS.has_feature("windows") or (OS.has_feature("android") and OS.has_feature("lab_public_release"))
	return supported and not OS.has_feature("web") and base.strip_edges().trim_suffix("/") == SiteDomains.LAB_DIRECT_ORIGIN


func login_account_direct(base: String) -> void:
	if state != "login" or not can_direct_native(base):
		return
	_browser_flow += 1
	var flow := _browser_flow
	_set_state("direct_check")
	var response := await _native_request(SiteDomains.LAB_DIRECT_ORIGIN, "/api/account/native/available", HTTPClient.METHOD_GET, PackedStringArray())
	if flow != _browser_flow or state != "direct_check":
		return
	var capability := _account_result(response)
	var method := "android_app_link" if OS.has_feature("android") else "windows_loopback"
	var methods: Variant = capability.get("methods")
	if response.is_empty() or response[0] != HTTPRequest.RESULT_SUCCESS:
		_set_state("login", "连不上 LAB 服务器，请检查网络后重试。（错误码 A-NET）")
		return
	if capability.get("enabled") != true or not methods is Array or not method in methods:
		_set_state("login", "会馆账户登录暂未开放，请稍后再试。（错误码 A-OFF）")
		return
	_browser_login = AndroidBrowserLogin.new() if OS.has_feature("android") else BrowserLogin.new()
	var browser_url: String = _browser_login.start(SiteDomains.LAB_DIRECT_ORIGIN)
	if browser_url.is_empty() or OS.shell_open(browser_url) != OK:
		_browser_login.stop()
		_set_state("login", "无法打开浏览器或接收授权，请重试。（错误码 A-BROWSER）")
		return
	direct_login_url = browser_url
	direct_deadline_ms = Time.get_ticks_msec() + int(_browser_login.lease_ms())
	_set_state("direct_browser")


func reopen_direct_browser() -> bool:
	return state == "direct_browser" and not direct_login_url.is_empty() and OS.shell_open(direct_login_url) == OK


func copy_direct_login_url() -> bool:
	if state != "direct_browser" or direct_login_url.is_empty():
		return false
	DisplayServer.clipboard_set(direct_login_url)
	return true


func cancel_direct_native() -> void:
	if state in ["direct_check", "direct_browser", "direct_redeeming", "resuming"]:
		require_login("")


func _redeem_direct_native(request: Dictionary) -> void:
	# Retry-safe on the server: an outage keeps the code and a lost reply can be repeated as is.
	var flow := _browser_flow
	_set_state("direct_redeeming")
	var detail := ""
	for attempt in REDEEM_ATTEMPTS:
		if attempt > 0:
			await get_tree().create_timer(1.5 * attempt).timeout
			if flow != _browser_flow or state != "direct_redeeming":
				return
		var reply := await _native_request(SiteDomains.LAB_DIRECT_ORIGIN, "/api/account/native/redeem", HTTPClient.METHOD_POST,
				PackedStringArray(["Content-Type: application/json"]), JSON.stringify(request), 20.0)
		if flow != _browser_flow or state != "direct_redeeming":
			return
		if reply.is_empty() or reply[0] != HTTPRequest.RESULT_SUCCESS:
			detail = "网络不稳定，没能把授权交给游戏。请检查网络后重新登录。（错误码 A-NET）"
			continue
		var code := int(reply[1])
		var parsed: Variant = JSON.parse_string(reply[3].get_string_from_utf8())
		var data: Dictionary = parsed if parsed is Dictionary else {}
		if code == 200:
			var pair := _session_cookie(reply[2])
			if pair.is_empty():
				detail = "会馆授权已通过，但游戏没收到登录凭据。请重新登录。（错误码 A-COOKIE）"
				break
			_remember_device(data)
			_enter_with(pair)
			return
		if code in [409, 503, 502, 504]:
			detail = "会馆账户服务暂时不可用，请稍后重新登录。（错误码 A-%d）" % code
			continue
		detail = {
			410: "授权在交给游戏前过期了（超过 45 秒）。请重新点登录，不会产生第二个档案。（错误码 A-410）",
			403: "会馆拒绝了这次授权，账户的 LAB 资格可能刚被调整。（错误码 A-403）",
		}.get(code, "会馆授权没能完成，请重新登录。（错误码 A-%d）" % code)
		break
	require_login(detail)


func _session_cookie(headers: PackedStringArray) -> String:
	var pattern := RegEx.new()
	pattern.compile("^zszm_lab_session=[A-Za-z0-9_-]{43}$")
	for header: String in headers:
		if header.to_lower().begins_with("set-cookie:"):
			var pair := header.substr(header.find(":") + 1).strip_edges().get_slice(";", 0)
			if pattern.search(pair):
				return pair
	return ""


func _enter_with(pair: String) -> void:
	cookie = pair
	url = SiteDomains.LAB_DIRECT_WS
	_hall_native = true
	_retries = 0
	connect_to_server()


# ------------------------------------------------------------------ device sign-in (常驻登录)
func has_device_sign_in() -> bool:
	return can_direct_native(http_base()) and not _device_token().is_empty()


func _device_token() -> String:
	if not FileAccess.file_exists(DEVICE_FILE):
		return ""
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(DEVICE_FILE))
	var token := str(parsed.get("token", "")) if parsed is Dictionary else ""
	return token if token.length() == 43 else ""


func _store_device_token(token: String) -> void:
	var file := FileAccess.open(DEVICE_FILE, FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify({"token": token, "lab": SiteDomains.LAB_DIRECT_ORIGIN}))
		file.close()


func forget_device_sign_in() -> void:
	if FileAccess.file_exists(DEVICE_FILE):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(DEVICE_FILE))


func _remember_device(data: Dictionary) -> void:
	remember_state = str(data.get("remember", ""))
	var token := str(data.get("device_token", ""))
	if remember_state == "on" and token.length() == 43:
		_store_device_token(token)
		account_notice.emit("已开启常驻登录：这台设备下次打开会自动进入。")
	elif remember_state == "email_unverified":
		account_notice.emit("验证会馆邮箱后，这台设备就能保持登录，不用每次授权。")


func resume_device() -> void:
	var token := _device_token()
	if token.is_empty() or not can_direct_native(http_base()):
		require_login("")
		return
	_browser_flow += 1
	var flow := _browser_flow
	_set_state("resuming")
	var reply: Array = []
	for attempt in 3:
		if attempt > 0:
			await get_tree().create_timer(2.0 * attempt).timeout
			if flow != _browser_flow or state != "resuming":
				return
		reply = await _native_request(SiteDomains.LAB_DIRECT_ORIGIN, "/api/account/native/resume", HTTPClient.METHOD_POST,
				PackedStringArray(["Content-Type: application/json"]), JSON.stringify({"device_token": token}), 20.0)
		if flow != _browser_flow or state != "resuming":
			return
		if not reply.is_empty() and reply[0] == HTTPRequest.RESULT_SUCCESS and not (int(reply[1]) in [502, 503, 504]):
			break
	var code := int(reply[1]) if not reply.is_empty() and reply[0] == HTTPRequest.RESULT_SUCCESS else 0
	if code == 200:
		var parsed: Variant = JSON.parse_string(reply[3].get_string_from_utf8())
		var rotated := str(parsed.get("device_token", "")) if parsed is Dictionary else ""
		var pair := _session_cookie(reply[2])
		if rotated.length() == 43 and not pair.is_empty():
			_store_device_token(rotated)
			_enter_with(pair)
			return
	if code in [400, 401]:
		forget_device_sign_in()
		require_login("常驻登录已失效（改过密码、移除了邮箱或在别处退出），请重新登录。（错误码 A-DEV）")
		return
	if code == 404:
		require_login("")  # an older LAB server without device sign-in; keep the credential
		return
	require_login("暂时连不上会馆，常驻登录仍保留。点「继续上次的登录」重试。（错误码 A-%s）" % (str(code) if code else "NET"))


func session_lost(detail: String) -> void:
	## The server ended this session (restart, lease ran out). Resume silently when remembered.
	if has_device_sign_in() and _hall_native:
		close()
		cookie = ""
		resume_device()
	else:
		require_login(detail)


func _start_admission(join_first: bool, reconnect := false) -> void:
	_admission_flow += 1
	_admission_busy = false
	_admission_due = 0
	_admission_autojoin = join_first
	_admission_reconnect = reconnect
	admission = {}
	_set_state("admission")
	admission_changed.emit({}, "正在核对入场状态…")
	_request_admission(HTTPClient.METHOD_GET)


func join_admission(priority := "") -> bool:
	if state != "admission" or _admission_busy or cookie.is_empty():
		return false
	_request_admission(HTTPClient.METHOD_POST, priority)
	return true


func cancel_admission() -> void:
	if state != "admission" or _admission_busy:
		return
	_admission_autojoin = false
	_request_admission(HTTPClient.METHOD_DELETE)


func enter_admission() -> void:
	if state == "admission" and not _admission_busy and admission.get("state") == "ready":
		_open_socket()


func can_use_admission_priority() -> bool:
	return _hall_native


func _request_admission(method: HTTPClient.Method, priority := "") -> void:
	if state != "admission" or _admission_busy or cookie.is_empty():
		return
	_admission_busy = true
	_admission_due = 0
	var flow := _admission_flow
	var base := http_base()
	var headers := PackedStringArray(["Cookie: " + cookie, "Origin: " + base])
	var body := ""
	if method == HTTPClient.METHOD_POST:
		headers.append("Content-Type: application/json")
		body = JSON.stringify({} if priority.is_empty() else {"priority_code": priority})
	var reply := await _native_request(base, "/api/admission", method, headers, body)
	if state != "admission" or flow != _admission_flow:
		return
	_admission_busy = false
	if reply.is_empty() or reply[0] != HTTPRequest.RESULT_SUCCESS:
		admission = {}
		_admission_due = Time.get_ticks_msec() + 3000
		admission_changed.emit({}, "无法确认排队状态，正在重试…")
		return
	var code := int(reply[1])
	var parsed: Variant = JSON.parse_string(reply[3].get_string_from_utf8())
	var result: Dictionary = parsed if parsed is Dictionary else {}
	if code == 401:
		session_lost("会馆会话已失效，请重新登录。")
		return
	if method == HTTPClient.METHOD_GET and ((code == 404 and _admission_autojoin)
			or (code == 200 and result.get("state") == "disabled")
			or (code == 403 and not _hall_native and _admission_autojoin and result.get("error") == "hall_account_required")):
		_open_socket() # Older or admission-disabled gateways still validate at the socket.
		return
	if result.get("error") == "priority_unavailable":
		admission_changed.emit(admission, "测试码不可用于优先排队；普通排队状态不变。")
		_admission_due = Time.get_ticks_msec() + 3000
		return
	var kind := str(result.get("state", ""))
	if code == 403:
		admission_changed.emit({}, "该账户暂时不能加入排队。请检查登录方式。")
		return
	if kind == "idle" and _admission_autojoin and method == HTTPClient.METHOD_GET:
		_admission_autojoin = false
		join_admission()
		return
	_admission_autojoin = false
	admission = result if kind in ["idle", "queued", "ready", "playing", "full"] else {}
	if kind == "ready" and _admission_reconnect:
		_admission_reconnect = false
		_open_socket()
		return
	_admission_reconnect = _admission_reconnect and kind == "playing"
	var note := "" if priority.is_empty() else "已收到测试码；以当前排队状态为准。"
	admission_changed.emit(admission, note)
	if kind in ["queued", "ready", "full", "playing"] or admission.is_empty():
		var delay := clampi(int(result.get("retry_after", 3)), 1, 30)
		_admission_due = Time.get_ticks_msec() + 1000 * delay


func login_native(base: String, code: String) -> void:
	if OS.has_feature("web") or state != "login":
		return
	base = base.strip_edges().trim_suffix("/")
	var endpoint := RegEx.new()
	endpoint.compile("^https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?$|^http://(127\\.0\\.0\\.1|localhost)(:[0-9]{1,5})?$")
	if not endpoint.search(base):
		_set_state("login", "请输入 HTTPS 服务器地址。本机调试可使用 http://127.0.0.1:端口")
		return
	if code.strip_edges().is_empty():
		_set_state("login", "请输入测试码")
		return
	url = base.replace("https://", "wss://").replace("http://", "ws://") + "/ws"
	_set_state("authenticating")
	var reply := await _native_request(base, "/api/login", HTTPClient.METHOD_POST,
			PackedStringArray(["Content-Type: application/json", "Origin: " + base]), JSON.stringify({"code": code.strip_edges()}))
	if state != "authenticating":
		return
	if not reply.is_empty() and reply[0] == HTTPRequest.RESULT_SUCCESS:
		match int(reply[1]):
			200:
				for header: String in reply[2]:
					if header.to_lower().begins_with("set-cookie:"):
						var pair := header.substr(header.find(":") + 1).strip_edges().get_slice(";", 0)
						if pair.begins_with("zszm_lab_session=") and pair.length() > "zszm_lab_session=".length():
							cookie = pair
							_hall_native = false
							connect_to_server()
							return
			401:
				_set_state("login", "测试码无效或已停用")
				return
			429:
				_set_state("login", "尝试次数过多，请稍后重试")
				return
	_set_state("login", "登录失败，请检查服务器地址和网络")


func _account_result(reply: Array) -> Dictionary:
	if reply.is_empty() or reply[0] != HTTPRequest.RESULT_SUCCESS or reply[1] != 200:
		return {}
	var parsed = JSON.parse_string(reply[3].get_string_from_utf8())
	return parsed if parsed is Dictionary else {}


func cancel_account_login(linking := false) -> void:
	account_flow += 1
	account_approval_url = ""
	account_match_code = ""
	if not linking:
		require_login("")


static func approval_url_allowed(approval: String, allow_loopback: bool) -> bool:
	var parts := approval.split("/api/lab-auth/approve?request_id=", true, 1)
	if parts.size() != 2:
		return false
	var origin := parts[0]
	var allowed := origin in SiteDomains.HALL_APPROVAL_ORIGINS
	if not allowed and allow_loopback:
		allowed = RegEx.create_from_string("^http://127[.]0[.]0[.]1:[0-9]{1,5}$").search(origin) != null
	return allowed and RegEx.create_from_string("^[A-Za-z0-9_-]{12,200}$").search(parts[1]) != null


func login_account_native(base: String, linking := false) -> void:
	if OS.has_feature("web") or (state != "open" if linking else state != "login"):
		return
	base = base.strip_edges().trim_suffix("/")
	var endpoint := RegEx.new()
	endpoint.compile("^https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?$|^http://(127\\.0\\.0\\.1|localhost)(:[0-9]{1,5})?$")
	if not endpoint.search(base):
		_set_state("login", "会馆账号登录需要 HTTPS LAB 地址。")
		return
	account_flow += 1
	var attempt := account_flow
	var mode := "link" if linking else "login"
	if not linking:
		_set_state("authenticating")
	var headers := PackedStringArray(["Content-Type: application/json", "Origin: " + base])
	if linking:
		headers.append("Cookie: " + cookie)
	var reply := await _native_request(base, "/api/account/start", HTTPClient.METHOD_POST, headers, JSON.stringify({"mode": mode}))
	if attempt != account_flow:
		return
	var data := _account_result(reply)
	var allow_loopback := OS.is_debug_build() and base.begins_with("http://127.0.0.1:")
	var approval := str(data.get("approval_url", ""))
	var matches := RegEx.new()
	matches.compile("^[0-9]{6}$")
	var key := str(data.get("poll_key", ""))
	var ttl := clampi(int(data.get("expires_in", 0)), 0, 600)
	if not approval_url_allowed(approval, allow_loopback) or not matches.search(str(data.get("match_code", ""))) or key.length() != 43 or ttl < 1:
		if linking:
			account_link_result.emit(false)
			return
		_set_state("login", "会馆账号登录未开放或暂不可用。你仍可使用测试码。")
		return
	account_approval_url = approval
	account_match_code = str(data["match_code"])
	if linking:
		account_link_prompt.emit(account_match_code)
	else:
		_set_state("account_approval")
	var until := Time.get_ticks_msec() + ttl * 1000
	while attempt == account_flow and Time.get_ticks_msec() < until:
		await get_tree().create_timer(2.5).timeout
		if attempt != account_flow:
			return
		reply = await _native_request(base, "/api/account/poll", HTTPClient.METHOD_POST, headers,
				JSON.stringify({"mode": mode, "poll_key": key}))
		if attempt != account_flow:
			return
		data = _account_result(reply)
		if data.get("status") == "pending":
			continue
		if data.get("status") == "ok":
			for header: String in reply[2]:
				if header.to_lower().begins_with("set-cookie:"):
					var pair := header.substr(header.find(":") + 1).strip_edges().get_slice(";", 0)
					if pair.begins_with("zszm_lab_session=") and pair.length() > "zszm_lab_session=".length():
						account_approval_url = ""
						account_match_code = ""
						url = base.replace("https://", "wss://").replace("http://", "ws://") + "/ws"
						cookie = pair
						_hall_native = true
						if linking:
							socket.close(1000, "linked")
							account_link_result.emit(true)
						connect_to_server()
						return
		break
	account_approval_url = ""
	account_match_code = ""
	if linking:
		account_link_result.emit(false)
		return
	_set_state("login", "授权未完成、已拒绝或已过期，请重试。")


func logout_native() -> void:
	var session_cookie := cookie
	var base := http_base()
	var device := _device_token()
	forget_device_sign_in()
	close()
	cookie = ""
	if not device.is_empty():
		_native_request(SiteDomains.LAB_DIRECT_ORIGIN, "/api/account/native/forget", HTTPClient.METHOD_POST,
				PackedStringArray(["Content-Type: application/json"]), JSON.stringify({"device_token": device}))
	_set_state("logging_out")
	var reply := await _native_request(base, "/api/logout", HTTPClient.METHOD_POST,
			PackedStringArray(["Cookie: " + session_cookie]))
	var acknowledged: bool = not reply.is_empty() and reply[0] == HTTPRequest.RESULT_SUCCESS and reply[1] == 200
	require_login("已退出会馆" if acknowledged else "本机已退出，服务器暂时无法确认会话注销")


func _retry_native() -> void:
	# A rejected HTTP upgrade has no WebSocket close code. Check the same session before retrying.
	_set_state("checking_session")
	var reply := await _native_request(http_base(), "/api/me", HTTPClient.METHOD_GET, PackedStringArray(["Cookie: " + cookie]))
	if state != "checking_session":
		return
	if not reply.is_empty() and reply[0] == HTTPRequest.RESULT_SUCCESS and reply[1] == 401:
		session_lost("会话已过期或测试码已停用，请重新登录")
		return
	_start_admission(true, true)


func send(msg: Dictionary) -> void:
	if socket.get_ready_state() == WebSocketPeer.STATE_OPEN:
		socket.send_text(JSON.stringify(msg))


func send_bytes(data: PackedByteArray) -> void:
	if socket.get_ready_state() == WebSocketPeer.STATE_OPEN:
		socket.send(data)


func _set_state(s: String, detail := "") -> void:
	if s != state or detail != "":
		state = s
		state_changed.emit(s, detail)


func _process(_delta: float) -> void:
	if state == "direct_browser" and _browser_login:
		var callback: Dictionary = _browser_login.tick()
		if callback.get("expired", false):
			require_login("浏览器授权超过 15 分钟没完成，已取消。请重新点登录。（错误码 A-TIMEOUT）")
		elif callback.has("code"):
			_redeem_direct_native(callback)
	if state == "admission" and _admission_due > 0 and Time.get_ticks_msec() >= _admission_due:
		_request_admission(HTTPClient.METHOD_GET)
	socket.poll()
	var rs := socket.get_ready_state()
	if rs == WebSocketPeer.STATE_OPEN:
		if state != "open":
			_retries = 0
			_set_state("open")
			send({"t": "hello", "client": Profile.view_mode, "version": VERSION, "east_bank": true, "species_trial": true, "east_bank_jobs": true, "outskirts": true, "snap": "b2"})
			_packed_at = Time.get_ticks_msec() / 1000.0
		while socket.get_available_packet_count() > 0:
			var packet := socket.get_packet()
			if not socket.was_string_packet():
				_bin_seen = true
				message.emit({"t": "bin", "data": packet})
				continue
			var text := packet.get_string_from_utf8()
			var parsed = JSON.parse_string(text)
			if typeof(parsed) == TYPE_DICTIONARY:
				if parsed.get("t") == "pong":
					_on_pong(parsed)
				else:
					# A gateway that never answered in b2 rejects our frames: keep talking JSON to it.
					if not _bin_seen and str(parsed.get("code", "")) in ["bad_json", "bad_frame"]:
						packed = false
					message.emit(parsed)
		var now := Time.get_ticks_msec() / 1000.0
		if packed and not _bin_seen and _packed_at > 0.0 and now - _packed_at > 3.0:
			packed = false          # three silent seconds: this gateway only speaks JSON
		if now > _ping_at:
			_ping_at = now + 5.0
			var pid := str(Time.get_ticks_msec())
			_ping_sent[pid] = Time.get_ticks_msec()
			send({"t": "ping", "id": pid})
	elif rs == WebSocketPeer.STATE_CLOSED:
		if state == "open" or state == "connecting":
			var code := socket.get_close_code()
			_set_state("closed", "%d %s" % [code, socket.get_close_reason()])
			if code == 4401 or code == 4403:
				stopped = true          # session gone or refused: go back to the code page, no retry loop
				_set_state("unauthorized", str(code))
			elif code == 4429 and not OS.has_feature("web"):
				_start_admission(false)
			else:
				_retries += 1
				_retry_at = Time.get_ticks_msec() / 1000.0 + minf(10.0, 0.5 * pow(2.0, mini(5, _retries)))
		if not stopped and state == "closed" and Time.get_ticks_msec() / 1000.0 > _retry_at:
			_set_state("reconnecting", "attempt %d" % _retries)
			if OS.has_feature("web"):
				connect_to_server()
			else:
				_retry_native()


func _on_pong(msg: Dictionary) -> void:
	var sent = _ping_sent.get(str(msg.get("id")), null)
	if sent != null:
		_ping_sent.erase(str(msg.get("id")))
		rtt_ms = float(Time.get_ticks_msec() - int(sent))
		send({"t": "rtt", "ms": rtt_ms})
