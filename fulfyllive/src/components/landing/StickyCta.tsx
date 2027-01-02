'use client';
import { useEffect, useState } from 'react';

/** Mobile-only bar; hides at the top of the page and once the sign-up form is on screen. */
export function StickyCta() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const join = document.getElementById('join');
    let joinVisible = false;
    const io = new IntersectionObserver(([e]) => { joinVisible = e.isIntersecting; update(); }, { threshold: 0.1 });
    const update = () => setShow(scrollY > 500 && !joinVisible);
    if (join) io.observe(join);
    addEventListener('scroll', update, { passive: true }); update();
    return () => { io.disconnect(); removeEventListener('scroll', update); };
  }, []);
  return (
    <a href="#join" className={`lp-sticky ${show ? 'is-on' : ''}`} aria-hidden={!show} tabIndex={show ? 0 : -1}>
      <span><b>£29.99</b> a month</span><span className="lp-btn lp-btn-hv">Get early access</span>
    </a>
  );
}
