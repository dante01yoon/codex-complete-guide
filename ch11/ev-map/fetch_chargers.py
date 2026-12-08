#!/usr/bin/env python3
"""Refresh the local Seoul EV charger caches."""

import fcntl
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import unquote, urlencode
from urllib.request import HTTPRedirectHandler, build_opener
from xml.etree import ElementTree


ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
API_ROOT = "https://apis.data.go.kr/B552584/EvCharger"
ZCODE = "11"
PAGE_SIZE = 9999
STATIONS_TTL = 24 * 60 * 60
STATUS_PERIOD_MINUTES = 10
STATUS_TTL = STATUS_PERIOD_MINUTES * 60


class FetchError(Exception):
    pass


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def read_service_key():
    pattern = re.compile(r"\s*(?:export\s+)?DATA_GO_KR_KEY\s*=\s*(.*)")
    for line in (ROOT / ".env").read_text(encoding="utf-8-sig").splitlines():
        match = pattern.fullmatch(line)
        if not match:
            continue
        value = match[1].strip()
        if value.startswith(('"', "'")):
            quoted = value.split(value[0], 2)
            if len(quoted) != 3:
                raise FetchError(".env의 API 키 따옴표가 닫히지 않았습니다.")
            value = quoted[1]
        else:
            value = value.split(" #", 1)[0].strip()
        if value:
            return unquote(value)
    raise FetchError(".env에 DATA_GO_KR_KEY 값이 없습니다.")


def api_error_code(body):
    try:
        root = ElementTree.fromstring(body)
    except ElementTree.ParseError:
        return "확인 불가"
    code = root.findtext(".//returnReasonCode") or root.findtext(".//resultCode")
    return code if code and re.fullmatch(r"[0-9]{1,3}", code) else "확인 불가"


class ChargerAPI:
    def __init__(self):
        self.calls = 0
        self.key = None
        self.last_request_started = None
        self.opener = build_opener(NoRedirects)

    def fetch_page(self, endpoint, page, params):
        if self.key is None:
            self.key = read_service_key()
        query = urlencode({
            "serviceKey": self.key, "zcode": ZCODE, "pageNo": page,
            "numOfRows": PAGE_SIZE, "dataType": "JSON", **params,
        })
        label = f"{endpoint} {page}페이지"
        if self.last_request_started is not None:
            delay = self.last_request_started + 1 - time.monotonic()
            if delay > 0:
                time.sleep(delay)
        self.calls += 1
        self.last_request_started = time.monotonic()
        try:
            with self.opener.open(f"{API_ROOT}/{endpoint}?{query}", timeout=40) as response:
                body = response.read()
        except HTTPError as error:
            with error:
                code = api_error_code(error.read())
            raise FetchError(f"{label}: HTTP {error.code}, API 코드 {code}") from None
        except OSError as error:
            raise FetchError(f"{label}: API 연결 실패 ({type(error).__name__})") from None

        try:
            payload = json.loads(body)
        except ValueError:
            raise FetchError(f"{label}: JSON 응답 없음, API 코드 {api_error_code(body)}") from None
        if not isinstance(payload, dict):
            raise FetchError(f"{label}: 예상하지 못한 응답 형식입니다.")
        code = str(payload.get("resultCode", ""))
        if code != "00":
            safe_code = code if re.fullmatch(r"[0-9]{1,3}", code) else "확인 불가"
            raise FetchError(f"{label}: API 코드 {safe_code}")
        try:
            total = int(payload["totalCount"])
        except (KeyError, TypeError, ValueError):
            raise FetchError(f"{label}: 전체 건수가 올바르지 않습니다.") from None
        items = payload.get("items")
        if isinstance(items, dict):
            items = items.get("item")
        if total == 0 and items in (None, ""):
            items = []
        if total < 0 or not isinstance(items, list):
            raise FetchError(f"{label}: 충전기 목록 형식이 올바르지 않습니다.")
        return total, items

    def fetch_all(self, endpoint, params):
        rows = []
        page = 1
        while True:
            total, items = self.fetch_page(endpoint, page, params)
            expected = min(PAGE_SIZE, max(0, total - (page - 1) * PAGE_SIZE))
            if len(items) != expected:
                raise FetchError(f"{endpoint} {page}페이지: 예상 {expected:,}건, 응답 {len(items):,}건")
            rows.extend(items)
            if page * PAGE_SIZE >= total:
                return rows
            page += 1


def cached_count(path, ttl):
    try:
        with path.open(encoding="utf-8") as file:
            cache = json.load(file)
    except (FileNotFoundError, ValueError):
        return None
    if not isinstance(cache, dict) or cache.get("zcode") != ZCODE:
        return None
    fetched_at = cache.get("fetchedAt")
    items = cache.get("items")
    if isinstance(fetched_at, (float, int)) and isinstance(items, list):
        if 0 <= time.time() - fetched_at < ttl and cache.get("totalCount") == len(items):
            return len(items)
    return None


def write_cache(path, rows):
    cache = {"zcode": ZCODE, "fetchedAt": time.time(), "totalCount": len(rows), "items": rows}
    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=path.parent, prefix=f".{path.name}.",
        delete=False,
    ) as file:
        temp_path = Path(file.name)
        try:
            json.dump(cache, file, ensure_ascii=False, separators=(",", ":"))
            file.write("\n")
            file.close()
            temp_path.replace(path)
        finally:
            temp_path.unlink(missing_ok=True)


def refresh(api, filename, ttl, endpoint, **params):
    path = DATA_DIR / filename
    count = cached_count(path, ttl)
    if count is not None:
        print(f"data/{filename}: 캐시 사용 ({count:,}건)")
        return
    rows = api.fetch_all(endpoint, params)
    write_cache(path, rows)
    print(f"data/{filename}: 저장 완료 ({len(rows):,}건)")


def main():
    api = ChargerAPI()
    try:
        DATA_DIR.mkdir(exist_ok=True)
        directory_fd = os.open(DATA_DIR, os.O_RDONLY)
        try:
            fcntl.flock(directory_fd, fcntl.LOCK_EX)
            refresh(api, "stations.json", STATIONS_TTL, "getChargerInfo")
            refresh(api, "status.json", STATUS_TTL, "getChargerStatus", period=STATUS_PERIOD_MINUTES)
        finally:
            os.close(directory_fd)
    except FetchError as error:
        print(f"오류: {error}", file=sys.stderr)
        return 1
    except (OSError, ValueError) as error:
        print(f"오류: 파일 또는 연결 처리 실패 ({type(error).__name__})", file=sys.stderr)
        return 1
    finally:
        print(f"API 호출 횟수: {api.calls}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
