import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { useEffect, useId, useRef, useState } from 'react';

import { whileVisible } from '../../lib/lifecycle';
import { Notice } from '../../components/ui';

const FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
];

const scannerConfig = { formatsToSupport: FORMATS, verbose: false, experimentalFeatures: { useBarCodeDetectorIfSupported: true } };

interface BarcodeScannerProps {
  onDetected: (code: string) => void;
  /** Detiene la cámara (p. ej. mientras se consulta un código). */
  paused?: boolean;
}

/** Lector de códigos EAN/UPC con la cámara trasera usando html5-qrcode. */
export function BarcodeScanner({ onDetected, paused = false }: BarcodeScannerProps) {
  const elementId = `reader-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const [error, setError] = useState<string | null>(null);

  const pending = useRef(Promise.resolve());
  useEffect(() => {
    if (paused) return;
    return whileVisible(() => {
      let active = true;
      let scanner: Html5Qrcode | undefined;
      // Un arranque pendiente (permisos) debe terminar antes de limpiar y reiniciar.
      pending.current = pending.current.then(async () => {
        if (!active) return;
        scanner = new Html5Qrcode(elementId, scannerConfig);
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 8,
            qrbox: (w, h) => ({ width: Math.floor(w * 0.85), height: Math.floor(Math.min(h * 0.45, w * 0.5)) }),
          },
          text => { if (active) onDetectedRef.current(text); },
          () => undefined,
        );
        if (active) setError(null);
      }).catch(() => {
        if (active) setError('No se pudo abrir la cámara. Permite el acceso o escribe el código abajo.');
      });
      return () => {
        active = false;
        pending.current = pending.current.then(async () => {
          if (scanner?.isScanning) await scanner.stop();
          scanner?.clear();
        }).catch(() => undefined);
      };
    });
  }, [paused, elementId]);

  return (
    <div className="flex flex-col gap-2">
      <div id={elementId} className="lens min-h-64 w-full overflow-hidden rounded-3xl bg-black" />
      {!paused && !error && <p className="text-center text-sm text-muted">Centra las barras dentro del recuadro.</p>}
      {error ? <Notice tone="warn" text={error} /> : null}
    </div>
  );
}

/** Lee un código de barras desde una foto (útil si la cámara en vivo no está disponible). */
export async function scanBarcodeFromFile(file: File): Promise<string> {
  const holder = document.createElement('div');
  holder.id = 'barcode-file-' + crypto.randomUUID();
  holder.hidden = true;
  document.body.appendChild(holder);
  try {
    const scanner = new Html5Qrcode(holder.id, scannerConfig);
    try {
      return await scanner.scanFile(file, false);
    } finally {
      scanner.clear();
    }
  } finally {
    holder.remove();
  }
}
