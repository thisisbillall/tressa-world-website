'use client';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Lock, Loader2, BedDouble, Check, Send, ArrowLeft, Minus, Plus } from 'lucide-react';
import { ADVANCE_PERCENT, type PaymentPlan } from '@/lib/suiteAdvance';
import { convenienceFee } from '@/lib/convenienceFee';

// Staff-only "internal booking" page. Reception is redirected here (prefilled)
// from the POS webapp's "Pay with SMS" flow. It creates the booking and SMSes
// the guest a pay link — reusing the site's existing Razorpay order. Hidden
// from the public site (not linked anywhere), gated by a staff key that is
// validated server-side by /api/suite-bookings/internal-book.

const AUTH_KEY = 'tressa.internal.key';

type SuiteType = {
  name: string;
  base_price: number;
  // Each night priced (busy nights can cost more); the stay for one room.
  stay_base?: number;
  gst_rate: number;
  offer_percent: number;
  offer_label?: string | null;
  available_rooms: number;
  booking_enabled?: boolean;
};

const money = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const nightsBetween = (a: string, b: string) =>
  a && b ? Math.max(0, Math.round((+new Date(b) - +new Date(a)) / 86400000)) : 0;
const todayISO = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
};
const addDaysISO = (iso: string, d: number) => {
  const [y, m, dd] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, dd));
  dt.setUTCDate(dt.getUTCDate() + d);
  return dt.toISOString().slice(0, 10);
};

// "Back to dashboard". The staff app opens this page in a new tab, so the
// normal way back is to close the tab and land on the app again. If the tab
// can't be closed (opened some other way), go to the app page that opened it
// — passed as ?return= — but only to an allowed staff-app origin, so a crafted
// link can't turn this button into a redirect to some other site.
const STAFF_APP_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  ...(process.env.NEXT_PUBLIC_STAFF_APP_URL || '')
    .split(',')
    .map((u) => u.trim().replace(/\/+$/, ''))
    .filter(Boolean),
];

