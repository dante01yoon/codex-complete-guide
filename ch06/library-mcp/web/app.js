import { createLibraryMap } from './map.js';

const byId = (id) => document.getElementById(id);
const number = new Intl.NumberFormat('ko-KR');
const regionInput = byId('region');
const searchInput = byId('search');
const mapStatus = byId('map-status');
const resultsList = byId('results');

const DEFAULT_REGION = '서울특별시';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function metricCell(value, max, className) {
  const cell = element('td');
  const metric = element('div', className);
  const track = element('span', 'bar-track');
  track.setAttribute('aria-hidden', 'true');
  const bar = element('span', 'bar-fill');
  bar.style.width = (max ? (100 * value) / max : 0) + '%';
  track.append(bar);
  metric.append(element('span', 'metric-value', number.format(value)), track);
  cell.append(metric);
  return cell;
}

function renderChart(regions) {
  const maxLibraries = Math.max(...regions.map((region) => region.libraryCount));
  const maxBooks = Math.max(...regions.map((region) => region.bookCount));
  const rows = regions.map((region) => {
    const row = element('tr');
    const heading = element('th');
    heading.scope = 'row';
    const button = element('button', 'region-button', region.sido);
    button.type = 'button';
    button.value = region.sido;
    button.setAttribute('aria-controls', 'map results');
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      regionInput.value = region.sido;
      regionInput.dispatchEvent(new Event('change'));
      // In the single-column layout the map is below the chart.
      if (window.matchMedia('(max-width: 860px)').matches) {
        regionInput.focus({ preventScroll: true });
        byId('finder-title').scrollIntoView({ block: 'start' });
      }
    });
    heading.append(button);
    row.append(heading, metricCell(region.libraryCount, maxLibraries, 'metric'),
      metricCell(region.bookCount, maxBooks, 'metric books'));
    return row;
  });
  byId('chart-rows').replaceChildren(...rows);
}

function popupContent(library) {
  const popup = element('div');
  popup.append(
    element('strong', '', library.name),
    element('p', '', library.address || '주소 정보 없음'),
    element('p', '', library.bookCount == null ? '장서 정보 없음' : '장서 ' + number.format(library.bookCount) + '권')
  );
  if (library.dataAsOf) popup.append(element('p', '', '데이터 기준일 ' + library.dataAsOf));
  return popup;
}

function renderResults(libraries, focusLibrary) {
  const rows = document.createDocumentFragment();
  for (const library of libraries) {
    const row = element('li', 'result-row');
    const canFocus = focusLibrary && library.coordinates;
    const name = element(canFocus ? 'button' : 'span', 'result-name', library.name);
    if (canFocus) {
      name.type = 'button';
      name.setAttribute('aria-label', library.name + ' 지도에서 보기');
      name.addEventListener('click', () => focusLibrary(library));
    }
    const address = library.address || '주소 정보 없음';
    row.append(name, element('span', 'result-address',
      library.coordinates ? address : address + ' · 좌표 없음'));
    rows.append(row);
  }
  resultsList.replaceChildren(rows);
  resultsList.scrollTop = 0;
  resultsList.hidden = libraries.length === 0;
  byId('empty').hidden = libraries.length > 0;
}

function normalizeName(value) {
  return value.normalize('NFC').toLocaleLowerCase('ko-KR').replace(/\s+/g, '');
}

async function start() {
  const response = await fetch('./libraries.json');
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const data = await response.json();

  byId('total-libraries').textContent = number.format(data.totalLibraries);
  byId('total-books').textContent = number.format(data.totalBooks);
  byId('total-regions').textContent = number.format(data.regions.length);
  const footer = byId('source');
  footer.textContent = '자료 · ' + data.source + ' · 장서 기준 ' + data.bookCountColumn
    + ' · 데이터 기준일 ' + data.dataAsOf.join(' ~ ');
  if (data.missingBookCount) footer.append(' · 장서 값 누락 ' + number.format(data.missingBookCount) + '곳');
  footer.hidden = false;

  renderChart(data.regions);
  const chartButtons = Array.from(byId('chart-rows').querySelectorAll('button'));
  regionInput.append(...data.regions.map(({ sido }) => new Option(sido, sido)));
  regionInput.value = data.regions.some(({ sido }) => sido === DEFAULT_REGION) ? DEFAULT_REGION : '';
  const libraries = data.libraries
    .map((library) => ({ ...library, searchableName: normalizeName(library.name) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));

  byId('panels').hidden = false;
  let mapView = null;
  let cameraTimer;

  function focusLibrary(library) {
    clearTimeout(cameraTimer);
    mapView.focusLibrary(library);
  }

  function update(movement, delay = 0) {
    clearTimeout(cameraTimer);
    const region = regionInput.value;
    const search = normalizeName(searchInput.value);
    const regionalLibraries = region ? libraries.filter((library) => library.sido === region) : libraries;
    const matches = regionalLibraries.filter((library) => library.searchableName.includes(search));
    const located = matches.filter((library) => library.coordinates);
    const missing = matches.length - located.length;
    if (mapView) {
      mapView.setLibraries(located);
      if (movement) {
        const points = movement === 'region'
          ? (region ? regionalLibraries.filter((library) => library.coordinates) : [])
          : located;
        const fly = () => mapView.flyToLibraries(points, movement === 'region' && !region);
        if (delay) cameraTimer = setTimeout(fly, delay);
        else fly();
      }
    }
    renderResults(matches, mapView ? focusLibrary : null);
    for (const button of chartButtons) {
      button.setAttribute('aria-pressed', String(button.value === region));
    }
    const status = byId('results-status');
    status.replaceChildren('검색 결과 ', element('strong', '', number.format(matches.length) + '곳'));
    if (mapView) status.append(' · 지도 ' + number.format(located.length) + '곳');
    if (missing) status.append(' · 좌표 없음 ' + number.format(missing) + '곳');
  }

  regionInput.addEventListener('change', () => update('region'));
  searchInput.addEventListener('input', (event) => {
    if (!event.isComposing) update(searchInput.value.trim() ? 'search' : 'region', 150);
  });
  update();
  byId('load-status').hidden = true;
  try {
    mapView = await createLibraryMap(byId('map'), popupContent);
    byId('map-controls').hidden = false;
    byId('map-legend').hidden = false;
    mapStatus.hidden = true;
    update(searchInput.value.trim() ? 'search' : (regionInput.value !== DEFAULT_REGION ? 'region' : undefined));
  } catch (error) {
    mapStatus.textContent = '3D 지도를 열 수 없습니다. 아래 목록에서 도서관을 찾을 수 있습니다.';
    console.error('3D 지도 초기화 실패:', error);
  }
}

start().catch((error) => {
  byId('panels').hidden = true;
  byId('load-status').hidden = false;
  byId('load-status').textContent = '도서관 데이터를 불러올 수 없습니다. 로컬 서버에서 페이지를 다시 열어 주세요.';
  console.error('도서관 앱 초기화 실패:', error);
});
