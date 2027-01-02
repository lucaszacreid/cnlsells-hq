'use client';
import { useActionState } from 'react';
import { joinWaitlist } from '@/lib/actions';

export function Waitlist() {
  const [state, action, pending] = useActionState(joinWaitlist, null as null | { ok: boolean; msg: string });
  if (state?.ok) return <p className="lp-form-done" role="status">{state.msg}</p>;
  return (
    <form action={action} className="lp-form">
      <div className="lp-form-row">
        <label><span>Your name</span><input name="name" autoComplete="name" /></label>
        <label><span>Email</span><input name="email" type="email" required autoComplete="email" /></label>
      </div>
      <div className="lp-form-row">
        <label><span>TikTok shop handle</span><input name="handle" placeholder="@yourshop" /></label>
        <label><span>Items in a typical live</span>
          <select name="volume" defaultValue="">
            <option value="" disabled>Choose one</option>
            <option>Under 50</option><option>50–150</option><option>150–300</option><option>300+</option>
          </select>
        </label>
      </div>
      <input name="company" tabIndex={-1} autoComplete="off" className="lp-hp" aria-hidden="true" />
      {state && !state.ok && <p className="lp-form-err" role="alert">{state.msg}</p>}
      <button className="lp-btn lp-btn-hv lp-btn-big" disabled={pending}>{pending ? 'Adding you…' : 'Get early access'}</button>
      <p className="lp-form-note">No card needed. We’ll email you when your spot opens.</p>
    </form>
  );
}
