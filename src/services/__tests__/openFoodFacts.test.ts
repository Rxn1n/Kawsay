import { OffError, isValidGtin, normalizeBarcode, parseOffProduct } from '../openFoodFacts';

describe('Códigos de barras', () => {
  test('valida dígito de control GTIN', () => {
    expect(isValidGtin('3017620422003')).toBe(true); // EAN-13
    expect(isValidGtin('3017620422004')).toBe(false);
    expect(isValidGtin('96385074')).toBe(true); // EAN-8
    expect(isValidGtin('036000291452')).toBe(true); // UPC-A
    expect(isValidGtin('12345')).toBe(false);
  });

  test('normaliza espacios y guiones', () => {
    expect(normalizeBarcode(' 301 7620-422003 ')).toBe('3017620422003');
  });
});

describe('Respuesta de Open Food Facts', () => {
  const ok = {
    status: 1,
    product: {
      product_name: 'Hazelnut spread',
      product_name_es: 'Crema de avellanas',
      brands: 'Marca X, Otra',
      serving_size: '15 g',
      serving_quantity: 15,
      nutriments: {
        'energy-kcal_100g': 539,
        proteins_100g: 6.3,
        carbohydrates_100g: 57.5,
        fat_100g: 30.9,
        fiber_100g: '3,4',
      },
    },
  };

  test('convierte a alimento del catálogo con porción', () => {
    const f = parseOffProduct(ok, '3017620422003');
    expect(f.name).toBe('Crema de avellanas');
    expect(f.brand).toBe('Marca X');
    expect(f.kcal100g).toBe(539);
    expect(f.fiber100g).toBe(3.4);
    expect(f.portions?.[0]).toEqual({ label: '1 porción (15 g)', grams: 15 });
    expect(f.source).toBe('open_food_facts');
  });

  test('calcula kcal desde kJ si falta', () => {
    const json = {
      status: 1,
      product: { product_name: 'X', nutriments: { energy_100g: 418.4, proteins_100g: 1, carbohydrates_100g: 20, fat_100g: 1 } },
    };
    expect(parseOffProduct(json, '96385074').kcal100g).toBe(100);
  });

  test('errores claros si no existe o no tiene nutrición', () => {
    expect(() => parseOffProduct({ status: 0 }, '96385074')).toThrow(OffError);
    expect(() =>
      parseOffProduct({ status: 1, product: { product_name: 'X', nutriments: {} } }, '96385074'),
    ).toThrow(OffError);
  });
});
