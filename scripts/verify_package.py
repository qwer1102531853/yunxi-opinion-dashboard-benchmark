#!/usr/bin/env python3
"""Zero-dependency package self-check for the 云溪文旅 public-opinion dashboard task.

Checks dataset integrity, expected baseline statistics, file presence, and absence of
external runtime dependencies. Run from the repository root or anywhere:

    python scripts/verify_package.py
"""
from __future__ import annotations

import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "public_opinion_sentiment.csv"
EXPECTED_COLUMNS = ["post_id", "published_date", "channel", "sentiment", "topic", "region",
                    "heat_score", "engagement", "keywords", "summary"]
EXPECTED = {
    "row_count": 3000,
    "date_min": "2026-09-01",
    "date_max": "2026-11-30",
    "positive": 1234,
    "neutral": 953,
    "negative": 813,
    "positive_rate": 41.1,
    "negative_rate": 27.1,
    "total_engagement": 4773704,
    "top_channel": ["微博", 843],
    "top_topic": ["景区服务", 600],
    "top_region": ["云溪古城", 944],
    "peak_day": ["2026-10-03", 63],
    "neg_douyin": 171,
    "oct_news": 147,
    "oct_news_peak": ["2026-10-02", 10],
}


def main() -> int:
    errors: list[str] = []
    for rel in ["index.html", "assets/styles.css", "assets/app.js", "original-request.md",
                "rubrics.md", "README.md", "SOURCE_AND_LICENSE.md", "LICENSE",
                "data/field_dictionary.md", "data/generation_manifest.json",
                "scripts/generate_data.py", "scripts/verify_package.py"]:
        if not (ROOT / rel).is_file():
            errors.append(f"missing file: {rel}")

    if not DATA.is_file():
        print("FAIL: dataset missing")
        return 1

    with DATA.open(encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != EXPECTED_COLUMNS:
            errors.append(f"unexpected columns: {reader.fieldnames}")
        rows = list(reader)
    if len(rows) != EXPECTED["row_count"]:
        errors.append(f"row_count={len(rows)} != {EXPECTED['row_count']}")

    required_values = {
        "channel": {"微博", "抖音", "小红书", "新闻客户端", "微信公众号", "本地论坛"},
        "sentiment": {"正面", "中性", "负面"},
        "topic": {"景区服务", "交通出行", "住宿餐饮", "门票预约", "文化活动", "生态环境", "价格投诉", "其他"},
        "region": {"云溪古城", "青岚山", "白鹭湖", "溪南古镇", "市区", "其他"},
    }
    for i, r in enumerate(rows, 2):
        for col, allowed in required_values.items():
            if r[col] not in allowed:
                errors.append(f"line {i}: invalid {col}={r[col]!r}")
        if not (1 <= int(r["heat_score"]) <= 100):
            errors.append(f"line {i}: heat_score out of range")
        if int(r["engagement"]) < 0:
            errors.append(f"line {i}: engagement negative")
        if not (r["post_id"].startswith("YX-") and len(r["summary"]) >= 10 and "|" in r["keywords"]):
            errors.append(f"line {i}: malformed row")
    if errors:
        print("\n".join("FAIL: " + e for e in errors[:10]))
        return 1

    sent = Counter(r["sentiment"] for r in rows)
    channels = Counter(r["channel"] for r in rows)
    topics = Counter(r["topic"] for r in rows)
    regions = Counter(r["region"] for r in rows)
    daily = Counter(r["published_date"] for r in rows)
    total = len(rows)
    checks = {
        "date_min": min(r["published_date"] for r in rows),
        "date_max": max(r["published_date"] for r in rows),
        "positive": sent["正面"],
        "neutral": sent["中性"],
        "negative": sent["负面"],
        "positive_rate": round(sent["正面"] / total * 100, 1),
        "negative_rate": round(sent["负面"] / total * 100, 1),
        "total_engagement": sum(int(r["engagement"]) for r in rows),
        "top_channel": list(channels.most_common(1)[0]),
        "top_topic": list(topics.most_common(1)[0]),
        "top_region": list(regions.most_common(1)[0]),
        "peak_day": list(daily.most_common(1)[0]),
        "neg_douyin": sum(1 for r in rows if r["sentiment"] == "负面" and r["channel"] == "抖音"),
        "oct_news": sum(1 for r in rows if "2026-10-01" <= r["published_date"] <= "2026-10-31" and r["channel"] == "新闻客户端"),
        "oct_news_peak": list(max(Counter(r["published_date"] for r in rows if "2026-10-01" <= r["published_date"] <= "2026-10-31" and r["channel"] == "新闻客户端").items(), key=lambda x: x[1])),
    }
    for key, expected in EXPECTED.items():
        if key == "row_count":
            continue
        got = checks.get(key)
        if key == "oct_news_peak":
            got = list(got) if got else None
        if got != expected:
            errors.append(f"stat {key}: got {got!r}, expected {expected!r}")

    # Runtime files must be self-contained: no external http(s) URLs.
    for rel in ["index.html", "assets/styles.css", "assets/app.js"]:
        text = (ROOT / rel).read_text(encoding="utf-8")
        if re.search(r"https?://", text, flags=re.I):
            errors.append(f"external URL found in runtime file {rel}")

    manifest = json.loads((ROOT / "data" / "generation_manifest.json").read_text(encoding="utf-8"))
    if manifest.get("row_count") != 3000 or len(manifest.get("sha256", "")) != 64:
        errors.append("generation_manifest.json invalid")

    if errors:
        print("\n".join("FAIL: " + e for e in errors[:12]))
        return 1
    print("PASS: package structure, dataset integrity, baseline stats, offline runtime checks.")
    print("Baseline:", json.dumps(checks, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
