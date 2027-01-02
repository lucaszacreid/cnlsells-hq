'use client';
import { useEffect, useRef, useState } from 'react';

// chapter start times (seconds) in /demos/fulfyllive-film.mp4
const CH = [
  { at: 2.6, label: 'Sort as you sell', text: 'Each win shows its bin the second it sells.' },
  { at: 14.13, label: 'Pack out', text: 'Work down the bins and tick each parcel off.' },
  { at: 27.1, label: 'Profit per stream', text: 'Your real cost per item, recalculated live.' },
  { at: 35.64, label: 'The pop-up', text: 'The host sees every sale without switching screens.' },
];

/** One film of the real app, start to finish. Plays muted while on screen; chapter buttons jump to each stage. */
export function DemoVideos() {
  const [cur, setCur] = useState(0);
  const v = useRef<HTMLVideoElement>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const io = new IntersectionObserver(es => { const el = v.current; if (!el) return; if (es[0].isIntersecting) el.play().catch(() => {}); else el.pause(); }, { threshold: 0.4 });
    if (box.current) io.observe(box.current);
    return () => io.disconnect();
  }, []);
  const onTime = () => { const t = v.current?.currentTime ?? 0; let k = 0; CH.forEach((c, i) => { if (t >= c.at - 0.2) k = i; }); setCur(k); };
  const jump = (i: number) => { const el = v.current; if (!el) return; el.currentTime = CH[i].at; el.play().catch(() => {}); setCur(i); };
  return (
    <div ref={box} className="lp-vids">
      <div className="lp-vids-tabs" role="tablist" aria-label="Chapters">
        {CH.map((c, i) => (
          <button key={c.label} role="tab" aria-selected={i === cur} onClick={() => jump(i)}>
            <span className="lp-vids-n">{i + 1}</span>{c.label}
          </button>))}
      </div>
      <div className="lp-vids-frame">
        <video ref={v} muted playsInline loop preload="metadata" poster="/demos/fulfyllive-film.jpg" onTimeUpdate={onTime} aria-label="FulfylLive demo: sort as you sell, pack out, profit per stream and the pop-up">
          <source src="/demos/fulfyllive-film.mp4" type="video/mp4" />
        </video>
      </div>
      <p className="lp-vids-cap">{CH[cur].text}</p>
    </div>
  );
}
