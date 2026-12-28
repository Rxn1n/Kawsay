import { db as appDb, type Db } from './db';

/**
 * Safari en iPhone a veces pierde la conexión con IndexedDB cuando la PWA
 * pasa a segundo plano, abre la cámara o se queda sin memoria (p. ej. tras
 * cargar un modelo de visión). Desde ese momento las escrituras fallan con
 * "UnknownError: Connection to Indexed Database server lost" o se quedan
 * colgadas sin responder nunca. Aquí detectamos ese estado, reabrimos la
 * conexión y reintentamos una vez.
 */

const LOST_RE =
  /connection to indexed database server lost|database connection is closing|connection was closed|databaseclosed|invalidstate|unknownerror|backing store|internal error opening|timeouterror|no respondió/i;

export class DbTimeoutError extends Error {
  constructor() {
    super('La base de datos local no respondió a tiempo.');
    this.name = 'TimeoutError';
  }
}

export function isConnectionLost(e: unknown, depth = 0): boolean {
  if (!e || typeof e !== 'object' || depth > 3) return false;
  const err = e as { name?: unknown; message?: unknown; inner?: unknown };
  const text = `${String(err.name ?? '')} ${String(err.message ?? '')}`;
  return LOST_RE.test(text) || isConnectionLost(err.inner, depth + 1);
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new DbTimeoutError()), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

const openings = new WeakMap<Db, Promise<void>>();

/** Cierra y vuelve a abrir la conexión (una sola reapertura a la vez). */
export function reconnect(database: Db = appDb): Promise<void> {
  let reopening = openings.get(database);
  if (!reopening) {
    reopening = (async () => {
      try {
        database.close({ disableAutoOpen: false });
      } catch {
        /* ya estaba cerrada */
      }
      await withTimeout(database.open().then(() => undefined), 8000);
    })().finally(() => {
      openings.delete(database);
    });
    openings.set(database, reopening);
  }
  return reopening;
}

/**
 * Ejecuta una operación de base de datos con límite de tiempo y, si la
 * conexión se perdió, la reabre y reintenta una sola vez.
 */
export async function resilient<T>(fn: () => Promise<T>, options: { database?: Db; timeoutMs?: number } = {}): Promise<T> {
  const { database = appDb, timeoutMs = 8000 } = options;
  try {
    return await withTimeout(fn(), timeoutMs);
  } catch (e) {
    if (isQuotaError(e) || !isConnectionLost(e)) throw e;
    await reconnect(database);
    try {
      return await withTimeout(fn(), timeoutMs);
    } catch (e2) {
      if (!isQuotaError(e2) && isConnectionLost(e2)) {
        throw new Error('Se perdió el acceso al almacenamiento local. Cierra Kawsay, vuelve a abrirla y revisa el último registro antes de repetirlo.');
      }
      throw e2;
    }
  }
}

/** Comprueba la conexión con una lectura mínima y la reabre si falló. */
export async function ensureConnection(database: Db = appDb): Promise<void> {
  try {
    await withTimeout(database.user_profile.count(), 3000);
  } catch (e) {
    if (isConnectionLost(e)) await reconnect(database).catch(() => undefined);
  }
}

/** Revisa la conexión cada vez que la app vuelve a primer plano. */
export function watchConnection(database: Db = appDb): () => void {
  let checking = false;
  const check = () => {
    if (checking || document.visibilityState !== 'visible') return;
    checking = true;
    void ensureConnection(database).finally(() => { checking = false; });
  };
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', check);
  window.addEventListener('focus', check);
  return () => {
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('pageshow', check);
    window.removeEventListener('focus', check);
  };
}

/** Mensaje legible para mostrar al usuario (incluye el tipo de error para diagnóstico). */
export function isQuotaError(e: unknown, depth = 0): boolean {
  if (!e || typeof e !== 'object' || depth > 4) return false;
  const err = e as { name?: string; inner?: unknown; cause?: unknown; failures?: unknown[] };
  return err.name === 'QuotaExceededError' || isQuotaError(err.inner, depth + 1) || isQuotaError(err.cause, depth + 1) ||
    (Array.isArray(err.failures) && err.failures.some(item => isQuotaError(item, depth + 1)));
}

export function describeError(e: unknown, fallback = 'No se pudo guardar.'): string {
  if (isQuotaError(e)) return 'No queda espacio suficiente. Exporta un respaldo si puedes y libera espacio en el dispositivo sin borrar los datos del sitio.';
  if (e instanceof Error) {
    const generic = e.name && !['Error', 'ValidationError', 'RangeError'].includes(e.name);
    return generic ? `${e.message} (${e.name})` : e.message || fallback;
  }
  return typeof e === 'string' && e ? e : fallback;
}
