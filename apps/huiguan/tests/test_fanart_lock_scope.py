"""Fan-art upload must write the image file outside DB_LOCK, or every other write waits for it."""

import io
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "services" / "platform"))
from testing_storage import configure

_TEMP = tempfile.TemporaryDirectory(prefix="huiguan-fanart-lock-")
configure(_TEMP.name)

import server_huiguan as site  # noqa: E402

site.init_user_db()

_buffer = io.BytesIO()
Image.new("RGB", (4, 4), "red").save(_buffer, "PNG")
PNG = _buffer.getvalue()


class _Cursor:
    def fetchone(self):
        return (9,)


class _World:
    def execute(self, *_args, **_kwargs):
        return _Cursor()

    def close(self):
        pass


class Shim:
    """The parts of the request handler _api_fanart_upload touches."""

    FANART_MAX_PER_USER_CHAR = site.Handler.FANART_MAX_PER_USER_CHAR

    def __init__(self):
        self.response = []

    def _read_image_form(self, **_kwargs):
        return {"character_id": "9", "caption": "", "_image_file": (PNG, "image/png")}

    def _require_ident(self):
        return {"kind": "local", "uid": "1", "nickname": "audit"}

    def _json(self, status, body, **_kwargs):
        self.response.append((status, body))


class FanartLockScopeTest(unittest.TestCase):
    def test_image_work_happens_outside_the_global_db_lock(self):
        locked_at_store = []
        original = site.store_image

        def store_image(raw, mime):
            locked_at_store.append(site.DB_LOCK.locked())
            return original(raw, mime)

        shim = Shim()
        with mock.patch.object(site, "store_image", store_image), mock.patch.object(site, "wv", _World):
            site.Handler._api_fanart_upload(shim)
        self.assertEqual(locked_at_store, [False])
        self.assertEqual(shim.response[0][0], 200, shim.response)


if __name__ == "__main__":
    unittest.main()
