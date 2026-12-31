#!/usr/bin/env python3
"""Generate the synthetic public-opinion dataset for the 云溪文旅 dashboard task.

No third-party dependencies. Deterministic for the fixed seed below.
Usage:
    python scripts/generate_data.py
    python scripts/generate_data.py --out data/public_opinion_sentiment.csv
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import random
from collections import Counter
from datetime import date, timedelta
from pathlib import Path

SEED = 20261231
ROW_COUNT = 3000
START_DATE = date(2026, 9, 1)
END_DATE = date(2026, 11, 30)

CHANNELS = ["微博", "抖音", "小红书", "新闻客户端", "微信公众号", "本地论坛"]
CHANNEL_WEIGHTS = [0.28, 0.22, 0.16, 0.14, 0.12, 0.08]

SENTIMENTS = ["正面", "中性", "负面"]
SENTIMENT_BASE = {"正面": 0.46, "中性": 0.34, "负面": 0.20}

TOPICS = ["景区服务", "交通出行", "住宿餐饮", "门票预约", "文化活动", "生态环境", "价格投诉", "其他"]
TOPIC_WEIGHTS = [0.20, 0.14, 0.15, 0.12, 0.13, 0.10, 0.10, 0.06]

# Topic-specific sentiment weights (positive, neutral, negative), giving the synthetic
# corpus realistic clusters such as price complaints being mostly negative.
TOPIC_SENTIMENT = {
    "景区服务": (0.44, 0.31, 0.25),
    "交通出行": (0.32, 0.34, 0.34),
    "住宿餐饮": (0.48, 0.31, 0.21),
    "门票预约": (0.27, 0.31, 0.42),
    "文化活动": (0.62, 0.30, 0.08),
    "生态环境": (0.58, 0.32, 0.10),
    "价格投诉": (0.10, 0.22, 0.68),
    "其他": (0.42, 0.38, 0.20),
}

REGIONS = ["云溪古城", "青岚山", "白鹭湖", "溪南古镇", "市区", "其他"]
REGION_WEIGHTS = [0.30, 0.20, 0.18, 0.18, 0.10, 0.04]

TOPIC_KEYWORDS = {
    "景区服务": ["讲解服务", "排队", "卫生", "指示牌", "工作人员", "无障碍"],
    "交通出行": ["停车", "接驳车", "拥堵", "公交", "停车场", "导航"],
    "住宿餐饮": ["民宿", "餐饮", "卫生", "服务", "排队", "性价比"],
    "门票预约": ["预约", "抢票", "退票", "核销", "小程序", "限流"],
    "文化活动": ["夜游", "演出", "灯光秀", "非遗", "市集", "打卡"],
    "生态环境": ["湖水", "保洁", "步道", "噪音", "绿化", "生态"],
    "价格投诉": ["涨价", "收费", "性价比", "退款", "明码标价", "停车费"],
    "其他": ["咨询", "建议", "体验", "天气", "设施", "服务"],
}

SUMMARY_TEMPLATES = {
    "正面": [
        "{region}的{topic}体验不错，{kw1}和{kw2}都让人满意，愿意推荐给朋友。",
        "周末去了{region}，{topic}整体有序，{kw1}方面做得尤其好。",
        "这次在{region}游玩，{kw2}很贴心，{topic}值得肯定。",
        "在{region}感受到{topic}的用心，{kw1}和{kw2}都超出预期。",
    ],
    "中性": [
        "在{region}遇到与{topic}有关的情况，{kw1}尚可，{kw2}还有提升空间。",
        "关于{region}的{topic}，整体感受一般，希望{kw1}后续继续优化。",
        "记录一次{region}出行：{topic}基本正常，{kw2}信息可以更清楚。",
        "对{region}的{topic}持中立态度，{kw1}和{kw2}都算中规中矩。",
    ],
    "负面": [
        "{region}的{topic}体验较差，{kw1}问题明显，{kw2}也让人失望，希望尽快改进。",
        "在{region}遇到{topic}问题，{kw1}等待时间长，{kw2}处理也不及时。",
        "对{region}的{topic}不太满意，{kw1}和{kw2}都需要改进。",
        "这次在{region}的{topic}踩了坑，{kw1}和{kw2}严重影响体验。",
    ],
}


def weighted_one(rng: random.Random, values, weights):
    return rng.choices(values, weights=weights, k=1)[0]


def build_date_weights() -> tuple[list[date], list[float]]:
    days = []
    weights = []
    cur = START_DATE
    while cur <= END_DATE:
        days.append(cur)
        w = 1.0
        if cur.weekday() >= 5:
            w += 0.35
        # A late-September / National Day holiday bump creates a visible peak.
        if date(2026, 10, 1) <= cur <= date(2026, 10, 7):
            w += 0.85
        # Slightly increasing attention across the autumn season.
        progress = (cur - START_DATE).days / max(1, (END_DATE - START_DATE).days)
        w *= 0.88 + 0.24 * progress
        weights.append(w)
        cur += timedelta(days=1)
    return days, weights


def make_rows() -> list[dict]:
    rng = random.Random(SEED)
    days, day_weights = build_date_weights()
    rows = []
    for i in range(1, ROW_COUNT + 1):
        day = weighted_one(rng, days, day_weights)
        channel = weighted_one(rng, CHANNELS, CHANNEL_WEIGHTS)
        topic = weighted_one(rng, TOPICS, TOPIC_WEIGHTS)
        region = weighted_one(rng, REGIONS, REGION_WEIGHTS)

        sentiment = weighted_one(rng, SENTIMENTS, list(TOPIC_SENTIMENT[topic]))
        # Small channel-level tweaks keep the corpus from looking flat.
        if channel == "新闻客户端" and sentiment == "正面" and rng.random() < 0.18:
            sentiment = "中性"
        if channel == "抖音" and sentiment == "负面" and rng.random() < 0.12:
            sentiment = "中性"

        heat = int(rng.triangular(5, 100, 35))
        if sentiment == "负面":
            heat = min(100, heat + rng.randint(2, 10))
        elif sentiment == "正面" and topic == "文化活动":
            heat = min(100, heat + rng.randint(0, 8))

        multiplier = {"微博": 1.28, "抖音": 1.45, "小红书": 1.20, "新闻客户端": 0.95,
                      "微信公众号": 0.85, "本地论坛": 0.72}[channel]
        engagement = int(round((heat * rng.uniform(7, 42) + rng.randint(8, 320)) * multiplier))
        engagement = max(1, engagement)

        pool = TOPIC_KEYWORDS[topic]
        kw1, kw2 = rng.sample(pool, 2)
        keywords = f"{kw1}|{kw2}"
        template = rng.choice(SUMMARY_TEMPLATES[sentiment])
        summary = template.format(region=region, topic=topic, kw1=kw1, kw2=kw2)

        rows.append({
            "post_id": f"YX-{i:06d}",
            "published_date": day.isoformat(),
            "channel": channel,
            "sentiment": sentiment,
            "topic": topic,
            "region": region,
            "heat_score": heat,
            "engagement": engagement,
            "keywords": keywords,
            "summary": summary,
        })
    rows.sort(key=lambda r: (r["published_date"], r["post_id"]))
    return rows


def summary_stats(rows: list[dict]) -> dict:
    def rate(a: int, b: int) -> float:
        return round(a / b * 100, 1) if b else 0.0

    total = len(rows)
    sent = Counter(r["sentiment"] for r in rows)
    channels = Counter(r["channel"] for r in rows)
    topics = Counter(r["topic"] for r in rows)
    regions = Counter(r["region"] for r in rows)
    daily = Counter(r["published_date"] for r in rows)
    return {
        "row_count": total,
        "date_min": min(r["published_date"] for r in rows),
        "date_max": max(r["published_date"] for r in rows),
        "positive": sent["正面"],
        "neutral": sent["中性"],
        "negative": sent["负面"],
        "positive_rate": rate(sent["正面"], total),
        "neutral_rate": rate(sent["中性"], total),
        "negative_rate": rate(sent["负面"], total),
        "total_engagement": sum(r["engagement"] for r in rows),
        "avg_heat": round(sum(r["heat_score"] for r in rows) / total, 1),
        "top_channel": channels.most_common(1)[0],
        "top_topic": topics.most_common(1)[0],
        "top_region": regions.most_common(1)[0],
        "peak_day": daily.most_common(1)[0],
        "channels": channels.most_common(),
        "topics": topics.most_common(),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(Path(__file__).resolve().parent.parent / "data" / "public_opinion_sentiment.csv"))
    parser.add_argument("--manifest", default=str(Path(__file__).resolve().parent.parent / "data" / "generation_manifest.json"))
    parser.add_argument("--print-stats", action="store_true")
    args = parser.parse_args()

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    rows = make_rows()
    fields = ["post_id", "published_date", "channel", "sentiment", "topic", "region",
              "heat_score", "engagement", "keywords", "summary"]
    with out.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)

    raw = out.read_bytes()
    stats = summary_stats(rows)
    manifest = {
        "script": "scripts/generate_data.py",
        "seed": SEED,
        "row_count": len(rows),
        "date_min": stats["date_min"],
        "date_max": stats["date_max"],
        "output": out.name,
        "sha256": hashlib.sha256(raw).hexdigest(),
        "note": "100% synthetic data generated locally; no real personal data or production records.",
    }
    Path(args.manifest).write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.print_stats:
        print(json.dumps(stats, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
