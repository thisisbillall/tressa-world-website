'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

// Public pay page for a staff-created ("pay by SMS link") booking. It re-opens
// the SAME Razorpay order the internal-book endpoint created, then calls the
// existing /verify — so confirmation rides entirely on the existing, tested
// flow. Nothing new touches the webhook.

// A pay link for money owed on a stay that already exists (extension/balance).
type LinkInfo = {
  kind: 'link';
  code: string;
  group_ref: string;
  purpose: 'extension' | 'balance';
  state: 'open' | 'paid' | 'expired' | 'replaced';
  amount: number;
  // Convenience fee on top of `amount`, and what the guest pays in all
  // (newer API; older omits them = no fee).
  convenience_fee?: number;
  charge?: number;
  expires_at: string;
  customer_name: string;
  room_number: string;
  room_name: string;
  check_in: string | null;
  check_out: string | null;
  razorpay: { order_id: string; amount: number; currency: string; key_id: string } | null;
};

type PayInfo = {
  kind?: undefined;
  group_ref: string;
  customer_name: string;
  room_name: string;
  // "1 × Celebration Suite + 1 × Delight Suite" (newer API; older omits it).
  rooms_label?: string;
  room_numbers: string[];
  check_in: string;
  check_out: string;
  nights: number;
  quantity: number;
  total_amount: number;
  // 'advance' = this link collects part of the stay; the rest is paid at the
  // hotel. Older API responses omit these, which reads as a full payment.
  payment_plan?: 'full' | 'advance';
  pay_now?: number;
  // Convenience fee on top of pay_now, and what the guest pays now in all.
  convenience_fee?: number;
  charge_now?: number;
  balance_after?: number;
  amount_paid?: number;
  balance_due?: number;
  settled_online?: boolean;
  payment_status: string;
  status: string;
  razorpay: { order_id: string; amount: number; currency: string; key_id: string } | null;
};

let rzpScriptPromise: Promise<boolean> | null = null;
function loadRazorpay(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if ((window as any).Razorpay) return Promise.resolve(true);
  if (rzpScriptPromise) return rzpScriptPromise;
  rzpScriptPromise = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => { rzpScriptPromise = null; resolve(false); };
    document.body.appendChild(s);
  });
  return rzpScriptPromise;
}

