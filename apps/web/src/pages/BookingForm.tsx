import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { bookingTotal, daysBetween, fmtDate, money, todayIST } from '@afb/shared';
import { api, errText, qs } from '@/lib/api';
import { toast } from '@/lib/store';
import { MODE_LABEL, STATUS_LABEL, UNIT_LABEL, useItems, useParties, type Booking, type BookingLine, type Item, type Party } from '@/lib/hooks';
import { Combo, Field, Loading, Money, cx } from '@/components/ui';
import { DateInput, DateRangeInput } from '@/components/DateInput';
import { PartyModal } from '@/components/Forms';

interface Clash { itemId: string; name: string; date: string; slot?: string; free: number; need: number; off?: boolean }
type Line = BookingLine & { key: number };
let k = 0;

const blank = (from = todayIST()) => ({
  partyId: '',
  fromDate: from,
  toDate: from,
  venue: '',
  event: '',
  status: 'confirmed' as Booking['status'],
  guests: 0,
  extraCharges: 0,
  discount: 0,
  deposit: 0,
  deliveryDate: '' as string,
  workStatus: '' as Booking['workStatus'],
  notes: '',
  advance: 0,
  advanceMode: 'cash',
});

export default function BookingForm() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const items = useItems();
  const parties = useParties();
  const existing = useQuery({ queryKey: ['booking', id], queryFn: () => api.get<Booking>(`/api/bookings/${id}`), enabled: !!id });
  const [f, setF] = useState(() => blank(sp.get('date') || todayIST()));
  const [lines, setLines] = useState<Line[]>([]);
  const [newParty, setNewParty] = useState<string | null>(null);
  const [clashes, setClashes] = useState<Clash[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const b = existing.data;
    if (!b) return;
    setF({ ...blank(), ...b, deliveryDate: b.deliveryDate ?? '', advance: 0, advanceMode: 'cash' });
    setLines((b.lines ?? []).map((l) => ({ ...l, key: ++k })));
  }, [existing.data]);
  // New booking from calendar / share screen with an item pre-selected.
  useEffect(() => {
    const it = items.data?.find((i) => i.id === sp.get('item'));
    if (!id && it && !lines.length) addLine(it, sp.get('slot') ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.data]);

  const itemById = useMemo(() => new Map((items.data ?? []).map((i) => [i.id, i])), [items.data]);
  const days = f.toDate >= f.fromDate ? daysBetween(f.fromDate, f.toDate) + 1 : 1;
  const kinds = new Set(lines.map((l) => itemById.get(l.itemId)?.kind));
  const isProject = lines.length > 0 && kinds.size === 1 && kinds.has('project');
  const hasSlot = kinds.has('slot');

  /** Per-day items repeat for every day of the booking; event / piece / project are charged once. */
  const lineDays = (it?: Item) => (it && it.kind !== 'project' && (it.unit === 'day' || (it.unit === 'piece' && it.kind === 'day')) ? days : 1);
  function addLine(it: Item, slot = '') {
    const s = it.slots?.find((x) => x.name === slot);
    setLines((ls) => [...ls, { key: ++k, itemId: it.id, qty: 1, rate: s?.rate || it.rate, days: lineDays(it), slot }]);
  }
  const setLine = (key: number, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  // Range changed → per-day lines follow it.
  useEffect(() => {
    setLines((ls) => ls.map((l) => ({ ...l, days: lineDays(itemById.get(l.itemId)) })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);

  const total = bookingTotal({ lines, extraCharges: f.extraCharges, discount: f.discount });
  const paidBefore = existing.data?.paid ?? 0;
  const balance = total - paidBefore - (id ? 0 : f.advance);

  // Live availability check (debounced).
  useEffect(() => {
    if (!lines.length || f.status === 'enquiry' || f.toDate < f.fromDate) return setClashes([]);
    const t = setTimeout(() => {
      api
        .post<{ clashes: Clash[] }>('/api/bookings/check', { fromDate: f.fromDate, toDate: f.toDate, deliveryDate: f.deliveryDate || null, excludeId: id ?? null, lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, slot: l.slot })) })
        .then((r) => setClashes(r.clashes))
        .catch(() => setClashes([]));
    }, 350);
    return () => clearTimeout(t);
  }, [lines, f.fromDate, f.toDate, f.deliveryDate, f.status, id]);

  const party = parties.data?.find((p) => p.id === f.partyId);
  const sugg = useQuery({
    queryKey: ['booking-suggest', f.partyId],
    queryFn: () => api.get<{ events: string[]; venues: string[]; last: { event: string; venue: string } | null }>(`/api/bookings/suggest${qs({ partyId: f.partyId || undefined })}`),
  });
  // New booking: party chosen → fill its last event / venue if the boxes are still empty.
  useEffect(() => {
    const last = sugg.data?.last;
    if (id || !last) return;
    setF((x) => ({ ...x, event: x.event || last.event, venue: x.venue || last.venue }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sugg.data?.last]);
  const submit = async () => {
    if (!f.partyId) return toast.error('પાર્ટી પસંદ કરો');
    if (!lines.length) return toast.error('ઓછામાં ઓછી એક આઇટમ ઉમેરો');
    setBusy(true);
    try {
      const body = { ...f, deliveryDate: isProject ? f.deliveryDate || null : null, lines: lines.map(({ itemId, qty, rate, days: d, slot }) => ({ itemId, qty, rate, days: d, slot })) };
      const b = id ? await api.put<Booking>(`/api/bookings/${id}`, body) : await api.post<Booking>('/api/bookings', body);
      toast.success(id ? 'બુકિંગ સેવ થયું' : `બુકિંગ ${b.bookingNo} સેવ થયું`);
      nav(`/bookings/${b.id}`, { replace: true });
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  if (items.isLoading || parties.isLoading || (id && existing.isLoading)) return <Loading />;

  return (
    <div className="mx-auto max-w-2xl space-y-3 pb-24">
      <div className="card space-y-3 p-4">
        <Field label="પાર્ટી / કંપની" required>
          <Combo<Party>
            items={parties.data ?? []}
            value={party?.name ?? ''}
            getKey={(p) => p.id}
            getLabel={(p) => p.name}
            renderItem={(p) => <div><div className="font-medium">{p.name}</div><div className="text-xs text-slate-500">{[p.mobile, p.city].filter(Boolean).join(' · ')}</div></div>}
            onSelect={(p) => setF({ ...f, partyId: p.id })}
            onCreate={(t) => setNewParty(t)}
            createLabel="+ નવી પાર્ટી"
            placeholder="નામ કે મોબાઇલ લખો"
          />
        </Field>
        {isProject ? (
          <div className="grid grid-cols-2 gap-2">
            <Field label="કામ મળ્યાની તારીખ"><DateInput value={f.fromDate} onChange={(v) => setF({ ...f, fromDate: v, toDate: v })} /></Field>
            <Field label="આપવાની તારીખ" required><DateInput value={f.deliveryDate} min={f.fromDate} onChange={(v) => setF({ ...f, deliveryDate: v })} /></Field>
          </div>
        ) : (
          <Field label="તારીખથી – તારીખ સુધી" required>
            <DateRangeInput from={f.fromDate} to={f.toDate} onChange={(a, b) => setF({ ...f, fromDate: a, toDate: b })} />
          </Field>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Field label="પ્રસંગ"><input className="input" list="dl-event" autoComplete="off" value={f.event} placeholder="લગ્ન, રિસેપ્શન…" onChange={(e) => setF({ ...f, event: e.target.value })} /></Field>
          <Field label="સ્થળ"><input className="input" list="dl-venue" autoComplete="off" value={f.venue} onChange={(e) => setF({ ...f, venue: e.target.value })} /></Field>
        </div>
      </div>

      <div className="card">
        <div className="border-b border-line px-4 py-2.5 text-sm font-semibold">આઇટમ / સર્વિસ {!isProject && `(${days} દિવસ)`}</div>
        {lines.map((l) => {
          const it = itemById.get(l.itemId);
          const bad = clashes.filter((c) => c.itemId === l.itemId && (!c.slot || c.slot === l.slot));
          return (
            <div key={l.key} className="space-y-2 border-b border-line px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="h-6 w-1.5 rounded" style={{ background: it?.color }} />
                <span className="flex-1 font-semibold">{it?.name}</span>
                <Money v={l.qty * l.rate * l.days} className="font-semibold" />
                <button className="btn-ghost px-1.5" aria-label="કાઢો" onClick={() => setLines(lines.filter((x) => x.key !== l.key))}><Trash2 className="h-4 w-4" /></button>
              </div>
              {it?.kind === 'slot' && it.slots.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {[{ name: '', rate: it.rate }, ...it.slots].map((s) => (
                    <button key={s.name || 'all'} type="button" className={cx('rounded-full px-3 py-1.5 text-xs font-semibold', l.slot === s.name ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-slate-300')}
                      onClick={() => setLine(l.key, { slot: s.name, rate: s.rate || it.rate })}>
                      {s.name || 'આખો દિવસ'}
                    </button>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-3 gap-2">
                <label className="text-xs text-slate-500">નંગ<input className="input mt-0.5" inputMode="numeric" value={l.qty} onChange={(e) => setLine(l.key, { qty: Math.max(1, Number(e.target.value) || 1) })} /></label>
                <label className="text-xs text-slate-500">ભાવ ₹ / {UNIT_LABEL[it?.unit ?? 'day']}<input className="input mt-0.5" inputMode="decimal" value={l.rate || ''} onChange={(e) => setLine(l.key, { rate: Number(e.target.value) || 0 })} /></label>
                <label className="text-xs text-slate-500">{it?.unit === 'day' ? 'દિવસ' : 'ગુણક'}<input className="input mt-0.5" inputMode="numeric" value={l.days} onChange={(e) => setLine(l.key, { days: Math.max(1, Number(e.target.value) || 1) })} /></label>
              </div>
              {bad.length > 0 ? (
                <div className="rounded bg-[#FDE7E9] px-2.5 py-1.5 text-xs font-semibold text-[#B10E1C]">
                  {bad.slice(0, 3).map((c) => (c.off ? `${fmtDate(c.date)}: રજા` : `${fmtDate(c.date)}${c.slot ? ` ${c.slot}` : ''}: ફક્ત ${c.free} ખાલી`)).join(' · ')}
                  {bad.length > 3 && ` +${bad.length - 3}`}
                </div>
              ) : f.status !== 'enquiry' && <div className="text-xs font-semibold text-[#0E700E]">✓ ખાલી છે</div>}
            </div>
          );
        })}
        <div className="flex flex-wrap gap-2 p-3">
          {(items.data ?? []).filter((i) => !lines.some((l) => l.itemId === i.id) || i.kind === 'slot').map((i) => (
            <button key={i.id} type="button" className="btn-secondary btn-sm" onClick={() => addLine(i)}>
              <Plus className="h-3.5 w-3.5" /> {i.name}
            </button>
          ))}
        </div>
      </div>

      <div className="card space-y-2 p-4 text-sm">
        <div className="grid grid-cols-2 gap-2">
          <Field label="ટ્રાન્સપોર્ટ / બીજા ચાર્જ ₹"><input className="input" inputMode="decimal" value={f.extraCharges || ''} onChange={(e) => setF({ ...f, extraCharges: Number(e.target.value) || 0 })} /></Field>
          <Field label="ડિસ્કાઉન્ટ ₹"><input className="input" inputMode="decimal" value={f.discount || ''} onChange={(e) => setF({ ...f, discount: Number(e.target.value) || 0 })} /></Field>
          {hasSlot && <Field label="ડિપોઝિટ ₹ (પાછી મળે)"><input className="input" inputMode="decimal" value={f.deposit || ''} onChange={(e) => setF({ ...f, deposit: Number(e.target.value) || 0 })} /></Field>}
          {hasSlot && <Field label="મહેમાન"><input className="input" inputMode="numeric" value={f.guests || ''} onChange={(e) => setF({ ...f, guests: Number(e.target.value) || 0 })} /></Field>}
          {!id && <Field label="એડવાન્સ મળ્યું ₹"><input className="input" inputMode="decimal" value={f.advance || ''} onChange={(e) => setF({ ...f, advance: Number(e.target.value) || 0 })} /></Field>}
          {!id && f.advance > 0 && (
            <Field label="કેવી રીતે">
              <select className="input" value={f.advanceMode} onChange={(e) => setF({ ...f, advanceMode: e.target.value })}>
                {Object.entries(MODE_LABEL).map(([m, l]) => <option key={m} value={m}>{l}</option>)}
              </select>
            </Field>
          )}
        </div>
        <div className="flex justify-between border-t border-line pt-2 text-base font-bold"><span>મારો ચાર્જ (કુલ)</span><Money v={total} /></div>
        {(paidBefore > 0 || f.advance > 0) && <div className="flex justify-between text-[#0E700E]"><span>મળ્યા</span><span>{money(paidBefore + (id ? 0 : f.advance))}</span></div>}
        <div className="flex justify-between font-bold text-[#B10E1C]"><span>બાકી</span><Money v={balance} /></div>
      </div>

      <div className="card p-4">
        <div className="mb-1 text-xs font-semibold text-slate-600">સ્થિતિ</div>
        <div className="grid grid-cols-2 gap-2">
          {(['confirmed', 'enquiry'] as const).map((s) => (
            <button key={s} type="button" className={f.status === s ? 'btn-primary' : 'btn-secondary'} onClick={() => setF({ ...f, status: s })}>{STATUS_LABEL[s]}</button>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-500">પૂછપરછ તારીખ રોકતી નથી — કન્ફર્મ કરો ત્યારે જ તારીખ બુક થાય.</p>
        <input className="input mt-3" placeholder="નોંધ (ઇચ્છા હોય તો)" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white p-3 lg:static lg:border-0 lg:bg-transparent lg:p-0">
        <button className="btn-primary w-full py-3 text-base" disabled={busy || clashes.length > 0} onClick={submit}>
          {clashes.length ? 'તારીખ ખાલી નથી' : id ? 'સેવ કરો' : 'બુકિંગ સેવ કરો'}
        </button>
      </div>
      <datalist id="dl-event">{(sugg.data?.events ?? []).map((v) => <option key={v} value={v} />)}</datalist>
      <datalist id="dl-venue">{(sugg.data?.venues ?? []).map((v) => <option key={v} value={v} />)}</datalist>
      <PartyModal open={newParty !== null} value={{ name: newParty ?? '' }} onClose={() => setNewParty(null)} onSaved={(p) => setF((x) => ({ ...x, partyId: p.id }))} />
    </div>
  );
}
