import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Button, Card, Notice, Spinner } from '../../components/ui';
import { db } from '../../db/db';
import { releaseVisionModel } from '../../services/vision/mediapipe';
import { importModelFile, loadModelManifest, type ModelKind, type ModelManifest } from '../../services/vision/models';

const TITLES: Record<ModelKind, string> = {
  food: 'Clasificador de comida',
  pose: 'Pose y silueta (MediaPipe)',
};

/**
 * Muestra el contenido solo si hay modelo: el desplegado con la app o uno
 * importado. Si no hay, explica cómo conseguirlo e importarlo.
 */
export function ModelGate({ model, children }: { model: ModelKind; children: ReactNode }) {
  const [manifest, setManifest] = useState<ModelManifest | null | undefined>(undefined);
  const custom = useLiveQuery(() => db.ml_models.where('id').equals(model).count(), [model], 0);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt(n => n + 1);
  useEffect(() => {
    if (custom) return;
    let active = true;
    setManifest(undefined);
    void loadModelManifest().then(value => { if (active) setManifest(value); });
    return () => { active = false; };
  }, [custom, attempt]);

  useEffect(() => {
    if (custom || manifest !== null) return;
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [custom, manifest]);

  if (!custom && manifest === undefined) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }
  if (custom || manifest?.[model]) return <>{children}</>;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await importModelFile(db, model, file);
      releaseVisionModel(model);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <Card title={TITLES[model]}>
      {manifest === null ? (
        <>
          <Notice tone="warn" text="No se pudo consultar la lista de modelos. Comprueba tu conexión o importa un archivo local." />
          <Button label="Reintentar" variant="secondary" onClick={retry} />
        </>
      ) : <Notice tone="warn" text="Este despliegue no incluye el modelo de IA." />}
      <p className="text-sm leading-5 text-muted">
        También puedes importar el archivo desde tu iPhone (Archivos):{' '}
        {model === 'pose' ? 'un paquete MediaPipe .task, p. ej. pose_landmarker_full.task.' : 'un clasificador .tflite con metadatos (p. ej. AIY Food V1 o EfficientNet-Lite0).'}
      </p>
      <Button label="Importar modelo" icon="folder" variant="secondary" loading={busy} onClick={() => fileRef.current?.click()} />
      <input ref={fileRef} type="file" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
      {error ? <Notice tone="error" text={error} /> : null}
    </Card>
  );
}
