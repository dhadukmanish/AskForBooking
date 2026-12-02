import { useEffect, useState } from 'react';
import { todayIST } from '@afb/shared';
import { useSave } from '@/lib/api';
import type { Party } from '@/lib/hooks';
import { MODE_LABEL } from '@/lib/hooks';
import { Field, Modal } from './ui';
import { DateInput } from './DateInput';

const emptyParty = { name: '', company: '', mobile: '', whatsapp: '', city: '', gstin: '', notes: '', isActive: true };

/** Add / edit a party. onSaved gets the saved row (used by the booking form to select it). */
export function PartyModal({ open, value, onClose, onSaved }: { open: boolean; value?: Partial<Party> | null; onClose: () => void; onSaved?: (p: Party) => void }) {
  const [f, setF] = useState<typeof emptyParty & { id?: string }>(emptyParty);
  useEffect(() => {
    if (open) setF({ ...emptyParty, ...(value ?? {}) } as typeof f);
  }, [open, value]);
  const save = useSave<Party>({ invalidate: ['parties'], success: 'પાર્ટી સેવ થઈ', onSuccess: (p) => { onSaved?.(p); onClose(); } });
  const set = (k: keyof typeof emptyParty, v: string) => setF({ ...f, [k]: v });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={f.id ? 'પાર્ટી બદલો' : 'નવી પાર્ટી'}
      footer={
        <button className="btn-primary" disabled={save.isPending || !f.name.trim()} onClick={() => save.mutate({ method: f.id ? 'put' : 'post', url: f.id ? `/api/parties/${f.id}` : '/api/parties', body: f })}>
          સેવ કરો
        </button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="નામ" required className="sm:col-span-2">
          <input className="input" autoFocus value={f.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="મોબાઇલ">
          <input className="input" inputMode="tel" value={f.mobile} onChange={(e) => set('mobile', e.target.value)} />
        </Field>
        <Field label="WhatsApp (અલગ હોય તો)">
          <input className="input" inputMode="tel" value={f.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} />
        </Field>
        <Field label="કંપની">
          <input className="input" value={f.company} onChange={(e) => set('company', e.target.value)} />
        </Field>
        <Field label="શહેર">
          <input className="input" value={f.city} onChange={(e) => set('city', e.target.value)} />
        </Field>
        <Field label="નોંધ" className="sm:col-span-2">
          <input className="input" value={f.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

/** Receive a payment for a party (optionally against one booking). */
export function PaymentModal({ open, partyId, bookingId, suggested, onClose }: { open: boolean; partyId: string; bookingId?: string | null; suggested?: number; onClose: () => void }) {
  const [f, setF] = useState({ payDate: todayIST(), amount: '', mode: 'cash', note: '' });
  useEffect(() => {
    if (open) setF({ payDate: todayIST(), amount: suggested && suggested > 0 ? String(suggested) : '', mode: 'cash', note: '' });
  }, [open, suggested]);
  const save = useSave({ invalidate: ['parties', 'bookings', 'booking', 'payments', 'ledger', 'dashboard'], success: 'પેમેન્ટ સેવ થયું', onSuccess: onClose });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="પેમેન્ટ મળ્યું"
      footer={
        <button className="btn-primary" disabled={save.isPending || !(Number(f.amount) > 0)} onClick={() => save.mutate({ method: 'post', url: '/api/payments', body: { ...f, partyId, bookingId: bookingId ?? null } })}>
          સેવ કરો
        </button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="રકમ ₹" required>
          <input className="input text-lg" inputMode="decimal" autoFocus value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        </Field>
        <Field label="તારીખ">
          <DateInput value={f.payDate} onChange={(v) => setF({ ...f, payDate: v })} />
        </Field>
        <Field label="કેવી રીતે" className="sm:col-span-2">
          <div className="grid grid-cols-4 gap-2">
            {Object.entries(MODE_LABEL).map(([k, l]) => (
              <button key={k} type="button" className={f.mode === k ? 'btn-primary' : 'btn-secondary'} onClick={() => setF({ ...f, mode: k })}>
                {l}
              </button>
            ))}
          </div>
        </Field>
        <Field label="નોંધ" className="sm:col-span-2">
          <input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
