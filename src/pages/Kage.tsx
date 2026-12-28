import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, Card, Loading, Notice, Page, Pill, confirmAction } from '../components/ui';
import { activities, timeLabel } from '../core/checkIn';
import { addDays, todayLocalISODate } from '../core/dateUtils';
import { decodeSnapshot, planNames, scheduledFocus, totals, type Snapshot } from '../core/kage';
import { db } from '../db/db';
import { describeError } from '../db/resilience';
import { datesOf, monday } from '../features/planner/week';
import { formatLongDate, formatShortDate } from '../lib/format';
import { navigate } from '../router';
import { commitLink, differences, disconnect, importFile, issues, previewLocal } from '../services/kageSync';

function Calendar({ snapshot }: { snapshot: Snapshot }) {
  const today = todayLocalISODate();
  const [start, setStart] = useState(monday(today));
  const dates = datesOf(start);
  const end = dates[6]!;
  const checks = useLiveQuery(() => db.check_ins.where('id').between(start, end, true, true).toArray(), [start]);
  return <Card title="Calendario deportivo" right={<Button compact label="Hoy" variant="ghost" onClick={() => setStart(monday(today))} />}>
    <div className="flex items-center justify-between text-sm text-ink">
      <button className="p-2" aria-label="Semana anterior" onClick={() => setStart(addDays(start, -7))}><Icon name="back" /></button>
      <strong>{formatShortDate(start)} – {formatShortDate(end)} · {end.slice(0, 4)}</strong>
      <button className="p-2" aria-label="Semana siguiente" onClick={() => setStart(addDays(start, 7))}><Icon name="forward" /></button>
    </div>
    <div className="flex flex-col gap-1">
      {dates.map(date => {
        const d = snapshot.days[date];
        const e = checks?.find(c => c.id === date);
        const focus = scheduledFocus(snapshot, date);
        const planned = date >= today && !d && !e?.activity;
        const activity = e?.activity ?? d?.activity;
        const label = activity ? activities[activity] : planned ? planNames[focus] : 'Sin actividad registrada';
        return <button key={date} disabled={date > today} aria-label={formatLongDate(date) + ' · ' + label}
          onClick={() => navigate('/progress?day=' + date)}
          className={'flex w-full items-center gap-3 rounded-2xl p-2.5 text-left ' + (date === today ? 'bg-accent/10 ring-1 ring-accent/40' : 'bg-elevated/70')}>
          <span className="flex w-7 shrink-0 flex-col items-center text-xs capitalize text-muted">
            {formatLongDate(date).slice(0, 3)}<strong className="text-lg text-ink">{Number(date.slice(-2))}</strong>
          </span>
          <span className="min-w-0 flex-1">
            <span className={'block text-sm font-semibold ' + (planned ? 'text-violet' : 'text-ink')}>{label}</span>
            <span className="block text-xs leading-5 text-muted">
              {e?.activity ? 'Manual' : d ? 'KAGE' : planned ? 'Plan semanal' : ''}
              {d?.sessions ? (e?.activity ? ' · KAGE ' : ' · ') + timeLabel(d.seconds / 60) : ''}
              {e?.recovery ? ' · Recuperación ' + e.recovery + '/5' : ''}
            </span>
          </span>
          {date <= today && <Icon name="forward" size={16} className="text-muted" />}
        </button>;
      })}
    </div>
    <p className="text-xs leading-5 text-muted">Toca una fecha hasta hoy para ver el detalle. Los días previstos se basan en el plan semanal de KAGE. Las adaptaciones del entrenador pueden cambiarlo.</p>
    <Button label="Ver semana con comidas y bienestar" onClick={() => navigate('/week?day=' + (start <= today && today <= end ? today : start))} />
    <Button label="Abrir semana en el menú" variant="secondary" onClick={() => navigate('/planner?day=' + (start <= today && today <= end ? today : start))} />
  </Card>;
}

interface Preview { snapshot: Snapshot; automatic: boolean; revision?: number }

