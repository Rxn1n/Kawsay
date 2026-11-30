import type { BiologicalSex } from '../core/types';

/**
 * Mide la silueta frontal a partir del resultado de MediaPipe Pose Landmarker
 * (33 puntos normalizados + máscara de segmentación del tamaño de la imagen)
 * para estimar circunferencias de cuello, cintura y cadera.
 * Código puro: no depende del navegador y se prueba con siluetas sintéticas.
 */

export const LM = {
  nose: 0,
  leftShoulder: 11,
  rightShoulder: 12,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftAnkle: 27,
  rightAnkle: 28,
} as const;

export interface Landmark {
  /** Coordenadas normalizadas 0–1 respecto al ancho y alto de la imagen. */
  x: number;
  y: number;
  z: number;
  visibility: number;
}

export interface SegmentationMask {
  /** Probabilidades 0–1, fila a fila (width × height). */
  data: Float32Array;
  width: number;
  height: number;
}

export interface DetectedPose {
  landmarks: Landmark[];
  mask: SegmentationMask | null;
}

/**
 * Adapta el resultado de MediaPipe. Si el runtime no informa visibilidad
 * (todas en 0), se asume visible y se confía en la detección de presencia.
 */
export function fromPoseLandmarkerResult(
  landmarks: readonly { x: number; y: number; z: number; visibility?: number }[],
  mask: SegmentationMask | null,
): DetectedPose {
  const noVisibility = landmarks.every((l) => !l.visibility);
  return {
    landmarks: landmarks.map((l) => ({ x: l.x, y: l.y, z: l.z, visibility: noVisibility ? 1 : (l.visibility ?? 0) })),
    mask,
  };
}

// ───────────────────────────── Medición ─────────────────────────────

export type SilhouetteIssueCode =
  | 'NO_PERSON'
  | 'LANDMARKS_NOT_VISIBLE'
  | 'NO_MASK'
  | 'BODY_CUT'
  | 'ARMS_TOUCHING'
  | 'IMPLAUSIBLE';

export interface SilhouetteIssue {
  code: SilhouetteIssueCode;
  message: string;
}

export interface GuideLine {
  /** Coordenadas normalizadas 0–1 de la imagen. */
  y: number;
  left: number;
  right: number;
}

export interface SilhouetteResult {
  ok: boolean;
  issues: SilhouetteIssue[];
  /** En píxeles de la máscara (la escala se cancela al convertir a cm). */
  measurements: { bodyHeightPx: number; neckWidthPx: number; waistWidthPx: number; hipWidthPx: number } | null;
  guides: { topY: number; bottomY: number; neck: GuideLine; waist: GuideLine; hip: GuideLine } | null;
}

const THRESHOLD = 0.5;
const MIN_VISIBILITY = 0.5;

/** Ventanas verticales como fracción del tramo nariz→hombros o hombros→caderas. */
export const SILHOUETTE_WINDOWS = {
  neck: [0.55, 0.85] as const,
  maleWaist: [0.7, 0.76] as const, // ≈ ombligo
  femaleWaist: [0.45, 0.8] as const, // parte más estrecha
  hip: [-0.05, 0.3] as const,
};

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

interface Run {
  left: number;
  right: number;
}

/** Tramo continuo de máscara en una fila que contiene (o está junto a) `cx`, con borde sub-píxel. */
export function runAt(mask: SegmentationMask, row: number, cx: number): Run | null {
  const W = mask.width;
  const r = clamp(Math.round(row), 0, mask.height - 1);
  const base = r * W;
  const v = (x: number): number => mask.data[base + x]!;
  let x0 = clamp(Math.round(cx), 0, W - 1);
  if (v(x0) < THRESHOLD) {
    const maxOffset = Math.ceil(W * 0.06);
    let found = -1;
    for (let d = 1; d <= maxOffset && found < 0; d++) {
      if (x0 - d >= 0 && v(x0 - d) >= THRESHOLD) found = x0 - d;
      else if (x0 + d < W && v(x0 + d) >= THRESHOLD) found = x0 + d;
    }
    if (found < 0) return null;
    x0 = found;
  }
  let l = x0;
  while (l > 0 && v(l - 1) >= THRESHOLD) l--;
  let rr = x0;
  while (rr < W - 1 && v(rr + 1) >= THRESHOLD) rr++;
  const left = l === 0 ? 0 : l - 1 + (THRESHOLD - v(l - 1)) / Math.max(1e-6, v(l) - v(l - 1));
  const right = rr === W - 1 ? W - 1 : rr + (v(rr) - THRESHOLD) / Math.max(1e-6, v(rr) - v(rr + 1));
  return { left, right };
}

