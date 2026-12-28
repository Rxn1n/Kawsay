import { assessScan } from '../../core/scan';
import { ellipsePerimeter } from '../../core/anthropometry';
import { cleanPredictions, translateFoodLabel } from '../foodClassifier';
import { LM, fromPoseLandmarkerResult, measureSilhouette, type DetectedPose, type Landmark } from '../poseSilhouette';

describe('Clasificador de comida', () => {
  test('limpia categorías de MediaPipe: sin fondo, ordenadas y top-3', () => {
    const top = cleanPredictions([
      { index: 0, categoryName: '__background__', score: 0.9 },
      { index: 5, categoryName: 'Steamed rice', score: 0.2 },
      { index: 7, categoryName: 'Grilled chicken', score: 0.5 },
      { index: 9, categoryName: 'Salad', score: 0.1 },
      { index: 11, categoryName: 'Soup', score: 0.05 },
      { index: 12, categoryName: 'Noise', score: 0.01 },
    ]);
    expect(top.map((t) => t.label)).toEqual(['Grilled chicken', 'Steamed rice', 'Salad']);
  });

  test('traduce etiquetas para buscar en el catálogo', () => {
    const chicken = translateFoodLabel('Grilled chicken breast');
    expect(chicken.terms).toContain('pollo');
    expect(chicken.terms).toContain('pechuga');
    expect(translateFoodLabel('Granny Smith').query).toBe('manzana');
    expect(translateFoodLabel('Tiramisu').translated).toBe(false);
  });
});

/**
 * Silueta sintética en "A" dibujada en una máscara de `width × height`.
 * Las medidas reales en píxeles: cuello 14, cintura 44, cadera 52, altura 214.
 */
function syntheticPose(width = 256, height = 256, dx = 0, dy = 0): DetectedPose {
  const data = new Float32Array(width * height);
  const fill = (x0: number, x1: number, y0: number, y1: number) => {
    for (let y = y0 + dy; y <= y1 + dy; y++) for (let x = x0 + dx; x <= x1 + dx; x++) data[y * width + x] = 1;
  };
  for (let y = 26; y <= 54; y++) for (let x = 114; x <= 142; x++) if ((x - 128) ** 2 + (y - 40) ** 2 <= 196) data[(y + dy) * width + x + dx] = 1;
  fill(121, 134, 54, 64); // cuello: 14 px
  fill(98, 157, 64, 85); // pecho: 60 px
  fill(103, 152, 86, 109);
  fill(106, 149, 110, 127); // cintura: 44 px
  fill(102, 153, 128, 150); // cadera: 52 px
  fill(107, 124, 151, 240); // piernas
  fill(131, 148, 151, 240);
  fill(85, 92, 66, 140); // brazos separados
  fill(163, 170, 66, 140);

  const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.99 }));
  const set = (i: number, x: number, y: number) => {
    lm[i] = { x: (x + dx) / width, y: (y + dy) / height, z: 0, visibility: 0.99 };
  };
  set(LM.nose, 128, 38);
  set(LM.leftShoulder, 105, 68);
  set(LM.rightShoulder, 151, 68);
  set(LM.leftWrist, 88, 138);
  set(LM.rightWrist, 167, 138);
  set(LM.leftHip, 115, 140);
  set(LM.rightHip, 141, 140);
  set(LM.leftAnkle, 116, 236);
  set(LM.rightAnkle, 140, 236);
  return { landmarks: lm, mask: { data, width, height } };
}

describe('Silueta MediaPipe', () => {
  test('mide cuello, cintura, cadera y altura (máscara cuadrada)', () => {
    const r = measureSilhouette(syntheticPose(), 'male');
    expect(r.issues).toEqual([]);
    expect(r.measurements!.neckWidthPx).toBeCloseTo(14, 0);
    expect(r.measurements!.waistWidthPx).toBeCloseTo(44, 0);
    expect(r.measurements!.hipWidthPx).toBeCloseTo(52, 0);
    // La fila 26 solo tiene 1 píxel (punta del círculo): se exige ≥ 2, así que empieza en 27.
    expect(r.measurements!.bodyHeightPx).toBe(214);
  });

  test('funciona igual con máscaras rectangulares (foto vertical)', () => {
    const r = measureSilhouette(syntheticPose(300, 420, 22, 60), 'female');
    expect(r.ok).toBe(true);
    expect(r.measurements!.waistWidthPx).toBeCloseTo(44, 0);
    expect(r.measurements!.bodyHeightPx).toBe(214);
    expect(r.guides!.hip.y).toBeGreaterThan(r.guides!.waist.y);
  });

  test('detecta brazos pegados al cuerpo', () => {
    const pose = syntheticPose();
    const m = pose.mask!;
    for (let y = 66; y <= 140; y++) for (let x = 93; x <= 106; x++) m.data[y * m.width + x] = 1;
    pose.landmarks[LM.leftWrist] = { ...pose.landmarks[LM.leftWrist]!, x: 100 / 256 };
    expect(measureSilhouette(pose, 'male').issues.map((i) => i.code)).toContain('ARMS_TOUCHING');
  });

  test('detecta cuerpo cortado por el borde', () => {
    // Desplaza la silueta para que la cabeza toque el borde superior.
    const r = measureSilhouette(syntheticPose(256, 256, 0, -26), 'male');
    expect(r.issues.map((i) => i.code)).toContain('BODY_CUT');
  });

  test('rechaza tobillos no visibles', () => {
    const pose = syntheticPose();
    pose.landmarks[LM.leftAnkle] = { ...pose.landmarks[LM.leftAnkle]!, visibility: 0.1 };
    expect(measureSilhouette(pose, 'female').issues[0]?.code).toBe('LANDMARKS_NOT_VISIBLE');
  });

  test('si el runtime no informa visibilidad, asume visible', () => {
    const pose = fromPoseLandmarkerResult(
      Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0 })),
      null,
    );
    expect(pose.landmarks.every((l) => l.visibility === 1)).toBe(true);
  });
});

