import { todayLocalISODate } from '../core/dateUtils';
import { countBackupRows, createBackup, parseBackup, type BackupFile } from '../db/backup';
import type { Db } from '../db/db';

/**
 * Exporta el respaldo. En iPhone abre la hoja de compartir (Guardar en
 * Archivos, AirDrop, correo…); en otros navegadores lo descarga.
 */
export async function exportBackup(db: Db): Promise<{ rows: number; method: 'share' | 'download' }> {
  const backup = await createBackup(db);
  const name = `kawsay-${todayLocalISODate()}.kawsay-backup.json`;
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });

  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Respaldo de Kawsay' });
      return { rows: countBackupRows(backup), method: 'share' };
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') throw new Error('Exportación cancelada.');
      // Si compartir falla por otro motivo, se descarga.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { rows: countBackupRows(backup), method: 'download' };
}

/** Lee y valida un respaldo elegido con <input type="file"> (no lo aplica). */
export async function readBackupFile(file: File): Promise<BackupFile> {
  return parseBackup(await file.text());
}
