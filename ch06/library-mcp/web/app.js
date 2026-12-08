import {makeMap} from './map.js';

const $ = (id) => document.getElementById(id);
const format = new Intl.NumberFormat('ko-KR');
const count = (value) => format.format(value);
const books = (value) => value === null ? '—' : count(value) + '권';
const sortName = new Intl.Collator('ko');
const normalize = (name) => name.normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g, '');
const pageSize = 10;
const metricControls = [...document.querySelectorAll('[data-metric]')];

function element(tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function facts(row) {
  const list = element('dl', '', 'facts');
  for (const [label, value] of [
    ['주소', row.address || '주소 정보 없음'],
    ['유형', row.type || '유형 정보 없음'],
    ['장서', books(row.bookCount)],
    ['데이터 기준일', row.referenceDate || '기준일 정보 없음'],
  ]) {
    list.append(element('dt', label), element('dd', value));
  }
  return list;
}

async function fetchJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(path + ' (' + response.status + ')');
  return response.json();
}

function start({stats, libraries}, boundary) {
  $('total-libraries').textContent = count(stats.totalLibraries);
  $('total-books').textContent = count(stats.totalBooks);
  let map;
  try {
    map = makeMap(boundary, libraries, (row) => {
      const popup = element('div');
      popup.append(element('strong', row.name), facts(row));
      return popup;
    });
  } catch (error) {
    $('map-error').hidden = false;
    $('fit-map').disabled = true;
    console.error(error);
  }
  const region = $('region');
  const search = $('search');
  const dialog = $('detail');
  const sortedLibraries = [...libraries].sort((a, b) => sortName.compare(a.name, b.name));
  const searchable = sortedLibraries.map((row) => ({row, name: normalize(row.name)}));
  let metric = 'libraryCount';
  let filtered = sortedLibraries;
  let page = 0;

  for (const {sido} of stats.regions) region.append(new Option(sido, sido));

  function renderChart() {
    const sorted = [...stats.regions].sort((a, b) => b[metric] - a[metric]);
    const isBooks = metric === 'bookCount';
    const step = isBooks ? 10_000_000 : 150;
    const max = Math.max(step * 4, Math.ceil(sorted[0][metric] / (4 * step)) * 4 * step);
    const chart = $('chart');
    const restoreFocus = chart.contains(document.activeElement);
    const focusedRegion = document.activeElement?.dataset.region;
    chart.replaceChildren();
    for (const entry of sorted) {
      const li = element('li');
      const button = element('button', '', 'chart-button');
      button.type = 'button';
      button.dataset.region = entry.sido;
      button.setAttribute('aria-pressed', String(region.value === entry.sido));
      button.setAttribute('aria-label', entry.sido + ' ' + count(entry[metric]) + (isBooks ? '권' : '곳'));
      const track = element('span', '', 'bar-track');
      const bar = element('span', '', 'bar');
      bar.style.setProperty('--bar-size', (100 * entry[metric] / max) + '%');
      track.append(bar);
      button.append(element('span', entry.sido, 'chart-label'), track, element('span', count(entry[metric]), 'chart-value'));
      button.addEventListener('click', () => {
        region.value = region.value === entry.sido ? '' : entry.sido;
        renderChart();
        applyFilters('region');
      });
      li.append(button);
      chart.append(li);
      if (restoreFocus && focusedRegion === entry.sido) button.focus({preventScroll: true});
    }
    const ticks = element('div', '', 'axis-ticks');
    for (let i = 0; i <= 4; i++) {
      const value = i * max / 4;
      ticks.append(element('span', isBooks && value ? count(value / 10_000) + '만' : count(value)));
    }
    $('chart-axis').replaceChildren(ticks, element('div', isBooks ? '장서 수 (권)' : '도서관 수 (곳)', 'axis-unit'));
  }

  function showDetails(row) {
    $('detail-title').textContent = row.name;
    $('detail-body').replaceChildren(facts(row));
    const show = $('show-location');
    show.disabled = !row.location || !map;
    show.textContent = !row.location ? '위치 정보 없음' : map ? '지도에서 보기' : '지도 사용 불가';
    show.onclick = () => {
      dialog.close();
      $('map-section').scrollIntoView({block: 'start'});
      $('map').querySelector('canvas')?.focus({preventScroll: true});
      map.locate(row);
    };
    dialog.showModal();
  }

  function renderResults() {
    const start = page * pageSize;
    const pageCount = Math.ceil(filtered.length / pageSize);
    const table = $('results');
    table.replaceChildren();
    for (const row of filtered.slice(start, start + pageSize)) {
      const tr = element('tr');
      const nameCell = element('td');
      const nameButton = element('button', row.name, 'result-name');
      nameButton.type = 'button';
      nameButton.addEventListener('click', () => showDetails(row));
      const location = [row.sido, row.sigungu].filter(Boolean).join(' ');
      nameCell.append(nameButton, element('span', location, 'result-region'));
      tr.append(nameCell, element('td', location, 'region-col'), element('td', row.type || '—', 'type-col'), element('td', books(row.bookCount), 'numeric'));
      table.append(tr);
    }
    if (!filtered.length) {
      const tr = element('tr');
      const cell = element('td', '조건에 맞는 도서관이 없습니다.', 'empty');
      cell.colSpan = 4;
      tr.append(cell);
      table.append(tr);
    }
    $('result-status').textContent = (region.value || '전국') + ' · ' + count(filtered.length) + '곳';
    $('pagination').hidden = pageCount < 2;
    $('previous').disabled = page === 0;
    $('next').disabled = page + 1 >= pageCount;
    $('pages').textContent = (page + 1) + ' / ' + count(pageCount);
  }

  function fit(scope = 'results') {
    const useRegion = scope === 'region' || (region.value && !filtered.some((row) => row.location));
    const locations = useRegion && region.value ? libraries.filter((row) => row.sido === region.value) : filtered;
    const nationwide = !region.value && (useRegion || !normalize(search.value));
    map?.fit(locations, nationwide);
  }

  function applyFilters(scope) {
    const query = normalize(search.value);
    filtered = searchable
      .filter(({row, name}) => (!region.value || row.sido === region.value) && name.includes(query))
      .map(({row}) => row);
    page = 0;
    const mapped = filtered.filter((row) => row.location).length;
    const omitted = filtered.length - mapped;
    const suffix = omitted ? ' · 위치 정보 없음 ' + count(omitted) + '곳' : '';
    $('map-status').textContent = (map ? '지도에 ' + count(mapped) + '곳 표시' : '좌표가 있는 도서관 ' + count(mapped) + '곳') + suffix;
    map?.show(filtered);
    if (scope) fit(scope);
    renderResults();
  }

  for (const button of metricControls) {
    button.addEventListener('click', () => {
      metric = button.dataset.metric;
      for (const option of metricControls) option.setAttribute('aria-pressed', String(option === button));
      renderChart();
    });
  }
  region.addEventListener('change', () => {
    renderChart();
    applyFilters('region');
  });
  search.addEventListener('input', (event) => {
    if (!event.isComposing) applyFilters('results');
  });
  search.addEventListener('compositionend', () => applyFilters('results'));
  $('search-form').addEventListener('submit', (event) => {
    event.preventDefault();
    applyFilters('results');
  });
  $('fit-map').addEventListener('click', () => fit());
  $('previous').addEventListener('click', () => {
    page--;
    renderResults();
  });
  $('next').addEventListener('click', () => {
    page++;
    renderResults();
  });

  renderChart();
  applyFilters();
}

try {
  const [data, boundary] = await Promise.all([fetchJson('libraries.json'), fetchJson('korea.geojson')]);
  start(data, boundary);
} catch (error) {
  $('load-error').hidden = false;
  console.error(error);
}
