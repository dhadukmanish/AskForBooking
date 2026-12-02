import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Plus } from 'lucide-react';
import { fmtDate, todayIST } from '@afb/shared';
import { api, qs } from '@/lib/api';
import { STATUS_LABEL, WORK_LABEL, type Booking } from '@/lib/hooks';
import { Empty, Loading, Money, PageHeader, SearchBox, Tabs, cx } from '@/components/ui';

type View = 'upcoming' | 'enquiry' | 'due' | 'past' | 'cancelled';

export default function Bookings() {
  const [view, setView] = useState<View>('upcoming');
  const [s, setS] = useState('');
  const today = todayIST();
  const params =
    view === 'upcoming' ? { from: today, status: 'confirmed' } : view === 'enquiry' ? { status: 'enquiry' } : view === 'past' ? { to: today, status: 'confirmed,done' } : view === 'cancelled' ? { status: 'cancelled' } : { status: 'confirmed,done' };
  const q = useQuery({ queryKey: ['bookings', view, s], queryFn: () => api.get<Booking[]>(`/api/bookings${qs({ ...params, q: s })}`) });
  const rows = (q.data ?? []).filter((b) => view !== 'due' || b.balance > 0);

  return (
    <div>
      <PageHeader title="બુકિંગ" actions={<Link to="/bookings/new" className="btn-primary"><Plus className="h-4 w-4" /> નવું</Link>} />
      <Tabs<View>
        value={view}
        onChange={setView}
        tabs={[
          { value: 'upcoming', label: 'આવનારા' },
          { value: 'enquiry', label: 'પૂછપરછ' },
          { value: 'due', label: 'બાકી રકમ' },
          { value: 'past', label: 'જૂના' },
          { value: 'cancelled', label: 'રદ' },
        ]}
      />
      <SearchBox value={s} onChange={setS} placeholder="પાર્ટી, બુકિંગ નં, સ્થળ…" className="mb-3" />
      {q.isLoading ? (
        <Loading />
      ) : (
        <div className="card">
          {rows.length ? (
            rows.map((b) => (
              <Link key={b.id} to={`/bookings/${b.id}`} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0 hover:bg-slate-50">
                <div className="flex w-1.5 shrink-0 flex-col gap-0.5 self-stretch">
                  {(b.items ?? []).slice(0, 3).map((i) => <span key={i.itemId + i.slot} className="flex-1 rounded" style={{ background: i.color }} />)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{b.partyName}</div>
                  <div className="truncate text-xs text-slate-500">
                    {b.bookingNo} · {b.deliveryDate ? `આપવાનું ${fmtDate(b.deliveryDate)}` : `${fmtDate(b.fromDate)}${b.toDate !== b.fromDate ? ` – ${fmtDate(b.toDate)}` : ''}`}
                  </div>
                  <div className="truncate text-xs text-slate-500">{(b.items ?? []).map((i) => `${i.name}${i.slot ? ` (${i.slot})` : ''}`).join(', ')}</div>
                </div>
                <div className="text-right">
                  <Money v={b.total} className="font-semibold" />
                  <div className={cx('text-[11px]', b.status === 'cancelled' ? 'text-slate-500' : b.balance > 0 ? 'text-[#B10E1C]' : 'text-[#0E700E]')}>
                    {b.status === 'cancelled' || b.status === 'enquiry' ? STATUS_LABEL[b.status] : b.workStatus ? WORK_LABEL[b.workStatus] : b.balance > 0 ? <>બાકી <Money v={b.balance} /></> : 'ચૂકવ્યું'}
                  </div>
                </div>
              </Link>
            ))
          ) : (
            <Empty icon={<ClipboardList className="h-10 w-10" />} title="કોઈ બુકિંગ નથી" />
          )}
        </div>
      )}
    </div>
  );
}
