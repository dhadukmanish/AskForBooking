import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MessageCircle, Send } from 'lucide-react';
import { DEFAULT_WA_TEMPLATES, addDays, addMonths, fillTemplate, fmtDate, todayIST } from '@afb/shared';
import { api, qs, useSave } from '@/lib/api';
import { useCompany, useItems, useParties, waLink, type Item } from '@/lib/hooks';
import { Combo, Field, Loading, cx } from '@/components/ui';
import { DateInput } from '@/components/DateInput';

interface Avail {
  item: Item;
  days?: { date: string; free: number; slots?: { name: string; free: number }[] }[];
  periods?: { start: string; end: string; used: number; free: number }[];
}

/** Pick item + period → free dates (tap to drop some) → WhatsApp (free wa.me or API). */
export default function Share() {
  const items = useItems();
  const parties = useParties();
  const company = useCompany();
  const [itemId, setItemId] = useState('');
  const [from, setFrom] = useState(todayIST());
  const [to, setTo] = useState(addDays(addMonths(todayIST(), 1), -1));
  const [qty, setQty] = useState(1);
  const [off, setOff] = useState<string[]>([]);
  const [phone, setPhone] = useState('');
  const [partyName, setPartyName] = useState('');
  useEffect(() => {
    if (!itemId && items.data?.length) setItemId(items.data[0].id);
  }, [items.data, itemId]);
  const q = useQuery({ queryKey: ['avail', itemId, from, to], queryFn: () => api.get<Avail>(`/api/availability${qs({ itemId, from, to, qty })}`), enabled: !!itemId && to >= from });
  useEffect(() => setOff([]), [itemId, from, to, qty]);
  const send = useSave({ success: 'WhatsApp મોકલવા માટે મૂક્યું' });

  const item = q.data?.item;
  /** One chip per free date (or free slot / free week for the other kinds). */
  const chips = useMemo(() => {
    if (!q.data) return [] as { key: string; label: string }[];
    if (q.data.periods) return q.data.periods.filter((p) => p.free > 0).map((p) => ({ key: p.start, label: `${fmtDate(p.start).slice(0, 5)}–${fmtDate(p.end).slice(0, 5)} (${p.free >= 999 ? 'ખાલી' : `${p.free} જગ્યા`})` }));
    if (item?.kind === 'slot')
      return (q.data.days ?? []).flatMap((d) => {
        const free = (d.slots ?? []).filter((s) => s.free >= qty).map((s) => s.name);
        return free.length ? [{ key: d.date, label: `${Number(d.date.slice(8))} (${free.length === (d.slots ?? []).length ? 'આખો દિવસ' : free.join(', ')})` }] : [];
      });
    return (q.data.days ?? []).filter((d) => d.free >= qty).map((d) => ({ key: d.date, label: String(Number(d.date.slice(8))) }));
  }, [q.data, item, qty]);
  const picked = chips.filter((c) => !off.includes(c.key));
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  const message = fillTemplate(DEFAULT_WA_TEMPLATES.availability, {
    company: company.data?.name ?? '',
    month: sameMonth ? fmtDate(from).slice(3) : `${fmtDate(from)} થી ${fmtDate(to)}`,
    item: item?.name ?? '',
    dates: picked.map((c) => (sameMonth || q.data?.periods ? c.label : `${fmtDate(c.key).slice(0, 5)}${c.label.replace(/^\d+/, '')}`)).join(', ') || '—',
    phone: company.data?.phone ?? '',
  });

  if (items.isLoading) return <Loading />;
  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <div className="card space-y-3 p-4">
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {(items.data ?? []).map((i) => (
            <button key={i.id} onClick={() => setItemId(i.id)} className={cx('whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm', itemId === i.id ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-slate-300')}>{i.name}</button>
          ))}
        </div>
        <div className="grid grid-cols-[1fr_1fr_80px] gap-2">
          <Field label="તારીખથી"><DateInput value={from} onChange={(v) => { setFrom(v); if (to < v) setTo(v); }} /></Field>
          <Field label="તારીખ સુધી"><DateInput value={to} min={from} onChange={setTo} /></Field>
          {item?.kind !== 'project' && <Field label="નંગ"><input className="input" inputMode="numeric" value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))} /></Field>}
        </div>
        <div className="flex gap-2 text-xs">
          <button className="btn-secondary btn-sm" onClick={() => { setFrom(todayIST()); setTo(addDays(addMonths(todayIST(), 1), -1)); }}>આવતા 30 દિવસ</button>
          <button className="btn-secondary btn-sm" onClick={() => { const m = addMonths(`${todayIST().slice(0, 7)}-01`, 1); setFrom(m); setTo(addDays(addMonths(m, 1), -1)); }}>આવતો મહિનો</button>
        </div>
      </div>

      <div className="card p-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-bold">ખાલી {item?.kind === 'project' ? 'અઠવાડિયા' : 'તારીખો'} ({picked.length}) — ટૅપ કરી કાઢો</span>
          {off.length > 0 && <button className="text-xs font-semibold text-brand-700" onClick={() => setOff([])}>બધી પાછી</button>}
        </div>
        {q.isLoading ? <Loading /> : chips.length ? (
          <div className="flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <button key={c.key} onClick={() => setOff(off.includes(c.key) ? off.filter((x) => x !== c.key) : [...off, c.key])}
                className={cx('min-h-[36px] min-w-[40px] rounded px-2 text-sm font-semibold', off.includes(c.key) ? 'bg-white text-slate-400 line-through ring-1 ring-slate-300' : 'bg-[#E7F4E8] text-[#0B6A0B] ring-1 ring-[#128C4A]')}>
                {sameMonth || item?.kind === 'project' ? c.label : `${fmtDate(c.key).slice(0, 5)}${c.label.replace(/^\d+/, '')}`}
              </button>
            ))}
          </div>
        ) : <div className="py-4 text-center text-sm text-slate-500">આ સમયમાં કોઈ તારીખ ખાલી નથી</div>}
      </div>

      <div className="rounded-lg bg-[#E5DDD5] p-3">
        <div className="ml-auto max-w-[92%] whitespace-pre-line rounded-lg bg-[#D9FDD3] px-3 py-2 text-sm shadow-sm">{message}</div>
      </div>

      <div className="card space-y-3 p-4">
        <Field label="કોને મોકલવું (પાર્ટી કે નવો નંબર)">
          <Combo
            items={parties.data ?? []}
            value={partyName}
            getKey={(p) => p.id}
            getLabel={(p) => p.name}
            onSelect={(p) => { setPartyName(p.name); setPhone(p.whatsapp || p.mobile); }}
            onTextChange={(t) => { setPartyName(t); if (/^[\d\s+]{8,}$/.test(t)) setPhone(t); }}
            placeholder="નામ અથવા મોબાઇલ નંબર"
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <a className={cx('btn-wa py-3', !picked.length && 'pointer-events-none opacity-50')} href={phone ? waLink(phone, message) : `https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
            <MessageCircle className="h-4 w-4" /> WhatsApp ખોલો
          </a>
          <button className="btn-secondary py-3" disabled={!phone || !picked.length || send.isPending} onClick={() => send.mutate({ method: 'post', url: '/api/whatsapp/send', body: { to: phone, message, eventType: 'AVAILABILITY' } })}>
            <Send className="h-4 w-4" /> API થી મોકલો
          </button>
        </div>
        <p className="text-xs text-slate-500">નંબર વગર "WhatsApp ખોલો" દબાવશો તો કોઈ પણ chat કે group માં મોકલી શકશો.</p>
      </div>
    </div>
  );
}
