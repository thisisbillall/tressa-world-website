'use client';
import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';

// Sign-in box for the /admin pages. The password is checked by the server
// (lib/adminAuth.ts) and kept for this browser tab only, then sent with every
// admin request through adminHeaders().
const KEY = 'tressa.admin.key';

export function adminHeaders(extra?: Record<string, string>): Record<string, string> {
  const key = typeof window === 'undefined' ? '' : sessionStorage.getItem(KEY) || '';
  return { ...extra, 'x-admin-key': key };
}

export default function AdminGate({
  children,
}: {
  children: (logout: () => void) => React.ReactNode;
}) {
  const [authed, setAuthed] = useState<boolean | null>(null);
  useEffect(() => { setAuthed(!!sessionStorage.getItem(KEY)); }, []);

  const logout = () => { sessionStorage.removeItem(KEY); setAuthed(false); };

  if (authed === null) return null;
  if (!authed) return <Gate onPass={() => setAuthed(true)} />;
  return <>{children(logout)}</>;
}

function Gate({ onPass }: { onPass: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pw || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch('/api/admin/check', {
        headers: { 'x-admin-key': pw },
        cache: 'no-store',
      });
      if (res.ok) {
        sessionStorage.setItem(KEY, pw);
        onPass();
      } else {
        setErr(res.status === 401 ? 'Incorrect password.' : `Could not sign in (${res.status}).`);
      }
    } catch {
      setErr('Network error. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#fdf8ea] px-6">
      <form onSubmit={submit} className="bg-white border border-maroon/15 p-8 w-full max-w-sm shadow-[0_30px_80px_rgba(94,20,30,0.1)]">
        <div className="flex items-center gap-3 text-maroon mb-6">
          <Lock size={18} />
          <p className="font-serif text-xl tracking-wider">Admin Access</p>
        </div>
        <input
          type="password"
          autoFocus
          placeholder="Password"
          value={pw}
          onChange={(e) => { setPw(e.target.value); setErr(null); }}
          className={`w-full bg-transparent border-b py-2 text-sm focus:outline-none transition-colors ${err ? 'border-red-500' : 'border-maroon/30 focus:border-gold'}`}
        />
        {err && <p className="text-xs text-red-600 mt-2">{err}</p>}
        <button type="submit" disabled={busy} className="btn-primary w-full mt-6 inline-block text-center disabled:opacity-60">
          <span>{busy ? 'Checking…' : 'Enter'}</span>
        </button>
        <p className="text-[10px] tracking-[0.3em] uppercase text-muted mt-5 text-center">Authorised access only</p>
      </form>
    </div>
  );
}
