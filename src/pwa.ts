import { registerSW } from 'virtual:pwa-register';

/**
 * Registra el service worker generado por vite-plugin-pwa: precachea la app
 * para que abra sin conexión y se actualiza sola cuando se publica una
 * versión nueva.
 *
 * En iPhone la PWA instalada casi nunca se recarga, así que buscamos
 * actualizaciones cada vez que vuelve a primer plano y activamos la nueva
 * versión en cuanto está lista (sin esto podía quedarse "esperando" para
 * siempre y seguir ejecutando código viejo).
 */
export function setupPwa(): void {
  if (!('serviceWorker' in navigator)) return;
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      void updateSW(true);
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      // Una versión que quedó en espera de un despliegue anterior.
      if (registration.waiting) void updateSW(true);
      let last = Date.now();
      const check = () => {
        if (document.visibilityState !== 'visible' || Date.now() - last < 60_000) return;
        last = Date.now();
        registration.update().catch(() => undefined);
      };
      document.addEventListener('visibilitychange', check);
      window.setInterval(check, 30 * 60_000);
    },
    onRegisterError(error: unknown) {
      console.warn('No se pudo registrar el service worker', error);
    },
  });
}
