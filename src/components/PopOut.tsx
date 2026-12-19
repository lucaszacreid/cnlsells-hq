'use client';

/** Opens the mini scoreboard as a floating always-on-top window (Chrome/Edge), or a small window elsewhere. */
export function PopOut({ className = '' }: { className?: string }) {
  const open = async () => {
    const dpip = (window as any).documentPictureInPicture;
    if (dpip?.requestWindow) {
      try {
        const w = await dpip.requestWindow({ width: 340, height: 560 });
        w.document.body.style.margin = '0';
        const f = w.document.createElement('iframe');
        f.src = '/mini'; f.title = 'Live profit';
        f.style.cssText = 'border:0;width:100vw;height:100vh;display:block';
        w.document.body.append(f);
        return;
      } catch {}
    }
    window.open('/mini', 'hq-mini', 'popup,width=360,height=600');
  };
  return <button type="button" onClick={open} className={`rounded-lg border border-line bg-white px-3 py-2 text-sm font-bold ${className}`}>Pop out mini screen</button>;
}

/** On the Live profit page with nothing running: refresh once a live starts itself. */
export function WaitForLive() {
  if (typeof window !== 'undefined') {
    const w = window as any;
    if (!w.__hqWait) {
      w.__hqWait = setInterval(async () => {
        try { const r = await fetch('/api/live', { cache: 'no-store' }); const j = await r.json(); if (j.session) { clearInterval(w.__hqWait); location.reload(); } } catch {}
      }, 10000);
    }
  }
  return null;
}
