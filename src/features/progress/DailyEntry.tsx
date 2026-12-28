import { useState } from 'react';
import { Button, Card, Notice, NumberField, Page, confirmAction } from '../../components/ui';
import { activities, sleepMinutes, type Activity, type CheckIn } from '../../core/checkIn';
import { db } from '../../db/db';
import { describeError } from '../../db/resilience';
import { formatLongDate } from '../../lib/format';
import { writeCheckIn } from '../../services/progress';

function Rating({ name, value, change }: { name: string; value: number | null; change: (n: number | null) => void }) {
  return <fieldset className="flex flex-col gap-2">
    <legend className="mb-2 text-sm font-semibold text-ink">{name}</legend>
    <div className="grid grid-cols-5 gap-2">
      {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" aria-pressed={value === n} aria-label={name + ' ' + n}
        onClick={() => change(value === n ? null : n)}
        className={'min-h-11 rounded-xl text-base font-semibold ' + (value === n ? 'bg-accent text-accent-ink' : 'bg-elevated text-ink')}>
        {n}
      </button>)}
    </div>
    <div className="flex justify-between text-xs text-muted"><span>Muy baja</span><span>Muy alta</span></div>
  </fieldset>;
}

interface Props {
  initial: CheckIn;
  planned: boolean;
  close: (message: string) => void;
}

export function DailyEntry({ initial, planned, close }: Props) {
  const [form, setForm] = useState(initial);
  const [hours, setHours] = useState(initial.sleep_min === null ? '' : String(Math.floor(initial.sleep_min / 60)));
  const [mins, setMins] = useState(initial.sleep_min === null ? '' : String(initial.sleep_min % 60));
  const [duration, setDuration] = useState(initial.duration_min?.toString() ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = form.activity && form.activity !== 'rest';
  const save = async (remove = false) => {
    if (busy || (remove && !confirmAction('¿Eliminar este registro de bienestar? Se conservarán el agua, las comidas y el menú.'))) return;
    setBusy(true);
    setError('');
    try {
      await writeCheckIn(db, remove ? initial : {
        ...form, sleep_min: sleepMinutes(hours, mins),
        duration_min: active && duration ? Number(duration) : null,
      }, remove);
      close(remove ? 'Registro eliminado' : 'Día guardado');
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  };
  return <Page title="Registro diario" back={false}>
    <div className="flex items-center justify-between">
      <h2 className="text-base font-semibold text-ink first-letter:uppercase">{formatLongDate(initial.id)}</h2>
      <Button compact variant="ghost" disabled={busy} label="Cancelar" onClick={() => close('')} />
    </div>
    <Card title="¿Cómo te sientes?" tone="accent">
      <p className="text-sm leading-5 text-muted">Completa solo lo que quieras anotar. Toca de nuevo un número para quitarlo.</p>
      <Rating name="Energía" value={form.energy} change={energy => setForm({ ...form, energy })} />
      <Rating name="Recuperación" value={form.recovery} change={recovery => setForm({ ...form, recovery })} />
      <div className="border-t border-line pt-3">
        <p className="mb-2 text-sm font-semibold text-ink">Sueño de la noche anterior</p>
        <div className="grid grid-cols-2 gap-3">
          <NumberField label="Horas" integer value={hours} onChange={setHours} placeholder="—" />
          <NumberField label="Minutos" integer value={mins} onChange={setMins} placeholder="—" />
        </div>
      </div>
    </Card>
    <Card title="Actividad realizada">
      {planned && <p className="text-sm text-muted">Este día figura como entrenamiento en el menú. Elige lo que hiciste.</p>}
      <select className="w-full rounded-xl bg-elevated p-3 text-base text-ink" aria-label="Actividad realizada"
        value={form.activity ?? ''} onChange={e => setForm({ ...form, activity: (e.target.value || null) as Activity | null })}>
        <option value="">Sin indicar</option>
        {Object.entries(activities).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
      {active && <NumberField label="Duración total (opcional)" integer value={duration} onChange={setDuration} suffix="min" />}
      <label className="flex flex-col gap-2 text-sm text-ink">Nota personal
        <textarea maxLength={400} rows={2} className="rounded-xl bg-elevated p-3 text-base" placeholder="¿Qué tal estuvo el día?"
          value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
      </label>
      <p className="text-xs leading-5 text-muted">La nota se guarda en este dispositivo y en tus respaldos. Se omite del informe.</p>
    </Card>
    {error && <Notice text={error} tone="error" />}
    <Button label="Guardar día" icon="check" loading={busy} onClick={() => void save()} />
    {initial.revision > 0 && <Button label="Eliminar registro" variant="ghost" disabled={busy} onClick={() => void save(true)} />}
  </Page>;
}
