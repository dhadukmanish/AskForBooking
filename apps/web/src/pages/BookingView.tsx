import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MessageCircle, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { DEFAULT_WA_TEMPLATES, fillTemplate, fmtDate, money } from '@afb/shared';
import { api, useSave } from '@/lib/api';
import { MODE_LABEL, STATUS_LABEL, UNIT_LABEL, WORK_LABEL, useCan, useCompany, waLink, type Booking } from '@/lib/hooks';
import { Confirm, Loading, Money, cx } from '@/components/ui';
import { PaymentModal } from '@/components/Forms';

export default function BookingView() {
  const { id } = useParams();
  const nav = useNavigate();
  const allow = useCan();
  const company = useCompany();
  const q = useQuery({ queryKey: ['booking', id], queryFn: () => api.get<Booking>(`/api/bookings/${id}`) });
  const [pay, setPay] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [del, setDel] = useState(false);
  const inv = ['booking', 'bookings', 'dashboard', 'parties', 'ledger', 'calendar'];
  const status = useSave({ invalidate: inv, success: 'સેવ થયું', onSuccess: () => setCancel(false) });
  const remove = useSave({ invalidate: inv, success: 'કાઢી નાખ્યું', onSuccess: () => nav('/bookings', { replace: true }) });
  const send = useSave({ success: 'WhatsApp મોકલવા માટે મૂક્યું' });
  if (q.isLoading || !q.data) return <Loading />;
  const b = q.data;
  const p = b.party!;
  const to = p.whatsapp || p.mobile;
  const msg = fillTemplate(DEFAULT_WA_TEMPLATES.booking, {
    party: p.name,
    booking_no: b.bookingNo,
    from: fmtDate(b.fromDate),
    to: fmtDate(b.toDate),
    items: (b.lines ?? []).map((l) => `• ${l.itemName}${l.slot ? ` (${l.slot})` : ''} × ${l.qty}`).join('\n'),
    amount: money(b.total),
    paid: money(b.paid),
    balance: money(b.balance),
    company: company.data?.name ?? '',
  });

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <div className="card p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs text-slate-500">{b.bookingNo}</div>
            <Link to={`/parties/${p.id}`} className="block truncate text-lg font-bold hover:text-brand-700">{p.name}</Link>
            <div className="text-sm text-slate-600">
              {b.deliveryDate ? <>આપવાની તારીખ <b>{fmtDate(b.deliveryDate)}</b></> : <>{fmtDate(b.fromDate)}{b.toDate !== b.fromDate && <> થી {fmtDate(b.toDate)}</>}</>}
              {(b.event || b.venue) && <> · {[b.event, b.venue].filter(Boolean).join(', ')}</>}
            </div>
          </div>
          <span className={cx('rounded px-2 py-0.5 text-xs font-semibold', b.status === 'cancelled' ? 'bg-slate-200 text-slate-600' : b.status === 'enquiry' ? 'bg-amber-100 text-amber-900' : 'bg-brand-50 text-brand-800')}>{STATUS_LABEL[b.status]}</span>
        </div>
      </div>

      <div className="card">
        {(b.lines ?? []).map((l) => (
          <div key={l.id} className="flex justify-between border-b border-line px-4 py-2.5 text-sm">
            <div>
              <div className="font-semibold">{l.itemName}{l.slot && ` (${l.slot})`}</div>
              <div className="text-xs text-slate-500">{l.qty} × {money(l.rate)} / {UNIT_LABEL[l.unit ?? 'day']}{l.days > 1 && ` × ${l.days}`}</div>
            </div>
            <Money v={l.amount} className="font-semibold" />
          </div>
        ))}
        <div className="space-y-1 px-4 py-3 text-sm">
          {b.extraCharges > 0 && <div className="flex justify-between"><span className="text-slate-500">બીજા ચાર્જ</span><Money v={b.extraCharges} /></div>}
          {b.discount > 0 && <div className="flex justify-between"><span className="text-slate-500">ડિસ્કાઉન્ટ</span><span>− {money(b.discount)}</span></div>}
          <div className="flex justify-between text-base font-bold"><span>કુલ</span><Money v={b.total} /></div>
          <div className="flex justify-between text-[#0E700E]"><span>મળ્યા</span><Money v={b.paid} /></div>
          <div className="flex justify-between font-bold text-[#B10E1C]"><span>બાકી</span><Money v={b.balance} /></div>
          {b.deposit > 0 && <div className="flex justify-between text-slate-500"><span>ડિપોઝિટ (પાછી આપવાની)</span><Money v={b.deposit} /></div>}
        </div>
      </div>

      {b.deliveryDate && allow('write') && b.status !== 'cancelled' && (
        <div className="card p-3">
          <div className="mb-1.5 text-xs font-semibold text-slate-600">કામની સ્થિતિ</div>
          <div className="grid grid-cols-3 gap-2">
            {(['received', 'editing', 'delivered'] as const).map((w) => (
              <button key={`w${w}`} className={b.workStatus === w ? 'btn-primary' : 'btn-secondary'} onClick={() => status.mutate({ method: 'post', url: `/api/bookings/${b.id}/status`, body: { workStatus: w } })}>{WORK_LABEL[w]}</button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {allow('write') && b.status !== 'cancelled' && <button className="btn-primary py-2.5" onClick={() => setPay(true)}><Plus className="h-4 w-4" /> પેમેન્ટ મળ્યું</button>}
        <a className={cx('btn-wa py-2.5', !to && 'pointer-events-none opacity-50')} href={waLink(to, msg)} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" /> WhatsApp ખોલો</a>
        <button className="btn-secondary py-2.5" disabled={!to || send.isPending} onClick={() => send.mutate({ method: 'post', url: '/api/whatsapp/send', body: { to, message: msg, eventType: 'BOOKING', refId: b.id } })}><Send className="h-4 w-4" /> API થી મોકલો</button>
        {allow('write') && b.status !== 'cancelled' && <Link to={`/bookings/${b.id}/edit`} className="btn-secondary py-2.5"><Pencil className="h-4 w-4" /> બદલો</Link>}
        {allow('write') && b.status === 'enquiry' && <button className="btn-secondary py-2.5" onClick={() => status.mutate({ method: 'post', url: `/api/bookings/${b.id}/status`, body: { status: 'confirmed' } })}>કન્ફર્મ કરો</button>}
      </div>

      {b.payments && b.payments.length > 0 && (
        <div className="card">
          <div className="border-b border-line px-4 py-2.5 text-sm font-semibold">પેમેન્ટ</div>
          {b.payments.map((y) => (
            <div key={y.id} className="flex justify-between border-b border-line px-4 py-2 text-sm last:border-0">
              <span>{fmtDate(y.payDate)} · {MODE_LABEL[y.mode] ?? y.mode}{y.note && ` · ${y.note}`}</span>
              <Money v={y.amount} className="font-semibold text-[#0E700E]" />
            </div>
          ))}
        </div>
      )}

      {allow('write') && b.status !== 'cancelled' && (
        <div className="flex justify-between pt-2">
          <button className="btn-ghost text-[#B10E1C]" onClick={() => setCancel(true)}>બુકિંગ રદ કરો</button>
          {allow('settings') && !b.payments?.length && <button className="btn-ghost text-[#B10E1C]" onClick={() => setDel(true)}><Trash2 className="h-4 w-4" /> કાઢી નાખો</button>}
        </div>
      )}

      <PaymentModal open={pay} partyId={p.id} bookingId={b.id} suggested={b.balance} onClose={() => setPay(false)} />
      <Confirm open={cancel} onClose={() => setCancel(false)} danger title="બુકિંગ રદ કરવું છે?" text="તારીખો ફરી ખાલી થઈ જશે. મળેલા પેમેન્ટ પાર્ટીના ખાતામાં રહેશે." confirmText="રદ કરો" busy={status.isPending}
        onConfirm={() => status.mutate({ method: 'post', url: `/api/bookings/${b.id}/status`, body: { status: 'cancelled' } })} />
      <Confirm open={del} onClose={() => setDel(false)} danger title="બુકિંગ કાઢી નાખવું છે?" text="આ પાછું નહીં આવે." confirmText="કાઢો" busy={remove.isPending} onConfirm={() => remove.mutate({ method: 'del', url: `/api/bookings/${b.id}` })} />
    </div>
  );
}