/** Ancho medio de 3 filas consecutivas (reduce ruido de la máscara). */
function widthAt(mask: SegmentationMask, row: number, cx: number): { width: number; run: Run } | null {
  const runs: Run[] = [];
  for (const dr of [-1, 0, 1]) {
    const run = runAt(mask, row + dr, cx);
    if (run) runs.push(run);
  }
  if (runs.length === 0) return null;
  const left = runs.reduce((s, r) => s + r.left, 0) / runs.length;
  const right = runs.reduce((s, r) => s + r.right, 0) / runs.length;
  return { width: right - left, run: { left, right } };
}

export function measureSilhouette(pose: DetectedPose, sex: BiologicalSex): SilhouetteResult {
  const issues: SilhouetteIssue[] = [];
  const fail = (): SilhouetteResult => ({ ok: false, issues, measurements: null, guides: null });

  if (pose.landmarks.length < 33) {
    issues.push({ code: 'NO_PERSON', message: 'No se detectó a una persona con claridad.' });
    return fail();
  }
  const key = [LM.nose, LM.leftShoulder, LM.rightShoulder, LM.leftHip, LM.rightHip, LM.leftAnkle, LM.rightAnkle];
  if (key.some((i) => (pose.landmarks[i]?.visibility ?? 0) < MIN_VISIBILITY)) {
    issues.push({
      code: 'LANDMARKS_NOT_VISIBLE',
      message: 'El cuerpo completo debe verse de frente: cabeza, hombros, caderas y tobillos.',
    });
    return fail();
  }
  if (!pose.mask) {
    issues.push({ code: 'NO_MASK', message: 'No se obtuvo la silueta.' });
    return fail();
  }

  const mask = pose.mask;
  const W = mask.width;
  const H = mask.height;
  const P = (i: number) => {
    const l = pose.landmarks[i]!;
    return { x: l.x * W, y: l.y * H };
  };
  const nose = P(LM.nose);
  const ls = P(LM.leftShoulder);
  const rs = P(LM.rightShoulder);
  const lh = P(LM.leftHip);
  const rh = P(LM.rightHip);
  const shoulderY = (ls.y + rs.y) / 2;
  const hipY = (lh.y + rh.y) / 2;
  const shoulderCx = (ls.x + rs.x) / 2;
  const hipCx = (lh.x + rh.x) / 2;
  const torso = hipY - shoulderY;
  const headToShoulder = shoulderY - nose.y;
  if (torso <= 4 || headToShoulder <= 2) {
    issues.push({ code: 'LANDMARKS_NOT_VISIBLE', message: 'Ponte de pie, de frente y erguido.' });
    return fail();
  }

  const centerAt = (y: number): number => {
    const t = clamp((y - shoulderY) / torso, 0, 1);
    return shoulderCx + (hipCx - shoulderCx) * t;
  };

  // Altura corporal: primera y última fila con silueta dentro de la banda horizontal del cuerpo.
  const xs = pose.landmarks.slice(0, 33).map((l) => l.x * W);
  const bandL = clamp(Math.floor(Math.min(...xs) - W * 0.12), 0, W - 1);
  const bandR = clamp(Math.ceil(Math.max(...xs) + W * 0.12), 0, W - 1);
  const rowHasBody = (r: number): boolean => {
    let count = 0;
    for (let x = bandL; x <= bandR; x++) if (mask.data[r * W + x]! >= THRESHOLD && ++count >= 2) return true;
    return false;
  };
  let top = -1;
  for (let r = 0; r < H && top < 0; r++) if (rowHasBody(r)) top = r;
  let bottom = -1;
  for (let r = H - 1; r >= 0 && bottom < 0; r--) if (rowHasBody(r)) bottom = r;
  if (top < 0 || bottom <= top) {
    issues.push({ code: 'NO_MASK', message: 'No se pudo separar tu silueta del fondo.' });
    return fail();
  }
  if (top <= 1 || bottom >= H - 2) {
    issues.push({
      code: 'BODY_CUT',
      message: 'Tu cuerpo toca el borde de la foto. Aléjate un poco para que se vea de la cabeza a los pies.',
    });
  }
  const bodyHeightPx = bottom - top + 1;

  const scan = (from: number, to: number, pick: 'min' | 'max') => {
    let best: { y: number; width: number; run: Run } | null = null;
    for (let y = Math.round(from); y <= Math.round(to); y++) {
      const w = widthAt(mask, y, centerAt(y));
      if (!w) continue;
      if (!best || (pick === 'min' ? w.width < best.width : w.width > best.width)) best = { y, ...w };
    }
    return best;
  };
  const average = (from: number, to: number) => {
    const ws: { y: number; width: number; run: Run }[] = [];
    for (let y = Math.round(from); y <= Math.round(to); y++) {
      const w = widthAt(mask, y, centerAt(y));
      if (w) ws.push({ y, ...w });
    }
    if (ws.length === 0) return null;
    const mid = ws[Math.floor(ws.length / 2)]!;
    return { y: mid.y, width: ws.reduce((s, w) => s + w.width, 0) / ws.length, run: mid.run };
  };

  const neck = scan(
    nose.y + SILHOUETTE_WINDOWS.neck[0] * headToShoulder,
    nose.y + SILHOUETTE_WINDOWS.neck[1] * headToShoulder,
    'min',
  );
  const waist =
    sex === 'male'
      ? average(shoulderY + SILHOUETTE_WINDOWS.maleWaist[0] * torso, shoulderY + SILHOUETTE_WINDOWS.maleWaist[1] * torso)
      : scan(shoulderY + SILHOUETTE_WINDOWS.femaleWaist[0] * torso, shoulderY + SILHOUETTE_WINDOWS.femaleWaist[1] * torso, 'min');
  const hip = scan(hipY + SILHOUETTE_WINDOWS.hip[0] * torso, hipY + SILHOUETTE_WINDOWS.hip[1] * torso, 'max');

  if (!neck || !waist || !hip) {
    issues.push({ code: 'NO_MASK', message: 'No se pudieron medir cuello, cintura y cadera en la silueta.' });
    return fail();
  }

  const shoulderDist = Math.abs(ls.x - rs.x);
  const wristInsideTorso = [LM.leftWrist, LM.rightWrist].some((i) => {
    const w = pose.landmarks[i]!;
    if (w.visibility < MIN_VISIBILITY) return false;
    const wy = w.y * H;
    const run = runAt(mask, wy, centerAt(wy));
    return !!run && w.x * W > run.left + 1 && w.x * W < run.right - 1;
  });
  if (wristInsideTorso || waist.width > shoulderDist * 1.5) {
    issues.push({
      code: 'ARMS_TOUCHING',
      message: 'Separa los brazos del cuerpo (unos 45°) para que la cintura y la cadera se vean libres.',
    });
  }

  const ratios = { neck: neck.width / bodyHeightPx, waist: waist.width / bodyHeightPx, hip: hip.width / bodyHeightPx };
  if (
    ratios.neck < 0.04 || ratios.neck > 0.12 ||
    ratios.waist < 0.1 || ratios.waist > 0.32 ||
    ratios.hip < 0.12 || ratios.hip > 0.34
  ) {
    issues.push({
      code: 'IMPLAUSIBLE',
      message: 'Las proporciones medidas no son plausibles. Usa ropa ajustada y un fondo despejado.',
    });
  }

  const guide = (g: { y: number; run: Run }): GuideLine => ({ y: g.y / H, left: g.run.left / W, right: g.run.right / W });
  return {
    ok: issues.length === 0,
    issues,
    measurements: { bodyHeightPx, neckWidthPx: neck.width, waistWidthPx: waist.width, hipWidthPx: hip.width },
    guides: { topY: top / H, bottomY: bottom / H, neck: guide(neck), waist: guide(waist), hip: guide(hip) },
  };
}
