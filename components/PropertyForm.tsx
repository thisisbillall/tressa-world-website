"use client";
// Public property form — property.tressaworld.com
// Owners / brokers share a space for Tressa's next venue: 5 short steps,
// photos and documents uploaded straight from the phone.
import { useEffect, useRef, useState } from "react";
import { Check, FileText, Loader2, Plus, Target, X } from "lucide-react";
// Self-contained on purpose: the same file is used by app.tressaworld.com
// (/property) and the public website (tressaworld.com/properties). The form
// talks to the app's /api/property/* endpoints; `apiBase` is "" on the app and
// "https://app.tressaworld.com" on the website.
type Answers = Record<string, string | number | boolean | string[]>;
interface Question {
  id: string; step: string; label: string; required?: boolean; options?: string[];
  type: "text" | "tel" | "email" | "url" | "number" | "textarea" | "single" | "multi" | "files" | "consent";
  placeholder?: string; help?: string; prefix?: string; suffix?: string;
  kind?: "photo" | "doc"; max?: number; accept?: string; showIf?: { q: string; eq?: string; in?: string[] };
  other?: boolean; units?: string[];
}
interface Step { id: string; title: string; subtitle: string }
const isShown = (q: Question, a: Answers) =>
  !q.showIf || (q.showIf.in ? q.showIf.in.includes(String(a[q.showIf.q] ?? "")) : a[q.showIf.q] === q.showIf.eq);

type FileRef = { url: string; name: string };
interface PublicSettings {
  brandName: string; brandLine: string; headline: string; tagline: string;
  ownerNote: string; ownerName: string; ownerTitle: string; location: string;
  highlights: string[]; contactPhone: string; whatsapp: string;
  images: FileRef[]; brochure: FileRef | null; requirement: FileRef | null;
}
interface Upload {
  key: string; id?: string; name: string; isImage: boolean; preview?: string;
  status: "uploading" | "done" | "error"; progress: number; error?: string;
}

const rid = () => Math.random().toString(36).slice(2, 10);
const fmtNum = (v: unknown) => { const d = String(v ?? "").replace(/\D/g, ""); return d ? Number(d).toLocaleString("en-IN") : ""; };
const tenDigits = (v: unknown) => {
  let d = String(v ?? "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
};

// Phone photos are 3–12 MB; shrink to ~1800px JPEG before upload so it's quick on mobile data.
async function compress(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
    const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1.5e6 && /jpe?g$/i.test(file.type)) return file;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.82));
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file; // e.g. HEIC on a browser that can't decode it — upload as-is
  }
}

function xhrSend(method: string, url: string, body: FormData, onProgress: (p: number) => void): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText });
    xhr.onerror = () => reject(new Error("network"));
    xhr.send(body);
  });
}

class UploadRefused extends Error {}

// 1) ask the app for a one-time storage link, 2) send the file straight to
// private storage. If that route is blocked, fall back to sending it through
// the app (fine for resized photos; hosting may cap very large files).
async function sendFile(apiBase: string, qid: string, file: File, onProgress: (p: number) => void): Promise<{ id: string }> {
  let signed: { success?: boolean; data?: { id: string; uploadUrl: string }; message?: string } = {};
  try {
    const r = await fetch(`${apiBase}/api/property/upload-url`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q: qid, name: file.name, size: file.size }),
    });
    signed = await r.json().catch(() => ({}));
    if (!r.ok && r.status < 500) throw new UploadRefused(signed.message || "Upload failed");
  } catch (e) {
    if (e instanceof UploadRefused) throw e; // e.g. wrong file type: don't retry
  }
  if (signed.success && signed.data) {
    try {
      const fd = new FormData(); fd.append("cacheControl", "3600"); fd.append("", file);
      const res = await xhrSend("PUT", signed.data.uploadUrl, fd, onProgress);
      if (res.status < 300) return { id: signed.data.id };
    } catch { /* fall through to the fallback below */ }
  }
  if (file.size > 4 * 1024 * 1024) throw new Error("Upload failed. Please try a smaller file.");
  const fd = new FormData(); fd.append("file", file);
  const res = await xhrSend("POST", `${apiBase}/api/property/upload?q=${encodeURIComponent(qid)}`, fd, onProgress);
  let j: { success?: boolean; data?: { id: string }; message?: string } = {};
  try { j = JSON.parse(res.text); } catch { /* */ }
  if (res.status < 300 && j.success && j.data) return j.data;
  throw new Error(j.message || "Upload failed");
}

