import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MessageCircle, Plus, Users } from 'lucide-react';
import { DEFAULT_WA_TEMPLATES, fillTemplate, fmtDate, money } from '@afb/shared';
import { api } from '@/lib/api';
import { MODE_LABEL, useCan, useCompany, useParties, waLink, type Party } from '@/lib/hooks';
import { Empty, Loading, Money, PageHeader, SearchBox, cx } from '@/components/ui';
import { PartyModal, PaymentModal } from '@/components/Forms';

export default function Parties() {
  const q = useParties();
  const allow = useCan();
  const [s, setS] = useState('');
  const [edit, setEdit] = useState<Partial<Party> | null>(null);
  const [dueOnly, setDueOnly] = useState(false);
  if (q.isLoading) return <Loading />;
  const rows = (q.data ?? []).filter((p) => (!dueOnly || (p.balance ?? 0) > 0) && `${p.name} ${p.company} ${p.mobile} ${p.city}`.toLowerCase().includes(s.toLowerCase()));
  const totalDue = (q.data ?? []).reduce((a, p) => a + Math.max(0, p.balance ?? 0), 0);
  return (
    <div>
      <PageHeader title="પાર્ટી" subtitle={<>કુલ બાકી <Money v={totalDue} className="font-semibold text-[#B10E1C]" /></>} actions={allow('write') && <button className="btn-primary" onClick={() => setEdit({})}><Plus className="h-4 w-4" /> નવી પાર્ટી</button>} />
      <div className="mb-3 flex gap-2">
        <SearchBox value={s} onChange={setS} placeholder="નામ, મોબાઇલ, શહેર…" className="flex-1" />
        <button className={dueOnly ? 'btn-primary' : 'btn-secondary'} onClick={() => setDueOnly(!dueOnly)}>ફક્ત બાકી</button>
      </div>
      <div className="card">
        {rows.length ? (
          rows.map((p) => (
            <Link key={p.id} to={`/parties/${p.id}`} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0 hover:bg-slate-50">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{p.name}</div>
                <div className="truncate text-xs text-slate-500">{[p.company, p.mobile, p.city].filter(Boolean).join(' · ')}</div>
              </div>
              <div className="text-right">
                <Money v={p.balance} className={cx('font-semibold', (p.balance ?? 0) > 0 ? 'text-[#B10E1C]' : 'text-slate-500')} />
                <div className="text-[11px] text-slate-500">બાકી</div>
              </div>
            </Link>
          ))
        ) : (
          <Empty icon={<Users className="h-10 w-10" />} title="કોઈ પાર્ટી નથી" />
        )}
      </div>
      <PartyModal open={!!edit} value={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

interface Ledger {
  party: Party;
  billed: number;
  paid: number;
  balance: number;
  ledger: { type: 'booking' | 'payment'; id: string; date: string; ref: string; note: string; debit: number; credit: number; balance: number }[];
}

export function PartyLedger() {
  const { id } = useParams();
  const allow = useCan();
  const company = useCompany();
  const q = useQuery({ queryKey: ['ledger', id], queryFn: () => api.get<Ledger>(`/api/parties/${id}/ledger`) });
  const [pay, setPay] = useState(false);
  const [edit, setEdit] = useState(false);
  if (q.isLoading || !q.data) return <Loading />;
  const { party: p, ledger } = q.data;
  const reminder = fillTemplate(DEFAULT_WA_TEMPLATES.reminder, { party: p.name, balance: money(q.data.balance), booking_no: ledger.filter((l) => l.type === 'booking').at(-1)?.ref ?? '', from: fmtDate(ledger.filter((l) => l.type === 'booking').at(-1)?.date), company: company.data?.name ?? '' });

  return (
    <div className="space-y-3">
      <div className="card bg-brand-600 p-4 text-white">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-lg font-bold">{p.name}</div>
            <div className="truncate text-xs opacity-85">{[p.company, p.mobile, p.city].filter(Boolean).join(' · ')}</div>
          </div>
          {allow('write') && <button className="rounded bg-white/15 px-2.5 py-1 text-xs font-semibold" onClick={() => setEdit(true)}>બદલો</button>}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded bg-white/15 p-2"><div className="text-[11px] opacity-85">કુલ ચાર્જ</div><Money v={q.data.billed} className="font-bold" /></div>
          <div className="rounded bg-white/15 p-2"><div className="text-[11px] opacity-85">મળ્યા</div><Money v={q.data.paid} className="font-bold" /></div>
          <div className="rounded bg-white p-2 text-[#B10E1C]"><div className="text-[11px]">બાકી</div><Money v={q.data.balance} className="font-bold" /></div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {allow('write') && <button className="btn-primary py-2.5" onClick={() => setPay(true)}><Plus className="h-4 w-4" /> પેમેન્ટ મળ્યું</button>}
        <a className={cx('btn-wa py-2.5', !(p.whatsapp || p.mobile) && 'pointer-events-none opacity-50')} href={waLink(p.whatsapp || p.mobile, reminder)} target="_blank" rel="noreferrer">
          <MessageCircle className="h-4 w-4" /> બાકીની યાદ
        </a>
      </div>
      <div className="card">
        <div className="border-b border-line px-4 py-2.5 text-sm font-semibold">ખાતું (બુકિંગ + પેમેન્ટ)</div>
        {ledger.length ? (
          ledger.map((r) => {
            const body = (
              <>
                <div className="w-20 shrink-0 text-xs text-slate-500">{fmtDate(r.date)}</div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{r.type === 'booking' ? `બુકિંગ ${r.ref}` : `પેમેન્ટ · ${MODE_LABEL[r.ref] ?? r.ref}`}</div>
                  {r.note && <div className="truncate text-xs text-slate-500">{r.note}</div>}
                </div>
                <div className="text-right">
                  <div className={cx('text-sm font-semibold', r.credit ? 'text-[#0E700E]' : '')}>{r.credit ? `− ${money(r.credit)}` : money(r.debit)}</div>
                  <div className="text-[11px] text-slate-500">બાકી {money(r.balance)}</div>
                </div>
              </>
            );
            return r.type === 'booking' ? (
              <Link key={r.id} to={`/bookings/${r.id}`} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-0 hover:bg-slate-50">{body}</Link>
            ) : (
              <div key={r.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-0">{body}</div>
            );
          })
        ) : (
          <Empty title="હજી કોઈ વ્યવહાર નથી" />
        )}
      </div>
      <PaymentModal open={pay} partyId={p.id} suggested={q.data.balance} onClose={() => setPay(false)} />
      <PartyModal open={edit} value={p} onClose={() => setEdit(false)} />
    </div>
  );
}
