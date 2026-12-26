"""Private integration tests. Only a disposable local Unix-socket cluster."""
import os
import secrets
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import psycopg
from fastapi.testclient import TestClient

from . import provision_academic as provision, render_demo as demo
from .demo import EXAMPLES, example
from .research_bundle import PATH, decode
from .verify_academic import AcademicTest  # Also run the original file-backed checks.


class RenderTest(unittest.TestCase):
    def test_connections(self):
        base = f"postgresql://demo:{secrets.token_hex(16)}@dpg-example"
        external = base + ".frankfurt-postgres.render.com/demo"
        with patch.object(psycopg, "connect") as call:
            demo.connect(external, external=True)
            self.assertEqual(call.call_args.kwargs["sslmode"], "verify-full")
            self.assertEqual(call.call_args.kwargs["sslrootcert"], "system")
            with self.assertRaises(ValueError):
                demo.connect(base + "/demo")
            demo.connect(base.replace("demo:", "exp01_reader:") + "/demo")
            self.assertEqual(call.call_args.kwargs["sslmode"], "require")
            for url in (base + "/demo", external + "?sslmode=disable"):
                with self.assertRaises(ValueError):
                    demo.connect(url, external=True)
            self.assertEqual(call.call_count, 2)

    def test_postgres(self):
        binaries = Path(subprocess.check_output(["pg_config", "--bindir"], text=True).strip())
        with tempfile.TemporaryDirectory(dir=PATH.parent) as tmp:
            cluster = Path(tmp) / "db"
            subprocess.run([binaries / "initdb", "-D", cluster, "--auth-local=peer",
                            "--auth-host=reject", "--no-locale", "-E", "UTF8"],
                           stdout=subprocess.DEVNULL, check=True)
            hba = cluster / "pg_hba.conf"
            hba.write_text("local all exp01_reader scram-sha-256\n" + hba.read_text())
            ctl = [binaries / "pg_ctl", "-D", cluster, "-w"]
            subprocess.run([*ctl, "-l", str(Path(tmp) / "log"), "-o",
                            f"-h '' -k {tmp} -c shared_buffers=16MB", "start"], check=True)
            try:
                self.exercise(tmp)
            finally:
                subprocess.run([*ctl, "-m", "fast", "stop"], check=True)

    def exercise(self, tmp):
        def local(*args, **kwargs):
            return psycopg.connect(host=tmp, dbname="postgres")

        password = secrets.token_urlsafe(32)

        def reader(*args):
            return psycopg.connect(host=tmp, dbname="postgres", user=demo.READER, password=password)

        token = secrets.token_urlsafe(32)
        env = dict(EXP01_READER_PASSWORD=password, EXP01_DEMO_TOKEN=token, EXP01_DATABASE_URL="local", EXP01_PROVISION_URL="local")
        with patch.dict(os.environ, env), patch.object(provision, "connect", local), \
                patch.object(demo, "connect", side_effect=reader) as connections:
            with self.assertRaises(RuntimeError):
                demo.create_app()
            with patch("builtins.print"):
                provision.main()
            with self.assertRaises(SystemExit):
                provision.main()
            with local() as owner, self.assertRaises(ValueError):
                demo.check_reader(owner)
            with reader() as conn:
                # Ordinary writable transaction, independent of the app's READ ONLY.
                self.assertEqual(conn.execute("SHOW transaction_read_only").fetchone(), ("off",))
                for statement in (
                    "INSERT INTO public.exp01_bundle DEFAULT VALUES",
                    "UPDATE public.exp01_bundle SET payload = payload",
                    "DELETE FROM public.exp01_bundle",
                    "TRUNCATE public.exp01_bundle",
                    "DROP TABLE public.exp01_bundle",
                    "ALTER TABLE public.exp01_bundle RENAME TO replaced",
                    "CREATE TABLE public.replacement (payload bytea)",
                    "CREATE TEMP TABLE exp01_bundle (payload bytea)",
                    "SELECT singleton FROM public.exp01_bundle",
                ):
                    with self.subTest(statement=statement), self.assertRaises(
                            psycopg.errors.InsufficientPrivilege), conn.transaction():
                        conn.execute(statement)
                demo.fetch(conn)
            model = decode(PATH.read_bytes(), demo.DIGEST)
            connections.reset_mock()
            with patch.object(demo, "decode", wraps=demo.decode) as loader:
                with TestClient(demo.create_app()) as client:
                    url = "/api/recommendations"
                    self.assertEqual(client.get("/health").status_code, 401)
                    self.assertEqual(client.post(url, json={}).status_code, 401)
                    client.headers["Authorization"] = "Bearer " + token
                    self.assertEqual(client.get("/health").json()["status"], "ready")
                    for key in EXAMPLES:
                        item = example(key)
                        result = client.post(url, json=item.model_dump())
                        self.assertEqual(result.status_code, 200)
                        self.assertEqual(result.json()["probabilities"], model.probabilities(item))
                    body = item.model_dump()
                    body["available_minutes_day"]["value"] = 31
                    self.assertEqual(client.post(url, json=body).status_code, 422)
                connections.assert_called_once()
                loader.assert_called_once()
            with local() as conn:
                conn.execute("GRANT UPDATE ON public.exp01_bundle TO exp01_reader")
            with self.assertRaises(RuntimeError):
                demo.create_app()
            with local() as conn:
                conn.execute("REVOKE UPDATE ON public.exp01_bundle FROM exp01_reader")
                conn.execute("UPDATE public.exp01_bundle SET payload = "
                             "set_byte(payload, 0, get_byte(payload, 0) # 1)")
            with patch.object(demo, "decode") as loader:
                with self.assertRaises(RuntimeError):
                    demo.create_app()
                loader.assert_not_called()
            for data in (b"", bytes(demo.SIZE + 1)):
                with self.assertRaises(ValueError):
                    demo.verified(data)


if __name__ == "__main__":
    unittest.main()
