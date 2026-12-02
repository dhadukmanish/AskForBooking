import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Clapperboard, Flower2, House, MonitorPlay, Plus } from 'lucide-react';
import { useSave } from '@/lib/api';
import { cx } from '@/components/ui';

const TYPES = [
  { id: 'rental', name: 'LED / રેન્ટલ', sub: 'LED, સાઉન્ડ, લાઇટ', icon: MonitorPlay },
  { id: 'photographer', name: 'ફોટોગ્રાફર', sub: 'શૂટ, ડ્રોન', icon: Camera },
  { id: 'editor', name: 'વિડિયો એડિટર', sub: 'એડિટિંગ, આલ્બમ', icon: Clapperboard },
  { id: 'venue', name: 'ફાર્મ હાઉસ / હૉલ', sub: 'સવાર, સાંજ, રાત slot', icon: House },
  { id: 'decor', name: 'ડેકોર / મેકઅપ', sub: 'પ્રસંગ પ્રમાણે', icon: Flower2 },
  { id: 'other', name: 'બીજું', sub: 'જાતે ઉમેરો', icon: Plus },
];

/** First login: one question, then sample items are added (all editable later). */
export default function Start() {
  const [type, setType] = useState('');
  const nav = useNavigate();
  const save = useSave({ invalidate: ['dashboard', 'items'], onSuccess: () => nav(type === 'other' ? '/items' : '/', { replace: true }) });
  return (
    <div className="mx-auto max-w-lg space-y-4 py-4">
      <div>
        <h1 className="text-2xl font-bold">તમારો બિઝનેસ શું છે?</h1>
        <p className="mt-1 text-sm text-slate-600">પસંદ કરો એટલે નમૂનાની આઇટમ અને ભાવ આપમેળે ઉમેરાશે. પછી ગમે ત્યારે બદલી શકો.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {TYPES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setType(t.id)}
            className={cx('flex min-h-[104px] flex-col items-center justify-center gap-1 rounded-lg border bg-white p-3', type === t.id ? 'border-2 border-brand-600 bg-brand-50 text-brand-800' : 'border-slate-300 text-slate-700')}
          >
            <t.icon className="h-7 w-7" />
            <span className="font-semibold">{t.name}</span>
            <span className="text-[11px] text-slate-500">{t.sub}</span>
          </button>
        ))}
      </div>
      <button className="btn-primary w-full py-3 text-base" disabled={!type || save.isPending} onClick={() => save.mutate({ method: 'post', url: '/api/onboarding', body: { type } })}>
        શરૂ કરો
      </button>
    </div>
  );
}
