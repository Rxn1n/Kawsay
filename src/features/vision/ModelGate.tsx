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
  const custom = useLiveQuery(() => db.ml_models.get(model), [model], null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void loadModelManifest().then(setManifest);
  }, []);

  if (manifest === undefined) {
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
      <Notice
        tone="warn"
        text="Este despliegue no incluye el modelo de IA. El workflow de GitHub lo descarga automáticamente; en local ejecuta «npm run models»."
      />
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
