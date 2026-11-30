/** Detección de plataforma para la PWA en iPhone. */

export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  // iPadOS se presenta como Mac con pantalla táctil.
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** true si la app está abierta desde la pantalla de inicio (modo standalone). */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

/**
 * Pide almacenamiento persistente para que el navegador no borre IndexedDB
 * por falta de espacio. En iOS las apps instaladas ya tienen almacenamiento propio.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
