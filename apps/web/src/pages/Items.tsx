import { useEffect, useState } from 'react';
import { Package, Plus, Trash2 } from 'lucide-react';
import { useSave } from '@/lib/api';
import { KIND_LABEL, UNIT_LABEL, useCan, useItems, type Item, type ItemKind, type SlotDef } from '@/lib/hooks';
import { Confirm, Empty, Field, Loading, Modal, Money, PageHeader, cx } from '@/components/ui';

const KINDS: { id: ItemKind; title: string; sub: string }[] = [
  { id: 'day', title: 'દિવસ', sub: 'LED, ફોટો' },
  { id: 'slot', title: 'Slot', sub: 'ફાર્મ, હૉલ' },
  { id: 'project', title: 'Project', sub: 'એડિટિંગ' },
];
const blank: Omit<Item, 'id'> = { name: '', category: '', kind: 'day', unit: 'day', rate: 0, stockQty: 1, slots: [], capacity: 4, capacityPeriod: 'week', color: '#5B5FC7', isActive: true };
const COLORS = ['#5B5FC7', '#0F6CBD', '#B4235A', '#BC4B09', '#0B6A0B', '#616161'];

function ItemModal({ value, onClose }: { value: Partial<Item> | null; onClose: () => void }) {
  const [f, setF] = useState<Omit<Item, 'id'> & { id?: string }>(blank);
  useEffect(() => {
    if (value) setF({ ...blank, ...value });
  }, [value]);
  const save = useSave({ invalidate: ['items'], success: 'સેવ થયું', onSuccess: onClose });
  const set = <K extends keyof Item>(k: K, v: Item[K]) => setF({ ...f, [k]: v });
  const setSlot = (i: number, s: Partial<SlotDef>) => set('slots', f.slots.map((x, j) => (j === i ? { ...x, ...s } : x)));
  const pickKind = (k: ItemKind) =>
    setF({ ...f, kind: k, unit: k === 'slot' || k === 'project' ? 'event' : f.unit, slots: k === 'slot' && !f.slots.length ? [{ name: 'સવાર', from: '08:00', to: '16:00', rate: 0 }, { name: 'સાંજ', from: '17:00', to: '23:59', rate: 0 }] : f.slots });

  return (
    <Modal
      open={!!value}
      onClose={onClose}
      title={f.id ? 'આઇટમ બદલો' : 'નવી આઇટમ / સર્વિસ'}
      footer={
        <button className="btn-primary" disabled={!f.name.trim() || save.isPending} onClick={() => save.mutate({ method: f.id ? 'put' : 'post', url: f.id ? `/api/items/${f.id}` : '/api/items', body: f })}>
          સેવ કરો
        </button>
      }
    >
      <div className="space-y-3">
        <div role="radiogroup" aria-label="બુકિંગનો પ્રકાર" className="grid grid-cols-3 gap-2">
          {KINDS.map((k) => (
            <button key={k.id} type="button" role="radio" aria-checked={f.kind === k.id} onClick={() => pickKind(k.id)}
              className={cx('min-h-[52px] rounded border py-1 text-sm font-semibold leading-tight', f.kind === k.id ? 'border-2 border-brand-600 bg-brand-50 text-brand-800' : 'border-slate-300 bg-white text-slate-700')}>
              {k.title}
              <span className="block text-[10px] font-normal text-slate-500">{k.sub}</span>
            </button>
          ))}
        </div>
        <Field label="નામ" required>
          <input className="input" autoFocus value={f.name} placeholder="જેમ કે: LED વોલ, ફોટોગ્રાફી, ફાર્મ હાઉસ" onChange={(e) => set('name', e.target.value)} />
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="ભાવ ₹">
            <input className="input" inputMode="decimal" value={f.rate || ''} onChange={(e) => set('rate', Number(e.target.value) || 0)} />
          </Field>
          <Field label="એકમ">
            <select className="input" value={f.unit} onChange={(e) => set('unit', e.target.value as Item['unit'])}>
              {Object.entries(UNIT_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          {f.kind === 'project' ? (
            <Field label={f.capacityPeriod === 'week' ? 'અઠવાડિયે કેટલા' : 'મહિને કેટલા'}>
              <input className="input" inputMode="numeric" value={f.capacity || ''} onChange={(e) => set('capacity', Number(e.target.value) || 0)} />
            </Field>
          ) : (
            <Field label="સ્ટોક નંગ">
              <input className="input" inputMode="numeric" value={f.stockQty || ''} onChange={(e) => set('stockQty', Math.max(1, Number(e.target.value) || 1))} />
            </Field>
          )}
        </div>
        {f.kind === 'project' && (
          <div className="flex gap-2 text-sm">
            {(['week', 'month'] as const).map((p) => (
              <button key={p} type="button" className={f.capacityPeriod === p ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={() => set('capacityPeriod', p)}>{p === 'week' ? 'અઠવાડિયું' : 'મહિનો'}</button>
            ))}
          </div>
        )}
        <p className="text-xs text-slate-500">
          {f.kind === 'day' && 'સ્ટોક નંગ = એક દિવસમાં કેટલા બુકિંગ લઈ શકો (જેમ કે 2 LED, 2 ફોટોગ્રાફર). તેના પરથી ખાલી તારીખો ગણાશે.'}
          {f.kind === 'slot' && 'દરેક તારીખના slot અલગ બુક થશે. Slot નો ભાવ ખાલી રાખો તો ઉપરનો ભાવ લાગશે.'}
          {f.kind === 'project' && 'આપવાની તારીખ પ્રમાણે ગણાશે: આ સંખ્યા પૂરી થાય પછી તે અઠવાડિયું/મહિનો ભરેલો ગણાશે. 0 = મર્યાદા નહીં.'}
        </p>
        {f.kind === 'slot' && (
          <div className="space-y-2">
            {f.slots.map((s, i) => (
              <div key={i} className="grid grid-cols-[1fr_72px_72px_84px_36px] items-center gap-1.5">
                <input className="input" aria-label="slot નામ" value={s.name} onChange={(e) => setSlot(i, { name: e.target.value })} />
                <input className="input px-1.5" aria-label="થી" type="time" value={s.from} onChange={(e) => setSlot(i, { from: e.target.value })} />
                <input className="input px-1.5" aria-label="સુધી" type="time" value={s.to} onChange={(e) => setSlot(i, { to: e.target.value })} />
                <input className="input" aria-label="ભાવ" inputMode="decimal" placeholder="₹" value={s.rate || ''} onChange={(e) => setSlot(i, { rate: Number(e.target.value) || 0 })} />
                <button type="button" className="btn-ghost px-2" aria-label="slot કાઢો" onClick={() => set('slots', f.slots.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            {f.slots.length < 8 && <button type="button" className="btn-secondary btn-sm" onClick={() => set('slots', [...f.slots, { name: '', from: '', to: '', rate: 0 }])}><Plus className="h-3.5 w-3.5" /> slot ઉમેરો</button>}
          </div>
        )}
        <Field label="કેલેન્ડરમાં રંગ">
          <div className="flex gap-2">
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={c} onClick={() => set('color', c)} className={cx('h-9 w-9 rounded-full', f.color === c && 'ring-2 ring-offset-2 ring-slate-900')} style={{ background: c }} />
            ))}
          </div>
        </Field>
      </div>
    </Modal>
  );
}

export default function Items() {
  const q = useItems();
  const allow = useCan();
  const [edit, setEdit] = useState<Partial<Item> | null>(null);
  const [del, setDel] = useState<Item | null>(null);
  const remove = useSave({ invalidate: ['items'], success: 'કાઢી નાખ્યું', onSuccess: () => setDel(null) });
  if (q.isLoading) return <Loading />;
  const rows = q.data ?? [];
  return (
    <div>
      <PageHeader title="આઇટમ / સર્વિસ" subtitle="તમે જે ભાડે આપો કે કામ કરો તે" actions={allow('write') && <button className="btn-primary" onClick={() => setEdit({})}><Plus className="h-4 w-4" /> નવી</button>} />
      <div className="card">
        {rows.length ? (
          rows.map((i) => (
            <div key={i.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
              <span className="h-9 w-2.5 shrink-0 rounded" style={{ background: i.color }} />
              <button className="min-w-0 flex-1 text-left" onClick={() => allow('write') && setEdit(i)}>
                <div className="truncate font-semibold">{i.name}</div>
                <div className="text-xs text-slate-500">
                  {KIND_LABEL[i.kind]} · {i.kind === 'project' ? `${i.capacity || '∞'} / ${i.capacityPeriod === 'week' ? 'અઠવાડિયું' : 'મહિનો'}` : i.kind === 'slot' ? i.slots.map((s) => s.name).join(', ') : `સ્ટોક ${i.stockQty}`}
                </div>
              </button>
              <div className="text-right">
                <Money v={i.rate} className="font-semibold" />
                <div className="text-[11px] text-slate-500">/ {UNIT_LABEL[i.unit]}</div>
              </div>
              {allow('settings') && <button className="btn-ghost px-2" aria-label="કાઢી નાખો" onClick={() => setDel(i)}><Trash2 className="h-4 w-4" /></button>}
            </div>
          ))
        ) : (
          <Empty icon={<Package className="h-10 w-10" />} title="હજી કોઈ આઇટમ નથી" text="LED, ફોટોગ્રાફી, ફાર્મ હાઉસ… જે ભાડે આપો તે ઉમેરો" action={<button className="btn-primary" onClick={() => setEdit({})}>આઇટમ ઉમેરો</button>} />
        )}
      </div>
      <ItemModal value={edit} onClose={() => setEdit(null)} />
      <Confirm open={!!del} onClose={() => setDel(null)} danger title="આઇટમ કાઢી નાખવી છે?" text={`${del?.name} — જૂના બુકિંગમાં વપરાઈ હશે તો ફક્ત છુપાવાશે.`} confirmText="કાઢો" busy={remove.isPending} onConfirm={() => del && remove.mutate({ method: 'del', url: `/api/items/${del.id}` })} />
    </div>
  );
}
