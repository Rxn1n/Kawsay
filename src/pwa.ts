import { registerSW } from 'virtual:pwa-register';

/**
 * Registra el service worker generado por vite-plugin-pwa:
 * precachea la app para que abra sin conexión y se actualiza sola
 * (registerType: 'autoUpdate') cuando se publica una versión nueva.
 */
export function setupPwa(): void {
  if (!('serviceWorker' in navigator)) return;
  registerSW({
    immediate: true,
    onRegisterError(error: unknown) {
      console.warn('No se pudo registrar el service worker', error);
    },
  });
}
