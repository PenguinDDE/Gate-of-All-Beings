"""Same-device Windows and Android LAB account transfer."""
from __future__ import annotations

import base64
import logging
import binascii
import re
import secrets
import time
from dataclasses import dataclass
from hashlib import sha256
from urllib.parse import urlencode

import httpx
from fastapi import Request
from fastapi.responses import HTMLResponse

from .account_broker import Denied, Grant, LEASE, MAX_PENDING
from .auth import SESSION_COOKIE
from .site_domains import LAB_DIRECT_HOST

START = "/account/native/start"
AVAILABLE = "/api/account/native/available"
REDEEM = "/api/account/native/redeem"
RESUME = "/api/account/native/resume"
FORGET = "/api/account/native/forget"
LOCAL_PATH = "/lab-account/callback"
ANDROID_PATH = "/account/native/android/callback"
ANDROID_CALLBACK = f"https://{LAB_DIRECT_HOST}{ANDROID_PATH}"
ANDROID_METHOD = "android_app_link"
ANDROID_ASSETLINKS = "/.well-known/assetlinks.json"
ANDROID_PACKAGE = "cn.iridescently.huiguan.lab.public"
ANDROID_CERT = "57:78:FE:88:F6:09:61:66:D3:30:87:85:2E:3C:86:98:42:19:52:FB:8D:C9:5D:D1:C9:6F:14:C0:EF:51:61:92"
TRANSFER_SECONDS = 45
log = logging.getLogger("lab.account")


class Expired(Denied):
    """The transfer code is unknown, already finished or past its window."""


class Busy(Exception):
    """The same transfer is being redeemed right now; retry shortly."""


class Unavailable(Exception):
    """The Hall issuer could not be reached; the transfer is kept for a retry."""
TOKEN = re.compile(r"[A-Za-z0-9_-]{43}")
PAGE = """<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Windows LAB Login · 西木会馆</title><link rel="stylesheet" href="/static/lab.css">
<body class="gate"><main class="card">
<p class="eyebrow">众生之门 · 西木会馆</p><h1>授权这台电脑进入 LAB</h1>
<p class="lede">游戏正在等待你在会馆确认。整个过程不会把会馆密码交给游戏。</p>
<button id="continue" type="button">前往西木会馆授权</button>
<p id="status" class="status" role="status" aria-live="polite"></p>
<ol class="steps"><li>没登录会馆的话，先登录或注册，完成后会自动回到授权页。</li>
<li>点「授权进入游戏」。</li><li>浏览器会提示「已返回」，切回游戏即可。</li></ol>
<p class="fine">如果你平时在另一个浏览器登录会馆，可以在游戏里点「复制登录链接」，粘贴到那个浏览器打开。</p>
</main><script src="/static/native-account-start.js" defer></script></body></html>"""
CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
ANDROID_PAGE = (PAGE.replace("Windows LAB Login", "Android LAB Login").replace("这台电脑", "这台手机")
                .replace("浏览器会提示「已返回」，切回游戏即可。", "点「返回 LAB」回到游戏。"))
ANDROID_FALLBACK = """<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Return to LAB · 西木会馆</title><link rel="stylesheet" href="/static/lab.css">
<body class="gate"><main class="card"><p class="eyebrow">众生之门 · 西木会馆</p>
<h1>游戏没有自动打开</h1>
<p class="lede">授权已经完成，但手机没有把链接交给 LAB。</p>
<ol class="steps"><li>打开系统「设置 → 应用 → 西木会馆 LAB → 默认打开 / 打开支持的链接」，允许打开 pc-lab.iridescently.cn。</li>
<li>如果你是在微信、QQ 等应用内打开的，请改用系统浏览器（Chrome、Edge 或手机自带浏览器）。</li>
<li>回到游戏，重新点「用西木会馆账户登录」。</li></ol>
<p class="fine">错误码 A-LINK</p></main></body></html>"""


def encode(raw):
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def opaque(value):
    if not isinstance(value, str) or not TOKEN.fullmatch(value):
        return False
    try:
        return encode(base64.b64decode(value + "=", altchars=b"-_", validate=True)) == value
    except (ValueError, binascii.Error):
        return False


@dataclass(frozen=True)
class Target:
    port: int | None
    state: str
    challenge: str


def target(fields, *, android=False):
    if not isinstance(fields, dict):
        raise ValueError
    if set(fields) == {"port", "state", "challenge"}:
        port = fields["port"]
        if type(port) is not int or not 49152 <= port <= 65535:
            raise ValueError
    elif android and set(fields) == {"method", "state", "challenge"} and fields["method"] == ANDROID_METHOD:
        port = None
    else:
        raise ValueError
    if not opaque(fields["state"]) or not opaque(fields["challenge"]):
        raise ValueError
    return Target(port, fields["state"], fields["challenge"])


