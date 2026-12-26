"""Run once on the private workstation. No file arguments or HTTP endpoint."""
import os
import re

from psycopg import sql

from .render_demo import READER, SIZE, connect, fetch, verified
from .research_bundle import PATH, VERSION


def insert(conn, data):
    verified(data)
    conn.execute("""
        CREATE TABLE public.exp01_bundle (
            singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
            version text NOT NULL,
            payload bytea NOT NULL CHECK (octet_length(payload) = 2102639)
        )
    """)
    conn.execute("REVOKE ALL ON public.exp01_bundle FROM PUBLIC")
    conn.execute("INSERT INTO public.exp01_bundle (version, payload) VALUES (%s, %s)",
                 (VERSION, data))
    fetch(conn)  # Verify the stored bytes before transaction commit.


def create_reader(conn, password):
    if not re.fullmatch(r"[A-Za-z0-9_-]{43,128}", password):
        raise ValueError("Use a fresh URL-safe random reader password")
    db = sql.Identifier(conn.info.dbname)
    # Dedicated demo database only. PUBLIC grants also apply to NOINHERIT users.
    conn.execute(sql.SQL("REVOKE CREATE, TEMP ON DATABASE {} FROM PUBLIC").format(db))
    conn.execute("REVOKE CREATE ON SCHEMA public FROM PUBLIC")
    conn.execute("CREATE ROLE exp01_reader LOGIN NOINHERIT NOCREATEDB NOCREATEROLE")
    conn.execute(sql.SQL("GRANT CONNECT ON DATABASE {} TO exp01_reader").format(db))
    conn.execute("GRANT USAGE ON SCHEMA public TO exp01_reader")
    conn.execute("GRANT SELECT (version, payload) ON public.exp01_bundle TO exp01_reader")
    # Derive SCRAM locally. Never interpolate the password into SQL.
    verifier = conn.pgconn.encrypt_password(password.encode(), READER.encode(), b"scram-sha-256")
    # COPY keeps even the verifier out of statement text and bind-parameter logs.
    conn.execute("CREATE TEMP TABLE exp01_secret (value text) ON COMMIT DROP")
    with conn.cursor().copy("COPY pg_temp.exp01_secret FROM STDIN") as stream:
        stream.write_row((verifier.decode(),))
    conn.execute("""
        DO $$ BEGIN
            EXECUTE format('ALTER ROLE exp01_reader PASSWORD %L',
                           (SELECT value FROM pg_temp.exp01_secret));
        END $$
    """)


def main():
    try:
        if PATH.resolve(strict=True) != PATH or not PATH.is_file():
            raise ValueError("Unexpected artifact path")
        with PATH.open("rb") as stream:
            data = verified(stream.read(SIZE + 1))
        with connect(os.environ["EXP01_PROVISION_URL"], external=True) as conn:
            insert(conn, data)
            create_reader(conn, os.environ["EXP01_READER_PASSWORD"])
    except Exception:
        raise SystemExit("Provisioning failed. Check URL, TLS, network, artifact and table state.") from None
    print("EXP01 digest verified and transaction committed. Disable external access now.")


if __name__ == "__main__":
    main()
