import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { IndianRupee, Trash2 } from 'lucide-react';
import { addDays, fmtDate, todayIST } from '@afb/shared';
import { api, qs, useSave } from '@/lib/api';
import { MODE_LABEL, useCan, type Payment } from '@/lib/hooks';
import { Confirm, Empty, Loading, Money, PageHeader } from '@/components/ui';
import { DateInput } from '@/components/DateInput';

export default function Payments() {
  const allow = useCan();
  const [from, setFrom] = useState(addDays(todayIST(), -30));
  const [to, setTo] = useState(todayIST());
  const [del, setDel] = useState<Payment | null>(null);
  const q = useQuery({ queryKey: ['payments', from, to], queryFn: () => api.get<Payment[]>(`/api/payments${qs({ from, to })}`) });
  const remove = useSave({ invalidate: ['payments', 'parties', 'dashboard', 'ledger', 'booking'], success: 'કાઢી નાખ્યું', onSuccess: () => setDel(null) });
  const total = (q.data ?? []).reduce((a, p) => a + p.amount, 0);
  return (
    <div>
      <PageHeader title="પેમેન્ટ" subtitle={<>કુલ મળ્યા <Money v={total} className="font-semibold text-[#0E700E]" /></>} />
      <div className="mb-3 grid grid-cols-2 gap-2">
        <DateInput value={from} onChange={setFrom} />
        <DateInput value={to} min={from} onChange={setTo} />
      </div>
      {q.isLoading ? <Loading /> : (
        <div className="card">
          {q.data?.length ? q.data.map((p) => (
            <div key={p.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-0">
              <div className="w-20 shrink-0 text-xs text-slate-500">{fmtDate(p.payDate)}</div>
              <Link to={`/parties/${p.partyId}`} className="min-w-0 flex-1">
                <div className="truncate font-semibold">{p.partyName}</div>
                <div className="truncate text-xs text-slate-500">{MODE_LABEL[p.mode] ?? p.mode}{p.bookingNo && ` · ${p.bookingNo}`}{p.note && ` · ${p.note}`}</div>
              </Link>
              <Money v={p.amount} className="font-semibold text-[#0E700E]" />
              {allow('settings') && <button className="btn-ghost px-2" aria-label="કાઢી નાખો" onClick={() => setDel(p)}><Trash2 className="h-4 w-4" /></button>}
            </div>
          )) : <Empty icon={<IndianRupee className="h-10 w-10" />} title="આ સમયમાં કોઈ પેમેન્ટ નથી" />}
        </div>
      )}
      <Confirm open={!!del} onClose={() => setDel(null)} danger title="પેમેન્ટ કાઢી નાખવું છે?" text={del ? `${del.partyName} · ${fmtDate(del.payDate)}` : ''} confirmText="કાઢો" busy={remove.isPending} onConfirm={() => del && remove.mutate({ method: 'del', url: `/api/payments/${del.id}` })} />
    </div>
  );
}
