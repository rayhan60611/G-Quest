"""Browser boundary tests. Never call Render."""
import http.client
import json
import secrets
from threading import Thread
import unittest
from unittest.mock import patch

from . import presentation as web


class Presentation(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = web.HTTPServer(("127.0.0.1", 0), web.Handler)
        cls.server.token = secrets.token_urlsafe(32)
        cls.server.rules = web.view(None)
        Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.server.server_close)
        cls.addClassCleanup(cls.server.shutdown)

    def send(self, path, method="POST", body=b"", **headers):
        conn = http.client.HTTPConnection(*self.server.server_address, timeout=20)
        try:
            conn.request(method, path, body, {
                "Host": web.HOST, "Origin": "http://" + web.HOST,
                "X-GreenQuest": "present", **headers,
            })
            response = conn.getresponse()
            data = response.read()
            self.assertNotIn(self.server.token.encode(), data)
            self.assertIsNone(response.getheader("Access-Control-Allow-Origin"))
            return response.status, data
        finally:
            conn.close()

    @patch.object(web.presenter, "request")
    def test_boundary(self, request):
        self.assertEqual(self.send("/", "GET")[0], 200)
        for kwargs in [{"Origin": "null"}, {"Origin": "https://example.org"},
                       {"Host": "example.org"}, {"X-GreenQuest": ""},
                       {"body": b"{}"}, {"Sec-Fetch-Site": "cross-site"}]:
            self.assertEqual(self.send("/cloud", **kwargs)[0], 403)
        self.assertEqual(self.send("/cloud?q=x")[0], 404)
        request.assert_not_called()

    @patch.object(web.presenter, "request")
    def test_transport(self, request):
        for result in (None, [{}], [{"challenge_id": "unexpected"}]*3):
            request.return_value = result
            status, data = self.send("/cloud")
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(data), self.server.rules)
        rows = json.loads(web.presenter.local())
        request.return_value = rows
        data = json.loads(self.send("/cloud")[1])
        request.assert_called_with("cloud", self.server.token)
        self.assertEqual(len(data["predictions"]), 3)
        self.assertEqual(data["rules"], data["hybrid"])
        self.assertEqual(len(data["excluded"]), 6)
