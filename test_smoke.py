"""Smoke test for the state tools: plan -> add/reject -> pick -> hint -> reveal -> close -> metrics.

Runs engine/ against a temporary copy of state/, so the real pool, history and logs stay untouched.
Generation and vetting happen in a Claude session (commands/restock.md), not here.

Usage: python3 test_smoke.py
"""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parent


def dmc(tmp, *args, ok=True):
    proc = subprocess.run([sys.executable, "engine/dmc.py", *args], cwd=tmp, capture_output=True, text=True)
    if ok and proc.returncode != 0:
        raise AssertionError(f"dmc {args} failed: {proc.stderr or proc.stdout}")
    return proc


def candidate(domain_id, level, **over):
    c = {
        "domain_id": domain_id, "level": level, "tag": "reason", "format": "fill-in",
        "skills": ["common_cause"], "est_minutes": 8,
        "challenge_md": f"Stub puzzle for domain {domain_id}.",
        "hints": ["h1", "h2", "h3"], "answer": "đáp án mẫu", "rubric": "rubric mẫu", "claims": [],
        "review": {"solver_model": "sonnet", "first_solve_match": True, "revised": False, "issues": []},
    }
    c.update(over)
    return c


def main():
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        for d in ("engine", "state"):
            shutil.copytree(REPO / d, tmp / d, ignore=shutil.ignore_patterns("__pycache__"))
        (tmp / "state" / "current.json").unlink(missing_ok=True)
        shutil.rmtree(tmp / "state" / "archive", ignore_errors=True)

        plan = json.loads(dmc(tmp, "plan", "3").stdout)
        print("plan:", [(s["domain_id"], s["level"], s["tag"], s["target_skill"]) for s in plan["slots"]])

        files = {
            "a": candidate(1, 2), "b": candidate(2, 3, format="mc"), "c": candidate(9, 2, skills=["unit_choice"]),
            "bad": candidate(4, 2, hints=["only one"]),
            "rej": dict(candidate(5, 2), reason="trivia: googleable",
                        review={"first_solve_match": False, "issues": [{"type": "trivia", "severity": 3}]}),
        }
        for name, c in files.items():
            (tmp / f"{name}.json").write_text(json.dumps(c, ensure_ascii=False), encoding="utf-8")
        for name in ("a", "b", "c"):
            print("add:", json.loads(dmc(tmp, "add", f"{name}.json").stdout))
        bad = dmc(tmp, "add", "bad.json", ok=False)
        assert bad.returncode != 0 and "hints" in bad.stderr, bad.stderr
        print("add invalid -> rejected by validation:", bad.stderr.strip()[:70])
        print("reject:", json.loads(dmc(tmp, "reject", "rej.json").stdout))
        pool = list((tmp / "pool").glob("*.json"))
        assert len(pool) == 3 and "answer" not in json.loads(pool[0].read_text()), "answers must be encoded"

        picked = json.loads(dmc(tmp, "pick").stdout)
        print("pick:", {k: picked[k] for k in ("status", "domain", "level", "level_mode", "pool_left")})
        assert picked["status"] == "picked" and picked["pool_left"] == 2
        assert json.loads(dmc(tmp, "pick").stdout)["status"] == "already"

        for _ in range(4):
            print("hint:", json.loads(dmc(tmp, "hint").stdout))
        revealed = json.loads(dmc(tmp, "reveal").stdout)
        assert revealed["answer"] == "đáp án mẫu" and revealed["hints_revealed"] == 3
        skill = json.loads((tmp / "state" / "current.json").read_text())["skills"][0]
        assert dmc(tmp, "close", json.dumps({"result": "partial", "skills_missed": ["nope"]}), ok=False).returncode
        dmc(tmp, "close", json.dumps({"result": "partial", "skills_missed": [skill], "notes": "smoke",
                                      "answer": "câu trả lời mẫu", "grading": "câu 1 đạt"}))
        archived = json.loads(next((tmp / "state" / "archive").glob("*.json")).read_text())
        assert archived["user_answer"] == "câu trả lời mẫu" and "answer_key_b64" in archived, "close must archive"
        last = json.loads((tmp / "state" / "history.jsonl").read_text().splitlines()[-1])
        print("history:", {k: last[k] for k in ("date", "result", "hints_used", "skills", "skills_missed")})
        assert last["hints_used"] == 3 and last["skills_missed"] == [skill]
        assert dmc(tmp, "hint", ok=False).returncode != 0, "submitted challenge must not reveal more hints"
        assert json.loads(dmc(tmp, "pick").stdout)["status"] == "already"
        extra = json.loads(dmc(tmp, "pick", "--extra").stdout)
        assert extra["status"] == "picked" and json.loads((tmp / "state" / "current.json").read_text())["extra"]
        print("pick --extra after submitting:", {k: extra[k] for k in ("status", "domain", "pool_left")})

        # Missing result guard in close
        no_res = dmc(tmp, "close", json.dumps({"notes": "missing result"}), ok=False)
        assert no_res.returncode != 0 and "result" in no_res.stderr, no_res.stderr

        # Close first --extra, then pick & close a second --extra on the same date
        dmc(tmp, "close", json.dumps({"result": "correct", "skills_missed": [], "notes": "extra 1",
                                      "answer": "ans extra 1", "grading": "ok"}))
        extra2 = json.loads(dmc(tmp, "pick", "--extra").stdout)
        assert extra2["status"] == "picked", extra2
        cur2 = json.loads((tmp / "state" / "current.json").read_text())
        assert cur2.get("archive_key", "").endswith("-extra-2"), cur2
        dmc(tmp, "close", json.dumps({"result": "skipped", "skills_missed": [], "notes": "extra 2 skipped"}))

        archives = sorted(p.name for p in (tmp / "state" / "archive").glob("*.json"))
        assert len(archives) == 3, f"expected 3 distinct archives, got {archives}"
        assert any(n.endswith("-extra.json") for n in archives)
        assert any(n.endswith("-extra-2.json") for n in archives)
        hist_lines = [json.loads(l) for l in (tmp / "state" / "history.jsonl").read_text().splitlines() if l.strip()]
        assert hist_lines[-1]["result"] == "skipped"
        assert hist_lines[-1].get("archive_key", "").endswith("-extra-2")

        # Verify due_skills ignores skipped entries (neither creates nor clears due skills)
        sys.path.insert(0, str(REPO / "engine"))
        import dmc as dmc_mod
        hist_with_skip = [
            {"date": "2026-12-01", "domain_id": 2, "result": "partial", "skills": ["base_rate"], "skills_missed": ["base_rate"]},
            {"date": "2026-12-10", "domain_id": 9, "result": "skipped", "skills": ["base_rate", "unit_choice"], "skills_missed": ["unit_choice"]},
        ]
        due = dmc_mod.due_skills(hist_with_skip, "2026-12-20")
        due_ids = [d["skill"] for d in due]
        assert "base_rate" in due_ids, f"skipped entry must not clear due skill: {due}"
        assert "unit_choice" not in due_ids, f"skipped entry must not add due skill: {due}"

        # Real repo read-only integrity check (pool, history, archives, review log)
        import base64
        for p in sorted((REPO / "pool").glob("*.json")):
            item = json.loads(p.read_text(encoding="utf-8"))
            for req in ("id", "domain_id", "level", "tag", "format", "skills", "challenge_md", "hints", "answer_b64", "rubric_b64"):
                assert req in item, f"{p.name} missing {req}"
            assert len(item["hints"]) == 3, f"{p.name} must have 3 hints"
            assert all(s in dmc_mod.SKILLS for s in item["skills"]), f"{p.name} unknown skill: {item['skills']}"
            base64.b64decode(item["answer_b64"]).decode("utf-8")
            base64.b64decode(item["rubric_b64"]).decode("utf-8")
        for p in sorted((REPO / "state" / "archive").glob("*.json")):
            item = json.loads(p.read_text(encoding="utf-8"))
            if item.get("answer_key_b64"):
                base64.b64decode(item["answer_key_b64"]).decode("utf-8")
            if item.get("rubric_b64"):
                base64.b64decode(item["rubric_b64"]).decode("utf-8")
        for log_path in (REPO / "state" / "history.jsonl", REPO / "logs" / "review.jsonl"):
            if log_path.exists():
                for i, line in enumerate(log_path.read_text(encoding="utf-8").splitlines(), 1):
                    if line.strip():
                        json.loads(line)

        print(subprocess.run([sys.executable, "engine/metrics.py"], cwd=tmp, capture_output=True,
                             text=True, check=True).stdout.rstrip())
    print("SMOKE TEST PASSED")


if __name__ == "__main__":
    main()
