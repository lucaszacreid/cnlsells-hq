'use client';

/** Opens the mini screen as a floating always-on-top window (Chrome/Edge), or a small window elsewhere. */
export function PopOut({ className = '', label = 'Pop-up' }: { className?: string; label?: string }) {
  const open = async () => {
    const dpip = (window as any).documentPictureInPicture;
    if (dpip?.requestWindow) {
      try {
        const w = await dpip.requestWindow({ width: 340, height: 520 });
        w.document.body.style.margin = '0'; w.document.body.style.background = '#0d0e10';
        const f = w.document.createElement('iframe');
        f.src = '/mini'; f.title = 'FulfylLive';
        f.style.cssText = 'border:0;width:100vw;height:100vh;display:block';
        w.document.body.append(f);
        return;
      } catch {}
    }
    window.open('/mini', 'fl-mini', 'popup,width=360,height=560');
  };
  return <button type="button" onClick={open} className={`btn btn-ghost ${className}`}>⧉ {label}</button>;
}
