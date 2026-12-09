#!/usr/bin/env python3
"""Aggregate crowdsourced 32-char pipeline hashes from api.minixs.dev into static pipelines/catalog.json.

Privacy & anti-poisoning:
- Only 32-char lowercase hex hashes (^[0-9a-f]{32}$) are ever accepted.
- install_id values are one-way hashed (12-char SHA-256 prefix) before counting distinct reporters.
- A community-submitted hash is only promoted to pipelines/catalog.json once >= MIN_DISTINCT_INSTALLS
  distinct installs report it.
"""
import hashlib
import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

HASH_RE = re.compile(r"^[0-9a-f]{32}$")
MIN_DISTINCT_INSTALLS = int(os.environ.get("MIN_DISTINCT_INSTALLS", "3"))
API_BASE = os.environ.get("MINIXS_API_BASE", "https://api.minixs.dev").rstrip("/")
STATS_TOKEN = os.environ.get("MINIXS_STATS_TOKEN", "").strip()

ROOT = Path(__file__).resolve().parent.parent
CATALOG_PATH = ROOT / "pipelines" / "catalog.json"
VOTES_PATH = ROOT / "scripts" / "pipeline-votes.json"


def api_request(method: str, path: str, body: dict | None = None) -> dict:
    headers = {
        "Authorization": f"Bearer {STATS_TOKEN}",
        "User-Agent": "MiniXS-Pipeline-Rollup/1.0",
    }
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(f"{API_BASE}{path}", data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def anon_reporter(install_id: str) -> str:
    return hashlib.sha256(f"mxs-pipe-vote-v1:{install_id.strip().lower()}".encode("utf-8")).hexdigest()[:12]


def main() -> int:
    if not STATS_TOKEN:
        print("MINIXS_STATS_TOKEN is unset; skipping remote rollup.")
        return 0

    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8")) if CATALOG_PATH.exists() else {
        "schema": 1,
        "updated_at": "",
        "min_distinct_installs": MIN_DISTINCT_INSTALLS,
        "titles": {"default": {"used": [], "quad": []}},
    }
    votes = json.loads(VOTES_PATH.read_text(encoding="utf-8")) if VOTES_PATH.exists() else {}

    all_batches = []
    after_id = 0
    while True:
        page = api_request("GET", f"/admin/pipelines/batches?after_id={after_id}&limit=250")
        batches = page.get("batches") or []
        if not batches:
            break
        all_batches.extend(batches)
        after_id = int(page.get("max_id") or after_id)
        if len(batches) < 250:
            break

    if not all_batches:
        print("No pending pipeline hash batches.")
        return 0

    max_id = max(int(b["id"]) for b in all_batches)
    promoted_used = 0
    promoted_quad = 0
    votes_changed = False

    for b in all_batches:
        title_id = str(b.get("title_id") or "default").strip() or "default"
        reporter = anon_reporter(str(b.get("install_id") or ""))
        t_cat = catalog.setdefault("titles", {}).setdefault(title_id, {"used": [], "quad": []})
        used_set = set(t_cat.get("used") or [])
        quad_set = set(t_cat.get("quad") or [])
        t_votes = votes.setdefault(title_id, {"used": {}, "quad": {}})

        for kind, target_set in (("used", used_set), ("quad", quad_set)):
            kv = t_votes.setdefault(kind, {})
            for raw_h in (b.get(kind) or []):
                if not isinstance(raw_h, str):
                    continue
                h = raw_h.strip().lower()
                if not HASH_RE.match(h) or h in target_set:
                    continue
                seen = kv.get(h) or []
                if reporter not in seen:
                    seen.append(reporter)
                    kv[h] = seen
                    votes_changed = True
                if len(seen) >= MIN_DISTINCT_INSTALLS:
                    target_set.add(h)
                    kv.pop(h, None)
                    if kind == "used":
                        promoted_used += 1
                    else:
                        promoted_quad += 1

        t_cat["used"] = sorted(used_set)
        t_cat["quad"] = sorted(quad_set)

    catalog["min_distinct_installs"] = MIN_DISTINCT_INSTALLS
    if promoted_used or promoted_quad:
        catalog["updated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        CATALOG_PATH.parent.mkdir(parents=True, exist_ok=True)
        CATALOG_PATH.write_text(json.dumps(catalog, separators=(",", ":")) + "\n", encoding="utf-8")

    if votes_changed or promoted_used or promoted_quad:
        VOTES_PATH.parent.mkdir(parents=True, exist_ok=True)
        VOTES_PATH.write_text(json.dumps(votes, separators=(",", ":")) + "\n", encoding="utf-8")

    prune = api_request("POST", "/admin/pipelines/prune", {"max_id": max_id})
    print(
        f"Processed {len(all_batches)} batches (max_id={max_id}, pruned={prune.get('deleted')}), "
        f"promoted used={promoted_used}, quad={promoted_quad}."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
