import { readFile } from 'node:fs/promises';
import type { Charger } from '#src/mcp/booking-tools';

type ChargerStatus = {
  busiId: string;
  statId: string;
  chgerId: string;
  stat?: string;
  statUpdDt?: string;
};

type StationRow = ChargerStatus & {
  statNm: string;
  chgerType: string;
  addr: string;
  lat: string;
  lng: string;
  useTime: string;
  limitYn: string;
  delYn: string;
};

const data = new URL('../../data/sample/', import.meta.url);
const ccs1 = new Set(['04', '05', '06', '08', '10']);
const allDay = /^(?:24시간(?:이용(?:가능)?|운영)?|00:00[~-](?:24:00|23:59))$/;
const gangnamStation = { lat: 37.497952, lng: 127.027619 };
const radians = Math.PI / 180;

function chargerKey({ busiId, statId, chgerId }: ChargerStatus) {
  return `${busiId}:${statId}:${chgerId}`;
}

function distanceFromGangnam(lat: number, lng: number) {
  const halfLat = (lat - gangnamStation.lat) * radians / 2;
  const halfLng = (lng - gangnamStation.lng) * radians / 2;
  const haversine = Math.sin(halfLat) ** 2 +
    Math.cos(lat * radians) * Math.cos(gangnamStation.lat * radians) * Math.sin(halfLng) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(Math.min(1, haversine)));
}

async function loadChargers() {
  const [stationsJson, statusJson] = await Promise.all([
    readFile(new URL('stations.json', data), 'utf8'),
    readFile(new URL('status.json', data), 'utf8'),
  ]);
  const records: StationRow[] = JSON.parse(stationsJson);
  const updates: ChargerStatus[] = JSON.parse(statusJson);
  const latest = new Map<string, ChargerStatus>();
  for (const update of updates) {
    const key = chargerKey(update);
    if (update.statUpdDt && update.statUpdDt >= (latest.get(key)?.statUpdDt ?? '')) latest.set(key, update);
  }

  const chargers = new Map<string, Charger>();
  for (const row of records) {
    if (!ccs1.has(row.chgerType) || row.delYn === 'Y' || !row.busiId || !row.statId || !row.chgerId) continue;
    const lat = Number(row.lat);
    const lng = Number(row.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    const distanceMeters = distanceFromGangnam(lat, lng);
    if (distanceMeters > 1000) continue;

    const chargerId = chargerKey(row);
    const update = latest.get(chargerId);
    const saved = update?.statUpdDt && update.statUpdDt >= (row.statUpdDt ?? '') ? update : row;
    const statusCode = saved.stat ?? '9';
    chargers.set(chargerId, {
      chargerId,
      stationName: row.statNm,
      address: row.addr,
      connector: 'DC콤보',
      distanceMeters,
      statusCode,
      statusUpdatedAt: saved.statUpdDt ?? null,
      reservationEligible: row.delYn === 'N' && row.limitYn === 'N' &&
        allDay.test(row.useTime?.replace(/\s/g, '') ?? '') && ['2', '3'].includes(statusCode),
    });
  }
  return [...chargers.values()].sort((a, b) => a.distanceMeters - b.distanceMeters);
}

let snapshot: Promise<Charger[]> | undefined;

export function listChapter11Chargers() {
  snapshot ??= loadChargers();
  return snapshot;
}
