import { useState } from 'react';
import { Button, Card, Chip } from '../../components/ui';
import { combos, ingredients, ingredientKeys, type Ingredient } from '../../data/combos';
import { navigate, to } from '../../router';
import { visualCombos, visualParts } from './combinations';
import type { PhotoResult } from './photoMemory';

export function ComboPicker({ photo, mealType }: { photo?: PhotoResult; mealType: string | null }) {
  const [selected, setSelected] = useState<Ingredient[]>([]);
  const [expanded, setExpanded] = useState(false);
  const clues = photo ? visualParts(photo.ranked[0], photo.sides) : [];
  const matches = photo ? visualCombos(photo.ranked[0], photo.sides) : [];
  const choices = selected.length ? combos.filter(c => selected.every(i => c[3].includes(i))).slice(0, 3)
    : matches.length ? matches : expanded ? combos.slice(0, 3) : [];
  const open = (parts: Ingredient[]) => navigate(to('/food/recipe', {
    parts: parts.join(','), mealType, photo: photo ? 1 : null,
  }));
  const toggle = (key: Ingredient) => setSelected(list =>
    list.includes(key) ? list.filter(i => i !== key) : [...list, key]);
  if (!expanded && !clues.length) {
    return <Button variant="secondary" label="Combinar ingredientes" onClick={() => setExpanded(true)} />;
  }
  return <Card title="Combinar ingredientes" subtitle={clues.length && !selected.length
    ? 'Por las pistas de distintas zonas, prueba estas combinaciones. Confirma qué lleva tu plato.'
    : 'Elige lo que ves o abre un ejemplo para cambiar sus ingredientes y cantidades.'}>
    {clues.length > 0 && !selected.length && <Button variant="secondary"
      label={clues.length > 2 ? 'Revisar ' + clues.length + ' ingredientes posibles' : 'Revisar · ' + clues.map(k => ingredients[k][0]).join(' + ')} onClick={() => open(clues)} />}
    {expanded && <>
      <div className="flex flex-wrap gap-1.5">
        {ingredientKeys.map(i => <Chip key={i} label={ingredients[i][0]}
          selected={selected.includes(i)} onClick={() => toggle(i)} />)}
      </div>
      {selected.length > 0 && <Button label={'Revisar mi selección (' + selected.length + ')'}
        onClick={() => open(selected)} />}
    </>}
    {choices.length > 0 && <div className="flex flex-col gap-1">
      <p className="text-xs text-muted">Ejemplos editables</p>
      {choices.map(([key, name, , parts]) => <button key={key} type="button"
        className="tap rounded-xl bg-elevated px-3 py-3 text-left text-sm font-semibold text-ink"
        onClick={() => open(parts)}>{name} →</button>)}
    </div>}
    <Button compact variant="ghost" label={expanded ? 'Cerrar selector' : 'Elegir ingredientes'}
      onClick={() => { setExpanded(!expanded); setSelected([]); }} />
  </Card>;
}