export default function Kage() {
  const stored = useLiveQuery(async () => (await db.kage_link.get(1)) ?? null, []);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  if (stored === undefined) return <Loading />;
  const current = stored ? decodeSnapshot(stored.snapshot) : null;
  const selected = preview?.snapshot ?? current;
  const dates = Object.keys(selected?.days ?? {});
  const sum = totals(Object.values(selected?.days ?? {}));
  const diff = preview ? differences(current, preview.snapshot) : null;
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try { await action(); }
    catch (e) { setError(describeError(e)); }
    finally { setBusy(false); }
  };
  const review = (source?: File) => void run(async () => {
    const snapshot = source ? await importFile(source) : previewLocal();
    setPreview({ snapshot, automatic: !source, revision: stored?.synced_at });
    window.scrollTo(0, 0);
  });
  const remove = (erase: boolean) => {
    if (!stored || (erase && !confirmAction('¿Quitar los datos importados de Kawsay? Se conservan KAGE, las comidas y los registros manuales.'))) return;
    void run(async () => {
      await disconnect(db, stored.synced_at, erase);
      setMessage(erase ? 'Se quitaron los datos importados.' : 'Lectura automática desactivada. Se conserva la copia local.');
      window.scrollTo(0, 0);
    });
  };
  return <Page title="RXN–KAGE">
    {error && <Notice tone="error" text={error} />}
    {message && <Notice tone="success" text={message} />}
    {stored?.issue && !preview && <Notice tone="warn" text={issues[stored.issue]} />}
    <Card title={preview ? 'Vista previa' : 'Entrenamientos'} tone="violet"
      right={<Pill tone="violet" text={preview ? (preview.automatic ? 'Navegador' : 'JSON') : stored?.automatic ? 'Enlace local' : stored ? 'Copia' : 'Sin vincular'} />}>
      {selected ? <>
        <div className="grid grid-cols-3 gap-2 text-center">
          {[[sum.sessions, 'Sesiones'], [sum.sets, 'Series'], [sum.rounds, 'Asaltos']].map(([n, l]) =>
            <div key={l} className="rounded-2xl bg-elevated py-3">
              <strong className="block text-xl text-ink">{n}</strong><span className="text-xs text-muted">{l}</span>
            </div>)}
        </div>
        <p className="text-sm text-ink">{dates.length > 1 ? dates[0] + ' — ' + dates.at(-1) : dates[0] ?? 'Sin historial'} · {timeLabel(sum.seconds / 60)}</p>
        <p className="text-xs leading-5 text-muted">Cuerda · {sum.rope} s · Registros parciales · {sum.partial}. El tiempo de los bloques vinculados ya está incluido en la misión.</p>
        {stored && !preview && <p className="text-xs text-muted">Última actualización · {new Date(stored.synced_at).toLocaleString('es-EC')}</p>}
      </> : <p className="text-sm leading-6 text-ink">Reúne tus sesiones de fuerza, boxeo y cuerda con el sueño, la energía y la recuperación que anotas en Kawsay.</p>}
      {preview && diff ? <>
        <p className="text-sm text-ink">Fechas nuevas · {diff.added} · Modificadas · {diff.updated} · Retiradas · {diff.removed}</p>
        {current && <Notice tone={diff.removed || diff.reduced ? 'warn' : 'info'}
          text={'Se reemplazará el historial importado y el plan de KAGE. Se conservan tus registros manuales.' +
            (diff.reduced ? ' Hay días con menos sesiones.' : '')} />}
        <p className="text-sm leading-5 text-muted">{preview.automatic
          ? 'Al confirmar, Kawsay leerá los cambios al abrirse, al volver a la app y mientras ambas estén abiertas en el mismo navegador.'
          : 'Importación puntual. Para actualizar, importa otra copia. El enlace automático quedará desactivado.'}</p>
        <Button label={preview.automatic ? 'Activar enlace local' : 'Confirmar importación'} loading={busy} onClick={() => void run(async () => {
          await commitLink(db, preview.snapshot, preview.automatic, preview.revision);
          setPreview(null);
          setMessage('Historial disponible en Mi progreso y Menú semanal.');
        })} />
        <Button label="Cancelar" variant="ghost" disabled={busy} onClick={() => { setPreview(null); setError(''); }} />
      </> : <>
        <Button label={stored?.automatic ? 'Revisar datos locales' : 'Buscar KAGE en este navegador'} disabled={busy} onClick={() => review()} />
        <Button label="Importar JSON de KAGE" variant="secondary" disabled={busy} onClick={() => file.current?.click()} />
        <input ref={file} className="hidden" type="file" accept=".json,application/json" onChange={e => {
          const source = e.target.files?.[0];
          e.target.value = '';
          if (source) review(source);
        }} />
        <p className="text-xs leading-5 text-muted">El enlace requiere que las dos apps compartan el almacenamiento del mismo sitio y navegador. Si están separadas, usa KAGE → Ajustes → Tus datos → Exportar JSON.</p>
        <p className="text-xs leading-5 text-muted">Kawsay solo lee KAGE. Conserva totales diarios, descansos y el plan semanal. Descarta tus notas, peso y claves. Nada se envía a un servidor.</p>
      </>}
    </Card>
    {current && !preview && <>
      <Calendar snapshot={current} />
      <Card title="Gestionar conexión">
        {stored?.automatic && <Button label="Pausar enlace local" variant="secondary" disabled={busy} onClick={() => remove(false)} />}
        <Button label="Quitar datos importados" icon="trash" variant="ghost" disabled={busy} onClick={() => remove(true)} />
        <p className="text-xs text-muted">Los días que hayas aplicado al menú se mantienen hasta que los edites.</p>
      </Card>
    </>}
  </Page>;
}
