"""One explicit domain map for ingress, authentication, assets and deployment.

The map prepares hosts; it makes no claim about DNS or external OAuth registration.
Cookies and signed SSO audiences stay within one configured registrable root.
"""
import ipaddress
import json
import os
from pathlib import Path
import re
from urllib.parse import urlsplit, urlunsplit

CONFIG = json.loads((Path(__file__).resolve().parents[2] / "packages" / "site-domains" / "domains.json").read_text(encoding="utf-8"))
ROOTS = tuple(CONFIG["roots"])
SITE_DOMAIN = os.environ.get("SITE_DOMAIN", CONFIG["defaultRoot"]).strip()
if SITE_DOMAIN not in ROOTS:
    raise ValueError("SITE_DOMAIN must be an explicitly approved root")
_configured = os.environ.get("IRIDESCENTLY_ALLOWED_DOMAINS", ",".join(ROOTS)).split(",")
if len(_configured) != len(set(_configured)) or any(root not in ROOTS for root in _configured) or SITE_DOMAIN not in _configured:
    raise ValueError("IRIDESCENTLY_ALLOWED_DOMAINS must contain unique approved roots including SITE_DOMAIN")
ALLOWED_ROOTS = tuple(_configured)
HOST_MAP = {f"{prefix}.{root}" if prefix else root: (service, root)
            for root in ALLOWED_ROOTS for service, prefix in CONFIG["services"].items()}
PRODUCTION_HOSTS = frozenset(HOST_MAP)
LOCAL_HOST_MAP = {f"{prefix}.localhost" if prefix else "localhost": service
                  for service, prefix in CONFIG["services"].items()}
LOCAL_HOSTS = frozenset(LOCAL_HOST_MAP)
DEVELOPMENT_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"}) | LOCAL_HOSTS
_LOCAL_BASE = os.environ.get("IRIDESCENTLY_LOCAL_BASE", "").strip().rstrip("/")
if _LOCAL_BASE:
    try:
        _local_base = urlsplit(_LOCAL_BASE)
        LOCAL_PORT = _local_base.port
    except ValueError:
        raise ValueError("IRIDESCENTLY_LOCAL_BASE must be http://localhost[:port]") from None
    if _local_base.scheme != "http" or _local_base.hostname != "localhost" or _local_base.username or \
            _local_base.password or _local_base.path or _local_base.query or _local_base.fragment:
        raise ValueError("IRIDESCENTLY_LOCAL_BASE must be http://localhost[:port]")
else:
    LOCAL_PORT = None
# PC preview host -> the application host it mirrors (pc.R -> R, pc-<prefix>.R -> <prefix>.R).
PREVIEW_HOSTS = {preview: preview[3:] for preview in CONFIG["previewHosts"]}
if any(host not in HOST_MAP for host in PREVIEW_HOSTS.values()):
    raise ValueError("every preview host must mirror an approved application host")
_AUTHORITY = re.compile(r"\A[A-Za-z0-9.\[\]:-]+\Z")
_DNS = re.compile(r"\A[a-z0-9]+(?:[.-][a-z0-9]+)*\Z")


def normalize_host(value, allow_any_port=False):
    # Host grammar only: urlsplit alone tolerates an empty port, port 0 and bracketed names.
    if not isinstance(value, str) or not _AUTHORITY.fullmatch(value) or value.endswith(":"):
        return None
    try:
        parsed = urlsplit("//" + value)
        host, port = parsed.hostname, parsed.port
        if not host or parsed.username is not None or parsed.path or parsed.query or parsed.fragment:
            return None
        if host.endswith(".") or port == 0 or (port is not None and port not in (80, 443) and not allow_any_port):
            return None
        if ":" in host or "[" in value:
            ipaddress.IPv6Address(host)
        elif not _DNS.fullmatch(host.lower()) or len(host) > 253 or any(len(label) > 63 for label in host.split(".")):
            return None
        return host.lower()
    except ValueError:
        return None


def domain_root(host):
    return HOST_MAP.get(normalize_host(host), (None, None))[1]


def service_name(host):
    normalized = normalize_host(host)
    if normalized in LOCAL_HOST_MAP:
        return LOCAL_HOST_MAP[normalized]
    return HOST_MAP.get(normalized, (None, None))[0]


def _local_url(service, path=""):
    prefix = CONFIG["services"][service]
    return f"http://{prefix + '.' if prefix else ''}localhost{':' + str(LOCAL_PORT) if LOCAL_PORT and LOCAL_PORT != 80 else ''}{path}"


