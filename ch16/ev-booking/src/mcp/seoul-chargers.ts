import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

type Point = { latitude: number; longitude: number };
type Station = Point & {
  stationId: string;
  name: string;
  address: string;
  statusCounts?: number[];
  statusUpdatedAt?: string;
};

const defaultDataDir = fileURLToPath(new URL('../../../../ch11/ev-map/data/', import.meta.url));
const gangnamStation = { latitude: 37.49794, longitude: 127.02762 };
const gangnamDemoRadiusMeters = 1_000;
const connectorsByType: Readonly<Record<string, readonly string[]>> = {
  '01': ['CHAdeMO'],
  '02': ['Type1'],
  '03': ['CHAdeMO', 'Type2'],
  '04': ['CCS1'],
  '05': ['CHAdeMO', 'CCS1'],
  '06': ['CHAdeMO', 'Type2', 'CCS1'],
  '07': ['Type2'],
  '08': ['CCS1'],
  '09': ['NACS'],
  '10': ['CCS1', 'NACS'],
};

async function readSnapshot(directory: string, filename: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(join(directory, filename), 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function string(value: unknown): string {
  return typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '';
}

function records(snapshot: unknown, filename: string) {
  if (snapshot === undefined) return [];
  const rows: unknown = Array.isArray(snapshot) ? snapshot : record(snapshot).items;
  if (!Array.isArray(rows)) throw new Error(`${filename}에는 레코드 배열이 필요합니다.`);
  return (rows as unknown[]).map(record);
}

function point(lat: unknown, lng: unknown): Point | undefined {
  const latitude = Number(string(lat));
  const longitude = Number(string(lng));
  if (latitude >= 37.35 && latitude <= 37.75 && longitude >= 126.7 && longitude <= 127.3) {
    return { latitude, longitude };
  }
}

function distanceMeters(from: Point, to: Point): number {
  const radians = Math.PI / 180;
  const latitude = (to.latitude - from.latitude) * radians;
  const longitude = (to.longitude - from.longitude) * radians;
  const haversine = Math.sin(latitude / 2) ** 2 +
    Math.cos(from.latitude * radians) * Math.cos(to.latitude * radians) * Math.sin(longitude / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(haversine));
}

function chargerKey(row: Record<string, unknown>): string | undefined {
  const parts = [row.busiId, row.statId, row.chgerId].map(string);
  if (parts.every(Boolean)) return parts.map(encodeURIComponent).join('/');
}

function timestamp(row: Record<string, unknown>): string {
  const value = string(row.statUpdDt);
  return /^\d{14}$/.test(value) ? value : '';
}

function latestByCharger(rows: Record<string, unknown>[]) {
  const latest = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const key = chargerKey(row);
    if (!key) continue;
    const previous = latest.get(key);
    if (!previous || timestamp(row) > timestamp(previous)) latest.set(key, row);
  }
  return latest;
}

export async function loadSeoulChargers(sourceDataDir = process.env.EV_BOOKING_SOURCE_DATA_DIR) {
  const directory = sourceDataDir ? resolve(sourceDataDir) : defaultDataDir;
  const [dashboard, rawStations, rawStatus] = await Promise.all([
    readSnapshot(directory, 'dashboard.json'),
    readSnapshot(directory, 'stations.json'),
    readSnapshot(directory, 'status.json'),
  ]);
  if (dashboard === undefined && rawStations === undefined) {
    throw new Error(`충전소 데이터가 없습니다. EV_BOOKING_SOURCE_DATA_DIR을 확인하세요. (${directory})`);
  }

  const stations = new Map<string, Station>();
  if (dashboard !== undefined) {
    const snapshot = record(dashboard);
    if (snapshot.version !== 1 || !Array.isArray(snapshot.stations)) {
      throw new Error('지원하지 않는 dashboard.json 형식입니다.');
    }
    for (const row of snapshot.stations) {
      if (!Array.isArray(row)) continue;
      const [id, name, address, lng, lat, counts, updatedAt] = row;
      const coordinates = point(lat, lng);
      if (!string(id) || !coordinates) continue;
      stations.set(string(id), {
        ...coordinates,
        stationId: string(id),
        name: string(name),
        address: string(address),
        statusCounts: Array.isArray(counts) && counts.length === 4 &&
          counts.every((count) => Number.isInteger(count) && count >= 0) ? counts : undefined,
        statusUpdatedAt: string(updatedAt),
      });
    }
  }

  const chargers = new Map<string, {
    chargerId: string;
    station: Station;
    connectors: readonly string[];
    status: 'ready' | 'charging';
    statusUpdatedAt: string;
    dataFetchedAt: string;
    demo?: true;
  }>();
  const updates = latestByCharger(records(rawStatus, 'status.json'));
  const rawRows = records(rawStations, 'stations.json').filter((row) => string(row.zcode) === '11');
  for (const [chargerId, row] of latestByCharger(rawRows)) {
    const stationId = string(row.statId);
    let station = stations.get(stationId);
    if (!station) {
      const coordinates = point(row.lat, row.lng);
      if (!coordinates) continue;
      station = { ...coordinates, stationId, name: string(row.statNm), address: string(row.addr) };
      stations.set(stationId, station);
    }
    const update = updates.get(chargerId);
    const effective = update && timestamp(update) > timestamp(row) ? update : row;
    const status = string(effective.stat);
    const chargerType = string(row.chgerType);
    const connectors = Object.hasOwn(connectorsByType, chargerType) ? connectorsByType[chargerType] : undefined;
    const openAllDay = /^(?:24시간(?:이용(?:가능)?|운영|개방)?|00:00~24:00|주중\/주말:24시간)$/
      .test(string(row.useTime).replace(/\s+/g, ''));
    // The source can mark limitYn=N while limitDetail still restricts public access.
    const unrestricted = string(row.limitYn).toUpperCase() === 'N' &&
      /^(?:|없음|해당사항없음|이용제한없음|어댑터사용불가)\.?$/.test(string(row.limitDetail).replace(/\s+/g, ''));
    if (!openAllDay || !unrestricted ||
      string(row.delYn).toUpperCase() === 'Y' || !connectors ||
      (status !== '2' && status !== '3')) continue;
    chargers.set(chargerId, {
      chargerId,
      station,
      connectors,
      status: status === '2' ? 'ready' : 'charging',
      statusUpdatedAt: timestamp(effective),
      dataFetchedAt: string(record(effective === row ? rawStations : rawStatus).fetchedAt),
    });
  }

  if (rawStations === undefined) {
    // The compact snapshot has station counts only. Model one virtual CCS1 unit
    // per station with a ready count for the Gangnam booking demonstration.
    const metadata = record(record(dashboard).meta);
    for (const station of stations.values()) {
      if (!station.statusCounts?.[0] || distanceMeters(gangnamStation, station) > gangnamDemoRadiusMeters) continue;
      const chargerId = `dashboard-demo/${encodeURIComponent(station.stationId)}`;
      chargers.set(chargerId, {
        chargerId,
        station,
        connectors: ['CCS1'],
        status: 'ready',
        statusUpdatedAt: station.statusUpdatedAt ?? '',
        dataFetchedAt: string(metadata.statusFetchedAt),
        demo: true,
      });
    }
  }

  function findOrigin(place: string): Point | undefined {
    const name = place.trim().replace(/\s+/g, '');
    if (name === '강남역') return gangnamStation;
    const coordinates = place.split(',');
    if (coordinates.length === 2) {
      const origin = point(coordinates[0], coordinates[1]);
      if (origin) return origin;
    }
    const matches = [...stations.values()].filter((station) => place.trim() === station.stationId ||
      name === station.name.replace(/\s+/g, '') || name === station.address.replace(/\s+/g, ''));
    if (matches.length === 1) return matches[0];
  }

  return {
    findChargers(place: string) {
      const origin = findOrigin(place);
      if (!origin) return [];
      return [...chargers.values()].flatMap(({ chargerId, station, connectors, status, statusUpdatedAt, dataFetchedAt, demo }) => {
        const distance = distanceMeters(origin, station);
        return connectors.map((connector) => ({
          chargerId,
          connector,
          distanceMeters: distance,
          stationId: station.stationId,
          stationName: station.name,
          address: station.address,
          status,
          statusUpdatedAt,
          dataFetchedAt,
          ...(demo && { demo, speed: 'fast' }),
        }));
      }).sort((a, b) => a.distanceMeters - b.distanceMeters);
    },
    findNearbyStations(place: string) {
      const origin = findOrigin(place);
      if (!origin) return [];
      return [...stations.values()].map((station) => ({
        ...station,
        distanceMeters: distanceMeters(origin, station),
      })).sort((a, b) => a.distanceMeters - b.distanceMeters);
    },
    isChargerAvailable: (chargerId: string) => chargers.has(chargerId),
  };
}
