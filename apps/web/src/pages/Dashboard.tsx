import { Link, Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Plus, Send } from 'lucide-react';
import { fmtDate } from '@afb/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/store';
import { STATUS_LABEL } from '@/lib/hooks';
import { Empty, Loading, Money, Stat, cx } from '@/components/ui';

interface Dash {
  monthEarned: number;
  monthBookings: number;
  outstanding: number;
  outstandingParties: number;
  todayCount: number;
  needsOnboarding: boolean;
  upcoming: { id: string; no: string; fromDate: string; toDate: string; deliveryDate: string | null; status: string; total: number; partyName: string; venue: string; balance: number }[];
}

export default function Dashboard() {
  const role = useAuth((s) => s.session?.user.role);
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dash>('/api/dashboard') });
  if (q.isLoading || !q.data) return <Loading />;
  const d = q.data;
  if (d.needsOnboarding && role === 'admin') return <Navigate to="/start" replace />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat bg="green" label="આ મહિનાની કમાણી" value={<Money v={d.monthEarned} />} sub={`${d.monthBookings} બુકિંગ`} />
        <Stat bg="red" label="બાકી લેણું" value={<Money v={d.outstanding} />} sub={`${d.outstandingParties} પાર્ટી`} tone={d.outstanding > 0 ? 'red' : undefined} />
        <Stat bg="blue" label="આજે ચાલુ" value={`${d.todayCount} બુકિંગ`} />
        <Link to="/bookings/new" className="card flex items-center justify-center gap-2 border border-[#DCDDF5] bg-[#F4F4FC] p-4 font-semibold text-brand-700 hover:bg-brand-50">
          <Plus className="h-5 w-5" /> નવું બુકિંગ
        </Link>
      </div>

      <Link to="/share" className="btn-wa w-full py-3 text-base">
        <Send className="h-5 w-5" /> ખાલી તારીખો WhatsApp કરો
      </Link>

      <div className="card">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="font-semibold">આવનારા બુકિંગ</h2>
          <Link to="/calendar" className="text-sm font-semibold text-brand-700">કેલેન્ડર જુઓ</Link>
        </div>
        {d.upcoming.length ? (
          d.upcoming.map((b) => (
            <Link key={b.id} to={`/bookings/${b.id}`} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0 hover:bg-slate-50">
              <div className="w-14 shrink-0 rounded bg-brand-50 py-1 text-center text-brand-800">
                <div className="text-lg font-bold leading-tight">{b.fromDate.slice(8)}</div>
                <div className="text-[10px]">{fmtDate(b.fromDate).slice(3)}</div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{b.partyName}</div>
                <div className="truncate text-xs text-slate-500">
                  {b.no} · {fmtDate(b.fromDate)}{b.toDate !== b.fromDate ? ` થી ${fmtDate(b.toDate)}` : ''}{b.venue ? ` · ${b.venue}` : ''}
                </div>
              </div>
              <div className="text-right">
                <Money v={b.total} className="font-semibold" />
                <div className={cx('text-[11px]', b.status === 'enquiry' ? 'text-amber-700' : b.balance > 0 ? 'text-[#B10E1C]' : 'text-[#0E700E]')}>
                  {b.status === 'enquiry' ? STATUS_LABEL.enquiry : b.balance > 0 ? <>બાકી <Money v={b.balance} /></> : 'પૂરું ચૂકવ્યું'}
                </div>
              </div>
            </Link>
          ))
        ) : (
          <Empty icon={<CalendarDays className="h-10 w-10" />} title="હજી કોઈ બુકિંગ નથી" action={<Link to="/bookings/new" className="btn-primary">પહેલું બુકિંગ ઉમેરો</Link>} />
        )}
      </div>
    </div>
  );
}
