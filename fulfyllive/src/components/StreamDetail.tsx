'use client';
import { useRouter } from 'next/navigation';
import { ProfitView, CostChip } from './LiveScreen';

export function StreamDetail({ L }: { L: any }) {
  const r = useRouter();
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3"><CostChip id={L.stream.id} cpu={L.stream.cpu} set={L.stream.cpuSet} onDone={() => r.refresh()} />
        <span className="text-sm text-white/50">Change it and every sale in this stream recalculates.</span></div>
      <ProfitView L={L} onChange={() => r.refresh()} />
    </div>
  );
}
