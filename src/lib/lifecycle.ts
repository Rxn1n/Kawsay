import { useEffect, useState } from 'react';

import { todayLocalISODate } from '../core/dateUtils';

/** Ocultar una pestaña y entrar en la caché de navegación son eventos distintos. */
export function watchActivity(change: (visible: boolean) => void) {
  let hiddenByPage = false;
  const refresh = () => change(!hiddenByPage && document.visibilityState !== 'hidden');
  const hide = () => { hiddenByPage = true; refresh(); };
  const show = () => { hiddenByPage = false; refresh(); };
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', show);
  document.addEventListener('visibilitychange', refresh);
  refresh();
  return () => {
    window.removeEventListener('pagehide', hide);
    window.removeEventListener('pageshow', show);
    document.removeEventListener('visibilitychange', refresh);
  };
}

/** Arranca un recurso visible y lo suelta antes de que el navegador congele la página. */
export function whileVisible(start: () => () => void) {
  let stop: (() => void) | undefined;
  const unsubscribe = watchActivity(visible => {
    if (visible) stop ??= start();
    else {
      stop?.();
      stop = undefined;
    }
  });
  return () => { unsubscribe(); stop?.(); };
}

export function untilTomorrow(now: Date): number {
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  return next.getTime() - now.getTime();
}

export function useLocalDay() {
  const [day, setDay] = useState(() => todayLocalISODate());
  useEffect(() => whileVisible(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      const now = new Date();
      setDay(todayLocalISODate(now));
      timer = setTimeout(refresh, untilTomorrow(now));
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', refresh);
    };
  }), []);
  return day;
}
