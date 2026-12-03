import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
import { addDays, addMonths, dateRange, fmtDate, todayIST } from '@afb/shared';
import { api, qs, useSave } from '@/lib/api';
import { STATUS_LABEL, useCan, useItems, type Item } from '@/lib/hooks';
import { Loading, Money, cx } from '@/components/ui';

interface CalBooking {
  id: string;
  no?: string;
  bookingNo?: string;
  fromDate: string;
  toDate: string;
  status: string;
  deliveryDate: string | null;
  partyName: string;
  venue: string;
  event: string;
  total: number;
  items: { itemId: string; name: string; color: string; qty: number; slot: string }[];
}
interface Cal {
  from: string;
  to: string;
  item: Item | null;
  days: { date: string; free: number; off?: boolean; slots?: { name: string; free: number }[] }[];
  bookings: CalBooking[];
  offDays: { date: string; note?: string }[];
}
type View = 'month' | 'week';
const WEEK = ['રવિ', 'સોમ', 'મંગળ', 'બુધ', 'ગુરુ', 'શુક્ર', 'શનિ'];
const MONTHS = ['જાન્યુઆરી', 'ફેબ્રુઆરી', 'માર્ચ', 'એપ્રિલ', 'મે', 'જૂન', 'જુલાઈ', 'ઑગસ્ટ', 'સપ્ટેમ્બર', 'ઑક્ટોબર', 'નવેમ્બર', 'ડિસેમ્બર'];
const dow = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const weekStart = (iso: string) => addDays(iso, -dow(iso));
/** Light background + coloured left edge from an item colour (#RRGGBB); text stays dark. */
const tint = (hex?: string) => ({ background: `${hex ?? '#5B5FC7'}1F`, borderLeft: `3px solid ${hex ?? '#5B5FC7'}`, color: '#242424' });

