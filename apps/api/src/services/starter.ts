/** Sample items a new business gets after choosing its type on first login. All editable. */
type Starter = { name: string; category: string; kind: 'day' | 'slot' | 'project'; unit: 'day' | 'hour' | 'piece' | 'person' | 'event'; rate: number; stockQty?: number; slots?: { name: string; from: string; to: string; rate: number }[]; capacity?: number; color?: string };

export const STARTER_ITEMS: Record<string, Starter[]> = {
  rental: [
    { name: 'LED વોલ', category: 'LED', kind: 'day', unit: 'day', rate: 8000, stockQty: 1 },
    { name: 'સાઉન્ડ સિસ્ટમ', category: 'સાઉન્ડ', kind: 'day', unit: 'day', rate: 5000, stockQty: 1, color: '#BC4B09' },
    { name: 'સ્ટેજ લાઇટ', category: 'લાઇટ', kind: 'day', unit: 'piece', rate: 800, stockQty: 10, color: '#0B6A0B' },
  ],
  photographer: [
    { name: 'લગ્ન શૂટ (ફોટો + વિડિયો)', category: 'શૂટ', kind: 'day', unit: 'day', rate: 25000, stockQty: 1 },
    { name: 'પ્રી-વેડિંગ શૂટ', category: 'શૂટ', kind: 'day', unit: 'event', rate: 15000, stockQty: 1, color: '#B4235A' },
    { name: 'ડ્રોન', category: 'ડ્રોન', kind: 'day', unit: 'day', rate: 5000, stockQty: 1, color: '#0F6CBD' },
  ],
  editor: [
    { name: 'લગ્ન હાઇલાઇટ વિડિયો', category: 'એડિટિંગ', kind: 'project', unit: 'event', rate: 8000, capacity: 4 },
    { name: 'ફુલ લગ્ન વિડિયો', category: 'એડિટિંગ', kind: 'project', unit: 'event', rate: 15000, capacity: 2, color: '#B4235A' },
    { name: 'આલ્બમ ડિઝાઇન', category: 'આલ્બમ', kind: 'project', unit: 'piece', rate: 3000, capacity: 6, color: '#0B6A0B' },
  ],
  venue: [
    {
      name: 'ફાર્મ હાઉસ',
      category: 'વેન્યુ',
      kind: 'slot',
      unit: 'event',
      rate: 15000,
      stockQty: 1,
      slots: [
        { name: 'સવાર', from: '08:00', to: '16:00', rate: 12000 },
        { name: 'સાંજ', from: '17:00', to: '23:59', rate: 18000 },
        { name: 'રાત', from: '20:00', to: '08:00', rate: 10000 },
      ],
    },
    { name: 'વધારાના મહેમાન', category: 'વેન્યુ', kind: 'day', unit: 'person', rate: 300, stockQty: 9999, color: '#616161' },
  ],
  decor: [
    { name: 'સ્ટેજ ડેકોર', category: 'ડેકોર', kind: 'day', unit: 'event', rate: 20000, stockQty: 1 },
    { name: 'બ્રાઇડલ મેકઅપ', category: 'મેકઅપ', kind: 'day', unit: 'event', rate: 12000, stockQty: 1, color: '#B4235A' },
  ],
  other: [],
};
