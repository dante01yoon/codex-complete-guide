"""Save the Seoul EV charger inventory and its reported status as JSON."""

import argparse
from contextlib import closing
from datetime import datetime, timezone
import http.client
import json
from pathlib import Path
import re
import tempfile
import time
from urllib.parse import unquote, urlencode


ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
STATIONS = DATA / "stations.json"
STATUS = DATA / "status.json"
REGION = "11"
PAGE_SIZE = 9999
STATUS_PERIOD = 10
STATUS_FIELDS = ("busiId", "statId", "chgerId", "stat", "statUpdDt",
                 "lastTsdt", "lastTedt", "nowTsdt")


def charger_id(row):
    return row["statId"], row["chgerId"]


def read_key():
    match = re.search(
        r"^\s*(?:export\s+)?DATA_GO_KR_KEY\s*=\s*([^\r\n]+)",
        (ROOT / ".env").read_text(encoding="utf-8-sig"),
        re.MULTILINE,
    )
    key = unquote(match[1].strip().strip("\"'")) if match else ""
    if not key:
        raise RuntimeError(".env에 DATA_GO_KR_KEY가 없습니다.")
    return key


class ChargerAPI:
    def __init__(self, key):
        self.key = key
        self.calls = 0
        self.last_request = 0

    def fetch(self, endpoint, **filters):
        rows = []
        page = 1
        while True:
            query = urlencode({
                "serviceKey": self.key, "zcode": REGION, "dataType": "JSON",
                "numOfRows": PAGE_SIZE, "pageNo": page, **filters,
            })
            path = f"/B552584/EvCharger/{endpoint}?{query}"
            time.sleep(max(0, 1 - (time.monotonic() - self.last_request)))
            self.last_request = time.monotonic()
            self.calls += 1
            print(f"API 호출 {self.calls}회 | {endpoint} {page}페이지", flush=True)
            with closing(http.client.HTTPSConnection("apis.data.go.kr", timeout=45)) as conn:
                conn.request("GET", path)
                with conn.getresponse() as response:
                    if response.status != 200:
                        raise RuntimeError(f"{endpoint} HTTP {response.status}")
                    payload = json.load(response)

            if not (str(payload.get("resultCode")) == "00" or (
                "resultCode" not in payload and payload.get("resultMsg") == "NORMAL SERVICE."
            )):
                raise RuntimeError(f"{endpoint}에서 성공 응답을 받지 못했습니다.")
            total = int(payload["totalCount"])
            page_rows = (payload.get("items") or {}).get("item") or []
            if (not isinstance(page_rows, list)
                    or int(payload["pageNo"]) != page
                    or len(page_rows) != min(PAGE_SIZE, max(0, total - (page - 1) * PAGE_SIZE))):
                raise RuntimeError(f"{endpoint} {page}페이지의 응답 건수가 일치하지 않습니다.")
            rows.extend(page_rows)
            if page * PAGE_SIZE >= total:
                if len(rows) != total or len({charger_id(row) for row in rows}) != total:
                    raise RuntimeError(f"{endpoint} 전체 건수 또는 충전기 ID가 일치하지 않습니다.")
                return rows
            page += 1


def save_json(path, document):
    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=path.parent, delete=False
    ) as output:
        temporary = Path(output.name)
        try:
            json.dump(document, output, ensure_ascii=False, separators=(",", ":"))
            output.write("\n")
            output.close()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


def load_snapshot():
    try:
        stations = json.loads(STATIONS.read_text(encoding="utf-8"))
        status = json.loads(STATUS.read_text(encoding="utf-8"))
        station_ids = {charger_id(row) for row in stations["items"]}
        status_ids = {charger_id(row) for row in status["items"]}
        if (
            stations["regionCode"] == status["regionCode"] == REGION
            and stations["fetchedAt"] == status["fetchedAt"]
            and len(stations["items"]) == stations["totalCount"] == len(station_ids) > 0
            and len(status["items"]) == status["totalCount"] == len(status_ids)
            and station_ids == status_ids
        ):
            return stations, status
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return None


def fetch_snapshot(api):
    stations = api.fetch("getChargerInfo")
    if not stations or any(str(row["zcode"]) != REGION for row in stations):
        raise RuntimeError("서울 충전기 목록을 확인할 수 없습니다.")
    recent = api.fetch("getChargerStatus", period=STATUS_PERIOD)
    updates = {charger_id(row): row for row in recent}
    statuses = []
    for station in stations:
        status = {field: station[field] for field in STATUS_FIELDS if field in station}
        status["source"] = "getChargerInfo"
        update = updates.get(charger_id(station))
        if update and (update.get("statUpdDt") or "") >= (station.get("statUpdDt") or ""):
            status.update(update)
            status["source"] = "getChargerStatus"
        statuses.append(status)

    metadata = {"regionCode": REGION, "fetchedAt": datetime.now(timezone.utc).isoformat()}
    station_data = {**metadata, "totalCount": len(stations), "items": stations}
    status_data = {
        **metadata, "totalCount": len(statuses), "items": statuses,
        "recentUpdatePeriodMinutes": STATUS_PERIOD, "recentUpdates": recent,
    }
    DATA.mkdir(exist_ok=True)
    save_json(STATIONS, station_data)
    save_json(STATUS, status_data)
    return station_data, status_data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh", action="store_true", help="replace the saved snapshot")
    args = parser.parse_args()
    snapshot = None if args.refresh else load_snapshot()
    api = None
    try:
        if snapshot is None:
            api = ChargerAPI(read_key())
            snapshot = fetch_snapshot(api)
        stations, status = snapshot
        source = "API에서 저장" if api else "저장 파일 사용"
        print(f"{source} | 충전소 {len({row['statId'] for row in stations['items']}):,}곳"
              f" | 충전기 정보 {stations['totalCount']:,}건"
              f" | 충전기 상태 {status['totalCount']:,}건"
              f" | 최근 상태 응답 {len(status['recentUpdates']):,}건")
    except (OSError, http.client.HTTPException, ValueError, KeyError, TypeError, RuntimeError) as error:
        # Network and parser exceptions may include the request URL or raw response.
        reason = str(error) if type(error) is RuntimeError else type(error).__name__
        print(f"조회 실패 | {reason}")
        return 1
    finally:
        print(f"API 호출 합계: {api.calls if api else 0}회")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
