"""Tests for the tamper-evident persistent audit log (hash chain, retention)."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from ipsakti.integration import enhanced_features as ef


@pytest.fixture()
def audit_env(tmp_path: Path, monkeypatch):
    """Point the audit log at a temp file with a fresh, clean state."""
    path = tmp_path / "audit" / "log.jsonl"
    monkeypatch.setenv("IPSAKTI_AUDIT_FILE", str(path))
    for var in ("IPSAKTI_AUDIT_PERSIST", "IPSAKTI_AUDIT_MAX_RECORDS",
                "IPSAKTI_AUDIT_RETENTION_DAYS"):
        monkeypatch.delenv(var, raising=False)
    ef.reset_audit_state_for_tests()
    yield path
    ef.reset_audit_state_for_tests()


def test_audit_event_persists_and_chain_verifies(audit_env: Path):
    for i in range(3):
        ef.log_audit_event({"event_type": "chain_test", "n": i})

    lines = audit_env.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 3
    records = [json.loads(ln) for ln in lines]
    # Chain links: each record's prev_hash is the previous record's hash.
    assert records[0]["prev_hash"] == "0" * 64
    assert records[1]["prev_hash"] == records[0]["record_hash"]
    assert records[2]["prev_hash"] == records[1]["record_hash"]

    verdict = ef.verify_audit_integrity()
    assert verdict["ok"] is True
    assert verdict["checked"] == 3
    assert verdict["file"] == str(audit_env)

    # get_audit_trail: newest first.
    trail = ef.get_audit_trail(3)
    assert trail[0]["n"] == 2 and trail[-1]["n"] == 0


def test_tampering_detected(audit_env: Path):
    for i in range(3):
        ef.log_audit_event({"event_type": "tamper_test", "n": i})

    lines = audit_env.read_text(encoding="utf-8").splitlines()
    record = json.loads(lines[1])
    record["n"] = 999  # alter a historical record
    lines[1] = json.dumps(record, ensure_ascii=False)
    audit_env.write_text("\n".join(lines) + "\n", encoding="utf-8")

    verdict = ef.verify_audit_integrity()
    assert verdict["ok"] is False
    assert verdict["checked"] == 1  # failed at the altered (second) record


def test_retention_cap_prunes_oldest_and_chain_still_verifies(
    audit_env: Path, monkeypatch,
):
    monkeypatch.setenv("IPSAKTI_AUDIT_MAX_RECORDS", "3")
    for i in range(5):
        ef.log_audit_event({"event_type": "retention_test", "n": i})

    lines = audit_env.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 3  # oldest two pruned, newest three kept
    records = [json.loads(ln) for ln in lines]
    assert [r["n"] for r in records] == [2, 3, 4]

    # Pruning the oldest records is chain evolution, not tampering: the first
    # kept record anchors the chain and every link after it must hold.
    verdict = ef.verify_audit_integrity()
    assert verdict["ok"] is True
    assert verdict["checked"] == 3


def test_chain_continues_across_restart(audit_env: Path):
    ef.log_audit_event({"event_type": "restart_test", "n": 0})
    ef.log_audit_event({"event_type": "restart_test", "n": 1})

    # Simulate a process restart: state is reloaded from the file on next use.
    ef.reset_audit_state_for_tests()
    ef.log_audit_event({"event_type": "restart_test", "n": 2})

    lines = audit_env.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 3
    records = [json.loads(ln) for ln in lines]
    assert records[2]["prev_hash"] == records[1]["record_hash"]
    assert ef.verify_audit_integrity()["ok"] is True

    # The reloaded trail includes the pre-restart records.
    trail = ef.get_audit_trail(10)
    assert [r["n"] for r in reversed(trail)] == [0, 1, 2]


def test_disabled_persistence_writes_nothing(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("IPSAKTI_AUDIT_PERSIST", "0")
    ef.reset_audit_state_for_tests()
    try:
        ef.log_audit_event({"event_type": "mem_only_test"})
        # No file anywhere under tmp_path.
        assert not list(tmp_path.rglob("*.jsonl"))
        assert len(ef.get_audit_trail(10)) == 1  # still recorded in memory
    finally:
        ef.reset_audit_state_for_tests()
