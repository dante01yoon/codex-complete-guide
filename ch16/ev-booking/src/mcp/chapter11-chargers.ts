import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Charger } from './booking-mcp.ts';

type SavedStatus = {
  busiId: string;
  statId: string;
  chgerId: string;
  stat: string;
  statUpdDt?: string;
};

type StationRow = SavedStatus & {
  zcode: string;
  statNm: string;
  addr: string;
  chgerType: string;
  lat: string;
  lng: string;
  useTime?: string;
  limitYn: string;
  delYn: string;
};

const connectorsByType: Record<string, readonly string[]> = {
  '04': ['CCS1'],
  '05': ['CHAdeMO', 'CCS1'],
  '06': ['CHAdeMO', 'Type 2', 'CCS1'],
  '08': ['CCS1'],
  '10': ['CCS1', 'NACS'],
};
const allDay = /^(?:24시간(?:이용(?:가능)?|운영)?|00:00[~-](?:24:00|23:59))$/;

function chargerKey({ busiId, statId, chgerId }: SavedStatus) {
  return JSON.stringify([busiId, statId, chgerId]);
}

function distanceFromGangnam(lat: number, lng: number) {
  const radians = Math.PI / 180;
  const stationLat = 37.497952;
  const stationLng = 127.027619;
  const haversine = Math.sin((lat - stationLat) * radians / 2) ** 2 +
    Math.cos(lat * radians) * Math.cos(stationLat * radians) *
    Math.sin((lng - stationLng) * radians / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(Math.min(1, haversine)));
}

export async function loadChapter11Chargers(directory = process.env.EV_MAP_DATA_DIR ??
  fileURLToPath(new URL('../../../ev-map/data/', import.meta.url))): Promise<Charger[]> {
  const [stationsJson, statusJson] = await Promise.all([
    readFile(resolve(directory, 'stations.json'), 'utf8'),
    readFile(resolve(directory, 'status.json'), 'utf8'),
  ]);
  const latestStatus = new Map<string, SavedStatus>();
  for (const update of JSON.parse(statusJson) as SavedStatus[]) {
    const key = chargerKey(update);
    if (update.statUpdDt && update.statUpdDt >= (latestStatus.get(key)?.statUpdDt ?? '')) {
      latestStatus.set(key, update);
    }
  }

  const latestStation = new Map<string, StationRow>();
  for (const row of JSON.parse(stationsJson) as StationRow[]) {
    if (row.zcode !== '11' || !row.busiId || !row.statId || !row.chgerId) continue;
    const key = chargerKey(row);
    if (!latestStation.has(key) || (row.statUpdDt ?? '') >= (latestStation.get(key)?.statUpdDt ?? '')) {
      latestStation.set(key, row);
    }
  }

  const chargers: Charger[] = [];
  for (const [key, row] of latestStation) {
    const connectors = connectorsByType[row.chgerType];
    if (!Array.isArray(connectors) || row.delYn === 'Y' || !row.lat?.trim() || !row.lng?.trim()) continue;
    const distanceMetersFromGangnamStation = distanceFromGangnam(Number(row.lat), Number(row.lng));
    if (!Number.isFinite(distanceMetersFromGangnamStation) || distanceMetersFromGangnamStation > 1000) continue;

    const update = latestStatus.get(key);
    const status = update?.statUpdDt && update.statUpdDt >= (row.statUpdDt ?? '') ? update : row;
    const reservationEligible = row.delYn === 'N' && row.limitYn === 'N' &&
      allDay.test(row.useTime?.replace(/\s/g, '') ?? '') && ['2', '3'].includes(status.stat);
    chargers.push({
      charger: { operatorId: row.busiId, stationId: row.statId, chargerId: row.chgerId },
      stationName: row.statNm,
      address: row.addr,
      connectors,
      distanceMetersFromGangnamStation,
      statusCode: status.stat,
      statusUpdatedAt: status.statUpdDt ?? null,
      reservationEligible,
    });
  }
  return chargers.sort((a, b) => a.distanceMetersFromGangnamStation - b.distanceMetersFromGangnamStation);
}
