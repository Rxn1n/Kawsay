import type { RankedEstimate } from './estimate';

export interface PhotoResult {
  previewUrl: string;
  ranked: RankedEstimate[];
  sides: RankedEstimate[];
  agreement?: boolean;
  mainLogged?: boolean;
}

// Solo en memoria mientras se corrige o completa un plato.
export const photoMemory: { current: PhotoResult | null } = { current: null };
export function forgetFoodPhoto() {
  photoMemory.current = null;
}
