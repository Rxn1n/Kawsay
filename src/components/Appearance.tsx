import { useRef, useState, useSyncExternalStore } from 'react';
import { getAppearance, palettes, saveAppearance, subscribeAppearance, type Appearance } from '../lib/appearance';
import { Icon } from './Icon';

export function AppearancePicker() {
  const value = useSyncExternalStore(subscribeAppearance, getAppearance);
  const [temporary, setTemporary] = useState(false);
  const change = (patch: Partial<Appearance>) => setTemporary(!saveAppearance({ ...value, ...patch }));
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Colores">
        {(Object.keys(palettes) as Appearance['palette'][]).map(key =>
          <button key={key} type="button" aria-pressed={value.palette === key} onClick={() => change({ palette: key })}
            className="swatch tap" data-palette={key}>
            <span>{value.palette === key && <Icon name="check" size={15} />}</span>{palettes[key]}
          </button>)}
      </div>
      {(['compact', 'still'] as const).map(key =>
        <label key={key} className="flex min-h-11 items-center justify-between gap-2 text-sm font-medium">
          {key === 'compact' ? 'Vista compacta' : 'Reducir movimiento'}
          <input type="checkbox" className="size-5 accent-accent" checked={value[key]} onChange={e => change({ [key]: e.target.checked })} />
        </label>)}
      {temporary && <p role="status" className="text-xs text-muted">El navegador solo permite aplicar estos cambios durante esta sesión.</p>}
    </div>
  );
}

export function AppearanceDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" className="tap grid size-11 place-items-center rounded-full bg-card text-accent" aria-label="Apariencia" aria-haspopup="dialog" onClick={() => ref.current?.showModal()}>
      <Icon name="palette" size={21} />
    </button>
    <dialog ref={ref} className="appearance" aria-labelledby="theme-heading">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="theme-heading" className="text-lg font-bold">Apariencia</h2>
        <button type="button" aria-label="Cerrar" className="grid size-11 place-items-center rounded-full bg-elevated" onClick={() => ref.current?.close()}><Icon name="close" /></button>
      </div>
      <AppearancePicker />
    </dialog>
  </>;
}