function safeReturn(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (!STAFF_APP_ORIGINS.includes(u.origin)) return null;
    if (!u.pathname.startsWith('/dashboard')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function BackToDashboard({ returnUrl, className = '' }: { returnUrl: string | null; className?: string }) {
  const [canGo, setCanGo] = useState(false);
  useEffect(() => {
    setCanGo(!!window.opener || !!returnUrl || window.history.length > 1);
  }, [returnUrl]);
  if (!canGo) return null;

  const fallback = () => {
    if (returnUrl) window.location.href = returnUrl;
    else window.history.back();
  };
  const goBack = () => {
    if (window.opener && !window.opener.closed) {
      try { window.opener.focus(); } catch { /* cross-origin focus can be refused */ }
      window.close();
      // Still here? The browser wouldn't close it — fall back.
      setTimeout(() => { if (!window.closed) fallback(); }, 250);
      return;
    }
    fallback();
  };

  return (
    <button
      type="button"
      onClick={goBack}
      className={`inline-flex items-center gap-1.5 text-sm font-medium text-[#5E141E] hover:underline ${className}`}
    >
      <ArrowLeft size={15} /> Back to dashboard
    </button>
  );
}

function InternalBooking() {
  const qp = useSearchParams();
  const returnUrl = safeReturn(qp.get('return'));

  const [staffKey, setStaffKey] = useState('');
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    const k = localStorage.getItem(AUTH_KEY);
    if (k) { setStaffKey(k); setAuthed(true); }
  }, []);

  // Prefilled from the webapp redirect.
  const [checkIn, setCheckIn] = useState(todayISO());
  const [checkOut, setCheckOut] = useState(addDaysISO(todayISO(), 1));
  const [guests, setGuests] = useState('2');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  // Rooms picked, by type: { "Aura - Celebration Suite": 1, "Aura - Delight Suite": 2 }.
  // Several types can go on one booking and one pay link.
  const [picked, setPicked] = useState<Record<string, number>>({});
  // Full stay now, or a 50% advance with the balance paid at the hotel.
  const [plan, setPlan] = useState<PaymentPlan>('full');
  // Convenience fee on top of what the link collects: on unless waived.
  const [feePercent, setFeePercent] = useState(0);
  const [addFee, setAddFee] = useState(true);

  useEffect(() => {
    const ci = qp.get('check_in') || todayISO();
    setCheckIn(ci);
    setCheckOut(qp.get('check_out') || addDaysISO(ci, 1));
    setGuests(qp.get('guests') || '2');
    setName(qp.get('name') || '');
    setPhone((qp.get('phone') || '').replace(/\D/g, '').slice(-10));
    // "rooms=Name:1|Name:2" from the staff app; older links send type + quantity.
    const fromLink: Record<string, number> = {};
    for (const part of (qp.get('rooms') || '').split('|')) {
      const i = part.lastIndexOf(':');
      const n = i > 0 ? part.slice(0, i).trim() : '';
      const q = i > 0 ? parseInt(part.slice(i + 1)) || 0 : 0;
      if (n && q > 0) fromLink[n] = (fromLink[n] ?? 0) + q;
    }
    if (!Object.keys(fromLink).length && qp.get('type')) fromLink[qp.get('type')!] = parseInt(qp.get('quantity') || '1') || 1;
    setPicked(fromLink);
    setPlan(qp.get('plan') === 'advance' ? 'advance' : 'full');
  }, [qp]);

  const [types, setTypes] = useState<SuiteType[]>([]);
  const [loadingTypes, setLoadingTypes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    ref: string; total: number; sms: boolean; url: string;
    plan: PaymentPlan; payNow: number; balance: number; fee: number;
  } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    if (!result) return;
    try { await navigator.clipboard.writeText(result.url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked — link is still visible */ }
  };

  const cancelHold = async () => {
    if (!result) return;
    setCancelling(true); setErr(null);
    try {
      const r = await fetch('/api/suite-bookings/internal-cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-internal-secret': staffKey },
        body: JSON.stringify({ group_ref: result.ref }),
      });
      const j = await r.json();
      if (j.success && j.released > 0) { setResult(null); setErr(null); void loadTypes(); }
      else if (j.success) { setErr(j.note || 'Nothing to cancel. The guest may have already paid.'); }
      else { setErr(j.error || 'Could not cancel'); }
    } catch { setErr('Could not cancel'); }
    finally { setCancelling(false); }
  };

  const nights = nightsBetween(checkIn, checkOut);

  const loadTypes = useCallback(async () => {
    if (!checkIn || !checkOut || nights < 1) { setTypes([]); return; }
    setLoadingTypes(true);
    try {
      const r = await fetch(`/api/suite-types?check_in=${checkIn}&check_out=${checkOut}`, { cache: 'no-store' });
      const j = await r.json();
      if (j.success) {
        setTypes(j.data);
        // Keep only picks that still exist and are bookable, capped at what's free.
        setPicked((prev) => {
          const next: Record<string, number> = {};
          for (const t of j.data as SuiteType[]) {
            const q = prev[t.name];
            if (q && t.booking_enabled !== false && t.available_rooms > 0) next[t.name] = Math.min(q, t.available_rooms);
          }
          return next;
        });
      }
    } finally {
      setLoadingTypes(false);
    }
  }, [checkIn, checkOut, nights]);

  useEffect(() => { if (authed) void loadTypes(); }, [authed, loadTypes]);

  const pickedList = useMemo(
    () => types.filter((t) => (picked[t.name] ?? 0) > 0).map((t) => ({ type: t, quantity: picked[t.name] })),
    [types, picked],
  );
  const roomCount = pickedList.reduce((n, p) => n + p.quantity, 0);
  const estTotal = useMemo(
    () =>
      pickedList.reduce((sum, { type: t, quantity: q }) => {
        const stay = t.stay_base ?? t.base_price * nights;
        return sum + stay * (1 - (t.offer_percent || 0) / 100) * (1 + t.gst_rate / 100) * q;
      }, 0),
    [pickedList, nights],
  );
  const setQty = (t: SuiteType, q: number) =>
    setPicked((prev) => {
      const next = { ...prev };
      const capped = Math.max(0, Math.min(q, t.available_rooms));
      if (capped > 0) next[t.name] = capped;
      else delete next[t.name];
      return next;
    });
  // Same rounding as the server (whole rupees), so the estimate matches the SMS.
  const estAdvance = Math.round((estTotal * ADVANCE_PERCENT) / 100);
  const estPayNow = plan === 'advance' ? estAdvance : estTotal;
  const estFee = addFee ? convenienceFee(estPayNow, feePercent) : 0;

  // The fee percentage, from settings (0 = off).
  useEffect(() => {
    if (!authed || !staffKey) return;
    fetch('/api/suite-bookings/internal-book', { headers: { 'x-internal-secret': staffKey }, cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => { if (j?.success) setFeePercent(Number(j.data?.convenience_fee_percent) || 0); })
      .catch(() => {});
  }, [authed, staffKey]);

  const submit = async () => {
    setErr(null);
    if (!name.trim()) return setErr('Enter guest name');
    if (phone.replace(/\D/g, '').length !== 10) return setErr('Enter a valid 10-digit phone');
    if (roomCount < 1) return setErr('Pick at least one room');
    if (nights < 1) return setErr('Check-out must be after check-in');

    setBusy(true);
    try {
      const r = await fetch('/api/suite-bookings/internal-book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-internal-secret': staffKey },
        body: JSON.stringify({
          rooms: pickedList.map((p) => ({ type_name: p.type.name, quantity: p.quantity })),
          check_in: checkIn,
          check_out: checkOut,
          customer_name: name.trim(),
          customer_phone: phone,
          guests: parseInt(guests) || 1,
          payment_plan: plan,
          convenience_fee: feePercent > 0 && addFee,
        }),
      });
      const j = await r.json();
      if (r.status === 401) { setErr('Wrong staff key.'); setAuthed(false); localStorage.removeItem(AUTH_KEY); return; }
      if (j.success) {
        setResult({
          ref: j.group.group_ref, total: j.total_amount, sms: j.sms_sent, url: j.pay_url,
          plan: j.payment_plan === 'advance' ? 'advance' : 'full',
          payNow: j.pay_now ?? j.total_amount,
          balance: j.balance ?? 0,
          fee: j.convenience_fee ?? 0,
        });
      } else {
        setErr(j.error || 'Could not create booking');
      }
    } catch (e: any) {
      setErr(e?.message || 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  // ── Gate ──
  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fdf8ea] px-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (staffKey.trim()) { localStorage.setItem(AUTH_KEY, staffKey.trim()); setAuthed(true); }
          }}
          className="bg-white border border-[#5E141E]/15 rounded-2xl p-8 w-full max-w-sm shadow-[0_30px_80px_rgba(94,20,30,0.1)]"
        >
          <div className="flex items-center gap-3 text-[#5E141E] mb-6">
            <Lock size={18} />
            <p className="font-serif text-xl tracking-wider">Staff Booking Access</p>
          </div>
          <input
            type="password"
            autoFocus
            value={staffKey}
            onChange={(e) => setStaffKey(e.target.value)}
            placeholder="Staff key"
            className="w-full border border-stone-300 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#5E141E]"
          />
          <button className="mt-4 w-full rounded-xl bg-[#5E141E] text-white font-semibold py-3">Enter</button>
          <div className="mt-4 text-center">
            <BackToDashboard returnUrl={returnUrl} />
          </div>
        </form>
      </div>
    );
  }

  // ── Success ──
  if (result) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fdf8ea] px-5 py-10">
        <div className="w-full max-w-md bg-white border border-[#5E141E]/15 rounded-2xl p-6 text-center shadow-[0_30px_80px_rgba(94,20,30,0.1)]">
          <div className="text-4xl mb-3">📩</div>
          <p className="font-semibold text-lg text-stone-900">
            Booking held · {result.ref}
          </p>
          <p className="text-sm text-stone-500 mt-1">
            {result.sms ? 'Pay link SMS sent to the guest.' : 'Booking created (SMS not sent, check Twilio).'}
          </p>
          {result.plan === 'advance' ? (
            <div className="text-sm text-stone-600 mt-3 space-y-0.5">
              <p>Advance via link: <b>{money(result.payNow)}</b></p>
              {result.fee > 0 && <p>Convenience fee: <b>{money(result.fee)}</b> · guest pays <b>{money(result.payNow + result.fee)}</b></p>}
              <p>Balance at check-in: <b>{money(result.balance)}</b></p>
              <p className="text-xs text-stone-400">Stay total {money(result.total)}</p>
            </div>
          ) : (
            <div className="text-sm text-stone-600 mt-3 space-y-0.5">
              <p>Amount: <b>{money(result.total)}</b></p>
              {result.fee > 0 && <p>Convenience fee: <b>{money(result.fee)}</b> · guest pays <b>{money(result.total + result.fee)}</b></p>}
            </div>
          )}
          <a href={result.url} target="_blank" rel="noreferrer" className="text-xs text-[#5E141E] underline break-all mt-2 block">
            {result.url}
          </a>
          <p className="text-[11px] text-stone-400 mt-4">
            The guest pays via the link. Once paid, it confirms automatically. The room is held for 20 minutes.
          </p>

          {err && <p className="mt-3 text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{err}</p>}

          <div className="mt-5 flex flex-col gap-2">
            <div className="flex gap-2">
              <button
                onClick={copyLink}
                className="flex-1 rounded-xl border border-[#5E141E]/30 text-[#5E141E] px-3 py-2.5 text-sm font-medium hover:bg-[#5E141E]/[0.05] transition-colors"
              >
                {copied ? 'Copied ✓' : 'Copy pay link'}
              </button>
              <button
                onClick={cancelHold}
                disabled={cancelling}
                className="flex-1 rounded-xl border border-rose-300 text-rose-600 px-3 py-2.5 text-sm font-medium hover:bg-rose-50 transition-colors disabled:opacity-60"
              >
                {cancelling ? 'Cancelling…' : 'Cancel & free room'}
              </button>
            </div>
            <button
              onClick={() => { setResult(null); setErr(null); void loadTypes(); }}
              className="rounded-xl bg-[#5E141E] text-white px-4 py-2.5 text-sm font-medium hover:bg-[#4a0f18] transition-colors"
            >
              New booking
            </button>
            <BackToDashboard returnUrl={returnUrl} className="self-center mt-1" />
          </div>
        </div>
      </div>
    );
  }

  // ── Form ──
  return (
    <div className="min-h-screen bg-[#fdf8ea] px-5 py-8">
      <div className="max-w-lg mx-auto mb-3">
        <BackToDashboard returnUrl={returnUrl} />
      </div>
      <div className="max-w-lg mx-auto bg-white border border-[#5E141E]/15 rounded-2xl p-6 shadow-[0_30px_80px_rgba(94,20,30,0.08)]">
        <p className="font-serif text-2xl text-[#5E141E]">Internal Suite Booking</p>
        <p className="text-xs uppercase tracking-[0.2em] text-stone-400 mb-5">Reception · Pay by SMS link</p>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
          <Field label="Check-in"><input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} className="inp" /></Field>
          <Field label="Check-out"><input type="date" value={checkOut} min={checkIn} onChange={(e) => setCheckOut(e.target.value)} className="inp" /></Field>
          <Field label="Guests"><input type="number" min={1} value={guests} onChange={(e) => setGuests(e.target.value)} className="inp" /></Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          <Field label="Guest name *"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" className="inp" /></Field>
          <Field label="Phone *"><input value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="10-digit" inputMode="numeric" className="inp" /></Field>
        </div>

        <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-2">
          Room type {nights > 0 ? `· ${nights} night${nights > 1 ? 's' : ''}` : ''}
        </p>
        {loadingTypes ? (
          <p className="text-sm text-stone-400 flex items-center gap-2 py-3"><Loader2 className="h-4 w-4 animate-spin" /> Checking availability…</p>
        ) : nights < 1 ? (
          <p className="text-sm text-stone-400 py-2">Pick valid dates to see availability.</p>
        ) : (
          <div className="space-y-2">
            {types.map((t) => {
              const q = picked[t.name] ?? 0;
              const sel = q > 0;
              const paused = t.booking_enabled === false;
              const out = paused || t.available_rooms < 1;
              return (
                <div
                  key={t.name}
                  role="button"
                  tabIndex={out ? -1 : 0}
                  aria-pressed={sel}
                  onClick={() => !out && setQty(t, sel ? 0 : 1)}
                  onKeyDown={(e) => { if (!out && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setQty(t, sel ? 0 : 1); } }}
                  className={`w-full flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl border px-3 py-2.5 text-left transition-all ${
                    out ? 'border-stone-100 bg-stone-50 opacity-60 cursor-not-allowed'
                    : sel ? 'border-[#5E141E] bg-[#5E141E]/[0.05] cursor-pointer' : 'border-stone-200 hover:border-[#5E141E]/40 cursor-pointer'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-[10rem] flex-1">
                    <span className={`h-4 w-4 shrink-0 rounded border flex items-center justify-center ${sel ? 'bg-[#5E141E] border-[#5E141E]' : 'border-stone-300'}`}>
                      {sel && <Check className="h-3 w-3 text-white" />}
                    </span>
                    <BedDouble className="h-4 w-4 text-[#5E141E] shrink-0" />
                    <span className="min-w-0">
                      <span className="font-medium text-stone-900">{t.name}</span>
                      {t.offer_percent > 0 && t.offer_label && (
                        <span className="block text-[11px] text-emerald-600">{t.offer_label}</span>
                      )}
                    </span>
                  </span>
                  {sel ? (
                    // How many of this type, without leaving the row.
                    <span className="shrink-0 ml-auto flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button type="button" aria-label={`One less ${t.name}`} onClick={() => setQty(t, q - 1)}
                        className="h-7 w-7 rounded-lg border border-stone-300 flex items-center justify-center text-stone-600 hover:border-[#5E141E] hover:text-[#5E141E]">
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center text-sm font-semibold text-stone-900">{q}</span>
                      <button type="button" aria-label={`One more ${t.name}`} onClick={() => setQty(t, q + 1)} disabled={q >= t.available_rooms}
                        className="h-7 w-7 rounded-lg border border-stone-300 flex items-center justify-center text-stone-600 hover:border-[#5E141E] hover:text-[#5E141E] disabled:opacity-40">
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <span className="ml-1 text-[11px] text-stone-400">of {t.available_rooms}</span>
                    </span>
                  ) : (
                    <span className="shrink-0 text-xs text-stone-500">
                      {paused ? 'Not bookable' : out ? 'Full' : `${t.available_rooms} free`}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {roomCount > 0 && (
          <p className="text-sm text-stone-600 mt-3">
            {roomCount} room{roomCount > 1 ? 's' : ''} · Total: <b className="text-stone-900">{money(estTotal)}</b>{' '}
            <span className="text-stone-400 text-xs">(incl. GST, est.)</span>
          </p>
        )}

        <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 mt-5 mb-2">Guest pays</p>
        <div className="grid grid-cols-2 gap-2">
          {([
            ['full', 'Full payment'],
            ['advance', `${ADVANCE_PERCENT}% advance`],
          ] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setPlan(k)}
              className={`rounded-xl border py-2.5 text-sm font-medium transition-colors ${
                plan === k
                  ? 'border-[#5E141E] bg-[#5E141E]/[0.06] text-[#5E141E]'
                  : 'border-stone-200 text-stone-600 hover:border-[#5E141E]/40'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {plan === 'advance' && roomCount > 0 && (
          <p className="text-sm text-stone-600 mt-2">
            Link collects <b className="text-stone-900">{money(estAdvance)}</b> now ·{' '}
            balance <b className="text-stone-900">{money(estTotal - estAdvance)}</b> at check-in{' '}
            <span className="text-stone-400 text-xs">(est.)</span>
          </p>
        )}

        {feePercent > 0 && (
          <label className="mt-4 flex items-start gap-2.5 rounded-xl border border-stone-200 px-3 py-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={addFee}
              onChange={(e) => setAddFee(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#5E141E]"
            />
            <span className="text-sm text-stone-700">
              Add convenience fee ({feePercent}%)
              <span className="block text-xs text-stone-500">
                {!addFee
                  ? 'Waived for this guest.'
                  : roomCount > 0
                    ? <>+ {money(estFee)} · guest pays <b className="text-stone-800">{money(estPayNow + estFee)}</b> now (est.)</>
                    : 'Charged on top of what the link collects.'}
              </span>
            </span>
          </label>
        )}

        {err && <p className="mt-3 text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{err}</p>}

        <button
          onClick={submit}
          disabled={busy || roomCount < 1}
          className="mt-5 w-full rounded-xl bg-[#5E141E] text-white font-semibold py-3.5 hover:bg-[#4a0f18] transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Create &amp; Send pay link
        </button>
      </div>

      <style jsx>{`
        :global(.inp) {
          width: 100%;
          border: 1px solid #d6d3d1;
          border-radius: 0.6rem;
          padding: 0.6rem 0.75rem;
          font-size: 0.875rem;
          outline: none;
        }
        :global(.inp:focus) { border-color: #5e141e; }
      `}</style>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-stone-600 mb-1">{label}</label>
      {children}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#fdf8ea]" />}>
      <InternalBooking />
    </Suspense>
  );
}
