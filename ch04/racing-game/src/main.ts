import './style.css';
import { createRace, drive, TOTAL_LAPS } from './race.ts';
import { createView } from './view.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#track')!;
const lap = document.querySelector('#lap')!;
const time = document.querySelector('#time')!;
const notice = document.querySelector('#notice')!;
const result = document.querySelector<HTMLElement>('#result')!;
const finalTime = document.querySelector('#final-time')!;
const retry = document.querySelector<HTMLButtonElement>('#retry')!;

function formatTime(ms: number) {
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor(ms / 1000) % 60;
  const milliseconds = Math.floor(ms) % 1000;
  return [minutes, seconds].map(value => String(value).padStart(2, '0')).join(':')
    + '.' + String(milliseconds).padStart(3, '0');
}

function startGame(view: ReturnType<typeof createView>) {
  let race = createRace();
  const keys = new Set<string>();
  const arrows = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  const step = 1 / 120;
  let previous = performance.now();
  let accumulator = 0;
  let countdownUntil = 0;
  let recoveredUntil = 0;
  let snap = true;

  function clearInput() {
    keys.clear();
    accumulator = 0;
    previous = performance.now();
  }
  window.addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', clearInput);

  window.addEventListener('keydown', event => {
    if (!arrows.includes(event.key) || race.status === 'finished') return;
    event.preventDefault();
    if (race.status === 'ready' && event.key === 'ArrowUp' && !event.repeat) {
      race.status = 'countdown';
      countdownUntil = performance.now() + 3000;
    }
    keys.add(event.key);
  });
  window.addEventListener('keyup', event => keys.delete(event.key));

  retry.addEventListener('click', () => {
    race = createRace();
    result.hidden = true;
    recoveredUntil = 0;
    snap = true;
    clearInput();
  });

  function frame(now: number) {
    const dt = Math.max(0, Math.min((now - previous) / 1000, .1));
    previous = now;
    if (race.status === 'countdown' && now >= countdownUntil) {
      race.status = 'running';
      race.startedAt = now;
      accumulator = 0;
    } else if (race.status === 'running') {
      accumulator += dt;
      const controls = {
        accelerate: keys.has('ArrowUp'),
        brake: keys.has('ArrowDown'),
        left: keys.has('ArrowLeft'),
        right: keys.has('ArrowRight'),
      };
      while (accumulator >= step && race.status === 'running') {
        accumulator -= step;
        if (drive(race, controls, step, now - accumulator * 1000) === 'recovered') {
          recoveredUntil = now + 1800;
          snap = true;
        }
      }
    }

    const elapsed = race.status === 'finished' ? race.finishedAt - race.startedAt
      : race.status === 'running' ? now - race.startedAt : 0;
    lap.textContent = Math.min(race.laps + 1, TOTAL_LAPS) + ' / ' + TOTAL_LAPS;
    time.textContent = formatTime(elapsed);

    const message = race.status === 'ready' ? '↑ 키를 눌러 출발'
      : race.status === 'countdown' ? String(Math.min(3, Math.ceil((countdownUntil - now) / 1000)))
      : race.status === 'running' && now < recoveredUntil ? '트랙 이탈 · 체크포인트로 복귀' : '';
    if (notice.textContent !== message) notice.textContent = message;
    notice.classList.toggle('countdown', race.status === 'countdown');
    notice.toggleAttribute('hidden', !message);

    if (race.status === 'finished' && result.hidden) {
      finalTime.textContent = formatTime(elapsed);
      result.hidden = false;
      retry.focus();
    }

    view.draw(race, dt, snap);
    snap = false;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

try {
  startGame(createView(canvas));
} catch (error) {
  notice.textContent = '3D 화면을 열 수 없습니다. WebGL을 지원하는 브라우저에서 다시 시도해 주세요.';
  notice.classList.add('error');
  console.error(error);
}