function profilePose() {
  const pose = syntheticPose();
  for (const i of [11, 12, 23, 24]) pose.landmarks[i]!.x = 0.5;
  for (const i of [15, 16]) pose.landmarks[i]!.y = 0.3;
  pose.landmarks[12]!.visibility = 0.1;
  return pose;
}

describe('Escáner frontal y lateral', () => {
  const front = measureSilhouette(syntheticPose(), 'male');
  const input = front.measurements!;
  const person = { sex: 'male', heightCm: 170 } as const;
  test('acepta un perfil con un hombro oculto, traslada niveles y conserva el cuello frontal', () => {
    const pose = profilePose();
    for (let y = 110; y <= 127; y++) {
      pose.mask!.data.fill(0, y * 256 + 106, y * 256 + 112);
      pose.mask!.data.fill(0, y * 256 + 144, y * 256 + 150);
    }
    const side = measureSilhouette(pose, 'male', input);
    expect(side.issues).toEqual([]);
    expect(side.guides?.neck).toBeNull();
    expect(side.measurements?.depthsPx?.waist).toBeCloseTo(32, 1);
    const result = assessScan(person, front, side, { neck: 1, waist: 1.1, hip: 1 });
    expect(result?.scan?.calibrated).toBe(false);
    expect(result?.estimate?.circumferences.waistCm).toBeCloseTo(ellipsePerimeter(44 * 170 / 214, 32 * 170 / 214), 1);
    expect(result?.scan?.neckCm).toBe(assessScan(person, front, null, null)?.scan?.neckCm);
    expect(assessScan(person, front, side, { neck: 1, waist: 1.01, hip: 1, view: 'dual' })?.scan?.calibrated).toBe(true);
  });
  test('compensa una escala lateral distinta', () => {
    const pose = profilePose();
    const data = new Float32Array(512 * 512);
    for (let i = 0; i < data.length; i++) data[i] = pose.mask!.data[Math.floor(i / 1024) * 256 + Math.floor(i % 512 / 2)]!;
    pose.mask = { width: 512, height: 512, data };
    const side = measureSilhouette(pose, 'male', input);
    expect(side.ok).toBe(true);
    expect(side.measurements?.depthsPx?.waist).toBeCloseTo(44, 0);
  });
  test('rechaza duplicar la frontal y permite recuperarla sin el perfil', () => {
    const side = measureSilhouette(syntheticPose(), 'male', input);
    expect(side.issues.map(i => i.code)).toContain('ORIENTATION');
    expect(assessScan(person, front, side, null)).toBeNull();
    expect(assessScan(person, front, null, null)?.estimate).toBeTruthy();
  });
  test('rechaza manos sobre la zona lateral de lectura', () => {
    const pose = profilePose();
    pose.landmarks[16]!.y = 0.5;
    expect(measureSilhouette(pose, 'male', input).issues.map(i => i.code)).toContain('ARMS_TOUCHING');
  });
  test('rechaza encuadre lejano y hombros inclinados', () => {
    expect(measureSilhouette(syntheticPose(300, 580, 0, 90), 'female').issues.map(i => i.code)).toContain('DISTANCE');
    const pose = syntheticPose();
    pose.landmarks[11]!.y += 0.07;
    expect(measureSilhouette(pose, 'female').issues.map(i => i.code)).toContain('POSTURE');
  });
  test('se recupera de máscara incompleta o puntos inválidos', () => {
    const pose = syntheticPose();
    pose.mask!.data = new Float32Array(1);
    expect(measureSilhouette(pose, 'male').ok).toBe(false);
    const other = syntheticPose();
    other.landmarks[23]!.y = Infinity;
    expect(measureSilhouette(other, 'male').ok).toBe(false);
  });
});
