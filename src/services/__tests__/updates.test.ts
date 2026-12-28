import { afterEach, expect, it, vi } from 'vitest';

const { register } = vi.hoisted(() => ({ register: vi.fn() }));
vi.mock('virtual:pwa-register', () => ({ registerSW: register }));
vi.mock('../../lib/lifecycle', () => ({ whileVisible: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.resetModules();
});

async function tab() {
  vi.useFakeTimers();
  const reload = vi.fn();
  const serviceWorker = Object.assign(new EventTarget(), { controller: {} });
  const navigator = { serviceWorker, onLine: true };
  vi.stubGlobal('navigator', navigator);
  vi.stubGlobal('window', { location: { reload } });
  const api = await import('../../pwa');
  api.setupPwa();
  const callbacks = register.mock.calls[0]![0];
  const worker = { postMessage: vi.fn() };
  const registration = { waiting: null as typeof worker | null, update: vi.fn() };
  callbacks.onRegisteredSW('/sw.js', registration);
  const changed = () => serviceWorker.dispatchEvent(new Event('controllerchange'));
  return { api, navigator, reload, registration, worker, changed, callbacks };
}
it('espera la decisión antes de activar la actualización y recargar', async () => {
  const { api, reload, registration, worker, changed, callbacks } = await tab();
  registration.waiting = worker;
  callbacks.onNeedRefresh();
  expect(api.updateStatus()).toBe('ready');
  expect(worker.postMessage).not.toHaveBeenCalled();
  api.applyUpdate();
  api.applyUpdate();
  expect(worker.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'SKIP_WAITING' });
  callbacks.onNeedReload();
  expect(reload).not.toHaveBeenCalled();
  changed();
  expect(reload).toHaveBeenCalledTimes(1);
});
it('conserva la edición si otra ventana actualiza', async () => {
  const { api, reload, changed, callbacks } = await tab();
  changed();
  callbacks.onNeedReload();
  expect(api.updateStatus()).toBe('changed');
  expect(reload).not.toHaveBeenCalled();
  api.applyUpdate();
  expect(reload).toHaveBeenCalledTimes(1);
});
it('no consulta la red sin conexión y permite comprobar después', async () => {
  const { api, navigator, registration } = await tab();
  navigator.onLine = false;
  await api.checkUpdate();
  expect(api.updateStatus()).toBe('offline');
  expect(registration.update).not.toHaveBeenCalled();
  navigator.onLine = true;
  await api.checkUpdate();
  expect(api.updateStatus()).toBe('current');
  expect(registration.update).toHaveBeenCalledTimes(1);
});
