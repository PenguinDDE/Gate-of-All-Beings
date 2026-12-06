"""Serve the built Management module and real Huiguan fixture API on loopback."""
import http.server
import logging
import mimetypes
import os
from pathlib import Path
import secrets
import sys
import tempfile
import threading
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parents[3]
MODULE = Path(sys.argv[1]).resolve() / "management"
if not (MODULE / "index.html").is_file():
    raise SystemExit("Build the Management candidate first")

for key in list(os.environ):
    if key.startswith(("IRIDESCENTLY_", "HX_", "TURNSTILE_", "USSO_", "LAB_")):
        os.environ.pop(key)
os.environ["HX_SSO_SECRET"] = secrets.token_hex(32)
sys.path[:0] = [str(ROOT), str(ROOT / "services/platform")]

HOME = """<!doctype html><meta charset="utf-8"><title>门庭 · 浏览器实测</title>
<main id="home">
<h1>门庭</h1><output id="identity"></output>
<button id="a">账号 A</button><button id="b">账号 B</button>
<a id="management" href="/app/shell/m/management">灵境会馆</a>
</main>
<script type="module">
async function identity() {
  const response = await fetch('/api/sso-user');
  document.querySelector('#identity').textContent = (await response.json()).name || '';
}
addEventListener('pageshow', identity);
for (const name of ['a', 'b']) document.querySelector('#' + name).onclick = async () => {
  await fetch('/api/logout');
  const response = await fetch('/api/auth', {method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({username:'issue95_' + name, password:'test-fixture-password'})});
  if (!response.ok) throw new Error(await response.text());
  await identity();
};
</script>"""


def serve():
    from testing_storage import configure
    with tempfile.TemporaryDirectory(prefix="issue95-browser-") as storage:
        configure(storage)
        from apps.huiguan import server_huiguan as hall

        with hall.db() as db:
            for name in ("a", "b"):
                db.execute("INSERT INTO local_users (username, nickname, pass_hash, status) VALUES (?, ?, ?, 'active')",
                           ("issue95_" + name, "Fixture " + name.upper(), hall.hash_password("test-fixture-password")))
        db.close()

        class Handler(hall.Handler):
            def do_GET(self):
                path = unquote(urlsplit(self.path).path)
                if path.startswith("/api/progress/"):
                    return hall.account_progress.handle(self, "GET", self.path)
                if path.startswith("/api/"):
                    return super().do_GET()
                if path == "/":
                    return self.send_fixture(HOME.encode(), "text/html; charset=utf-8")
                if path.startswith("/app/shell/"):
                    return self.file(ROOT / "apps/shell", "index.html", cache="no-cache" if "bfcache=1" in self.path else None)
                if path == "/app/portal.json":
                    return self.file(ROOT / "apps/shell", "portal.json")
                if path in ("/assets/site-language.js", "/assets/iridescently-mark.png"):
                    return self.file(ROOT / "apps/www", path[1:])
                if path.startswith("/shared/"):
                    return self.file(ROOT / "packages", path[8:])
                if path.startswith("/app/modules/management/"):
                    return self.file(MODULE, path.removeprefix("/app/modules/management/"))
                if path.startswith("/design-system/") or path in ("/avatar-cropper.js", "/avatar-cropper.css"):
                    return self.file(ROOT / "apps/huiguan", path[1:])
                self.send_error(404)

            def do_POST(self):
                if self.path.startswith("/api/progress/"):
                    return hall.account_progress.handle(self, "POST", self.path)
                return super().do_POST()

            def file(self, directory, relative, cache=None):
                file = (directory / relative).resolve()
                if not file.is_relative_to(directory) or not file.is_file():
                    self.send_error(404)
                    return
                self.send_fixture(file.read_bytes(), mimetypes.guess_type(file)[0] or "application/octet-stream", cache)

            def send_fixture(self, data, type_, cache=None):
                self.send_response(200)
                self.send_header("Content-Type", type_)
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", cache or "no-cache, no-store, must-revalidate")
                http.server.BaseHTTPRequestHandler.end_headers(self)
                self.wfile.write(data)

            def log_message(self, *_):
                pass

        with http.server.ThreadingHTTPServer(("127.0.0.1", 8089), Handler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            print("READY", flush=True)
            try:
                sys.stdin.readline()
            finally:
                server.shutdown()
                thread.join()
                logging.shutdown()


if __name__ == "__main__":
    serve()
