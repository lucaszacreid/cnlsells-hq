'use client';
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend, ReferenceLine, AreaChart, Area } from 'recharts';

const gbp = (p: number) => '£' + Math.round(p / 100).toLocaleString('en-GB');
const tip = { contentStyle: { borderRadius: 12, border: '1px solid #ddd6c6', fontFamily: 'Archivo' }, formatter: (v: any) => gbp(Number(v)) };

export function MonthlyChart({ data }: { data: { label: string; gross: number; costs: number; profit: number }[] }) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#eee8dc" vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis tickFormatter={gbp} tickLine={false} axisLine={false} fontSize={12} width={64} />
          <Tooltip {...tip} />
          <Legend wrapperStyle={{ fontSize: 13 }} />
          <ReferenceLine y={0} stroke="#7f7763" />
          <Bar isAnimationActive={false} dataKey="gross" name="Revenue" fill="#221d0b" radius={[6, 6, 0, 0]} />
          <Bar isAnimationActive={false} dataKey="costs" name="Costs" fill="#b7af9b" radius={[6, 6, 0, 0]} />
          <Line isAnimationActive={false} dataKey="profit" name="Profit" stroke="#d4a021" strokeWidth={3} dot={{ r: 3 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CashChart({ data }: { data: { label: string; cash: number }[] }) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7f7763" stopOpacity={0.5} /><stop offset="100%" stopColor="#7f7763" stopOpacity={0.05} /></linearGradient></defs>
          <CartesianGrid stroke="#eee8dc" vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis tickFormatter={gbp} tickLine={false} axisLine={false} fontSize={12} width={70} />
          <Tooltip {...tip} />
          <ReferenceLine y={0} stroke="#c8312b" strokeWidth={2} />
          <Area isAnimationActive={false} dataKey="cash" name="Cash in bank" stroke="#221d0b" strokeWidth={2.5} fill="url(#g)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AovChart({ data, stockBe, trueBe }: { data: { label: string; aov: number; items: number }[]; stockBe: number; trueBe: number }) {
  const f = (p: number) => '£' + (p / 100).toFixed(2);
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#eee8dc" vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis tickFormatter={f} tickLine={false} axisLine={false} fontSize={12} width={60} />
          <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #ddd6c6', fontFamily: 'Archivo' }} formatter={(v: any, n: any) => n === 'Items' ? v : f(Number(v))} />
          <Legend wrapperStyle={{ fontSize: 13 }} />
          <Bar isAnimationActive={false} dataKey="aov" name="Avg per item" fill="#221d0b" radius={[6, 6, 0, 0]} />
          <ReferenceLine y={trueBe} stroke="#c8312b" strokeWidth={2} strokeDasharray="6 4" label={{ value: 'Breakeven', position: 'insideTopRight', fill: '#c8312b', fontSize: 12 }} />
          <ReferenceLine y={stockBe} stroke="#d4a021" strokeWidth={2} label={{ value: 'Stock cost', position: 'insideBottomRight', fill: '#9a6f00', fontSize: 12 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