const money = (n: number) => `₹${Number(n).toLocaleString('en-IN')}`;
const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export default function PayPage() {
  const params = useParams();
  const code = decodeURIComponent(String(params?.code || '')).toUpperCase();

  const [info, setInfo] = useState<PayInfo | null>(null);
  const [link, setLink] = useState<LinkInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/suite-bookings/pay-info?ref=${encodeURIComponent(code)}`, { cache: 'no-store' });
      const j = await r.json();
      if (j.success && j.data.kind === 'link') {
        setLink(j.data);
        setDone(j.data.state === 'paid');
        setErr(null);
      } else if (j.success) {
        setInfo(j.data);
        if (j.data.payment_status === 'paid' || j.data.settled_online) setDone(true);
        setErr(null);
      } else {
        setErr(j.error || 'Booking not found');
      }
    } catch {
      setErr('Could not load booking');
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => { void load(); }, [load]);

  // Pay-link checkout: the same Razorpay + /verify flow, for the link's amount.
  const payLink = async () => {
    if (!link?.razorpay?.order_id) return;
    setPaying(true);
    setErr(null);
    try {
      const loaded = await loadRazorpay();
      if (!loaded) throw new Error('Could not load the payment gateway. Please retry.');
      const rz = new (window as any).Razorpay({
        key: link.razorpay.key_id,
        amount: link.razorpay.amount,
        currency: link.razorpay.currency,
        order_id: link.razorpay.order_id,
        name: 'TRESSA · Aura Suites',
        description: link.purpose === 'extension' ? `Stay extension · Room ${link.room_number}` : `Balance · ${link.group_ref}`,
        prefill: { name: link.customer_name },
        theme: { color: '#5E141E' },
        handler: async (resp: any) => {
          try {
            const vr = await fetch('/api/suite-bookings/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: resp.razorpay_order_id,
                razorpay_payment_id: resp.razorpay_payment_id,
                razorpay_signature: resp.razorpay_signature,
              }),
            });
            const vj = await vr.json();
            if (vj.success) { setDone(true); void load(); }
            else setErr(vj.error || 'Payment verification failed. If charged, contact us with your payment ID.');
          } catch {
            setErr('Payment verification failed. If charged, contact us with your payment ID.');
          } finally {
            setPaying(false);
          }
        },
        modal: { ondismiss: () => { setPaying(false); setErr('Payment cancelled. No amount was charged.'); } },
      });
      rz.on('payment.failed', () => { setPaying(false); setErr('Payment failed. Please try again.'); });
      rz.open();
    } catch (e: any) {
      setPaying(false);
      setErr(e?.message || 'Something went wrong. Please retry.');
    }
  };

  const pay = async () => {
    if (!info?.razorpay?.order_id) return;
    setPaying(true);
    setErr(null);
    try {
      const loaded = await loadRazorpay();
      if (!loaded) throw new Error('Could not load the payment gateway. Please retry.');
      const rz = new (window as any).Razorpay({
        key: info.razorpay.key_id,
        amount: info.razorpay.amount,
        currency: info.razorpay.currency,
        order_id: info.razorpay.order_id,
        name: 'TRESSA · Aura Suites',
        description: `${info.rooms_label ?? `${info.quantity} × ${info.room_name}`} · ${info.nights} night${info.nights > 1 ? 's' : ''}`,
        prefill: { name: info.customer_name },
        theme: { color: '#5E141E' },
        handler: async (resp: any) => {
          try {
            const vr = await fetch('/api/suite-bookings/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: resp.razorpay_order_id,
                razorpay_payment_id: resp.razorpay_payment_id,
                razorpay_signature: resp.razorpay_signature,
              }),
            });
            const vj = await vr.json();
            // Reload so the confirmation shows what was paid and what is left.
            if (vj.success) { setDone(true); void load(); }
            else setErr(vj.error || 'Payment verification failed. If charged, contact us with your payment ID.');
          } catch {
            setErr('Payment verification failed. If charged, contact us with your payment ID.');
          } finally {
            setPaying(false);
          }
        },
        modal: { ondismiss: () => { setPaying(false); setErr('Payment cancelled. No amount was charged.'); } },
      });
      rz.on('payment.failed', () => { setPaying(false); setErr('Payment failed. Please try again.'); });
      rz.open();
    } catch (e: any) {
      setPaying(false);
      setErr(e?.message || 'Something went wrong. Please retry.');
    }
  };

  const isAdvance = info?.payment_plan === 'advance';
  const payNow = info?.pay_now ?? info?.total_amount ?? 0;
  const fee = info?.convenience_fee ?? 0;
  // What the guest is charged now: the advance or the whole stay, plus the fee.
  const chargeNow = info?.charge_now ?? (isAdvance ? payNow : info?.total_amount ?? 0) + fee;

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#fdf8ea] px-5 py-10">
      <div className="w-full max-w-md bg-white border border-[#5E141E]/15 rounded-2xl shadow-[0_30px_80px_rgba(94,20,30,0.1)] p-6">
        <p className="font-serif text-2xl text-[#5E141E] tracking-wide">TRESSA</p>
        <p className="text-xs uppercase tracking-[0.25em] text-stone-400 mb-5">Aura Suites · Payment</p>

        {loading ? (
          <p className="text-stone-500 text-sm py-8 text-center">Loading…</p>
        ) : link ? (
          <LinkPanel link={link} done={done} err={err} paying={paying} onPay={payLink} />
        ) : err && !info ? (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-3 py-3 text-sm">{err}</div>
        ) : done ? (
          <div className="text-center py-6">
            <div className="text-4xl mb-3">✅</div>
            <p className="font-semibold text-lg text-stone-900">Booking confirmed!</p>
            <p className="text-sm text-stone-500 mt-1">
              {info?.group_ref} · {info?.rooms_label ?? `${info?.quantity} ${info?.room_name}`}
            </p>
            {info && (info.balance_due ?? 0) > 0 && (
              <div className="mt-4 text-sm text-stone-700 border border-stone-100 rounded-xl p-3 bg-stone-50/50 space-y-1 text-left">
                <Row k="Advance paid" v={money(info.amount_paid ?? 0)} />
                <Row k="Balance at the hotel" v={money(info.balance_due ?? 0)} />
              </div>
            )}
            <p className="text-sm text-stone-500 mt-3">A confirmation SMS with your invoice is on its way.</p>
          </div>
        ) : info ? (
          <>
            <div className="space-y-2 text-sm text-stone-700 border border-stone-100 rounded-xl p-4 bg-stone-50/50">
              <Row k="Guest" v={info.customer_name} />
              <Row k="Rooms" v={`${info.rooms_label ?? `${info.quantity} × ${info.room_name}`} (${info.room_numbers.join(', ')})`} />
              <Row k="Stay" v={`${fmtDate(info.check_in)} → ${fmtDate(info.check_out)} · ${info.nights} night${info.nights > 1 ? 's' : ''}`} />
              {isAdvance ? (
                <>
                  <div className="border-t border-stone-200 pt-2 mt-2">
                    <Row k="Total (incl. GST)" v={money(info.total_amount)} />
                  </div>
                  {fee > 0 && (
                    <>
                      <Row k="Advance (50%)" v={money(payNow)} />
                      <Row k="Convenience fee" v={money(fee)} />
                    </>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-stone-900">{fee > 0 ? 'Pay now' : 'Pay now (advance)'}</span>
                    <span className="font-bold text-lg text-[#5E141E]">{money(chargeNow)}</span>
                  </div>
                  <Row k="Balance at the hotel" v={money(info.balance_after ?? 0)} />
                </>
              ) : fee > 0 ? (
                <>
                  <div className="border-t border-stone-200 pt-2 mt-2">
                    <Row k="Total (incl. GST)" v={money(info.total_amount)} />
                  </div>
                  <Row k="Convenience fee" v={money(fee)} />
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-stone-900">Pay now</span>
                    <span className="font-bold text-lg text-[#5E141E]">{money(chargeNow)}</span>
                  </div>
                </>
              ) : (
                <div className="border-t border-stone-200 pt-2 mt-2 flex items-center justify-between">
                  <span className="font-semibold text-stone-900">Total (incl. GST)</span>
                  <span className="font-bold text-lg text-[#5E141E]">{money(info.total_amount)}</span>
                </div>
              )}
            </div>

            {err && (
              <p className="mt-3 text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{err}</p>
            )}

            <button
              onClick={pay}
              disabled={paying}
              className="mt-5 w-full rounded-xl bg-[#5E141E] text-white font-semibold py-3.5 hover:bg-[#4a0f18] transition-colors disabled:opacity-60"
            >
              {paying ? 'Opening payment…' : isAdvance ? `Pay advance ${money(chargeNow)}` : `Pay ${money(chargeNow)}`}
            </button>
            <p className="text-[11px] text-stone-400 text-center mt-3">
              Secure payment via Razorpay. Your room is held for 20 minutes.
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-stone-400">{k}</span>
      <span className="text-right font-medium text-stone-800">{v}</span>
    </div>
  );
}

function LinkPanel({
  link, done, err, paying, onPay,
}: {
  link: LinkInfo; done: boolean; err: string | null; paying: boolean; onPay: () => void;
}) {
  const linkFee = link.convenience_fee ?? 0;
  const charge = link.charge ?? link.amount + linkFee;
  const what =
    link.purpose === 'extension'
      ? `Stay extension · Room ${link.room_number}`
      : `Balance for your stay · ${link.group_ref}`;
  if (done || link.state === 'paid') {
    return (
      <div className="text-center py-6">
        <div className="text-4xl mb-3">✅</div>
        <p className="font-semibold text-lg text-stone-900">Payment received</p>
        <p className="text-sm text-stone-500 mt-1">{what}</p>
        <p className="text-sm text-stone-700 mt-3">{money(charge)}</p>
        {link.purpose === 'extension' && link.check_out && (
          <p className="text-sm text-stone-500 mt-1">Your room is yours till {fmtDate(link.check_out)}.</p>
        )}
        <p className="text-sm text-stone-500 mt-3">A receipt with your updated invoice is on its way by SMS.</p>
      </div>
    );
  }
  if (link.state !== 'open') {
    return (
      <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-3 py-3 text-sm">
        {link.state === 'expired'
          ? 'This payment link has expired. Please ask reception for a new one.'
          : 'This payment link was replaced by a newer one. Please use the latest link reception sent you.'}
      </div>
    );
  }
  return (
    <>
      <div className="space-y-2 text-sm text-stone-700 border border-stone-100 rounded-xl p-4 bg-stone-50/50">
        <Row k="Guest" v={link.customer_name} />
        <Row k="For" v={what} />
        {link.purpose === 'extension' && link.check_out && (
          <Row k="Room booked till" v={fmtDate(link.check_out)} />
        )}
        {linkFee > 0 ? (
          <>
            <div className="border-t border-stone-200 pt-2 mt-2">
              <Row k="Amount (incl. GST)" v={money(link.amount)} />
            </div>
            <Row k="Convenience fee" v={money(linkFee)} />
            <div className="flex items-center justify-between">
              <span className="font-semibold text-stone-900">Pay now</span>
              <span className="font-bold text-lg text-[#5E141E]">{money(charge)}</span>
            </div>
          </>
        ) : (
          <div className="border-t border-stone-200 pt-2 mt-2 flex items-center justify-between">
            <span className="font-semibold text-stone-900">Amount (incl. GST)</span>
            <span className="font-bold text-lg text-[#5E141E]">{money(link.amount)}</span>
          </div>
        )}
      </div>
      {err && <p className="mt-3 text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{err}</p>}
      <button
        onClick={onPay}
        disabled={paying}
        className="mt-5 w-full rounded-xl bg-[#5E141E] text-white font-semibold py-3.5 hover:bg-[#4a0f18] transition-colors disabled:opacity-60"
      >
        {paying ? 'Opening payment…' : `Pay ${money(charge)}`}
      </button>
      <p className="text-[11px] text-stone-400 text-center mt-3">Secure payment via Razorpay. This link is valid for 1 hour.</p>
    </>
  );
}
