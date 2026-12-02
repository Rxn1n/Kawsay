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

let reopening: Promise<void> | null = null;

/** Cierra y vuelve a abrir la conexión (una sola reapertura a la vez). */
export function reconnect(database: Db = appDb): Promise<void> {
  if (!reopening) {
    reopening = (async () => {
      try {
        database.close({ disableAutoOpen: false });
      } catch {
        /* ya estaba cerrada */
      }
      await withTimeout(database.open().then(() => undefined), 8000);
    })().finally(() => {
      reopening = null;
    });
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
    if (!isConnectionLost(e)) throw e;
    await reconnect(database);
    try {
      return await withTimeout(fn(), timeoutMs);
    } catch (e2) {
      if (isConnectionLost(e2)) {
        throw new Error('Safari perdió el acceso a la base de datos local. Cierra Kawsay por completo (desliza hacia arriba en el selector de apps) y vuelve a abrirla; tus datos siguen guardados.');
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
  const check = () => {
    if (document.visibilityState === 'visible') void ensureConnection(database);
  };
  const onPageShow = () => void ensureConnection(database);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', onPageShow);
  window.addEventListener('focus', check);
  return () => {
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('pageshow', onPageShow);
    window.removeEventListener('focus', check);
  };
}

/** Mensaje legible para mostrar al usuario (incluye el tipo de error para diagnóstico). */
export function describeError(e: unknown, fallback = 'No se pudo guardar.'): string {
  if (e instanceof Error) {
    const generic = e.name && !['Error', 'ValidationError', 'RangeError'].includes(e.name);
    return generic ? `${e.message} (${e.name})` : e.message || fallback;
  }
  return typeof e === 'string' && e ? e : fallback;
}