@dataclass(frozen=True)
class Transfer:
    target: Target
    subject: str
    grant: str
    upstream_until: float
    until: float


class Native:
    def __init__(self, lab, broker, *, clock=time.monotonic):
        self.lab, self.broker, self.clock = lab, broker, clock
        self.transfers = {}
        self.redeemed = {}
        self.inflight = set()

    def secure(self, request):
        return self.lab.secure(request.headers) and request.url.scheme == "https"

    def android(self, request):
        return (self.secure(request) and self.lab.cfg.account_direct_native_android_enabled is True
                and self.lab.cfg.public_host == LAB_DIRECT_HOST
                and request.headers.getlist("host") == [self.lab.cfg.public_host])

    def prune(self):
        now = self.clock()
        for key, entry in list(self.transfers.items()):
            if entry.until <= now:
                del self.transfers[key]
        for key, (_, _, until, _) in list(self.redeemed.items()):
            if until <= now:
                del self.redeemed[key]

    def issue(self, target, subject, grant, lease):
        self.prune()
        if len(self.transfers) >= MAX_PENDING:
            raise Denied
        now = self.clock()
        code = secrets.token_urlsafe(32)
        self.transfers[self.lab.auth.token_digest(code)] = Transfer(target, subject, grant,
            now + min(lease, LEASE), now + min(lease, TRANSFER_SECONDS))
        callback = f"http://127.0.0.1:{target.port}{LOCAL_PATH}" if target.port is not None else ANDROID_CALLBACK
        return callback + ("?" if target.port is not None else "#") + urlencode({"code":code, "state":target.state})

    async def exchange(self, body):
        """Swap a one-device transfer code for a LAB session.

        Retry-safe: an issuer outage puts the code back, and a client whose response was
        lost may repeat the identical request (same code, state and PKCE verifier) while
        the transfer window is open and receives the same, still-live session.
        """
        if set(body) != {"code", "state", "verifier"} or not all(opaque(v) for v in body.values()):
            raise ValueError
        self.prune()
        key = self.lab.auth.token_digest(body["code"])
        verifier_hash = encode(sha256(body["verifier"].encode("ascii")).digest())
        done = self.redeemed.get(key)
        if done is not None:
            target_, token, until, remember = done
            if (until > self.clock() and secrets.compare_digest(target_.state, body["state"])
                    and secrets.compare_digest(target_.challenge, verifier_hash)
                    and self.lab.auth.session(token)):
                return token, remember
            raise Expired
        if key in self.inflight:
            raise Busy
        attempt = self.transfers.get(key)
        if not attempt:
            raise Expired
        if (not secrets.compare_digest(attempt.target.state, body["state"])
                or not secrets.compare_digest(attempt.target.challenge, verifier_hash)):
            raise Denied
        # Reserve before any await so a parallel request cannot use the same code.
        self.inflight.add(key)
        try:
            try:
                active = await self.broker.request("direct/introspect", sub=attempt.subject, grant=attempt.grant)
            except (httpx.HTTPError, ValueError):
                raise Unavailable from None  # transfer stays; the game retries the same request
            except Denied:
                self.transfers.pop(key, None)
                raise
            del self.transfers[key]
            remaining = min(attempt.upstream_until - self.clock(), active.get("expires_in", 0)) if (
                isinstance(active, dict) and active.get("active") is True
                and type(active.get("expires_in")) is int) else 0
            if remaining < 1 or attempt.until <= self.clock():
                raise Denied
            token, digest = self.broker.resolve_identity(attempt.subject, None)
            self.lab.store.exec("UPDATE sessions SET expires_at=min(expires_at,?) WHERE digest=?",
                                (time.time() + remaining, digest))
            self.broker.grants[digest] = Grant(attempt.subject, attempt.grant, digest,
                self.clock() + min(15, max(1, remaining / 3)), service_prefix="direct/")
            remember = await self.remember_device(attempt.subject, attempt.grant)
            self.redeemed[key] = (attempt.target, token, attempt.until, remember)
            return token, remember
        finally:
            self.inflight.discard(key)

    async def remember_device(self, subject, grant):
        """Best effort: ask the Hall for a device sign-in. Never fails the login itself."""
        try:
            out = await self.broker.request("direct/device", sub=subject, grant=grant)
        except (Denied, httpx.HTTPError, ValueError, TypeError, AttributeError):
            return {"remember": "unavailable"}  # older Hall without device sign-in, or a hiccup
        if out.get("device") is True and opaque(out.get("device_token")):
            return {"remember": "on", "device_token": out["device_token"]}
        if out.get("reason") == "email_unverified":
            return {"remember": "email_unverified"}
        return {"remember": "unavailable"}

    async def resume(self, body):
        """Start a new LAB session from a device sign-in; returns (session token, rotated device token)."""
        if set(body) != {"device_token"} or not opaque(body["device_token"]):
            raise ValueError
        out = await self.broker.request("direct/refresh", device_token=body["device_token"])
        subject, grant, valid_for, rotated = (out.get(k) for k in ("sub", "grant", "expires_in", "device_token"))
        if not opaque(subject) or not opaque(grant) or not opaque(rotated) or type(valid_for) is not int or valid_for < 1:
            raise ValueError
        token, digest = self.broker.resolve_identity(subject, None)
        lease = min(LEASE, valid_for)
        self.lab.store.exec("UPDATE sessions SET expires_at=min(expires_at,?) WHERE digest=?",
                            (time.time() + lease, digest))
        self.broker.grants[digest] = Grant(subject, grant, digest, self.clock() + min(15, max(1, lease / 3)),
                                           service_prefix="direct/")
        return token, rotated

    def install(self, app):
        from fastapi.responses import JSONResponse
        from .account_direct_web import HEADERS, bounded_json, response

        @app.get(ANDROID_ASSETLINKS)
        async def assetlinks(request: Request):
            if request.url.query or not self.android(request):
                return response(404, error="not_found")
            return JSONResponse([{
                "relation": ["delegate_permission/common.handle_all_urls"],
                "target": {"namespace": "android_app", "package_name": ANDROID_PACKAGE,
                           "sha256_cert_fingerprints": [ANDROID_CERT]}
            }], headers=HEADERS)

        @app.get(ANDROID_PATH)
        async def android_fallback(request: Request):
            if not self.android(request):
                return response(404, error="not_found")
            # A browser fallback never redeems or echoes a grant; only the app may exchange it.
            return HTMLResponse(ANDROID_FALLBACK, headers=HEADERS | {"Content-Security-Policy": CSP})

        @app.get(START)
        async def start(request: Request):
            if not self.secure(request):
                return response(404, error="not_found")
            params = request.query_params
            try:
                if len(params.multi_items()) != 3:
                    raise ValueError
                fields = dict(params)
                if "port" in fields:
                    if not re.fullmatch(r"[0-9]{5}", fields["port"]):
                        raise ValueError
                    fields["port"] = int(fields["port"])
                accepted = target(fields, android=self.android(request))
            except ValueError:
                return response(400, error="invalid_request")
            return HTMLResponse(ANDROID_PAGE if accepted.port is None else PAGE,
                                headers=HEADERS | {"Content-Security-Policy": CSP})

        @app.post(REDEEM)
        async def redeem(request: Request):
            if not self.secure(request) or request.headers.getlist("origin"):
                return response(403, error="not_allowed")
            try:
                body = await bounded_json(request)
                token, remember = await self.exchange(body)
            except Expired:
                log.info("native account redeem: transfer_expired")
                return response(410, error="transfer_expired")
            except Denied:
                log.info("native account redeem: authorization_denied")
                return response(403, error="authorization_denied")
            except Busy:
                return response(409, error="in_progress", retry_after=1)
            except ValueError:
                return response(400, error="invalid_request")
            except (Unavailable, httpx.HTTPError, TypeError, AttributeError):
                log.warning("native account redeem: account_unavailable (transfer kept for retry)")
                return response(503, error="account_unavailable", retry_after=2)
            result = response(200, ok=True, next="/admission" if self.lab.admission else "/play/", **remember)
            result.set_cookie(SESSION_COOKIE, token, max_age=self.lab.cfg.session_days * 86400,
                              secure=True, httponly=True, samesite="strict", path="/")
            return result

        @app.post(RESUME)
        async def resume(request: Request):
            if not self.secure(request) or request.headers.getlist("origin"):
                return response(403, error="not_allowed")
            try:
                token, rotated = await self.resume(await bounded_json(request))
            except Denied:
                log.info("native account resume: device_revoked")
                return response(401, error="device_revoked")
            except ValueError:
                return response(400, error="invalid_request")
            except (httpx.HTTPError, TypeError, AttributeError):
                log.warning("native account resume: account_unavailable")
                return response(503, error="account_unavailable", retry_after=3)
            result = response(200, ok=True, next="/admission" if self.lab.admission else "/play/",
                              device_token=rotated)
            result.set_cookie(SESSION_COOKIE, token, max_age=self.lab.cfg.session_days * 86400,
                              secure=True, httponly=True, samesite="strict", path="/")
            return result

        @app.post(FORGET)
        async def forget(request: Request):
            if not self.secure(request) or request.headers.getlist("origin"):
                return response(403, error="not_allowed")
            try:
                body = await bounded_json(request)
                if set(body) != {"device_token"} or not opaque(body["device_token"]):
                    raise ValueError
                await self.broker.request("direct/forget", device_token=body["device_token"])
            except ValueError:
                return response(400, error="invalid_request")
            except (Denied, httpx.HTTPError, TypeError, AttributeError):
                return response(503, error="account_unavailable")
            return response(200, forgotten=True)
