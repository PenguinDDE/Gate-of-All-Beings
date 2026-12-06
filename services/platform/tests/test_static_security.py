"""Run with python services/platform/tests/test_static_security.py; uses only temporary files."""
import http.client
import http.server
from pathlib import Path
import sys
import tempfile
import threading

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from base_static import BaseStaticHandler, static_allowed


def main():
    for path in ("/users.db", "/USERS.DB", "/users.db-wal", "/%2eenv.local", "/%2egit/config", "/characters%2ejson", "/GAME_SAVES.JSON", "/node_modules/package/index.js", "/private.PEM"):
        assert not static_allowed(path), path
    # Windows 忽略结尾的点/空格，也接受 NTFS 数据流，等价写法必须同样被拒。
    for path in ("/secret.py.", "/secret.py ", "/secret.py::$DATA", "/secret.py%20", "/secret.py%3a%3a%24DATA"):
        assert not static_allowed(path), path
    for path in ("/assets/homepage/homepage.js", "/assets/gallery/image.png", "/shared/shared-session/session.js"):
        assert static_allowed(path), path
    with tempfile.TemporaryDirectory() as directory:
        Path(directory, "users.db").write_bytes(b"private test fixture")
        Path(directory, "secret.py").write_bytes(b"TOPSECRET=1")
        class Handler(BaseStaticHandler):
            _static_dir = directory
            def log_message(self, *args):
                pass
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            for method in ("GET", "HEAD"):
                for path in ("/users.db", "/USERS.DB", "/users%2edb", "/secret.py.", "/secret.py::$DATA"):
                    connection = http.client.HTTPConnection("127.0.0.1", server.server_port)
                    connection.request(method, path)
                    response = connection.getresponse()
                    assert response.status == 404, (method, path, response.status)
                    response.read()
                    connection.close()
        finally:
            server.shutdown()
            server.server_close()
            thread.join()
    # One-time credentials travel in query strings; the base handler must never print them.
    printed = []
    original = http.server.BaseHTTPRequestHandler.log_message
    http.server.BaseHTTPRequestHandler.log_message = lambda _self, fmt, *args: printed.append(fmt % args)
    try:
        BaseStaticHandler.log_message(object.__new__(BaseStaticHandler), "%s",
                                      '"GET /__auth/callback?token=abc123&state=st456 HTTP/1.1" 200 -')
    finally:
        http.server.BaseHTTPRequestHandler.log_message = original
    assert printed and "abc123" not in printed[0] and "st456" not in printed[0], printed
    assert "token=[redacted]" in printed[0], printed
    print("PASS: static sensitive files blocked for decoded/case variants, GET and HEAD; credentials redacted from the log")


if __name__ == "__main__":
    main()
