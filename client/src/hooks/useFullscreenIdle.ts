import { useEffect, useState } from 'react';

const IDLE_MS = 3000;
const ACTIVITY_EVENTS = ['pointermove', 'pointerdown', 'wheel', 'keydown', 'fullscreenchange'];

type FullscreenTarget = EventTarget & Pick<Document, 'fullscreenElement'>;

/** Report true after `idleMs` without input in full screen, false on the next input or on exit. */
export function watchFullscreenIdle(
  target: FullscreenTarget,
  onChange: (idle: boolean) => void,
  idleMs = IDLE_MS,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onActivity = () => {
    clearTimeout(timer);
    onChange(false);
    if (target.fullscreenElement) timer = setTimeout(() => onChange(true), idleMs);
  };
  for (const event of ACTIVITY_EVENTS) target.addEventListener(event, onActivity, true);
  return () => {
    clearTimeout(timer);
    for (const event of ACTIVITY_EVENTS) target.removeEventListener(event, onActivity, true);
  };
}

export function useFullscreenIdle(): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => watchFullscreenIdle(document, setIdle), []);
  return idle;
}
