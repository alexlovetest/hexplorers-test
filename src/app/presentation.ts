export const PRESENTATION_IDLE_MS = 4000;

export function watchPresentationActivity(target: EventTarget, show: (visible: boolean) => void) {
  const events = ['pointermove', 'pointerdown', 'wheel', 'keydown', 'focusin'] as const;
  let timer: ReturnType<typeof setTimeout>;
  const reveal = () => {
    show(true);
    clearTimeout(timer);
    timer = setTimeout(() => show(false), PRESENTATION_IDLE_MS);
  };
  for (const event of events) target.addEventListener(event, reveal, { passive: true });
  reveal();
  return () => {
    clearTimeout(timer);
    for (const event of events) target.removeEventListener(event, reveal);
  };
}

let fullscreenRun = 0;

/** The document contains both the board canvas and the UI across the lobby-to-game transition. */
export async function togglePresentationFullscreen(doc: Document) {
  const run = ++fullscreenRun;
  if (doc.fullscreenElement === doc.documentElement) return doc.exitFullscreen();
  await doc.documentElement.requestFullscreen();
  if (run !== fullscreenRun && doc.fullscreenElement === doc.documentElement) await doc.exitFullscreen();
}

export function endPresentationFullscreen(doc: Document) {
  fullscreenRun++;
  if (doc.fullscreenElement === doc.documentElement) void doc.exitFullscreen().catch(() => {});
}

/** Hold while visible, reacquire on return, and release even if a request outlives the view. */
export function keepScreenAwake(doc: Document, wakeLock?: Pick<WakeLock, 'request'>) {
  if (!wakeLock) return;
  let lock: WakeLockSentinel | undefined;
  let pending = false;
  let active = true;
  const release = () => {
    const current = lock;
    lock = undefined;
    void current?.release().catch(() => {});
  };
  const sync = async () => {
    if (doc.visibilityState !== 'visible') return release();
    if (!active || pending || lock) return;
    pending = true;
    try {
      const next = await wakeLock.request('screen');
      if (!active || doc.visibilityState !== 'visible') {
        void next.release().catch(() => {});
        return;
      }
      if (next.released) return;
      lock = next;
      next.addEventListener('release', () => {
        if (lock === next) lock = undefined;
      }, { once: true });
    } catch {
      // Browser policy or power saving can refuse the lock; the projection continues.
    } finally {
      pending = false;
    }
  };
  doc.addEventListener('visibilitychange', sync);
  void sync();
  return () => {
    active = false;
    doc.removeEventListener('visibilitychange', sync);
    release();
  };
}
