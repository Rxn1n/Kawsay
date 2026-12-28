import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, Card, Chip, Notice, NumberField } from '../../components/ui';
import { todayLocalISODate } from '../../core/dateUtils';
import { db } from '../../db/db';
import { describeError } from '../../db/resilience';
import { DayChart } from '../../components/DayChart';
import { logWater, waterStats } from '../../services/water';

export function WaterCard({ today }: { today: string }) {
  const [period, setPeriod] = useState<7 | 30>(7);
  const [selected, select] = useState(today);
  const [show, setShow] = useState(false);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const stats = useLiveQuery(() => waterStats(db, today, period), [today, period]);
  if (!stats) return null;
  const update = async (ml: number, removeId?: number) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (removeId) await db.hydration.delete(removeId);
      else await logWater(db, todayLocalISODate(), ml);
      setAmount('');
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Agua de hoy" icon="drop" className="water-card" right={<strong className="text-sky tabular-nums">{stats.todayMl} ml</strong>}>
      <div className="grid grid-cols-3 gap-2">
        {[200, 250, 500].map(ml => <Button key={ml} label={`+ ${ml} ml`} variant="secondary" compact disabled={busy} onClick={() => void update(ml)} />)}
      </div>
      {error && <Notice tone="error" text={error} />}
      <button type="button" className="tap text-left text-[13px] font-medium text-sky" aria-expanded={show} onClick={() => setShow(!show)}>
        {show ? 'Cerrar detalle' : 'Otra cantidad · Historial y estadísticas'}
      </button>
      {show && <>
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1"><NumberField label="Cantidad" integer value={amount} onChange={setAmount} suffix="ml" /></div>
          <Button label="Añadir" compact disabled={busy || !amount} onClick={() => void update(Number(amount))} />
        </div>
        {stats.todayLogs.map(log => <div key={log.id} className="flex justify-between text-sm text-ink">
          <span>{new Date(log.created_at).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' })} · {log.ml} ml</span>
          <button type="button" disabled={busy} className="tap text-coral" onClick={() => void update(0, log.id)}>Quitar</button>
        </div>)}
        <div className="flex gap-2">{([7, 30] as const).map(n => <Chip key={n} label={`${n} días`} selected={period === n} onClick={() => { select(today); setPeriod(n); }} />)}</div>
        <DayChart points={stats.series.map(s => ({ date: s.date, value: s.ml || null }))}
          tone="bg-sky" label="Agua registrada por día" selected={selected} choose={select} format={ml => ml + ' ml'} />
        <p className="text-sm text-ink">{stats.loggedDays ? `Promedio de ${stats.average} ml en los días con registros (${stats.loggedDays} de ${period}).` : 'Aún no hay registros en este periodo.'}</p>
      </>}
    </Card>
  );
}