export default function PropertyForm({ prefill, apiBase = "" }: { prefill: { name?: string; phone?: string; src?: string }; apiBase?: string }) {
  const [cfg, setCfg] = useState<{ settings: PublicSettings; steps: Step[]; questions: Question[] } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [answers, setAnswers] = useState<Answers>(() => {
    const a: Answers = {};
    if (prefill.name) a.name = prefill.name;
    if (prefill.phone) a.phone = tenDigits(prefill.phone);
    return a;
  });
  const [uploads, setUploads] = useState<Record<string, Upload[]>>({});
  const uploadsRef = useRef(uploads);
  uploadsRef.current = uploads;
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [stepIdx, setStepIdx] = useState(0);
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [slide, setSlide] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const honeypot = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch(`${apiBase}/api/property/config`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => (j.success ? setCfg(j.data) : setLoadError(true)))
      .catch(() => setLoadError(true));
  }, [apiBase]);

  if (loadError) return <Shell><p className="p-8 text-center text-stone-600">Couldn’t load the form. Please refresh the page.</p></Shell>;
  if (!cfg) return <Shell><div className="flex justify-center p-16 text-[#5E141E]"><Loader2 className="h-7 w-7 animate-spin" /></div></Shell>;

  const S = cfg.settings;
  const steps = cfg.steps;
  const step = steps[stepIdx];
  const stepQs = cfg.questions.filter((q) => q.step === step.id);
  const visible = (q: Question) => isShown(q, answers);
  const set = (id: string, v: Answers[string] | undefined) => {
    setAnswers((a) => { const n = { ...a }; if (v === undefined || v === "") delete n[id]; else n[id] = v; return n; });
    setInvalid((s) => { if (!s.has(id)) return s; const n = new Set(s); n.delete(id); return n; });
  };
  const doneIds = (qid: string) => (uploads[qid] || []).filter((u) => u.status === "done" && u.id).map((u) => u.id as string);
  const pending = Object.values(uploads).flat().some((u) => u.status === "uploading");

  function patchUpload(qid: string, key: string, p: Partial<Upload>) {
    setUploads((u) => ({ ...u, [qid]: (u[qid] || []).map((x) => (x.key === key ? { ...x, ...p } : x)) }));
  }
  function addFiles(q: Question, fileList: FileList) {
    const live = (uploadsRef.current[q.id] || []).filter((u) => u.status !== "error").length;
    const files = Array.from(fileList).slice(0, Math.max(0, (q.max || 1) - live));
    if (fileList.length > files.length) setError(`Up to ${q.max} file${(q.max || 1) > 1 ? "s" : ""} here.`);
    const items: Upload[] = files.map((f) => {
      const isImage = f.type.startsWith("image/");
      let preview: string | undefined;
      if (isImage) { try { preview = URL.createObjectURL(f); } catch { /* */ } }
      return { key: rid(), name: f.name, isImage, preview, status: "uploading", progress: 0 };
    });
    setUploads((u) => ({ ...u, [q.id]: [...(u[q.id] || []), ...items] }));
    setInvalid((s) => { const n = new Set(s); n.delete(q.id); return n; });
    items.forEach((it, i) => {
      const f = files[i];
      // one at a time: kinder to phone memory and slow networks
      queue.current = queue.current.then(async () => {
        if (!(uploadsRef.current[q.id] || []).some((x) => x.key === it.key)) return; // removed before its turn
        try {
          const prepared = it.isImage ? await Promise.race([compress(f), new Promise<File>((r) => setTimeout(() => r(f), 15000))]) : f;
          if (prepared.size > 25 * 1024 * 1024) throw new Error("File is over 25 MB");
          const r = await sendFile(apiBase, q.id, prepared, (p) => patchUpload(q.id, it.key, { progress: p }));
          patchUpload(q.id, it.key, { status: "done", id: r.id, progress: 1 });
        } catch (e) {
          patchUpload(q.id, it.key, { status: "error", error: e instanceof Error ? e.message : "Upload failed" });
        }
      });
    });
  }
  function removeUpload(qid: string, key: string) {
    setUploads((u) => {
      const it = (u[qid] || []).find((x) => x.key === key);
      if (it?.preview) URL.revokeObjectURL(it.preview);
      return { ...u, [qid]: (u[qid] || []).filter((x) => x.key !== key) };
    });
  }

  function validate(): boolean {
    const bad = new Set<string>();
    let msg = "";
    for (const q of stepQs.filter(visible)) {
      const v = q.type === "files" ? doneIds(q.id) : answers[q.id];
      const empty = v === undefined || v === "" || v === false || (Array.isArray(v) && !v.length) || (typeof v === "string" && !v.trim());
      let m = "";
      const pickedOther = q.other && (v === "Other" || (Array.isArray(v) && v.includes("Other")));
      if (!m && q.required && pickedOther && !String(answers[`${q.id}_other`] ?? "").trim()) m = `Please type your answer for “${q.label}”.`;
      if (q.required && empty) m = q.type === "consent" ? "Please tick the box to continue." : q.type === "files" ? `Please add at least one: ${q.label.toLowerCase()}.` : `Please answer “${q.label}”.`;
      else if (!empty && q.type === "tel" && tenDigits(v).length !== 10) m = "Please enter a 10-digit mobile number.";
      else if (!empty && q.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v).trim())) m = "Please check your email address.";
      if (m) { bad.add(q.id); if (!msg) msg = m; }
    }
    setInvalid(bad);
    setError(msg);
    if (msg) setTimeout(() => document.querySelector(`[data-q="${Array.from(bad)[0]}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
    return !msg;
  }
  const toCard = () => setTimeout(() => { const c = cardRef.current; if (c && c.getBoundingClientRect().top < 0) c.scrollIntoView({ behavior: "smooth" }); }, 0);

  async function next(e: React.FormEvent) {
    e.preventDefault();
    if (pending) { setError("Please wait — files are still uploading."); return; }
    if (!validate()) return;
    if (stepIdx < steps.length - 1) { setStepIdx(stepIdx + 1); setError(""); toCard(); return; }
    setSubmitting(true);
    const payload: Record<string, unknown> = {};
    for (const q of cfg!.questions) {
      if (!visible(q)) continue;
      if (q.type === "files") { const ids = doneIds(q.id); if (ids.length) payload[q.id] = ids; continue; }
      const v = answers[q.id];
      if (v === undefined) continue;
      payload[q.id] = q.type === "tel" ? tenDigits(v) : q.type === "number" ? String(v).replace(q.units ? /[^\d.]/g : /\D/g, "") : v;
      if (q.other && answers[`${q.id}_other`]) payload[`${q.id}_other`] = answers[`${q.id}_other`];
      if (q.units) payload[`${q.id}_unit`] = answers[`${q.id}_unit`] || q.units[0];
    }
    try {
      const r = await fetch(`${apiBase}/api/property/submit`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: payload, src: prefill.src || "", website: honeypot.current?.value || "" }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.success) throw new Error(j.message || "Something went wrong. Please try again.");
      setDone(true);
      setTimeout(() => document.getElementById("done")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  const reqItems = [S.location, ...S.highlights].filter(Boolean);
  const firstName = String(answers.name || "").trim().split(/\s+/)[0];
  const wa = (S.whatsapp || "").replace(/\D/g, "");

  return (
    <Shell>
      {/* Hero */}
      <section className="relative overflow-hidden text-white sm:rounded-3xl" style={{ background: "linear-gradient(160deg,#7a1f2b 0%,#5E141E 55%,#3a0c12 100%)" }}>
        {S.images.length > 0 && (
          <>
            <div
              className="flex aspect-[16/10] snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
              onScroll={(e) => { const g = e.currentTarget; setSlide(Math.round(g.scrollLeft / g.clientWidth)); }}
            >
              {S.images.map((im, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={im.url} src={im.url} alt={im.name || `Photo ${i + 1}`} loading={i ? "lazy" : "eager"}
                  className="h-full w-full flex-none snap-center cursor-zoom-in object-cover" onClick={() => setLightbox(im.url)} />
              ))}
            </div>
            {S.images.length > 1 && (
              <div className="absolute right-4 top-3 flex gap-1.5">
                {S.images.map((im, i) => <span key={im.url} className={`h-1.5 w-1.5 rounded-full ${i === slide ? "bg-white" : "bg-white/50"}`} />)}
              </div>
            )}
          </>
        )}
        <div className={S.images.length ? "pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-6 pb-6 pt-20" : "px-6 pb-8 pt-11"}>
          <Monogram />
          <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#f0c660]">{[S.brandName, S.brandLine].filter(Boolean).join(" · ")}</p>
          <h1 className="mt-2 font-serif text-[30px] leading-[1.12] sm:text-[38px]">{S.headline}</h1>
          <p className="mt-3 max-w-[46ch] text-[15px] text-white/90">{S.tagline}</p>
        </div>
      </section>

      {/* Note from the owner */}
      {S.ownerNote && (
        <section className="mx-4 mt-4 rounded-2xl border border-[#ebe3d6] border-l-[3px] border-l-[#E3AB32] bg-white px-5 py-5 sm:mx-0">
          <p className="font-serif text-[17.5px] leading-relaxed text-[#2b2420]"><span className="mr-1 text-3xl leading-[0] text-[#E3AB32]">“</span>{S.ownerNote}</p>
          <p className="mt-3 text-sm font-semibold text-stone-900">{S.ownerName}</p>
          <p className="text-[13px] text-stone-500">{S.ownerTitle}</p>
        </section>
      )}

      {/* Requirement */}
      {reqItems.length > 0 && (
        <section className="mx-4 mt-5 sm:mx-0">
          <h3 className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.1em] text-stone-500">What we’re looking for</h3>
          <ul className="flex flex-wrap gap-2">
            {reqItems.map((h) => (
              <li key={h} className="flex items-center gap-1.5 rounded-full border border-[#ebe3d6] bg-white py-1.5 pl-2.5 pr-3 text-sm text-stone-800">
                <Check className="h-4 w-4 text-[#5E141E]" strokeWidth={2.5} />{h}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Tressa documents */}
      {(S.brochure || S.requirement) && !done && (
        <section className="mx-4 mt-4 grid gap-2.5 sm:mx-0 sm:grid-cols-2">
          {S.brochure && <DocCard href={S.brochure.url} title={`About ${S.brandName}`} sub="Our venues, brand & track record" icon={<FileText className="h-5 w-5" />} />}
          {S.requirement && <DocCard href={S.requirement.url} title="Our requirement" sub="Size, location & terms we’re after" icon={<Target className="h-5 w-5" />} />}
        </section>
      )}

      {/* Form */}
      {!done ? (
        <section ref={cardRef} className="mx-4 mt-4 rounded-3xl border border-[#ebe3d6] bg-white px-5 pb-5 pt-6 shadow-[0_8px_24px_rgba(40,30,10,0.05)] sm:mx-0 sm:px-7">
          <div className="h-1.5 overflow-hidden rounded-full bg-[#efe8dc]">
            <div className="h-full rounded-full bg-[#5E141E] transition-all duration-300" style={{ width: `${((stepIdx + 1) / steps.length) * 100}%` }} />
          </div>
          <p className="mt-3 text-[12px] font-semibold uppercase tracking-[0.06em] text-stone-500">Step {stepIdx + 1} of {steps.length}</p>
          <h2 className="mt-1 font-serif text-[25px] leading-tight text-stone-900">{step.title}</h2>
          <p className="text-[15px] text-stone-500">{step.subtitle}</p>

          <form onSubmit={next} noValidate autoComplete="on">
            {stepQs.map((q) => (
              <div key={q.id} data-q={q.id} hidden={!visible(q)} className="mt-5">
                <Field
                  q={q}
                  value={answers[q.id]}
                  extra={answers[`${q.id}_other`] as string | undefined}
                  unit={(answers[`${q.id}_unit`] as string | undefined) || q.units?.[0]}
                  onExtra={(v) => set(`${q.id}_other`, v)}
                  onUnit={(v) => set(`${q.id}_unit`, v)}
                  invalid={invalid.has(q.id)}
                  uploads={uploads[q.id] || []}
                  onChange={(v) => set(q.id, v)}
                  onFiles={(fl) => addFiles(q, fl)}
                  onRemove={(key) => removeUpload(q.id, key)}
                />
              </div>
            ))}
            <input ref={honeypot} type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-px w-px opacity-0" />
            <p role="alert" className="mt-4 min-h-[20px] text-sm text-red-700">{error}</p>
            <div className="mt-1 flex gap-2.5">
              {stepIdx > 0 && (
                <button type="button" onClick={() => { setStepIdx(stepIdx - 1); setError(""); toCard(); }}
                  className="rounded-xl bg-[#efe8dc] px-5 py-3.5 font-semibold text-stone-800 active:scale-[.98]">Back</button>
              )}
              <button type="submit" disabled={submitting}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#5E141E] px-5 py-3.5 font-semibold text-white active:scale-[.98] disabled:opacity-60">
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting ? "Sending…" : stepIdx === steps.length - 1 ? "Submit property" : "Next"}
              </button>
            </div>
          </form>
        </section>
      ) : (
        <section id="done" className="mx-4 mt-4 rounded-3xl border border-[#ebe3d6] bg-white px-6 py-8 text-center sm:mx-0">
          <div className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-full bg-[#fdf5f5] text-[#5E141E]"><Check className="h-8 w-8" strokeWidth={2.6} /></div>
          <h2 className="font-serif text-[26px] text-stone-900">{firstName ? `Thank you, ${firstName}!` : "Thank you!"}</h2>
          <p className="mx-auto mt-1 max-w-[40ch] text-[15px] text-stone-600">
            We’ve received your property details{doneIds("photos").length ? " and photos" : ""}. Our team reviews every submission, and if it fits what we’re looking for we’ll call you to arrange a visit.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            {wa && (
              <a className="rounded-xl bg-[#5E141E] px-5 py-3 font-semibold text-white" target="_blank" rel="noopener"
                href={`https://wa.me/${wa.length === 10 ? "91" + wa : wa}?text=${encodeURIComponent(`Hi, I just shared my property for ${S.brandName} (${answers.name || ""}).`)}`}>
                Message us on WhatsApp
              </a>
            )}
            {S.contactPhone && <a className="rounded-xl bg-[#efe8dc] px-5 py-3 font-semibold text-stone-800" href={`tel:${S.contactPhone.replace(/[^\d+]/g, "")}`}>Call {S.contactPhone}</a>}
          </div>
          <button type="button" className="mt-5 text-sm text-stone-500 underline"
            onClick={() => { setUploads({}); setAnswers((a) => ({ name: a.name, phone: a.phone, whatsapp: a.whatsapp, role: a.role, email: a.email, company: a.company } as Answers)); setStepIdx(1); setDone(false); toCard(); }}>
            Share another property
          </button>
        </section>
      )}

      <p className="mt-7 px-4 text-center text-[12.5px] text-stone-500">© {new Date().getFullYear()} {S.brandName}. Your details are only used for this property enquiry.</p>

      {lightbox && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/90" onClick={() => setLightbox(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightbox} alt="" className="max-h-[90vh] max-w-[96vw] rounded-lg" />
          <button aria-label="Close" className="absolute right-4 top-3 text-4xl leading-none text-white">×</button>
        </div>
      )}
    </Shell>
  );
}

