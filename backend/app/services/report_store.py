"""Lightweight SQLite persistence for reported/flagged listings."""

import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path

from app.core.config import BACKEND_DIR

DB_PATH = BACKEND_DIR / "data" / "reports.db"


def _connect(db_path: Path = DB_PATH) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS listing_reports (
            report_id TEXT PRIMARY KEY,
            listing_id TEXT NOT NULL,
            reporter_id TEXT NOT NULL,
            reason TEXT NOT NULL,
            details TEXT,
            status TEXT NOT NULL DEFAULT 'open',
            created_at TEXT NOT NULL,
            resolved_by TEXT,
            resolved_at TEXT
        )
        """
    )
    return conn


def create_report(
    listing_id: str,
    reporter_id: str,
    reason: str,
    details: str | None = None,
    db_path: Path = DB_PATH,
) -> dict:
    report_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    with _connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO listing_reports (report_id, listing_id, reporter_id, reason, details, status, created_at)
            VALUES (?, ?, ?, ?, ?, 'open', ?)
            """,
            (report_id, listing_id, reporter_id, reason, details, now),
        )
        row = conn.execute("SELECT * FROM listing_reports WHERE report_id = ?", (report_id,)).fetchone()
    return dict(row)


def list_reports(status: str | None = None, db_path: Path = DB_PATH) -> list[dict]:
    with _connect(db_path) as conn:
        if status:
            rows = conn.execute(
                "SELECT * FROM listing_reports WHERE status = ? ORDER BY created_at DESC",
                (status,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM listing_reports ORDER BY created_at DESC").fetchall()
    return [dict(r) for r in rows]


def resolve_report(
    report_id: str,
    status: str,
    resolved_by: str,
    db_path: Path = DB_PATH,
) -> dict | None:
    now = datetime.now(timezone.utc).isoformat()
    with _connect(db_path) as conn:
        conn.execute(
            """
            UPDATE listing_reports
            SET status = ?, resolved_by = ?, resolved_at = ?
            WHERE report_id = ?
            """,
            (status, resolved_by, now, report_id),
        )
        row = conn.execute("SELECT * FROM listing_reports WHERE report_id = ?", (report_id,)).fetchone()
    return dict(row) if row else None
