"""One private EXP01 database read per Uvicorn worker startup."""
import os
import re
from hashlib import sha256

import psycopg
from psycopg.conninfo import conninfo_to_dict

from .academic_api import DIGEST, authenticated_demo
from .research_bundle import VERSION, decode

READER = "exp01_reader"
SIZE = 2_102_639


def connect(url, *, external=False):
    params = conninfo_to_dict(url)
    if not url.startswith(("postgresql://", "postgres://")) or set(params) - {
        "host", "port", "dbname", "user", "password"
    } or not all(params.get(k) for k in ("dbname", "user", "password")):
        raise ValueError("Expected an unmodified Render connection URL")
    if not external and params["user"] != READER:
        raise ValueError("Dedicated reader required")
    suffix = r"\.[a-z0-9-]+-postgres\.render\.com" if external else ""
    if not re.fullmatch(r"dpg-[a-z0-9-]+" + suffix, params.get("host", "")):
        raise ValueError("Unexpected database host")
    tls = dict(sslmode="verify-full", sslrootcert="system") if external else dict(sslmode="require")
    return psycopg.connect(**params, **tls, connect_timeout=10, gssencmode="disable",
                           options="-c statement_timeout=15000 -c lock_timeout=5000")


def verified(data):
    if len(data) != SIZE or sha256(data).hexdigest() != DIGEST:
        raise ValueError("Invalid EXP01 artifact")
    return data


def fetch(conn):
    row = conn.execute(
        "SELECT substring(payload FROM 1 FOR %s) FROM public.exp01_bundle "
        "WHERE version = %s AND octet_length(payload) = %s LIMIT 1",
        (SIZE, VERSION, SIZE), binary=True
    ).fetchone()
    if row is None:
        raise ValueError("Missing or invalid EXP01 artifact")
    return verified(row[0])


def check_reader(conn):
    safe, = conn.execute("""
        SELECT current_user = %s AND session_user = current_user
          AND rolcanlogin AND NOT (rolsuper OR rolcreaterole OR rolcreatedb
              OR rolreplication OR rolbypassrls OR rolinherit)
          AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)
          AND NOT has_database_privilege(current_database(), 'CREATE,TEMP')
          AND NOT has_schema_privilege('public', 'CREATE')
          AND NOT has_table_privilege('public.exp01_bundle', 'DELETE,TRUNCATE,TRIGGER')
          AND NOT has_any_column_privilege('public.exp01_bundle', 'INSERT,UPDATE,REFERENCES')
        FROM pg_roles r WHERE rolname = current_user
    """, (READER,)).fetchone()
    if not safe:
        raise ValueError("Unsafe academic database role")


def create_app():
    try:
        token = os.environ["EXP01_DEMO_TOKEN"]
        with connect(os.environ["EXP01_DATABASE_URL"]) as conn:
            conn.execute("SET TRANSACTION READ ONLY")
            check_reader(conn)
            data = fetch(conn)
        return authenticated_demo(token, decode(data, DIGEST))
    except Exception:
        raise RuntimeError("Academic demo startup failed. Check secrets and provisioning.") from None