// Tressa "T" monogram (512px source in /public, WebP with PNG fallback) inside a
// thin gold ring, as on the brand's own signage.
function Monogram() {
  return (
    <span className="inline-flex rounded-full border-2 border-[#E3AB32] p-[3px] shadow-[0_6px_24px_rgba(0,0,0,0.25)]">
      <picture>
        <source srcSet="/tressa-monogram.webp" type="image/webp" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/tressa-monogram.png" alt="Tressa" width={512} height={512} decoding="async"
          className="block h-[76px] w-[76px] rounded-full sm:h-[92px] sm:w-[92px]" />
      </picture>
    </span>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[#f7f1e8] text-stone-900">
      <div className="mx-auto max-w-[620px] pb-12 sm:pt-6">{children}</div>
    </main>
  );
}

function DocCard({ href, title, sub, icon }: { href: string; title: string; sub: string; icon: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener" className="flex items-center gap-3 rounded-2xl border border-[#ebe3d6] bg-white p-3.5 transition hover:border-[#5E141E]">
      <span className="grid h-10 w-10 flex-none place-items-center rounded-xl bg-[#fdf5f5] text-[#5E141E]">{icon}</span>
      <span><b className="block text-[15px]">{title}</b><small className="text-[12.5px] text-stone-500">{sub}</small></span>
    </a>
  );
}

const inputCls = (bad: boolean) =>
  `w-full rounded-xl border-[1.5px] bg-[#fffdfa] px-3.5 py-3 text-[16px] outline-none transition focus:border-[#5E141E] focus:ring-4 focus:ring-[#5E141E]/10 ${bad ? "border-red-600" : "border-[#e7e1d7]"}`;

function Field({ q, value, extra, unit, onExtra, onUnit, invalid, uploads, onChange, onFiles, onRemove }: {
  q: Question; value: Answers[string] | undefined; extra?: string; unit?: string;
  onExtra: (v: string) => void; onUnit: (v: string) => void; invalid: boolean; uploads: Upload[];
  onChange: (v: Answers[string] | undefined) => void; onFiles: (f: FileList) => void; onRemove: (key: string) => void;
}) {
  const id = `f_${q.id}`;
  const pickerRef = useRef<HTMLInputElement>(null);
  const label = (
    <>
      {q.label}
      {q.required && q.type !== "consent" && <span className="ml-0.5 text-[#5E141E]">*</span>}
    </>
  );
  const help = q.help ? <p className="-mt-1 mb-2 text-[13.5px] text-stone-500">{q.help}</p> : null;

  if (["text", "email", "tel", "url", "number"].includes(q.type)) {
    const input = (
      <input
        id={id} name={q.id}
        type={q.type === "number" || q.type === "tel" ? "text" : q.type}
        inputMode={q.type === "tel" || q.type === "number" ? "numeric" : q.type === "url" ? "url" : undefined}
        autoComplete={({ name: "name", email: "email", phone: "tel-national" } as Record<string, string>)[q.id] || "off"}
        placeholder={q.placeholder}
        maxLength={q.type === "tel" ? 14 : q.type === "url" ? 500 : 200}
        value={q.type === "number" ? (q.units ? String(value ?? "") : fmtNum(value)) : String(value ?? "")}
        onChange={(e) => onChange(q.type === "number" ? (q.units ? e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 12) : e.target.value.replace(/\D/g, "").slice(0, 11)) : e.target.value)}
        className={`${inputCls(invalid)} ${q.type === "tel" || q.prefix ? "rounded-l-none" : ""} ${q.suffix || q.units ? "rounded-r-none" : ""}`}
      />
    );
    const affix = (t: string, side: "l" | "r") => (
      <span className={`grid place-items-center whitespace-nowrap border-[1.5px] border-[#e7e1d7] bg-[#efe8dc] px-3 font-semibold text-stone-500 ${side === "l" ? "rounded-l-xl border-r-0" : "rounded-r-xl border-l-0"}`}>{t}</span>
    );
    return (
      <>
        <label htmlFor={id} className="mb-2 block text-[15px] font-semibold">{label}</label>
        {help}
        {q.type === "tel" || q.prefix || q.suffix || q.units ? (
          <div className="flex">
            {q.type === "tel" ? affix("+91", "l") : q.prefix ? affix(q.prefix, "l") : null}
            {input}
            {q.units ? (
              <select aria-label="Unit" value={unit || q.units[0]} onChange={(e) => onUnit(e.target.value)}
                className="rounded-r-xl border-[1.5px] border-l-0 border-[#e7e1d7] bg-[#efe8dc] px-2 text-[15px] font-semibold text-stone-600 outline-none">
                {q.units.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            ) : q.suffix ? affix(q.suffix, "r") : null}
          </div>
        ) : input}
      </>
    );
  }

  if (q.type === "textarea") {
    return (
      <>
        <label htmlFor={id} className="mb-2 block text-[15px] font-semibold">{label}</label>
        {help}
        <textarea id={id} name={q.id} placeholder={q.placeholder} maxLength={1500} value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)} className={`${inputCls(invalid)} min-h-[84px] resize-y`} />
      </>
    );
  }

  if (q.type === "single" || q.type === "multi") {
    const multi = q.type === "multi";
    const selected = multi ? (Array.isArray(value) ? value : []) : [];
    return (
      <>
        <div id={`${id}_l`} className="mb-2 text-[15px] font-semibold">{label}{multi && <span className="font-normal text-stone-500"> — tick all that apply</span>}</div>
        {help}
        <div role={multi ? "group" : "radiogroup"} aria-labelledby={`${id}_l`} className={`flex flex-wrap gap-2 ${invalid ? "rounded-xl outline outline-[1.5px] outline-offset-4 outline-red-600" : ""}`}>
          {(q.options || []).map((o) => {
            const on = multi ? selected.includes(o) : value === o;
            return (
              <button key={o} type="button" aria-pressed={on}
                onClick={() => (multi ? onChange(on ? selected.filter((x) => x !== o) : [...selected, o]) : onChange(o))}
                className={`rounded-full border-[1.5px] px-4 py-2.5 text-[15px] transition active:scale-[.98] ${on ? "border-[#5E141E] bg-[#5E141E] text-white" : "border-[#e7e1d7] bg-[#fffdfa] text-stone-800 hover:border-[#e98a8a]"}`}>
                {multi && on && "✓ "}{o}
              </button>
            );
          })}
        </div>
        {q.other && (multi ? selected.includes("Other") : value === "Other") && (
          <input
            autoFocus
            value={extra ?? ""}
            maxLength={120}
            onChange={(e) => onExtra(e.target.value)}
            placeholder={multi ? "Type yours — separate with commas" : "Type your answer"}
            className={`${inputCls(invalid && !(extra || "").trim())} mt-2`}
          />
        )}
      </>
    );
  }

  if (q.type === "files") {
    const live = uploads.filter((u) => u.status !== "error").length;
    const canAdd = live < (q.max || 1);
    const picker = (
      <input ref={pickerRef} type="file" hidden accept={q.accept} multiple={(q.max || 1) > 1}
        onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); e.target.value = ""; }} />
    );
    return (
      <>
        <div className="mb-2 text-[15px] font-semibold">{label}</div>
        {help}
        {q.kind === "photo" ? (
          <div className={`grid grid-cols-3 gap-2 ${invalid ? "rounded-xl outline outline-[1.5px] outline-offset-4 outline-red-600" : ""}`}>
            {uploads.map((u) => (
              <div key={u.key} className={`relative aspect-square overflow-hidden rounded-xl border-[1.5px] bg-[#efe8dc] ${u.status === "error" ? "border-red-600" : "border-[#e7e1d7]"}`}>
                {u.preview
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={u.preview} alt="" className={`h-full w-full object-cover ${u.status === "uploading" ? "opacity-60" : ""}`} />
                  : <div className="grid h-full place-items-center p-2 text-center text-xs text-stone-500">{u.name}</div>}
                {u.status === "uploading" && (
                  <div className="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden rounded-full bg-white/80"><div className="h-full bg-[#5E141E] transition-all" style={{ width: `${Math.round(u.progress * 100)}%` }} /></div>
                )}
                {u.status === "error" && <div className="absolute inset-x-0 bottom-0 bg-red-700/90 px-1.5 py-1 text-[11px] text-white">{u.error}</div>}
                <button type="button" aria-label="Remove" onClick={() => onRemove(u.key)} className="absolute right-1.5 top-1.5 grid h-6 min-h-0 w-6 place-items-center rounded-full bg-black/60 text-white"><X className="h-3.5 w-3.5" /></button>
              </div>
            ))}
            {canAdd && (
              <button type="button" onClick={() => pickerRef.current?.click()}
                className="grid aspect-square place-items-center content-center gap-1 rounded-xl border-[1.5px] border-dashed border-[#e98a8a] bg-[#fffdfa] text-sm font-semibold text-[#5E141E]">
                <Plus className="h-6 w-6" />{uploads.length ? "Add more" : "Add photos"}
              </button>
            )}
            {picker}
          </div>
        ) : (
          <div className="grid gap-2">
            {uploads.map((u) => (
              <div key={u.key} className={`flex items-center gap-2.5 rounded-xl border-[1.5px] bg-[#fffdfa] px-3 py-2.5 ${u.status === "error" ? "border-red-600" : "border-[#e7e1d7]"}`}>
                <span className="grid h-9 w-9 flex-none place-items-center rounded-lg bg-[#fdf5f5] text-[11px] font-bold text-[#5E141E]">{(u.name.split(".").pop() || "FILE").slice(0, 4).toUpperCase()}</span>
                <span className="min-w-0 flex-1 truncate text-[14.5px]">{u.name}</span>
                <span className={`text-[12.5px] ${u.status === "error" ? "text-red-700" : "text-stone-500"}`}>{u.status === "uploading" ? `Uploading ${Math.round(u.progress * 100)}%` : u.status === "error" ? u.error : "Uploaded"}</span>
                <button type="button" aria-label="Remove" onClick={() => onRemove(u.key)} className="min-h-0 px-1 text-stone-400"><X className="h-4 w-4" /></button>
              </div>
            ))}
            {canAdd && (
              <button type="button" onClick={() => pickerRef.current?.click()}
                className="w-full rounded-xl border-[1.5px] border-dashed border-[#e98a8a] bg-[#fffdfa] p-3 font-semibold text-[#5E141E]">
                {uploads.length ? "+ Add another file" : "+ Choose file"}
              </button>
            )}
            {picker}
          </div>
        )}
      </>
    );
  }

  if (q.type === "consent") {
    return (
      <label htmlFor={id} className={`flex cursor-pointer items-start gap-3 rounded-xl border-[1.5px] bg-[#fffdfa] px-3.5 py-3 text-[14.5px] ${invalid ? "border-red-600" : "border-[#e7e1d7]"}`}>
        <input id={id} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked || undefined)} className="mt-0.5 h-5 w-5 flex-none accent-[#5E141E]" />
        <span>{q.label}</span>
      </label>
    );
  }
  return null;
}
