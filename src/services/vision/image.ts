/**
 * Utilidades de imagen en el navegador. Todo ocurre en memoria: ninguna foto
 * se escribe en disco ni se envía a ningún servidor.
 */

function scaledSize(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

function drawToCanvas(source: CanvasImageSource, width: number, height: number, maxSide: number): HTMLCanvasElement {
  const size = scaledSize(width, height, maxSide);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('El navegador no permite procesar imágenes.');
  ctx.drawImage(source, 0, 0, size.width, size.height);
  return canvas;
}

/** Fotograma actual del vídeo de la cámara. */
export function videoFrameToCanvas(video: HTMLVideoElement, maxSide: number): HTMLCanvasElement {
  if (!video.videoWidth) throw new Error('La cámara aún no está lista.');
  return drawToCanvas(video, video.videoWidth, video.videoHeight, maxSide);
}

/**
 * Imagen elegida con <input type="file">. Se decodifica con <img>, que aplica
 * la orientación EXIF (las fotos del iPhone vienen giradas en los metadatos).
 */
export async function fileToCanvas(file: Blob, maxSide: number): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return drawToCanvas(img, img.naturalWidth, img.naturalHeight, maxSide);
  } catch {
    throw new Error('No se pudo leer la imagen. Prueba con una foto JPG o HEIC de la cámara.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function canvasPreviewUrl(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL('image/jpeg', 0.85);
}

export function isCameraAvailable(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}