def site_url(service, path="", host=None):
    if host in LOCAL_HOSTS or (host in DEVELOPMENT_HOSTS and LOCAL_PORT) or (host is None and LOCAL_PORT):
        return _local_url(service, path)
    root = SITE_DOMAIN if host in DEVELOPMENT_HOSTS else (domain_root(host) if host else SITE_DOMAIN)
    if not root:
        raise ValueError("cannot construct URLs from an unapproved host")
    prefix = CONFIG["services"][service]
    return "https://" + (prefix + "." if prefix else "") + root + path


def localize_url(value, host):
    """A stored absolute link to one of our hosts, moved to the same service on the request's root."""
    if not isinstance(value, str) or not value.lower().startswith(("https://", "http://")):
        return value
    try:
        parsed = urlsplit(value)
        port = parsed.port
    except ValueError:
        return value
    target = HOST_MAP.get((parsed.hostname or "").lower())
    service = target[0] if target else LOCAL_HOST_MAP.get((parsed.hostname or "").lower())
    local = host in DEVELOPMENT_HOSTS
    root = domain_root(host) if host else None
    if not service or port or parsed.username or parsed.password:
        return value
    if local:
        return site_url(service, urlunsplit(("", "", parsed.path or "/", parsed.query, parsed.fragment)), host)
    if not target or target[1] == root:
        return value
    return site_url(service, urlunsplit(("", "", parsed.path or "/", parsed.query, parsed.fragment)), host)


def request_host(handler):
    external = getattr(handler, "_external_host", None)
    if external in PRODUCTION_HOSTS:
        return external
    headers = getattr(handler, "headers", {})
    raw = headers.get("Host", "")
    host = normalize_host(raw, allow_any_port=True)
    if host in PRODUCTION_HOSTS:
        return host
    # Backends bind loopback; ingress replaces, rather than trusts, forwarded identity.
    peer = getattr(handler, "client_address", ("",))[0]
    try:
        loopback = ipaddress.ip_address(peer).is_loopback
    except ValueError:
        loopback = False
    if loopback and host in DEVELOPMENT_HOSTS:
        forwarded = headers.get("X-Forwarded-Host", "")
        if forwarded in PRODUCTION_HOSTS:
            return forwarded
    return host if host in DEVELOPMENT_HOSTS else None


def request_root(handler):
    host = request_host(handler)
    if host in DEVELOPMENT_HOSTS or handler is None:
        return SITE_DOMAIN
    root = domain_root(host)
    if not root:
        raise ValueError("request has no approved domain")
    return root


def cookie_domain(handler):
    return "" if request_host(handler) in DEVELOPMENT_HOSTS else "; Domain=." + request_root(handler)


# The apex and www hosts are one application (one backend serves both).
_SAME_APPLICATION = {"main": "www"}


def same_application(origin_host, host):
    """True when both hosts are on one root and served by the same application, not merely the same root."""
    local_origin, local_service = LOCAL_HOST_MAP.get(origin_host), LOCAL_HOST_MAP.get(host)
    if local_origin and local_service:
        return _SAME_APPLICATION.get(local_origin, local_origin) == _SAME_APPLICATION.get(local_service, local_service)
    origin_service, origin_root = HOST_MAP.get(origin_host, (None, None))
    service, root = HOST_MAP.get(host, (None, None))
    return bool(origin_service and service) and origin_root == root and \
        _SAME_APPLICATION.get(origin_service, origin_service) == _SAME_APPLICATION.get(service, service)


def allowed_origin(origin, host=None, *, referer=False, same_service=False):
    """Same-root Origin by default. same_service=True narrows a production Origin to the request's own
    application, so a sibling subdomain of the shared SSO root cannot drive this endpoint."""
    if not isinstance(origin, str) or not origin:
        return False
    try:
        parsed = urlsplit(origin)
        if parsed.username is not None or parsed.password is not None or parsed.fragment:
            return False
        if not referer and (parsed.path or parsed.query):
            return False
        origin_host = normalize_host(parsed.netloc, allow_any_port=True)
        # Explicit ports, spelling, and scheme matter; do not normalize attacker input.
        if parsed.scheme == "https" and parsed.netloc == origin_host and origin_host in PRODUCTION_HOSTS:
            if same_service:
                return same_application(origin_host, host)
            return not host or domain_root(origin_host) == domain_root(host)
        environment = os.environ.get("IRIDESCENTLY_ENVIRONMENT", "production").lower()
        ports = set(CONFIG["localPorts"]) | ({LOCAL_PORT} if LOCAL_PORT else set())
        local_origins = {f"http://{name}:{port}" for name in DEVELOPMENT_HOSTS | {"127.0.0.1"} for port in ports}
        if environment not in ("development", "test") or origin.split("/", 3)[:3] != ["http:", "", parsed.netloc] or \
                ("http://" + parsed.netloc) not in local_origins or (host and host not in DEVELOPMENT_HOSTS):
            return False
        return not same_service or not host or same_application(origin_host, host)
    except ValueError:
        return False


