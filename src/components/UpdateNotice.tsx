import { useSyncExternalStore } from 'react';
import { applyUpdate, checkUpdate, subscribeUpdates, updateStatus } from '../pwa';
import { Button, Card } from './ui';

const messages = {
  idle: 'Busca versiones nuevas sin salir de la app.',
  checking: 'Comprobando la publicación…',
  current: 'No se encontró otra versión.',
  ready: 'Actualización disponible. Guarda los cambios de todas las ventanas antes de continuar.',
  changed: 'Se instaló una actualización en otra ventana. Guarda tus cambios antes de recargar.',
  applying: 'Activando la actualización…',
  offline: 'Vuelve a intentarlo cuando tengas conexión.',
  failed: 'No se pudo comprobar la versión. Revisa la conexión o vuelve a abrir la app.',
  unsupported: 'Este navegador no permite gestionar la instalación sin conexión.',
};

export function UpdateNotice({ compact = false }: { compact?: boolean }) {
  const status = useSyncExternalStore(subscribeUpdates, updateStatus);
  const update = status === 'ready' || status === 'changed';
  if (compact && !update && status !== 'applying') return null;
  return <Card title="Actualizaciones" icon="refresh">
    <p role="status" className="text-sm text-muted">{messages[status]}</p>
    {status !== 'unsupported' && <Button variant={update ? 'primary' : 'secondary'}
      label={update ? 'Actualizar y recargar' : 'Buscar actualización'}
      loading={status === 'checking' || status === 'applying'}
      onClick={() => update ? applyUpdate() : void checkUpdate()} />}
  </Card>;
}
