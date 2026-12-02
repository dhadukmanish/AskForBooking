import { useQuery } from '@tanstack/react-query';
import { can, type Permission } from '@afb/shared';
import { api } from './api';
import { useAuth } from './store';

export interface Party {
  id: string;
  name: string;
  company: string;
  mobile: string;
  whatsapp: string;
  city: string;
  gstin: string;
  notes: string;
  isActive: boolean;
  billed?: number;
  paid?: number;
  balance?: number;
}
export type ItemKind = 'day' | 'slot' | 'project';
export interface SlotDef { name: string; from: string; to: string; rate: number }
export interface Item {
  id: string;
  name: string;
  category: string;
  kind: ItemKind;
  unit: 'day' | 'hour' | 'piece' | 'person' | 'event';
  rate: number;
  stockQty: number;
  slots: SlotDef[];
  capacity: number;
  capacityPeriod: 'week' | 'month';
  color: string;
  isActive: boolean;
}
export interface BookingLine { id?: string; itemId: string; qty: number; rate: number; days: number; slot: string; amount?: number; itemName?: string; kind?: ItemKind; unit?: string }
export interface Payment { id: string; partyId: string; bookingId: string | null; payDate: string; amount: number; mode: string; note: string; partyName?: string; bookingNo?: string | null }
export interface Booking {
  id: string;
  bookingNo: string;
  partyId: string;
  fromDate: string;
  toDate: string;
  venue: string;
  event: string;
  status: 'enquiry' | 'confirmed' | 'done' | 'cancelled';
  guests: number;
  extraCharges: number;
  discount: number;
  deposit: number;
  deliveryDate: string | null;
  workStatus: '' | 'received' | 'editing' | 'delivered';
  notes: string;
  total: number;
  paid: number;
  balance: number;
  party?: Party;
  partyName?: string;
  partyMobile?: string;
  lines?: BookingLine[];
  items?: { itemId: string; name: string; qty: number; slot: string; color: string }[];
  payments?: Payment[];
}

export const useParties = (all = false) => useQuery({ queryKey: ['parties', all], queryFn: () => api.get<Party[]>(`/api/parties${all ? '?all=1' : ''}`) });
export const useItems = (all = false) => useQuery({ queryKey: ['items', all], queryFn: () => api.get<Item[]>(`/api/items${all ? '?all=1' : ''}`) });
export const useCompany = () => useQuery({ queryKey: ['company'], queryFn: () => api.get<Record<string, any>>('/api/settings/company') });

/** What the signed-in user's role may do (the API enforces the same rules). */
export function useCan() {
  const role = useAuth((s) => s.session?.user.role);
  return (p: Permission) => can(role, p);
}

export const KIND_LABEL: Record<ItemKind, string> = { day: 'દિવસ પ્રમાણે', slot: 'Slot પ્રમાણે', project: 'Project' };
export const UNIT_LABEL: Record<string, string> = { day: 'દિવસ', hour: 'કલાક', piece: 'નંગ', person: 'વ્યક્તિ', event: 'પ્રસંગ' };
export const STATUS_LABEL: Record<string, string> = { enquiry: 'પૂછપરછ', confirmed: 'કન્ફર્મ', done: 'પૂરું', cancelled: 'રદ' };
export const MODE_LABEL: Record<string, string> = { cash: 'રોકડ', upi: 'UPI', bank: 'બેંક', cheque: 'ચેક' };
export const WORK_LABEL: Record<string, string> = { received: 'મળ્યું', editing: 'ચાલુ', delivered: 'આપ્યું' };

/** wa.me link (free, opens WhatsApp with the text ready). */
export function waLink(mobile: string, text: string) {
  const d = (mobile || '').replace(/\D/g, '');
  const n = d.length === 10 ? `91${d}` : d;
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}
