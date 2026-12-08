"""Resolve the desktop database and mobile sync working paths."""
import os
from pathlib import Path


def mobile_run_directory(run):
    return Path(os.environ.get("UNIFIEDINBOX_MOBILE_RUNS") or ".g35/runs") / run


def app_database(environ=None):
    env = os.environ if environ is None else environ
    value = env.get("UNIFIEDINBOX_DATABASE")
    if not value:
        root = env.get("UNIFIEDINBOX_APP_DATA")
        if not root:
            root = str(Path(env["LOCALAPPDATA"]) / "dev.unifiedinbox.desktop")
        value = str(Path(root) / "inbox.sqlite3")
    if value.startswith("\\\\?\\UNC\\"):
        value = "\\\\" + value[8:]
    elif value.startswith("\\\\?\\"):
        value = value[4:]
    path = Path(value)
    if not path.is_absolute():
        raise ValueError("APP_DATABASE_ABSOLUTE_PATH_REQUIRED")
    if not path.is_file():
        raise FileNotFoundError("APP_DATABASE_MISSING")
    # The host resolved SQLite's actual handle. Re-resolving through Python's
    # filesystem APIs can apply Windows package redirection a second time.
    return path