def request_origin_allowed(handler, *, missing=True, same_service=False, any_root=False):
    """any_root=True accepts an Origin from any root in the domain map: the shared-SSO applications call
    each other with credentials across roots, so only a foreign Origin is refused there."""
    headers = handler.headers
    origins = headers.get_all("Origin", []) if hasattr(headers, "get_all") else [headers["Origin"]] if headers.get("Origin") else []
    if len(origins) > 1:
        return False
    value = origins[0] if origins else (headers.get_all("Referer", [""])[0] if hasattr(headers, "get_all") else headers.get("Referer", ""))
    if value and request_host(handler) in DEVELOPMENT_HOSTS and os.environ.get("IRIDESCENTLY_ENVIRONMENT") == "test":
        # Integration servers use an OS-assigned loopback port; only their exact origin is accepted.
        parsed = urlsplit(value)
        if parsed.scheme == "http" and parsed.netloc == headers.get("Host", "") and not parsed.username and not parsed.password:
            return not origins or (not parsed.path and not parsed.query and not parsed.fragment)
    host = None if any_root else request_host(handler)
    return allowed_origin(value, host, referer=not origins, same_service=same_service) if value else missing


def cors_headers(handler, *, credentials=True):
    origin = handler.headers.get("Origin", "")
    if not origin or not request_origin_allowed(handler, missing=False):
        return []
    result = [("Access-Control-Allow-Origin", origin), ("Vary", "Origin")]
    if credentials:
        result.append(("Access-Control-Allow-Credentials", "true"))
    return result


class OAuthUnavailable(ValueError):
    """The request root has no callback registered with the external provider."""


def _oauth_callback_roots():
    # Provider registrations change outside this repository; deployments list what is registered.
    override = os.environ.get("IRIDESCENTLY_OAUTH_CALLBACK_ROOTS", "").strip()
    configured = json.loads(override) if override else {key: value["callbackRoots"] for key, value in CONFIG["oauth"].items()}
    if not isinstance(configured, dict) or set(configured) - set(CONFIG["oauth"]):
        raise ValueError("IRIDESCENTLY_OAUTH_CALLBACK_ROOTS names an unknown OAuth service")
    result = {}
    for service in CONFIG["oauth"]:
        roots = configured.get(service, [])
        if not isinstance(roots, list) or len(roots) != len(set(roots)) or any(root not in ALLOWED_ROOTS for root in roots):
            raise ValueError("OAuth callback roots must be unique allowed roots")
        result[service] = tuple(roots)
    return result


OAUTH_CALLBACK_ROOTS = _oauth_callback_roots()


def oauth_callback(service, host=None):
    """Callback on the request's own root; never redirects a login to another registrable domain."""
    if service not in OAUTH_CALLBACK_ROOTS:
        raise ValueError("service has no registered callback contract")
    roots = OAUTH_CALLBACK_ROOTS[service]
    if host and host not in DEVELOPMENT_HOSTS:
        root = domain_root(host)
    else:
        root = SITE_DOMAIN if SITE_DOMAIN in roots else (roots[0] if roots else None)
    if root not in roots:
        raise OAuthUnavailable(f"{service} OAuth callback is not registered for this domain")
    prefix = CONFIG["services"][service]
    return "https://" + (prefix + "." if prefix else "") + root + CONFIG["oauth"][service]["path"]


def valid_callback(value, service):
    return value in {oauth_callback(service, root) for root in OAUTH_CALLBACK_ROOTS.get(service, ())}


def csp_policy(root=None):
    """Report-only policy naming only the hosts of the page's own root."""
    root = root or SITE_DOMAIN
    if root not in ALLOWED_ROOTS:
        raise ValueError("CSP root must be an allowed root")
    hosts = sorted(host for host, (_, host_root) in HOST_MAP.items() if host_root == root)
    origins = " ".join("https://" + host for host in hosts)
    sockets = " ".join("wss://" + host for host in hosts)
    return "; ".join((
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://static.cloudflareinsights.com https://challenges.cloudflare.com " + origins + " https://*.paypal.com https://*.paypalobjects.com" + " https://mxana.tacool.com https://*.mxana.tacool.com",
        "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net " + origins,
        "img-src 'self' data: blob: " + origins + " https://*.paypal.com https://*.paypalobjects.com" + " https://mxana.tacool.com https://*.mxana.tacool.com",
        "font-src 'self' data: https://cdn.jsdelivr.net " + origins,
        "connect-src 'self' " + origins + " " + sockets + " https://static.cloudflareinsights.com https://*.paypal.com" + " https://mxana.tacool.com https://*.mxana.tacool.com",
        "media-src 'self' data: blob: " + origins,
        "frame-src 'self' " + origins + " https://challenges.cloudflare.com https://*.paypal.com",
        "worker-src 'self' blob:",
    ))
