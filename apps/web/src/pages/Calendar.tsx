import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { addMonths, dateRange, fmtDate, todayIST } from '@afb/shared';
import { api, qs } from '@/lib/api';
import { STATUS_LABEL, useItems, type Item } from '@/lib/hooks';
import { Loading, Money, cx } from '@/components/ui';

interface Cal {
  from: string;
  to: string;
  item: Item | null;
  days: { date: string; free: number; slots?: { name: string; free: number }[] }[];
  bookings: { id: string; no: string; fromDate: string; toDate: string; status: string; deliveryDate: string | null; partyName: string; total: number }[];
}
const WEEK = ['રવિ', 'સોમ', 'મંગળ', 'બુધ', 'ગુરુ', 'શુક્ર', 'શનિ'];
const MONTHS = ['જાન્યુઆરી', 'ફેબ્રુઆરી', 'માર્ચ', 'એપ્રિલ', 'મે', 'જૂન', 'જુલાઈ', 'ઑગસ્ટ', 'સપ્ટેમ્બર', 'ઑક્ટોબર', 'નવેમ્બર', 'ડિસેમ્બર'];

export default function Calendar() {
  const items = useItems();
  const [month, setMonth] = useState(todayIST().slice(0, 7));
  /** null = not chosen yet (pick the first item once); '' = બધા (all items). */
  const [itemId, setItemId] = useState<string | null>(null);
  const [sel, setSel] = useState(todayIST());
  useEffect(() => {
    if (itemId === null && items.data) setItemId(items.data.find((i) => i.kind !== 'project')?.id ?? '');
  }, [items.data, itemId]);
  const q = useQuery({ queryKey: ['calendar', month, itemId], queryFn: () => api.get<Cal>(`/api/calendar${qs({ month, itemId: itemId || undefined })}`), enabled: itemId !== null });

  const d = q.data;
  const cells = useMemo(() => {
    if (!d) return [];
    const lead = new Date(`${d.from}T00:00:00Z`).getUTCDay();
    return [...Array(lead).fill(null), ...dateRange(d.from, d.to)] as (string | null)[];
  }, [d]);
  const item = d?.item;
  const isProject = item?.kind === 'project';
  const onDay = (date: string) => (d?.bookings ?? []).filter((b) => (isProject || b.deliveryDate ? b.deliveryDate === date : b.fromDate <= date && b.toDate >= date));

  const tone = (date: string) => {
    if (!item || isProject) return onDay(date).length ? 'bg-brand-50 text-brand-800 border-brand-200' : 'bg-white border-line';
    const day = d!.days.find((x) => x.date === date);
    if (!day) return 'bg-white border-line';
    if (day.free <= 0) return 'bg-[#FDE7E9] text-[#B10E1C] border-[#F1BBBC]';
    if (day.free < item.stockQty || day.slots?.some((s) => s.free <= 0)) return 'bg-[#FFF4CE] text-[#8A5300] border-[#F2D98D]';
    return 'bg-white border-line';
  };
  const [y, m] = month.split('-').map(Number);

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {(items.data ?? []).map((i) => (
          <button key={i.id} onClick={() => setItemId(i.id)} className={cx('whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm', itemId === i.id ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-slate-300')}>
            {i.name}
          </button>
        ))}
        <button onClick={() => setItemId('')} className={cx('whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm', !itemId ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-slate-300')}>બધા</button>
      </div>

      <div className="card p-3">
        <div className="mb-2 flex items-center justify-between">
          <button className="btn-ghost px-2" aria-label="પાછલો મહિનો" onClick={() => setMonth(addMonths(`${month}-01`, -1).slice(0, 7))}><ChevronLeft className="h-5 w-5" /></button>
          <span className="font-bold">{MONTHS[m - 1]} {y}</span>
          <button className="btn-ghost px-2" aria-label="આવતો મહિનો" onClick={() => setMonth(addMonths(`${month}-01`, 1).slice(0, 7))}><ChevronRight className="h-5 w-5" /></button>
        </div>
        <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[11px] text-slate-500">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>
        {q.isLoading || !d ? (
          <Loading />
        ) : (
          <div className="grid grid-cols-7 gap-1">
            {cells.map((c, i) =>
              c ? (
                <button key={c} onClick={() => setSel(c)} className={cx('flex h-12 flex-col items-center justify-center rounded border text-sm', tone(c), sel === c && 'ring-2 ring-brand-600 ring-offset-1', c === todayIST() && 'font-bold underline')}>
                  {Number(c.slice(8))}
                  {item?.kind === 'slot' && (
                    <span className="mt-0.5 flex gap-0.5">
                      {d.days.find((x) => x.date === c)?.slots?.map((s) => <span key={s.name} className={cx('h-1.5 w-1.5 rounded-full', s.free > 0 ? 'bg-[#0E700E]' : 'bg-[#B10E1C]')} />)}
                    </span>
                  )}
                  {item && item.kind === 'day' && item.stockQty > 1 && <span className="text-[9px]">{d.days.find((x) => x.date === c)?.free} ખાલી</span>}
                  {(!item || isProject) && onDay(c).length > 0 && <span className="text-[9px]">{onDay(c).length}</span>}
                </button>
              ) : (
                <span key={`b${i}`} />
              ),
            )}
          </div>
        )}
        {item && !isProject && (
          <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-600">
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm border border-[#B10E1C] bg-[#FDE7E9]" />પૂરું બુક</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm border border-[#8A5300] bg-[#FFF4CE]" />થોડું બાકી</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm border border-slate-300 bg-white" />ખાલી</span>
          </div>
        )}
      </div>

      <div className="card">
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <span className="text-sm font-bold">{fmtDate(sel)}{item && !isProject && ` · ${item.name}: ${d?.days.find((x) => x.date === sel)?.free ?? '-'} ખાલી`}</span>
          <Link to={`/bookings/new${qs({ date: sel, item: itemId || undefined })}`} className="btn-primary btn-sm"><Plus className="h-3.5 w-3.5" /> બુકિંગ</Link>
        </div>
        {onDay(sel).length ? (
          onDay(sel).map((b) => (
            <Link key={b.id} to={`/bookings/${b.id}`} className="flex justify-between border-b border-line px-4 py-2.5 last:border-0 hover:bg-slate-50">
              <div>
                <div className="font-semibold">{b.partyName}</div>
                <div className="text-xs text-slate-500">{b.no} · {fmtDate(b.fromDate)}{b.toDate !== b.fromDate && ` – ${fmtDate(b.toDate)}`} · {STATUS_LABEL[b.status]}</div>
              </div>
              <Money v={b.total} className="self-center font-semibold" />
            </Link>
          ))
        ) : (
          <div className="px-4 py-6 text-center text-sm text-slate-500">આ દિવસે કોઈ બુકિંગ નથી</div>
        )}
      </div>
    </div>
  );
}
