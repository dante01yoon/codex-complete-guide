#!/usr/bin/env python3
"""Join the local API snapshots and export only the data needed by the map."""

from collections import Counter
import json
from pathlib import Path
import tempfile


ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "dashboard" / "public" / "charging-map.json"
STATUS_CODES = ("2", "3", "4", "5", "1", "9")


def charger_key(row):
    return row["busiId"], row["statId"], row["chgerId"]


def updated_at(row):
    value = str(row.get("statUpdDt") or "")
    return value if len(value) == 14 and value.isascii() and value.isdecimal() else ""


def seoul_coordinates(row):
    """Skip coordinates clearly outside the Seoul map even when zcode is 11."""
    try:
        lng, lat = float(row["lng"]), float(row["lat"])
    except (KeyError, TypeError, ValueError):
        return None
    if 126.74 <= lng <= 127.20 and 37.40 <= lat <= 37.73:
        return round(lng, 6), round(lat, 6)
    return None


def read_cache(filename):
    with (ROOT / "data" / filename).open(encoding="utf-8") as file:
        cache = json.load(file)
    if cache["zcode"] != "11" or cache["totalCount"] != len(cache["items"]):
        raise ValueError(f"{filename}: 서울 캐시의 데이터가 올바르지 않습니다.")
    return cache


def aggregate(stations_cache, status_cache):
    latest = {}
    for row in status_cache["items"]:
        key = charger_key(row)
        if key not in latest or updated_at(row) >= updated_at(latest[key]):
            latest[key] = row

    chargers = {}
    for row in stations_cache["items"]:
        key = charger_key(row)
        if key not in chargers or updated_at(row) >= updated_at(chargers[key]):
            chargers[key] = row

    grouped = {}
    removed = merged = 0
    for key, row in chargers.items():
        if row.get("delYn") == "Y":
            removed += 1
            continue
        update = latest.get(key)
        if update is not None and updated_at(update) >= updated_at(row):
            current = update
            merged += 1
        else:
            current = row
        code = str(current.get("stat"))
        site = grouped.setdefault(key[:2], {
            "name": row["statNm"].strip(),
            "address": row["addr"].strip(),
            "counts": Counter(),
            "locations": Counter(),
        })
        site["counts"][code if code in STATUS_CODES else "9"] += 1
        point = seoul_coordinates(row)
        if point is not None:
            site["locations"][point] += 1

    stations = []
    for (operator, station_id), site in sorted(grouped.items()):
        locations = site["locations"].most_common(1)
        stations.append({
            "id": f"{operator}:{station_id}",
            "name": site["name"],
            "address": site["address"],
            "point": locations[0][0] if locations else None,
            "counts": [site["counts"][code] for code in STATUS_CODES],
        })
    return {
        "statusCodes": STATUS_CODES,
        "statusFetchedAt": status_cache["fetchedAt"],
        "stationsFetchedAt": stations_cache["fetchedAt"],
        "mergedCount": merged,
        "removedCount": removed,
        "stations": stations,
    }


def main():
    data = aggregate(read_cache("stations.json"), read_cache("status.json"))
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=OUTPUT.parent, delete=False,
    ) as file:
        temp_path = Path(file.name)
    try:
        with temp_path.open("w", encoding="utf-8") as file:
            json.dump(data, file, ensure_ascii=False, separators=(",", ":"))
            file.write("\n")
        temp_path.replace(OUTPUT)
    finally:
        temp_path.unlink(missing_ok=True)
    print(f"{OUTPUT.relative_to(ROOT)} · {len(data['stations']):,}곳 · 최신 상태 {data['mergedCount']:,}건 병합")


if __name__ == "__main__":
    main()
