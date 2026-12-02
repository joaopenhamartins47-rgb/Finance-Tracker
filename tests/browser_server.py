"""Run the actual FastAPI app against a database created for this test run."""

import os
import secrets
import shutil
import socket
import subprocess
import tempfile
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

import uvicorn
from sqlalchemy import event


def postgres_bin():
    executable = shutil.which("initdb")
    directory = Path(executable).parent if executable else None
    if directory is None and os.name == "nt":
        installation = Path(os.environ["ProgramFiles"]) / "PostgreSQL"
        versions = sorted(installation.glob("*/bin/initdb.exe"),
                          key=lambda item: int(item.parents[1].name.split(".")[0]),
                          reverse=True)
        if versions:
            directory = versions[0].parent
    return directory


@contextmanager
def temporary_database(directory):
    binaries = postgres_bin()
    if binaries is None:
        print("Test database: temporary SQLite with foreign keys.", flush=True)
        yield f"sqlite:///{(directory / 'finance.db').as_posix()}"
    else:
        print("Test database: temporary PostgreSQL.", flush=True)
        with socket.socket() as reserved:
            reserved.bind(("127.0.0.1", 0))
            port = reserved.getsockname()[1]
        password = secrets.token_urlsafe(24)
        password_file = directory / "init-password"
        password_file.write_text(password, encoding="ascii")
        cluster = directory / "pgdata"
        init = [binaries / "initdb", "-D", cluster, "-U", "finance_test",
                "--encoding=UTF8", "--locale=C", "--auth=scram-sha-256",
                f"--pwfile={password_file}"]
        subprocess.run(init, check=True, stdout=subprocess.DEVNULL)
        password_file.unlink()
        ctl = [binaries / "pg_ctl", "-D", cluster, "-w", "-t", "30"]
        options = f"-h 127.0.0.1 -p {port}"
        if os.name != "nt":
            options += " -c unix_socket_directories=''"
        subprocess.run([*ctl, "-l", directory / "postgres.log", "-o", options, "start"],
                       check=True, stdout=subprocess.DEVNULL)
        try:
            yield f"postgresql+psycopg2://finance_test:{password}@127.0.0.1:{port}/postgres"
        finally:
            subprocess.run([*ctl, "-m", "fast", "stop"], check=True, stdout=subprocess.DEVNULL)


def enable_sqlite_constraints(connection, _):
    connection.execute("PRAGMA foreign_keys=ON")


@contextmanager
def finance_server():
    with tempfile.TemporaryDirectory(prefix="finance-test-db-") as temporary:
        with temporary_database(Path(temporary)) as url:
            config = {"DATABASE_URL": url, "SECRET_KEY": secrets.token_urlsafe(32),
                      "ALGORITHM": "HS256", "ACCESS_TOKEN_EXPIRE": "30"}
            with patch.dict(os.environ, config):
                from database import Base, engine
                from main import app

                if engine.url.render_as_string(hide_password=False) != url:
                    raise RuntimeError("The application did not select the temporary database.")
                if engine.dialect.name == "sqlite":
                    event.listen(engine, "connect", enable_sqlite_constraints)
                Base.metadata.create_all(engine)
                with socket.socket() as listener:
                    listener.bind(("127.0.0.1", 0))
                    port = listener.getsockname()[1]
                    server = uvicorn.Server(uvicorn.Config(app, log_level="error"))
                    thread = threading.Thread(target=server.run,
                                              kwargs={"sockets": [listener]}, daemon=True)
                    thread.start()
                    try:
                        deadline = time.monotonic() + 15
                        while thread.is_alive() and not server.started and time.monotonic() < deadline:
                            time.sleep(0.05)
                        if not server.started:
                            raise RuntimeError("FastAPI did not start.")
                        yield f"http://127.0.0.1:{port}"
                    finally:
                        server.should_exit = True
                        thread.join(15)
                        engine.dispose()