export default function Calendar() {
  const items = useItems();
  const nav = useNavigate();
  const allow = useCan();
  const today = todayIST();
  const [view, setView] = useState<View>('month');
  const [anchor, setAnchor] = useState(today); // any date inside the shown month / week
  const [sel, setSel] = useState(today);
  const [itemId, setItemId] = useState(''); // '' = બધા
  const [s, setS] = useState('');

  const range = view === 'week' ? { from: weekStart(anchor), to: addDays(weekStart(anchor), 6) } : { from: `${anchor.slice(0, 7)}-01`, to: addDays(addMonths(`${anchor.slice(0, 7)}-01`, 1), -1) };
  const q = useQuery({ queryKey: ['calendar', range.from, range.to, itemId], queryFn: () => api.get<Cal>(`/api/calendar${qs({ ...range, itemId })}`) });
  const upcoming = useQuery({ queryKey: ['calendar-upcoming'], queryFn: () => api.get<CalBooking[]>(`/api/bookings${qs({ from: today, status: 'confirmed,enquiry' })}`) });
  const offSave = useSave({ invalidate: ['calendar', 'avail'], success: 'સેવ થયું' });

  const d = q.data;
  const item = d?.item;
  const isProject = item?.kind === 'project';
  const off = new Set((d?.offDays ?? []).map((o) => o.date));
  const needle = s.trim().toLowerCase();
  const match = (b: CalBooking) => !needle || `${b.partyName} ${b.no} ${b.venue} ${b.event} ${b.items.map((i) => i.name).join(' ')}`.toLowerCase().includes(needle);
  const onDay = (date: string) => (d?.bookings ?? []).filter((b) => match(b) && (b.deliveryDate ? b.deliveryDate === date : b.fromDate <= date && b.toDate >= date));
  const cells = useMemo(() => {
    if (!d) return [] as (string | null)[];
    if (view === 'week') return dateRange(d.from, d.to);
    return [...Array(dow(d.from)).fill(null), ...dateRange(d.from, d.to)] as (string | null)[];
  }, [d, view]);
  const dayAvail = (date: string) => d?.days.find((x) => x.date === date);
  const freeText = (date: string) => {
    if (!item || isProject) return '';
    const a = dayAvail(date);
    if (!a || a.off) return '';
    if (item.kind === 'slot') return a.slots?.filter((x) => x.free > 0).map((x) => x.name).join(', ') || 'બુક';
    return a.free > 0 ? `${a.free} ખાલી` : 'બુક';
  };
  const tone = (date: string) => {
    if (off.has(date)) return 'bg-slate-200/70';
    if (!item || isProject) return 'bg-white';
    const a = dayAvail(date);
    if (!a) return 'bg-white';
    if (a.free <= 0) return 'bg-[#FDF3F4]';
    if (a.free < item.stockQty || a.slots?.some((x) => x.free <= 0)) return 'bg-[#FFF9EB]';
    return 'bg-white';
  };
  const move = (n: number) => setAnchor(view === 'week' ? addDays(anchor, 7 * n) : addMonths(`${anchor.slice(0, 7)}-01`, n));
  const [y, m] = anchor.split('-').map(Number);
  const title = view === 'week' ? `${fmtDate(range.from).slice(0, 5)} – ${fmtDate(range.to)}` : `${MONTHS[m - 1]} ${y}`;
  const newAt = (date: string) => nav(`/bookings/new${qs({ date, item: itemId })}`);

  const chip = (b: CalBooking, date: string) => (
    <Link key={b.id} to={`/bookings/${b.id}`} onClick={(e) => e.stopPropagation()} className={cx('block truncate rounded px-1.5 py-0.5 text-[11px] leading-tight hover:brightness-95', b.status === 'enquiry' && 'italic opacity-70')} style={tint(b.items[0]?.color)} title={`${b.partyName} · ${b.items.map((i) => i.name).join(', ')}`}>
      <span className="font-semibold">{b.partyName}</span>
      {view === 'week' && <span className="block truncate text-slate-600">{b.items.map((i) => `${i.name}${i.slot ? ` (${i.slot})` : ''}`).join(', ')}</span>}
      {view === 'month' && b.fromDate !== b.toDate && date === b.fromDate && <span className="text-slate-500"> →{fmtDate(b.toDate).slice(0, 5)}</span>}
    </Link>
  );

  /** Selected-day panel: bookings + off-day toggle + new booking. */
  const dayPanel = (
    <div className="card">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <div className="min-w-0">
          <div className="text-sm font-bold">{fmtDate(sel)} · {WEEK[dow(sel)]}</div>
          {off.has(sel) ? <div className="text-xs font-semibold text-slate-600">રજા {d?.offDays.find((o) => o.date === sel)?.note}</div> : freeText(sel) && <div className="text-xs text-slate-500">{item?.name}: {freeText(sel)}</div>}
        </div>
        {!off.has(sel) && allow('write') && <button className="btn-primary btn-sm" onClick={() => newAt(sel)}><Plus className="h-3.5 w-3.5" /> બુકિંગ</button>}
      </div>
      {onDay(sel).length ? (
        onDay(sel).map((b) => (
          <Link key={b.id} to={`/bookings/${b.id}`} className="flex gap-3 border-b border-line px-4 py-2.5 last:border-0 hover:bg-slate-50">
            <span className="w-1 shrink-0 rounded" style={{ background: b.items[0]?.color ?? '#5B5FC7' }} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{b.partyName}</div>
              <div className="truncate text-xs text-slate-500">{b.items.map((i) => `${i.name}${i.slot ? ` (${i.slot})` : ''}`).join(', ')}</div>
              <div className="truncate text-xs text-slate-500">{b.no} · {b.deliveryDate ? `આપવાનું ${fmtDate(b.deliveryDate)}` : `${fmtDate(b.fromDate)}${b.toDate !== b.fromDate ? ` – ${fmtDate(b.toDate)}` : ''}`} · {STATUS_LABEL[b.status]}</div>
            </div>
            <Money v={b.total} className="self-center text-sm font-semibold" />
          </Link>
        ))
      ) : (
        <div className="px-4 py-5 text-center text-sm text-slate-500">{off.has(sel) ? 'આ દિવસે રજા છે' : 'આ દિવસે કોઈ બુકિંગ નથી'}</div>
      )}
      {allow('write') && (
        <div className="border-t border-line px-4 py-2">
          <button className="text-xs font-semibold text-slate-600 hover:text-brand-700" disabled={offSave.isPending} onClick={() => offSave.mutate({ method: 'post', url: '/api/off-days', body: { dates: [sel], off: !off.has(sel) } })}>
            {off.has(sel) ? 'રજા કાઢો (બુકિંગ ચાલુ કરો)' : 'આ દિવસે રજા રાખો'}
          </button>
        </div>
      )}
    </div>
  );

  if (items.isLoading) return <Loading />;

  return (
    <div className="space-y-3">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center">
          <button className="btn-ghost px-2" aria-label="પાછળ" onClick={() => move(-1)}><ChevronLeft className="h-5 w-5" /></button>
          <span className="min-w-[150px] text-center font-bold">{title}</span>
          <button className="btn-ghost px-2" aria-label="આગળ" onClick={() => move(1)}><ChevronRight className="h-5 w-5" /></button>
        </div>
        <button className="btn-secondary btn-sm" onClick={() => { setAnchor(today); setSel(today); }}>આજે</button>
        <div className="relative ml-auto hidden md:block">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input className="input w-56 pl-8" placeholder="પાર્ટી, સ્થળ, આઇટમ…" value={s} onChange={(e) => setS(e.target.value)} aria-label="શોધો" />
        </div>
        <div className="flex rounded border border-line bg-white p-0.5 max-md:ml-auto" role="tablist">
          {(['month', 'week'] as const).map((v) => (
            <button key={v} role="tab" aria-selected={view === v} className={cx('rounded px-3 py-1.5 text-sm', view === v ? 'bg-brand-600 font-semibold text-white' : 'text-slate-600')} onClick={() => { setView(v); setAnchor(sel); }}>
              {v === 'month' ? 'મહિનો' : 'અઠવાડિયું'}
            </button>
          ))}
        </div>
      </div>
      <input className="input md:hidden" placeholder="પાર્ટી, સ્થળ, આઇટમ શોધો…" value={s} onChange={(e) => setS(e.target.value)} aria-label="શોધો" />

      {/* item filter */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <button onClick={() => setItemId('')} className={cx('whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm', !itemId ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-slate-300')}>બધા</button>
        {(items.data ?? []).map((i) => (
          <button key={i.id} onClick={() => setItemId(i.id)} className={cx('flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm', itemId === i.id ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-slate-300')}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: i.color }} />
            {i.name}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-3">
          {q.isLoading || !d ? (
            <div className="card p-6"><Loading /></div>
          ) : view === 'week' ? (
            /* Week: one row per day on phone, 7 tall columns on desktop */
            <div className="card overflow-hidden">
              <div className="grid lg:grid-cols-7">
                {cells.map((c) => c && (
                  <div key={c} onClick={() => setSel(c)} className={cx('flex min-h-[64px] cursor-pointer gap-3 border-b border-line p-2 lg:min-h-[340px] lg:flex-col lg:gap-1.5 lg:border-b-0 lg:border-r', tone(c), sel === c && 'ring-2 ring-inset ring-brand-600')}>
                    <div className="w-14 shrink-0 lg:w-auto">
                      <div className="text-[11px] text-slate-500">{WEEK[dow(c)]}</div>
                      <div className={cx('text-lg font-bold leading-tight', c === today && 'text-brand-700')}>{Number(c.slice(8))}</div>
                      {off.has(c) ? <div className="text-[11px] font-semibold text-slate-600">રજા</div> : freeText(c) && <div className="text-[10px] text-slate-500">{freeText(c)}</div>}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">{onDay(c).map((b) => chip(b, c))}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="card p-2 sm:p-3">
              <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>
              <div className="grid grid-cols-7 gap-1">
                {cells.map((c, i) => {
                  if (!c) return <span key={`b${i}`} />;
                  const list = onDay(c);
                  return (
                    <div key={c} onClick={() => setSel(c)} onDoubleClick={() => !off.has(c) && allow('write') && newAt(c)}
                      className={cx('cursor-pointer rounded border border-line p-1 text-left h-12 sm:h-14 lg:h-[104px]', tone(c), sel === c && 'ring-2 ring-brand-600 ring-offset-1')}>
                      <div className="flex items-start justify-between">
                        <span className={cx('text-xs font-semibold sm:text-sm', c === today && 'rounded bg-brand-600 px-1.5 text-white')}>{Number(c.slice(8))}</span>
                        {/* phone / tablet: count badge */}
                        {list.length > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-[10px] font-bold text-white lg:hidden">{list.length}</span>}
                      </div>
                      {off.has(c) ? (
                        <div className="mt-0.5 text-center text-[10px] font-semibold text-slate-600 lg:mt-3 lg:text-xs">રજા</div>
                      ) : (
                        <>
                          {item?.kind === 'slot' && (
                            <div className="mt-0.5 flex justify-center gap-0.5 lg:hidden">
                              {dayAvail(c)?.slots?.map((x) => <span key={x.name} className={cx('h-1.5 w-1.5 rounded-full', x.free > 0 ? 'bg-[#0E700E]' : 'bg-[#B10E1C]')} />)}
                            </div>
                          )}
                          {/* desktop: booking chips */}
                          <div className="mt-1 hidden space-y-0.5 lg:block">
                            {list.slice(0, 2).map((b) => chip(b, c))}
                            {list.length > 2 && <div className="text-right text-[10px] font-semibold text-brand-700">+{list.length - 2} more</div>}
                            {list.length <= 2 && freeText(c) && <div className="text-[10px] text-slate-500">{freeText(c)}</div>}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex flex-wrap gap-3 px-1 text-[11px] text-slate-600">
                {item && !isProject && (
                  <>
                    <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm border border-[#F4D0D3] bg-[#FDF3F4]" />પૂરું બુક</span>
                    <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm border border-[#F5E2B0] bg-[#FFF9EB]" />થોડું બાકી</span>
                  </>
                )}
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-slate-200" />રજા</span>
                <span className="hidden lg:inline">· ખાલી તારીખ પર double-click = નવું બુકિંગ</span>
              </div>
            </div>
          )}
          <div className="lg:hidden">{dayPanel}</div>
        </div>

        {/* desktop side panel */}
        <div className="hidden space-y-3 lg:block">
          {dayPanel}
          <div className="card">
            <div className="border-b border-line px-4 py-2.5 text-sm font-bold">આવનારા બુકિંગ</div>
            {(upcoming.data ?? []).slice(0, 8).map((b) => (
              <Link key={b.id} to={`/bookings/${b.id}`} className="block px-3 py-1.5 hover:bg-slate-50">
                <div className="rounded px-2 py-1.5" style={tint(b.items?.[0]?.color)}>
                  <div className="truncate text-sm font-semibold">{b.partyName}</div>
                  <div className="truncate text-[11px] text-slate-600">{fmtDate(b.fromDate)}{b.toDate !== b.fromDate && ` – ${fmtDate(b.toDate)}`}{b.venue && ` · ${b.venue}`}</div>
                </div>
              </Link>
            ))}
            {!upcoming.data?.length && <div className="px-4 py-5 text-center text-sm text-slate-500">કોઈ આવનારું બુકિંગ નથી</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
