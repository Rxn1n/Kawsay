import { birthDateFromAge, ageFromBirthDate } from '../../core/dateUtils';
import { formatLongDate, formatShortDate } from '../format';
import { defaultMealType, nutrientsForGrams, parseDecimal, stepGrams } from '../nutrition';

describe('Utilidades de nutrición', () => {
  const pollo = { kcal100g: 165, protein100g: 31, carbs100g: 0, fat100g: 3.6 };

  test('escala nutrientes por gramos', () => {
    expect(nutrientsForGrams(pollo, 150)).toEqual({ kcal: 248, proteinG: 46.5, carbsG: 0, fatG: 5.4 });
    expect(nutrientsForGrams(pollo, 0).kcal).toBe(0);
  });

  test('acepta coma o punto decimal', () => {
    expect(parseDecimal('72,5')).toBe(72.5);
    expect(parseDecimal('72.5')).toBe(72.5);
    expect(parseDecimal('80')).toBe(80);
    expect(Number.isNaN(parseDecimal(''))).toBe(true);
    expect(Number.isNaN(parseDecimal('7a'))).toBe(true);
  });

  test('botones rápidos de gramos no bajan del mínimo', () => {
    expect(stepGrams(30, -50)).toBe(5);
    expect(stepGrams(100, 50)).toBe(150);
    expect(stepGrams(Number.NaN, 50)).toBe(50);
  });

  test('sugiere la comida según la hora', () => {
    expect(defaultMealType(new Date(2026, 10, 29, 8, 0))).toBe('breakfast');
    expect(defaultMealType(new Date(2026, 10, 29, 13, 0))).toBe('lunch');
    expect(defaultMealType(new Date(2026, 10, 29, 17, 0))).toBe('snack');
    expect(defaultMealType(new Date(2026, 10, 29, 21, 0))).toBe('dinner');
  });
});

describe('Fechas', () => {
  test('fecha de nacimiento desde la edad', () => {
    expect(birthDateFromAge(30, '2026-11-29')).toBe('1996-11-29');
    expect(birthDateFromAge(1, '2028-02-29')).toBe('2027-02-28');
    expect(ageFromBirthDate(birthDateFromAge(30, '2026-11-29'), '2026-11-29')).toBe(30);
  });

  test('formatos en español', () => {
    expect(formatLongDate('2026-11-29')).toBe('domingo, 29 de noviembre');
    expect(formatShortDate('2026-01-05')).toBe('5 ene');
  });
});
