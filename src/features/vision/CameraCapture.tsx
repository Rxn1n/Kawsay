import { useEffect, useRef, useState, type ReactNode } from 'react';

import { whileVisible } from '../../lib/lifecycle';
import { Icon } from '../../components/Icon';
import { Chip, Notice } from '../../components/ui';
import { canvasPreviewUrl, fileToCanvas, isCameraAvailable, videoFrameToCanvas } from '../../services/vision/image';

export interface CapturedPhoto {
  /** Imagen reducida, lista para MediaPipe. Solo vive en memoria. */
  canvas: HTMLCanvasElement;
  previewUrl: string;
  source: 'camera' | 'file';
}

interface CameraCaptureProps {
  onCaptured: (photo: CapturedPhoto) => void;
  initialFacing?: 'environment' | 'user';
  /** Segundos de temporizador disponibles (0 = sin temporizador). */
  timers?: number[];
  /** Capa dibujada encima de la vista previa (guías). */
  overlay?: ReactNode;
  hint?: string;
  /** Relación ancho/alto de la vista previa (CSS aspect-ratio). */
  aspect?: string;
  /** Lado mayor de la imagen entregada (px). */
  maxSide?: number;
}

/**
 * Cámara web (getUserMedia) con temporizador y cambio frontal/trasera, más
 * un botón para usar la cámara nativa o la fototeca del iPhone (<input type=file>),
 * que funciona incluso si el navegador no da acceso directo a la cámara.
 */
export function CameraCapture({
  onCaptured,
  initialFacing = 'environment',
  timers = [0],
  overlay,
  hint,
  aspect = '3 / 4',
  maxSide = 1024,
}: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [facing, setFacing] = useState(initialFacing);
  const [timer, setTimer] = useState(timers[0] ?? 0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(isCameraAvailable() ? null : 'Este navegador no permite usar la cámara en vivo.');

  const active = useRef(false);
  // Abre la cámara y la cierra al salir o al cambiar de lente.
  useEffect(() => {
    if (!isCameraAvailable()) return;
    return whileVisible(() => {
      active.current = true;
      const video = videoRef.current;
      let stream: MediaStream | null = null;
      let cancelled = false;
      setReady(false);
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
        .then(async (s) => {
          if (cancelled) {
            s.getTracks().forEach((t) => t.stop());
            return;
          }
          stream = s;
          if (!video) { s.getTracks().forEach(t => t.stop()); return; }
          video.srcObject = s;
          await video.play();
          if (cancelled) return;
          setReady(true);
          setError(null);
        })
        .catch((e: unknown) => {
          if (cancelled) return;
          stream?.getTracks().forEach(t => t.stop());
          if (video) video.srcObject = null;
          const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
          setError(
            denied
              ? 'No hay permiso para la cámara. Actívalo en Ajustes > Safari > Cámara, o usa el botón "Foto o galería".'
              : 'No se pudo abrir la cámara. Usa el botón "Foto o galería".',
          );
        });
      return () => {
        cancelled = true;
        active.current = false;
        setCountdown(null);
        setReady(false);
        if (video) video.srcObject = null;
        stream?.getTracks().forEach((t) => t.stop());
      };
    });
  }, [facing]);

  const shoot = () => {
    const video = videoRef.current;
    if (!active.current || !ready || !video) return;
    try {
      const canvas = videoFrameToCanvas(video, maxSide);
      onCaptured({ canvas, previewUrl: canvasPreviewUrl(canvas), source: 'camera' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo tomar la foto.');
    }
  };

  // Cuenta atrás del temporizador.
  useEffect(() => {
    if (countdown === null) return;
    if (countdown === 0) {
      setCountdown(null);
      shoot();
      return;
    }
    const t = setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const canvas = await fileToCanvas(file, maxSide);
      onCaptured({ canvas, previewUrl: canvasPreviewUrl(canvas), source: 'file' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer la imagen.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {isCameraAvailable() ? (
        <div className="lens relative w-full overflow-hidden rounded-3xl bg-black" style={{ aspectRatio: aspect }}>
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`h-full w-full object-cover ${facing === 'user' ? '-scale-x-100' : ''}`}
          />
          {overlay ? <div className="pointer-events-none absolute inset-0">{overlay}</div> : null}
          {countdown !== null ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="rounded-full bg-black/60 px-7 py-4 text-6xl font-bold text-white tabular-nums">{countdown}</span>
            </div>
          ) : null}
        </div>
      ) : null}

      {hint ? <p className="text-center text-sm text-muted">{hint}</p> : null}

      {timers.length > 1 ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Icon name="timer" size={18} className="text-muted" />
          {timers.map((t) => (
            <Chip key={t} label={t === 0 ? 'Sin temporizador' : `${t} s`} selected={timer === t} onClick={() => setTimer(t)} />
          ))}
        </div>
      ) : null}

      <div className="grid grid-cols-[1fr_auto_1fr] items-center justify-items-center gap-2">
        <button type="button" onClick={() => { setCountdown(null); fileRef.current?.click(); }} className="tap flex flex-col items-center gap-1 text-xs text-ink">
          <Icon name="image" size={28} />
          Foto o galería
        </button>
        {isCameraAvailable() ? (
          <button
            type="button"
            aria-label="Tomar foto"
            disabled={!ready || countdown !== null}
            onClick={() => (timer > 0 ? setCountdown(timer) : shoot())}
            className={`tap shutter flex h-20 w-20 items-center justify-center rounded-full border-2 border-accent ${ready ? 'active:opacity-70' : 'opacity-40'}`}
          >
            <span className="size-16 rounded-full bg-accent" />
          </button>
        ) : null}
        {isCameraAvailable() ? (
          <button
            type="button"
            disabled={countdown !== null}
            onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
            className="tap flex flex-col items-center gap-1 text-xs text-ink"
          >
            <Icon name="flip" size={28} />
            Girar
          </button>
        ) : (
          <span className="w-12" />
        )}
      </div>

      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
      {error ? <Notice tone="warn" text={error} /> : null}
    </div>
  );
}
