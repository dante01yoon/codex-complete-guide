import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const dashboardSchema = z.object({
  version: z.literal(1),
  stations: z.array(z.tuple([z.string(), z.string()]).rest(z.unknown())),
});
const chargerStatusSchema = z.object({
  busiId: z.string(),
  statId: z.string(),
  chgerId: z.string(),
  stat: z.string(),
  statUpdDt: z.string(),
});
const chargerSchema = chargerStatusSchema.extend({
  zcode: z.string(),
  chgerType: z.string(),
  lat: z.string(),
  lng: z.string(),
  useTime: z.string(),
  limitYn: z.string(),
  delYn: z.string(),
});
const connectorsByCode = new Map([
  ['04', ['CCS1']],
  ['05', ['CHAdeMO', 'CCS1']],
  ['06', ['CHAdeMO', 'Type2', 'CCS1']],
  ['08', ['CCS1']],
  ['10', ['CCS1', 'NACS']],
]);
const allDayHours = /^(?:24시간(?:이용가능|이용|운영)?|00:00~24:00)$/;
const gangnamStationLat = 37.497942;
const gangnamStationLng = 127.027621;
const rad = Math.PI / 180;

const sampleDataDir = fileURLToPath(new URL('../../data/sample', import.meta.url));
const siblingDataDir = fileURLToPath(new URL('../../../ev-map/data', import.meta.url));

function resolveDataDir(): string {
  if (process.env.EV_BOOKING_DATA_DIR) return process.env.EV_BOOKING_DATA_DIR;
  if (existsSync(sampleDataDir)) return sampleDataDir;
  if (existsSync(siblingDataDir)) return siblingDataDir;
  return sampleDataDir;
}

function readSnapshot(file: string): unknown {
  return JSON.parse(readFileSync(join(resolveDataDir(), file), 'utf8'));
}

function chargerKey(record: z.infer<typeof chargerStatusSchema>) {
  return JSON.stringify([record.busiId, record.statId, record.chgerId]);
}

function latestByCharger<T extends z.infer<typeof chargerStatusSchema>>(records: readonly T[]) {
  const byCharger = new Map<string, T>();
  for (const record of records) {
    const key = chargerKey(record);
    const previous = byCharger.get(key);
    if (!previous || record.statUpdDt > previous.statUpdDt) byCharger.set(key, record);
  }
  return byCharger;
}

function distanceFromGangnamStation(lat: number, lng: number) {
  const dLat = (lat - gangnamStationLat) * rad;
  const dLng = (lng - gangnamStationLng) * rad;
  const haversine = Math.sin(dLat / 2) ** 2 +
    Math.cos(gangnamStationLat * rad) * Math.cos(lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(haversine, 1)));
}

export function loadChapterChargers() {
  const dashboard = dashboardSchema.parse(readSnapshot('dashboard.json'));
  const chargerRecords = latestByCharger(z.array(chargerSchema).parse(readSnapshot('stations.json')));
  const statusRecords = latestByCharger(z.array(chargerStatusSchema).parse(readSnapshot('status.json')));
  const names = new Map(dashboard.stations.map(([id, name]) => [id, name]));

  return [...chargerRecords].flatMap(([key, record]) => {
    const name = names.get(record.statId);
    const connectors = connectorsByCode.get(record.chgerType);
    const status = statusRecords.get(key);
    const latestStatus = status && /^\d{14}$/.test(status.statUpdDt) && status.statUpdDt > record.statUpdDt
      ? status : record;
    if (!name || !connectors || record.zcode !== '11' || record.limitYn !== 'N' || record.delYn !== 'N' ||
      !allDayHours.test(record.useTime.replace(/\s/g, '')) || !['2', '3'].includes(latestStatus.stat)) {
      return [];
    }
    const lat = Number(record.lat);
    const lng = Number(record.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return [];
    return [{
      charger: { operatorId: record.busiId, stationId: record.statId, chargerId: record.chgerId },
      name,
      distanceMetersFromGangnamStation: distanceFromGangnamStation(lat, lng),
      connectors,
      savedStatus: latestStatus.stat,
      statusUpdatedAt: latestStatus.statUpdDt,
    }];
  }).sort((a, b) => a.distanceMetersFromGangnamStation - b.distanceMetersFromGangnamStation);
}
