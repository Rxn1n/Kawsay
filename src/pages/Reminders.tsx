import { useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, Card, Notice, Page } from '../components/ui';
import { defaults, calendarText, enabledIds, mealFor, reminderIds, reminderLabel, type Reminder, type ReminderId } from '../core/reminders';
import { setSchedule, useReminders } from '../lib/reminderStore';

export default function Reminders() {
  const saved = useReminders();
  const [base, setBase] = useState(saved.schedule);
  const [draft, setDraft] = useState(base);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved.schedule);
  const changed = JSON.stringify(base) !== JSON.stringify(saved.schedule);
  const ids = enabledIds(draft);
  const patch = (id: ReminderId, change: Partial<Reminder>) => {
    setDraft(previous => ({ ...previous, [id]: { ...previous[id], ...change } }));
    setMessage(''); setError('');
  };
  const save = () => {
    try {
      setSchedule(draft, base);
      setBase(draft);
      setMessage(ids.length ? 'Horarios guardados. Los avisos aparecen en Hoy.' : 'Recordatorios desactivados.');
      setError('');
    } catch (e) { setError((e as Error).message); }
  };
  const download = () => {
    try {
      const body = calendarText(draft, new Date());
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([body], { type: 'text/calendar;charset=utf-8' }));
      a.download = 'Kawsay-avisos.ics';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      setMessage('Abre el archivo en tu calendario y verifica los avisos antes de importarlos.');
    } catch (e) { setError((e as Error).message); }
  };
  return <Page title="Recordatorios">
    <Card tone="accent" icon="bell" title="Tu horario">
      <p className="text-sm text-muted">Activa solo los avisos que quieras. Aparecen en Hoy durante 90 minutos, según la hora local de este dispositivo.</p>
      <div className="flex flex-wrap gap-2">
        {ids.length ? ids.map(id => <span key={id} className="rounded-xl bg-elevated px-3 py-2 text-xs font-medium">
          {reminderLabel(id)} · {draft[id].time || '—'}</span>) : <span className="text-sm text-muted">Sin avisos activos</span>}
      </div>
    </Card>
    {[false, true].map(water => <Card key={String(water)} icon={water ? 'drop' : 'meal'} title={water ? 'Agua' : 'Comidas'}>
      <div className="divide-y divide-line">
        {reminderIds.filter(id => !mealFor(id) === water).map(id =>
          <div key={id} className="flex items-center justify-between gap-2 py-1">
            <label className="flex min-h-12 flex-1 items-center gap-3 text-sm font-medium">
              <input type="checkbox" className="size-5 accent-accent" checked={draft[id].enabled}
                onChange={e => patch(id, { enabled: e.target.checked, time: draft[id].time || defaults[id] })} />
              {reminderLabel(id)}
            </label>
            <input className="min-w-0 max-w-[48%] rounded-xl bg-elevated p-2 disabled:opacity-50" type="time"
              aria-label={'Hora de ' + reminderLabel(id)} value={draft[id].time} disabled={!draft[id].enabled}
              onChange={e => patch(id, { time: e.target.value })} />
          </div>)}
      </div>
      <p className="text-xs leading-5 text-muted">{water ? 'El aviso se oculta si registraste agua desde 30 minutos antes de la hora elegida.' :
        'Si ya registraste esa comida hoy, se omite su aviso.'}</p>
    </Card>)}
    {changed && <Button label="Recargar horarios" variant="secondary" onClick={() => {
      setDraft(saved.schedule); setBase(saved.schedule); setError(''); setMessage('');
    }} />}
    {error && <Notice tone="error" text={error} />}
    {message && !error && <div role="status"><Notice tone="success" text={message} /></div>}
    <Button label="Guardar horarios" disabled={changed || !dirty} onClick={save} />
    <Card title="Con la app cerrada" icon="calendar">
      <p className="text-sm text-muted">Si quieres avisos fuera de Kawsay, importa una copia de tus horarios en el calendario del teléfono. El archivo incluye los títulos y las horas, sin datos del diario.</p>
      <Button label="Descargar calendario (.ics)" icon="download" variant="secondary" disabled={dirty || !ids.length} onClick={download} />
      <p className="flex gap-2 text-xs leading-5 text-muted"><Icon name="info" size={16} />Los avisos del calendario se repiten a diario, incluso si ya registraste la comida. Modifícalos o elimínalos en tu calendario. Si cambias los horarios, quita la copia anterior antes de importar otra.</p>
    </Card>
  </Page>;
}
