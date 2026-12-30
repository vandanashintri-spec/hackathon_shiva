"""Persistent, fictional vehicle records for the CHECKSETU demo."""
import os
import sqlite3
from contextlib import closing
from pathlib import Path

SEED = Path(__file__).with_name("demo_vehicles.sql")

def connect():
    path = Path(os.environ.get("CHECKSETU_DEMO_DB", str(Path(__file__).resolve().parents[4] / ".local-data" / "demo_vehicles.sqlite3")))
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=15)
    connection.row_factory = sqlite3.Row
    try:
        connection.executescript(SEED.read_text(encoding="utf-8"))
    except Exception:
        connection.close()
        raise
    return connection

def find_vehicles(suffix: str, registration: str | None = None):
    with closing(connect()) as connection:
        if registration is None:
            rows = connection.execute(
                "SELECT v.*, d.driver_name FROM demo_vehicles v LEFT JOIN demo_vehicle_drivers d ON d.registration = v.registration WHERE substr(v.registration, -4) = ? ORDER BY v.registration",
                (suffix,),
            ).fetchall()
        else:
            rows = connection.execute(
                "SELECT v.*, d.driver_name FROM demo_vehicles v LEFT JOIN demo_vehicle_drivers d ON d.registration = v.registration WHERE substr(v.registration, -4) = ? AND replace(upper(v.registration), ' ', '') = ?",
                (suffix, registration.replace(" ", "").upper()),
            ).fetchall()
        return [dict(row) for row in rows]
