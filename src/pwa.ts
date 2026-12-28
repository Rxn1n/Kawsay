import { registerSW } from 'virtual:pwa-register';
import { whileVisible } from './lib/lifecycle';

export type UpdateStatus = 'idle' | 'checking' | 'current' | 'ready' | 'applying' | 'offline' | 'failed' | 'unsupported' | 'changed';
let status: UpdateStatus = 'idle';
let installed: ServiceWorkerRegistration | undefined;
let applying = false;
let lastCheck = 0;
const listeners = new Set<() => void>();
export function subscribeUpdates(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const updateStatus = () => status;
function publish(next: UpdateStatus) {
  status = next;
  listeners.forEach(fn => fn());
}

export async function checkUpdate() {
  const registration = installed;
  if (applying || status === 'checking' || status === 'changed') return;
  if (!registration) return publish('serviceWorker' in navigator ? 'failed' : 'unsupported');
  if (registration.waiting) return publish('ready');
  if (navigator.onLine === false) return publish('offline');
  publish('checking');
  lastCheck = Date.now();
  try {
    await registration.update();
    if (updateStatus() !== 'checking') return;
    if (registration.waiting) return publish('ready');
    const worker = registration.installing;
    if (!worker) return publish('current');
    const observe = () => {
      if (worker.state === 'installed' || worker.state === 'activated' || worker.state === 'redundant') {
        worker.removeEventListener('statechange', observe);
        if (updateStatus() === 'checking') publish(worker.state === 'redundant' ? 'failed' :
          registration.waiting || worker.state === 'installed' ? 'ready' : 'current');
      }
    };
    worker.addEventListener('statechange', observe);
    observe();
  } catch { if (updateStatus() === 'checking') publish('failed'); }
}

/** Solo recarga la pestaña que acepta aplicar el cambio. */
export function applyUpdate() {
  if (applying) return;
  if (status === 'changed') return window.location.reload();
  const waiting = installed?.waiting;
  if (!waiting) return void checkUpdate();
  applying = true;
  publish('applying');
  try {
    waiting.postMessage({ type: 'SKIP_WAITING' });
    setTimeout(() => {
      if (!applying) return;
      applying = false;
      publish(installed?.waiting ? 'ready' : 'changed');
    }, 15000);
  } catch { applying = false; publish('failed'); }
}

export function setupPwa(): void {
  if (!('serviceWorker' in navigator)) return publish('unsupported');
  let controlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (applying) return window.location.reload();
    if (controlled) publish('changed');
    controlled = true;
  });
  registerSW({
    immediate: true,
    onNeedReload() { /* El evento controllerchange gestiona la confirmación. */ },
    onNeedRefresh() { if (!applying) publish('ready'); },
    onRegisteredSW(_url, registration) {
      if (!registration) return publish('failed');
      installed = registration;
      if (registration.waiting) publish('ready');
      lastCheck = Date.now();
      whileVisible(() => {
        const check = () => {
          if (navigator.onLine !== false && Date.now() - lastCheck >= 30 * 60000) void checkUpdate();
        };
        check();
        const timer = window.setInterval(check, 30 * 60000);
        window.addEventListener('online', check);
        return () => { window.clearInterval(timer); window.removeEventListener('online', check); };
      });
    },
    onRegisterError() { publish('failed'); },
  });
}