import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { useEffect, useId, useRef, useState } from 'react';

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

  useEffect(() => {
    if (paused) return;
    const scanner = new Html5Qrcode(elementId, scannerConfig);
    let active = true;
    const started = scanner
      .start(
        { facingMode: 'environment' },
        {
          fps: 10,
          // Ventana horizontal, adecuada para códigos de barras.
          qrbox: (w: number, h: number) => ({ width: Math.floor(w * 0.85), height: Math.floor(Math.min(h * 0.45, w * 0.5)) }),
        },
        (text: string) => {
          if (active) onDetectedRef.current(text);
        },
        () => undefined, // fotogramas sin código: normal
      )
      .then(() => setError(null))
      .catch(() => {
        if (active) setError('No se pudo abrir la cámara. Permite el acceso o escribe el código abajo.');
      });
    return () => {
      active = false;
      void started
        .then(() => (scanner.isScanning ? scanner.stop() : undefined))
        .then(() => scanner.clear())
        .catch(() => undefined);
    };
  }, [paused, elementId]);

  return (
    <div className="flex flex-col gap-2">
      <div id={elementId} className="min-h-64 w-full overflow-hidden rounded-2xl bg-black" />
      {error ? <Notice tone="warn" text={error} /> : null}
    </div>
  );
}

/** Lee un código de barras desde una foto (útil si la cámara en vivo no está disponible). */
export async function scanBarcodeFromFile(file: File): Promise<string> {
  const holderId = 'barcode-file-scan';
  let holder = document.getElementById(holderId);
  if (!holder) {
    holder = document.createElement('div');
    holder.id = holderId;
    holder.style.display = 'none';
    document.body.appendChild(holder);
  }
  const scanner = new Html5Qrcode(holderId, scannerConfig);
  try {
    return await scanner.scanFile(file, false);
  } finally {
    scanner.clear();
  }
}
