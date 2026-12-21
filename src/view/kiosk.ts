// Wall-display (kiosk) mode: the same scene, fullscreen, no chrome, no
// interaction. Toggled with `k` or `?kiosk=1`; `Esc` exits.

// A wall display reloads gently every few hours so it never accumulates drift.
const RELOAD_MS = 6 * 60 * 60 * 1000;
// The cursor hides after this long without movement.
const IDLE_MS = 3_000;

let kiosk = false;
let reloadTimer: ReturnType<typeof setTimeout> | undefined;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

function goFullscreen(on: boolean) {
  // Fullscreen needs a user gesture; a ?kiosk=1 load may not have one, so a
  // rejection here is expected and harmless — a later gesture grants it.
  const attempt = on
    ? document.documentElement.requestFullscreen?.()
    : document.exitFullscreen?.();
  attempt?.catch(() => {});
}

function clear(timer: ReturnType<typeof setTimeout> | undefined) {
  if (timer !== undefined) clearTimeout(timer);
}

function wake() {
  document.body.classList.remove('idle');
  clear(idleTimer);
  if (kiosk) {
    idleTimer = setTimeout(() => document.body.classList.add('idle'), IDLE_MS);
  }
}

function setKiosk(on: boolean) {
  kiosk = on;
  if (on) {
    goFullscreen(true);
    clear(reloadTimer);
    reloadTimer = setTimeout(() => location.reload(), RELOAD_MS);
    wake();
  } else {
    goFullscreen(false);
    clear(reloadTimer);
    clear(idleTimer);
    document.body.classList.remove('idle');
  }
}

/** Whether the wall is looking — the view lets the detail retreat when it
 *  is (flows.md: kiosk mode has no chrome and no interaction). */
export function isKiosk(): boolean {
  return kiosk;
}

export function initKiosk() {
  // A keypress or click is a gesture, so it can grant the fullscreen that a
  // ?kiosk=1 load could not.
  const grant = () => {
    if (kiosk && !document.fullscreenElement) goFullscreen(true);
  };

  document.addEventListener('keydown', (event) => {
    if (event.key === 'k' || event.key === 'K') {
      setKiosk(!kiosk);
    } else if (event.key === 'Escape') {
      if (kiosk) setKiosk(false);
    } else {
      grant();
    }
  });
  document.addEventListener('click', grant);
  document.addEventListener('mousemove', wake);

  if (new URLSearchParams(location.search).get('kiosk') === '1') {
    setKiosk(true);
  }
}