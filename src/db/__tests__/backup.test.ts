import { BackupError, countBackupRows, createBackup, parseBackup, resetAllData, restoreBackup } from '../backup';
import { getLatestWeight, getProfile, saveNewProfile, searchFoods, setFavorite, upsertWeight } from '../repositories';
import { DISHES } from '../../data/dishes';
import { createInitializedDb } from '../testing/testDb';

async function seedUserData() {
  const db = await createInitializedDb();
  await saveNewProfile(db, {
    sex: 'male', birthDate: '1990-01-15', heightCm: 178, activityLevel: 'moderate', goal: 'bulk',
    goalStartedOn: '2026-11-01',
  });
  await upsertWeight(db, '2026-11-29', 75.3);
  const arroz = (await searchFoods(db, 'arroz'))[0]!;
  await setFavorite(db, arroz.id, true);
  return db;
}

describe('Respaldo JSON', () => {
  test('exportar → borrar → importar recupera los datos', async () => {
    const db = await seedUserData();
    const backup = parseBackup(JSON.stringify(await createBackup(db)));
    expect(countBackupRows(backup)).toBe(22 + DISHES.length); // 20 alimentos + platos + perfil + peso

    await resetAllData(db);
    expect(await getProfile(db)).toBeNull();
    expect(await searchFoods(db, '', 1000)).toHaveLength(20 + DISHES.length); // catálogo resembrado

    const { rows } = await restoreBackup(db, backup);
    expect(rows).toBe(22 + DISHES.length);
    expect((await getProfile(db))?.goal).toBe('bulk');
    expect((await getLatestWeight(db))?.weightKg).toBe(75.3);
    expect((await searchFoods(db, 'arroz'))[0]?.isFavorite).toBe(true);
  });

  test('una restauración fallida no borra los datos actuales', async () => {
    const db = await seedUserData();
    const backup = await createBackup(db);
    backup.tables.weight_logs.push({ logged_on: '2026-11-30', weight_kg: 5 }); // viola CHECK
    await expect(restoreBackup(db, backup)).rejects.toThrow();
    expect((await getLatestWeight(db))?.weightKg).toBe(75.3);
  });

  test('rechaza archivos que no son respaldos válidos', () => {
    expect(() => parseBackup('no es json')).toThrow(BackupError);
    expect(() => parseBackup('{"app":"otra"}')).toThrow(BackupError);
    expect(() => parseBackup('{"app":"kawsay","schemaVersion":999,"tables":{}}')).toThrow(BackupError);
  });

  test('acepta respaldos de la versión nativa (FitLocal)', () => {
    expect(parseBackup('{"app":"fitlocal","schemaVersion":1,"tables":{}}').tables.weight_logs).toEqual([]);
  });

  test('ignora columnas desconocidas', async () => {
    const db = await seedUserData();
    const backup = await createBackup(db);
    backup.tables.weight_logs[0]!['columna_rara'] = 'x';
    await expect(restoreBackup(db, backup)).resolves.toEqual({ rows: 22 + DISHES.length });
  });
});
