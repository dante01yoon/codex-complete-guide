"""Prepare compact, station-level map data from the saved Seoul snapshot."""
from collections import Counter, defaultdict
import re
from statistics import median

from fetch_chargers import ROOT, charger_id, load_snapshot, save_json


def seoul_position(row):
    try:
        lng, lat = float(row["lng"]), float(row["lat"])
    except (KeyError, TypeError, ValueError):
        return None

    # A loose envelope rejects obvious outliers without clipping city-edge sites.
    if 126.7 <= lng <= 127.25 and 37.38 <= lat <= 37.75:
        return [lng, lat]
    return None


def district_labels(stations):
    locations = defaultdict(list)
    for station in stations:
        district = re.match(r"서울(?:특별시)?\s+([가-힣]+구)\s", station["address"])
        if district and station["position"]:
            locations[district[1]].append(station["position"])

    return [{
        "name": name,
        "position": [median(lngs), median(lats)],
    } for name, positions in locations.items() for lngs, lats in [zip(*positions)]]


def main():
    snapshot = load_snapshot()
    if snapshot is None:
        raise SystemExit("충전소와 상태 저장 파일을 읽을 수 없거나 두 파일의 기준 시점·ID가 다릅니다.")
    inventory, status = snapshot
    status_by_id = {charger_id(row): str(row.get("stat")) for row in status["items"]}
    stations = {}
    counts = Counter()
    deleted = 0

    for row in inventory["items"]:
        if row.get("delYn") == "Y":
            deleted += 1
            continue

        station = stations.setdefault(row["statId"], {
            "id": row["statId"],
            "name": row["statNm"],
            "address": row["addr"],
            "position": None,
            "counts": Counter(),
        })
        if station["position"] is None:
            station["position"] = seoul_position(row)
        code = status_by_id[charger_id(row)]
        code = code if code in {"1", "2", "3", "4", "5", "6", "9"} else "9"
        station["counts"][code] += 1
        counts[code] += 1

    result = {
        "fetchedAt": inventory["fetchedAt"],
        "counts": counts,
        "deleted": deleted,
        "stations": list(stations.values()),
        "districts": district_labels(stations.values()),
    }
    target = ROOT / "public" / "chargers.json"
    target.parent.mkdir(exist_ok=True)
    save_json(target, result)
    print(f"충전소 {len(stations):,}곳 · 충전기 {sum(counts.values()):,}기")


if __name__ == "__main__":
    main()
