import { useEffect, useRef, useState } from 'react';
import { Button, Card, Notice, Page } from '../components/ui';
import { UpdateNotice } from '../components/UpdateNotice';
import { db } from '../db/db';
import { describeError } from '../db/resilience';
import { requestPersistentStorage } from '../lib/platform';
import { inspectOffline, prepareOffline } from '../services/offline';
import type { ModelKind } from '../services/vision/models';

const size = (n?: number) => n == null ? 'Sin dato' :
  new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 }).format(n / 1048576) + ' MiB';

export default function Storage() {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof inspectOffline>>>();
  const [pending, setPending] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  const run = async (action: 'check' | 'persist' | ModelKind) => {
    if (controller.current) return;
    const control = new AbortController();
    controller.current = control;
    const { signal } = control;
    const downloading = action === 'food' || action === 'pose';
    const timer = window.setTimeout(() => control.abort(), 120000);
    setPending('Comprobando almacenamiento…'); setNotice(''); setError('');
    try {
      if (action === 'persist') {
        const accepted = await requestPersistentStorage();
        setNotice(accepted ? 'El navegador confirmó el almacenamiento persistente.' :
          'El navegador no concedió la solicitud. Conserva una copia de tus registros.');
      }
      const snapshot = downloading
        ? await prepareOffline(db, action, signal, setPending)
        : await inspectOffline(db);
      if (controller.current !== control) return;
      if (signal.aborted) throw new Error();
      setInfo(snapshot);
      if (downloading) setNotice('Archivos encontrados. Prueba la cámara en modo avión para confirmar que funciona en tu equipo.');
    } catch (e) {
      if (controller.current !== control) return;
      if (!downloading) setInfo(undefined);
      setError(signal.aborted ? 'Preparación interrumpida. Puedes reintentarla.' : describeError(e, 'No se pudo verificar la instalación.'));
    } finally {
      clearTimeout(timer);
      if (controller.current === control) { controller.current = null; setPending(''); }
    }
  };
  useEffect(() => {
    void run('check');
    return () => { controller.current?.abort(); controller.current = null; };
  }, []);
  const usage = info?.usage;
  const percent = usage?.quota && usage.usage != null ? Math.min(100, usage.usage / usage.quota * 100) : null;
  return <Page title="Almacenamiento y conexión">
    <Card title="Espacio del sitio" icon="folder" tone="accent">
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <strong>{size(usage?.usage)} en uso</strong><span className="text-muted">Cuota · {size(usage?.quota)}</span>
      </div>
      {percent != null && <progress className="h-2 w-full accent-accent" aria-label="Cuota utilizada" max={100} value={percent} />}
      <p className="text-xs text-muted">Estimación del navegador para este dominio. Puede incluir otras apps del mismo sitio.</p>
      {percent != null && percent >= 90 && <Notice tone="warn" text="Queda poco espacio. Exporta un respaldo antes de descargar modelos." />}
      <p className="text-sm">Almacenamiento persistente · {info?.persisted == null ? 'Sin dato' : info.persisted ? 'Sí' : 'No'}</p>
      {info?.persisted === false && <Button label="Solicitar persistencia" disabled={!!pending} variant="secondary" onClick={() => void run('persist')} />}
    </Card>
    <Card title="Uso sin conexión" icon="camera">
      {info && <p className="text-sm text-muted">{info.controlled && info.cache ? 'Esta ventana utiliza la instalación local.' :
        'Abre la app de nuevo con conexión. Si el aviso continúa, revisa los permisos de almacenamiento del navegador.'}</p>}
      <p className="text-sm text-muted">Prepara solo los escáneres que uses. La descarga puede consumir varios megabytes. Ambos comparten el motor de visión.</p>
      {info && (['food', 'pose'] as const).map(kind => {
        const label = kind === 'food' ? 'Comida' : 'Cuerpo';
        return <div className="flex flex-col gap-2 rounded-2xl bg-elevated p-3" key={kind}>
          <div className="flex items-center justify-between gap-2">
            <strong>{label}</strong>
            <span className={'text-right text-xs ' + (info.ready[kind] ? 'text-accent' : 'text-muted')}>
              {info.ready[kind] ? 'Archivos disponibles' : 'Sin verificar'}</span>
          </div>
          {info.custom.includes(kind) && <span className="text-xs text-muted">Modelo importado</span>}
          {!info.ready[kind] && <Button compact label={'Preparar · ' + label} icon="download"
            disabled={!!pending || !info.controlled || !info.cache} onClick={() => void run(kind)} />}
        </div>;
      })}
      {pending && <div role="status" className="flex items-center justify-between gap-2 text-sm">
        {pending}<Button label="Cancelar" compact variant="ghost" onClick={() => controller.current?.abort()} />
      </div>}
      {notice && <Notice text={notice} />}
      {error && <Notice tone="warn" text={error} />}
      <p className="text-xs leading-5 text-muted">Se comprueba la presencia de archivos. El navegador puede liberar espacio y eliminarlos. Guarda tus registros con Exportar respaldo en Ajustes.</p>
      <Button label="Volver a comprobar" icon="refresh" variant="secondary" disabled={!!pending} onClick={() => void run('check')} />
    </Card>
    <UpdateNotice />
  </Page>;
}
