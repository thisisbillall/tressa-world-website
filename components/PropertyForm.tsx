"use client";
// Public property form at tressaworld.com/properties (and property.tressaworld.com).
// People who answered Tressa's Facebook or Instagram ad open this from an SMS,
// add photos, videos and terms in 5 short steps, and the owner reviews it all
// under Dashboard > Properties.
//
// Self-contained on purpose: the same file is used by app.tressaworld.com
// (/property) and the public website. It talks to the app's /api/property/*
// endpoints; `apiBase` is "" on the app and "https://app.tressaworld.com" on
// the website.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, Building2, CalendarClock, Camera, Check, Clock, FileText, Film, Home, IndianRupee,
  LandPlot, Loader2, MapPin, MessageCircle, Phone, Plus, RotateCcw, Ruler, ShieldCheck, Sparkles, Store, Sun,
  Target, Upload as UploadIcon, User, UtensilsCrossed, X,
} from "lucide-react";

type Answers = Record<string, string | number | boolean | string[]>;
interface Question {
  id: string; step: string; label: string; required?: boolean; options?: string[];
  type: "text" | "tel" | "email" | "url" | "number" | "textarea" | "single" | "multi" | "files" | "consent" | "slots";
  placeholder?: string; help?: string; prefix?: string; suffix?: string;
  kind?: "photo" | "video" | "doc"; max?: number; accept?: string; showIf?: { q: string; eq?: string; in?: string[] };
  other?: boolean; units?: string[]; rateUnits?: string[]; times?: string[]; tiles?: boolean;
}
interface Step { id: string; title: string; subtitle: string }
const isShown = (q: Question, a: Answers) =>
  !q.showIf || (q.showIf.in ? q.showIf.in.includes(String(a[q.showIf.q] ?? "")) : a[q.showIf.q] === q.showIf.eq);

type FileRef = { url: string; name: string };
interface PublicSettings {
  brandName: string; brandLine: string; headline: string; tagline: string;
  ownerNote: string; ownerName: string; ownerTitle: string;
  contactPhone: string; whatsapp: string;
  images: FileRef[]; brochure: FileRef | null; requirement: FileRef | null;
}
interface Upload {
  key: string; id?: string; name: string; size: number; kind: "photo" | "video" | "doc"; preview?: string;
  status: "uploading" | "done" | "error"; progress: number; error?: string;
}

const MB = 1024 * 1024;
const LIMIT_MB = { photo: 25, doc: 25, video: 200 } as const;
const UNIT_TO_SQFT: Record<string, number> = { "sq ft": 1, "sq m": 10.7639, acre: 43560, guntha: 1089 };
const RENT_UNIT_SQFT: Record<string, number> = { "per sq ft": 1, "per sq m": 10.7639, "per acre": 43560, "per guntha": 1089 };
const DRAFT_KEY = "tressa_property_draft_v2";
const DRAFT_TTL = 20 * 60 * 60 * 1000; // uploaded files are kept for 24 hours before a submit

const STEP_ICON: Record<string, typeof User> = { you: User, property: MapPin, size: Ruler, terms: IndianRupee, media: Camera };
const TYPE_ICON: Record<string, typeof User> = {
  "Rooftop or terrace": Sun, "Commercial floor or showroom": Store, "Restaurant or hotel space": UtensilsCrossed,
  "Bungalow or villa": Home, "Open land or plot": LandPlot, Other: Sparkles,
};

const rid = () => Math.random().toString(36).slice(2, 10);
const inr = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const fmtNum = (v: unknown) => { const d = String(v ?? "").replace(/\D/g, ""); return d ? Number(d).toLocaleString("en-IN") : ""; };
const fmtSize = (b: number) => (b >= MB ? `${(b / MB).toFixed(b >= 10 * MB ? 0 : 1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const tenDigits = (v: unknown) => {
  let d = String(v ?? "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
};
const todayIST = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const prettyDate = (d: string) => {
  const t = new Date(`${d}T00:00:00`);
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
};
const kindOf = (q: Question): Upload["kind"] => (q.kind === "video" ? "video" : q.kind === "photo" ? "photo" : "doc");

// Area in sq ft from what the owner typed and the unit they picked.
const sqftOf = (a: Answers, id: string, units?: string[]) => {
  const n = Number(String(a[id] ?? "").replace(/[^\d.]/g, "")) || 0;
  return n * (UNIT_TO_SQFT[String(a[`${id}_unit`] || units?.[0] || "sq ft")] || 1);
};

// ── Images: shrink phone photos (3 to 12 MB) to about 1800px before upload, plus a small preview.
async function resize(file: File, max: number, quality: number): Promise<Blob | null> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * scale)); c.height = Math.max(1, Math.round(bmp.height * scale));
  c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", quality));
}
async function compress(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    if (file.size < 1.2 * MB && /jpe?g$/i.test(file.type)) return file;
    const blob = await resize(file, 1800, 0.82);
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file; // for example HEIC on a browser that can't open it: upload as it is
  }
}
async function thumbnail(file: File, max = 360): Promise<Blob | null> {
  try { return await resize(file, max, 0.72); } catch { return null; }
}
async function tinyDataUrl(file: File): Promise<string | undefined> {
  const b = await thumbnail(file, 140);
  if (!b) return undefined;
  return new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result)); fr.onerror = () => r(undefined); fr.readAsDataURL(b); });
}

function xhrSend(method: string, url: string, body: FormData, onProgress: (p: number) => void): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText });
    xhr.onerror = () => reject(new Error("network"));
    xhr.ontimeout = () => reject(new Error("network"));
    xhr.send(body);
  });
}
const putForm = (blob: Blob, name: string) => { const fd = new FormData(); fd.append("cacheControl", "3600"); fd.append("", blob, name); return fd; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class UploadRefused extends Error {}

// 1) ask the app for a one-time storage link, 2) send the file straight to private
// storage (retried once), 3) if that route is blocked, send small files through the app.
async function sendFile(apiBase: string, qid: string, file: File, kind: Upload["kind"], onProgress: (p: number) => void): Promise<{ id: string }> {
  let signed: { success?: boolean; data?: { id: string; uploadUrl: string; thumbUrl?: string | null }; message?: string } = {};
  try {
    const r = await fetch(`${apiBase}/api/property/upload-url`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q: qid, name: file.name, size: file.size, thumb: kind === "photo" }),
    });
    signed = await r.json().catch(() => ({}));
    if (!r.ok && r.status < 500 && r.status !== 429) throw new UploadRefused(signed.message || "Upload failed");
    if (r.status === 429) throw new UploadRefused(signed.message || "Too many uploads right now. Please try again in a few minutes.");
  } catch (e) {
    if (e instanceof UploadRefused) throw e;
  }
  if (signed.success && signed.data) {
    const { id, uploadUrl, thumbUrl } = signed.data;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await xhrSend("PUT", uploadUrl, putForm(file, file.name), onProgress);
        if (res.status < 300 || res.status === 409 || /already exists/i.test(res.text)) {
          if (thumbUrl) {
            const t = await thumbnail(file);
            if (t) await xhrSend("PUT", thumbUrl, putForm(t, "thumb.jpg"), () => undefined).catch(() => undefined);
          }
          return { id };
        }
        if (res.status === 413 || /maximum allowed size|too large|exceeded/i.test(res.text)) {
          throw new UploadRefused(kind === "video" ? "This video is too large to upload. Please paste a YouTube or Google Drive link below." : "This file is too large to upload.");
        }
      } catch (e) {
        if (e instanceof UploadRefused) throw e;
      }
      onProgress(0);
      await sleep(1500);
    }
  }
  if (file.size > 4 * MB) throw new Error(kind === "video" ? "Upload failed. Try again on Wi-Fi, or paste a video link below." : "Upload failed. Please try again.");
  const fd = new FormData(); fd.append("file", file);
  const res = await xhrSend("POST", `${apiBase}/api/property/upload?q=${encodeURIComponent(qid)}`, fd, onProgress);
  let j: { success?: boolean; data?: { id: string }; message?: string } = {};
  try { j = JSON.parse(res.text); } catch { /* */ }
  if (res.status < 300 && j.success && j.data) return j.data;
  throw new Error(j.message || "Upload failed. Please try again.");
}

// Rent the owner quoted → monthly total and rate per sq ft.
function rentFigures(a: Answers, rateUnits: string[] | undefined) {
  const rate = Number(String(a.rent ?? "").replace(/[^\d.]/g, "")) || 0;
  const unit = String(a.rent_unit || rateUnits?.[0] || "");
  const sqft = sqftOf(a, "total_area", Object.keys(UNIT_TO_SQFT));
  if (!rate) return null;
  if (unit === "total" || !RENT_UNIT_SQFT[unit]) return { total: rate, psf: sqft ? rate / sqft : null, sqft };
  const psf = rate / RENT_UNIT_SQFT[unit];
  return { total: sqft ? psf * sqft : null, psf, sqft };
}

type Draft = { t: number; answers: Answers; step: number; files: Record<string, Pick<Upload, "id" | "name" | "size" | "kind" | "preview">[]> };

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
  const [maxStep, setMaxStep] = useState(0);
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<null | { photos: number; videos: number }>(null);
  const [restored, setRestored] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [slide, setSlide] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const honeypot = useRef<HTMLInputElement>(null);
  const draftReady = useRef(false);

  useEffect(() => {
    let alive = true;
    const load = (tries: number) =>
      fetch(`${apiBase}/api/property/config`, { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => { if (!alive) return; if (j.success) setCfg(j.data); else throw new Error(); })
        .catch(() => { if (!alive) return; if (tries > 0) setTimeout(() => load(tries - 1), 1500); else setLoadError(true); });
    load(2);
    return () => { alive = false; };
  }, [apiBase]);

  // Restore a draft saved on this phone (answers and files already uploaded).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Draft;
        if (d && Date.now() - d.t < DRAFT_TTL && d.answers && Object.keys(d.answers).length > 2) {
          setAnswers((a) => ({ ...d.answers, ...a }));
          const files: Record<string, Upload[]> = {};
          for (const [q, list] of Object.entries(d.files || {})) {
            files[q] = list.filter((f) => f.id).map((f) => ({ ...f, key: rid(), status: "done" as const, progress: 1 }));
          }
          setUploads(files);
          setStepIdx(Math.max(0, Math.min(4, d.step || 0)));
          setMaxStep(Math.max(0, Math.min(4, d.step || 0)));
          setRestored(true);
        } else if (d) localStorage.removeItem(DRAFT_KEY);
      }
    } catch { /* private mode or blocked storage */ }
    draftReady.current = true;
  }, []);

  useEffect(() => {
    if (!draftReady.current || done) return;
    const t = setTimeout(() => {
      const files: Draft["files"] = {};
      for (const [q, list] of Object.entries(uploads)) {
        const ok = list.filter((u) => u.status === "done" && u.id).map((u) => ({ id: u.id, name: u.name, size: u.size, kind: u.kind, preview: u.preview?.startsWith("data:") ? u.preview : undefined }));
        if (ok.length) files[q] = ok;
      }
      const d: Draft = { t: Date.now(), answers, step: stepIdx, files };
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch {
        try { for (const l of Object.values(d.files)) l.forEach((f) => delete f.preview); localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch { /* full */ }
      }
    }, 400);
    return () => clearTimeout(t);
  }, [answers, uploads, stepIdx, done]);

  const pending = Object.values(uploads).flat().some((u) => u.status === "uploading");
  useEffect(() => {
    if (!pending) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [pending]);

  const rentQ = useMemo(() => cfg?.questions.find((q) => q.rateUnits), [cfg]);

  if (loadError) return <Shell><p className="p-8 text-center text-stone-600">We could not load the form. Please check your connection and refresh the page.</p></Shell>;
  if (!cfg) return <Shell><div className="flex justify-center p-16 text-[#5E141E]"><Loader2 className="h-7 w-7 animate-spin" /></div></Shell>;

  const S = cfg.settings;
  const steps = cfg.steps;
  const step = steps[stepIdx];
  const stepQs = cfg.questions.filter((q) => q.step === step.id);
  const isLast = stepIdx === steps.length - 1;
  const visible = (q: Question) => isShown(q, answers);
  const set = (id: string, v: Answers[string] | undefined) => {
    setAnswers((a) => { const n = { ...a }; if (v === undefined || v === "") delete n[id]; else n[id] = v; return n; });
    setInvalid((s) => { if (!s.has(id)) return s; const n = new Set(s); n.delete(id); return n; });
  };
  const doneIds = (qid: string) => (uploads[qid] || []).filter((u) => u.status === "done" && u.id).map((u) => u.id as string);

  function patchUpload(qid: string, key: string, p: Partial<Upload>) {
    setUploads((u) => ({ ...u, [qid]: (u[qid] || []).map((x) => (x.key === key ? { ...x, ...p } : x)) }));
  }
  function addFiles(q: Question, fileList: FileList | File[]) {
    const all = Array.from(fileList);
    const live = (uploadsRef.current[q.id] || []).filter((u) => u.status !== "error").length;
    const room = Math.max(0, (q.max || 1) - live);
    const files = all.slice(0, room);
    setError(all.length > files.length ? `You can add up to ${q.max} here. The extra ${all.length - files.length === 1 ? "file was" : "files were"} left out.` : "");
    const items: Upload[] = files.map((f) => {
      const kind = kindOf(q);
      let preview: string | undefined;
      if (kind !== "doc" || f.type.startsWith("image/")) { try { preview = URL.createObjectURL(f); } catch { /* */ } }
      const tooBig = kind !== "photo" && f.size > LIMIT_MB[kind] * MB;
      return {
        key: rid(), name: f.name, size: f.size, kind, preview,
        status: tooBig ? "error" : "uploading", progress: 0,
        error: tooBig ? (kind === "video" ? `Over ${LIMIT_MB.video} MB. Please paste a video link below instead.` : `Over ${LIMIT_MB[kind]} MB.`) : undefined,
      };
    });
    setUploads((u) => ({ ...u, [q.id]: [...(u[q.id] || []), ...items] }));
    setInvalid((s) => { const n = new Set(s); n.delete(q.id); return n; });
    items.forEach((it, i) => {
      if (it.status === "error") return;
      const f = files[i];
      // one at a time: kinder to phone memory and slow networks
      queue.current = queue.current.then(async () => {
        if (!(uploadsRef.current[q.id] || []).some((x) => x.key === it.key)) return; // removed before its turn
        try {
          const prepared = it.kind === "photo" ? await Promise.race([compress(f), new Promise<File>((r) => setTimeout(() => r(f), 15000))]) : f;
          if (prepared.size > LIMIT_MB[it.kind] * MB) throw new UploadRefused(`This file is over ${LIMIT_MB[it.kind]} MB.`);
          const r = await sendFile(apiBase, q.id, prepared, it.kind, (p) => patchUpload(q.id, it.key, { progress: p }));
          const tiny = it.kind === "photo" ? await tinyDataUrl(prepared).catch(() => undefined) : undefined;
          if (tiny && it.preview?.startsWith("blob:")) URL.revokeObjectURL(it.preview);
          patchUpload(q.id, it.key, { status: "done", id: r.id, progress: 1, ...(tiny ? { preview: tiny } : {}) });
        } catch (e) {
          patchUpload(q.id, it.key, { status: "error", error: e instanceof Error && e.message !== "network" ? e.message : "Upload failed. Please try again." });
        }
      });
    });
  }
  function removeUpload(qid: string, key: string) {
    setUploads((u) => {
      const it = (u[qid] || []).find((x) => x.key === key);
      if (it?.preview?.startsWith("blob:")) URL.revokeObjectURL(it.preview);
      return { ...u, [qid]: (u[qid] || []).filter((x) => x.key !== key) };
    });
  }

  function validate(): boolean {
    const bad = new Set<string>();
    let msg = "";
    for (const q of stepQs.filter(visible)) {
      const v = q.type === "files" ? doneIds(q.id) : answers[q.id];
      const slots = q.type === "slots" ? (Array.isArray(v) ? v : []).filter((x) => /^\d{4}-\d{2}-\d{2}\|.+/.test(x)) : [];
      const empty = q.type === "slots" ? !slots.length : v === undefined || v === "" || v === false || (Array.isArray(v) && !v.length) || (typeof v === "string" && !v.trim());
      const pickedOther = q.other && (v === "Other" || (Array.isArray(v) && v.includes("Other")));
      let m = "";
      if (q.required && empty) {
        m = q.type === "consent" ? "Please tick the box to continue."
          : q.type === "files" ? `Please add at least one: ${q.label.toLowerCase()}.`
          : q.type === "slots" ? "Please add at least one date and time for the visit."
          : `Please answer: ${q.label}`;
      } else if (q.required && pickedOther && !String(answers[`${q.id}_other`] ?? "").trim()) m = `Please type your answer for: ${q.label}`;
      else if (!empty && q.type === "tel" && tenDigits(v).length !== 10) m = "Please enter a 10 digit mobile number.";
      else if (!empty && q.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v).trim())) m = "Please check your email address.";
      if (m) { bad.add(q.id); if (!msg) msg = m; }
    }
    setInvalid(bad);
    setError(msg);
    if (msg) setTimeout(() => document.querySelector(`[data-q="${Array.from(bad)[0]}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
    return !msg;
  }
  const toCard = () => setTimeout(() => { const c = cardRef.current; if (c && c.getBoundingClientRect().top < 0) c.scrollIntoView({ behavior: "smooth" }); }, 0);
  const goTo = (i: number) => { setStepIdx(i); setMaxStep((m) => Math.max(m, i)); setError(""); toCard(); };

  function buildPayload(): Record<string, unknown> {
    const payload: Record<string, unknown> = {};
    for (const q of cfg!.questions) {
      if (!visible(q)) continue;
      if (q.type === "files") { const ids = doneIds(q.id); if (ids.length) payload[q.id] = ids; continue; }
      const v = answers[q.id];
      if (v === undefined) continue;
      if (q.type === "slots") { payload[q.id] = (Array.isArray(v) ? v : []).filter((x) => /^\d{4}-\d{2}-\d{2}\|.+/.test(x)); continue; }
      payload[q.id] = q.type === "tel" ? tenDigits(v) : q.type === "number" ? String(v).replace(q.units || q.rateUnits ? /[^\d.]/g : /\D/g, "") : v;
      if (q.other && answers[`${q.id}_other`]) payload[`${q.id}_other`] = answers[`${q.id}_other`];
      if (q.units) payload[`${q.id}_unit`] = answers[`${q.id}_unit`] || q.units[0];
      if (q.rateUnits) payload[`${q.id}_unit`] = answers[`${q.id}_unit`] || q.rateUnits[0];
    }
    return payload;
  }

  // Show a "doesn't fit" message on the right question and step.
  function showMiss(field: string, message: string) {
    const at = steps.findIndex((st) => cfg!.questions.some((q) => q.id === field && q.step === st.id));
    if (at >= 0 && at !== stepIdx) setStepIdx(at);
    setInvalid(new Set([field]));
    setError(message);
    setTimeout(() => document.querySelector(`[data-q="${field}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  }

  // Size and rent are checked by the server as soon as those steps are done, so
  // an owner doesn't upload photos for a property that can't be accepted.
  async function filterMiss(): Promise<{ field: string; message: string } | null> {
    try {
      const r = await fetch(`${apiBase}/api/property/check`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answers: buildPayload() }),
      });
      const j = await r.json();
      return j?.data && j.data.ok === false ? { field: j.data.field, message: j.data.message } : null;
    } catch {
      return null; // offline or blocked: the submit check still applies
    }
  }

  async function next(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (isLast && pending) { setError("Please wait a moment, your files are still uploading."); return; }
    if (!validate()) return;
    if (!isLast) {
      if (step.id === "size" || step.id === "terms") {
        setSubmitting(true);
        const miss = await filterMiss();
        setSubmitting(false);
        if (miss) { showMiss(miss.field, miss.message); return; }
      }
      goTo(stepIdx + 1);
      return;
    }
    setSubmitting(true);
    const payload = buildPayload();
    try {
      let r: Response | null = null;
      for (let attempt = 0; attempt < 2 && !r; attempt++) {
        try {
          r = await fetch(`${apiBase}/api/property/submit`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ answers: payload, src: prefill.src || "", website: honeypot.current?.value || "" }),
          });
        } catch { if (attempt) throw new Error("Could not reach us. Please check your connection and tap Submit again."); await sleep(2000); }
      }
      const j = await r!.json().catch(() => ({}));
      if (!r!.ok || !j.success) {
        if (j.field && j.message) { showMiss(j.field, j.message); return; }
        throw new Error(j.message || "Something went wrong. Please try again.");
      }
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* */ }
      setDone({ photos: doneIds("photos").length, videos: doneIds("videos").length });
      setTimeout(() => document.getElementById("done")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  function startOver() {
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* */ }
    const a: Answers = {};
    if (prefill.name) a.name = prefill.name;
    if (prefill.phone) a.phone = tenDigits(prefill.phone);
    setAnswers(a); setUploads({}); setStepIdx(0); setMaxStep(0); setRestored(false); setInvalid(new Set()); setError("");
  }

  const firstName = String(answers.name || "").trim().split(/\s+/)[0];
  const wa = (S.whatsapp || "").replace(/\D/g, "");
  const brandLine = [S.brandName, S.brandLine].filter(Boolean).join("  |  ");
  return (
    <Shell>
      {/* Hero */}
      <section className="relative overflow-hidden text-white sm:rounded-3xl" style={{ background: "radial-gradient(120% 90% at 85% 0%,#8b2633 0%,#5E141E 45%,#2e090e 100%)" }}>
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
                {S.images.map((im, i) => <span key={im.url} className={`h-1.5 rounded-full transition-all ${i === slide ? "w-4 bg-white" : "w-1.5 bg-white/50"}`} />)}
              </div>
            )}
          </>
        )}
        <div className={S.images.length ? "pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-6 pb-6 pt-24" : "relative px-6 pb-8 pt-10"}>
          {!S.images.length && <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full border border-[#E3AB32]/25" />}
          {!S.images.length && <div aria-hidden className="pointer-events-none absolute -right-6 -top-6 h-36 w-36 rounded-full border border-[#E3AB32]/20" />}
          <Monogram />
          <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#f0c660]">{brandLine}</p>
          <h1 className="mt-2 font-serif text-[29px] leading-[1.14] sm:text-[38px]">{S.headline}</h1>
          <p className="mt-3 max-w-[48ch] text-[15px] leading-relaxed text-white/90">{S.tagline}</p>
          <div className="mt-5 flex flex-wrap gap-2 text-[12.5px] font-medium">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 ring-1 ring-white/20 backdrop-blur"><Clock className="h-3.5 w-3.5 text-[#f0c660]" />About 3 minutes</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 ring-1 ring-white/20 backdrop-blur"><Camera className="h-3.5 w-3.5 text-[#f0c660]" />Photos and videos from your phone</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 ring-1 ring-white/20 backdrop-blur"><ShieldCheck className="h-3.5 w-3.5 text-[#f0c660]" />Shared only with Tressa</span>
          </div>
        </div>
      </section>

      {/* Note from the owner */}
      {S.ownerNote && (
        <section className="mx-4 mt-4 overflow-hidden rounded-2xl border border-[#ebe3d6] bg-white sm:mx-0">
          <div className="h-1 bg-gradient-to-r from-[#E3AB32] via-[#f0c660] to-[#E3AB32]" />
          <div className="px-5 py-5">
            <p className="font-serif text-[17px] leading-relaxed text-[#2b2420]">{S.ownerNote}</p>
            <div className="mt-4 flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-[#5E141E] font-serif text-[15px] text-[#f0c660]">
                {S.ownerName.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
              </span>
              <span>
                <b className="block text-sm text-stone-900">{S.ownerName}</b>
                <span className="text-[13px] text-stone-500">{S.ownerTitle}</span>
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Tressa documents */}
      {(S.brochure || S.requirement) && !done && (
        <section className="mx-4 mt-4 grid gap-2.5 sm:mx-0 sm:grid-cols-2">
          {S.brochure && <DocCard href={S.brochure.url} title={`About ${S.brandName}`} sub="Our venues, brand and track record" icon={<FileText className="h-5 w-5" />} />}
          {S.requirement && <DocCard href={S.requirement.url} title="Our requirement" sub="Size, location and terms we prefer" icon={<Target className="h-5 w-5" />} />}
        </section>
      )}

      {/* Form */}
      {!done ? (
        <section ref={cardRef} className="mx-4 mt-4 scroll-mt-3 rounded-3xl border border-[#ebe3d6] bg-white px-5 pt-5 shadow-[0_10px_30px_rgba(40,30,10,0.06)] sm:mx-0 sm:px-7">
          {restored && (
            <div className="mb-4 flex items-center gap-2 rounded-xl bg-[#fbf6ea] px-3.5 py-2.5 text-[13.5px] text-stone-700">
              <RotateCcw className="h-4 w-4 flex-none text-[#a87a17]" />
              <span className="flex-1">We kept your earlier answers on this phone.</span>
              <button type="button" onClick={startOver} className="min-h-0 font-semibold text-[#5E141E] underline underline-offset-2">Start over</button>
            </div>
          )}

          {/* Step navigator */}
          <ol className="flex items-center gap-1" aria-label="Form steps">
            {steps.map((s, i) => {
              const Icon = STEP_ICON[s.id] || Sparkles;
              const state = i === stepIdx ? "now" : i < stepIdx || i <= maxStep ? "done" : "todo";
              const canJump = i !== stepIdx && i <= maxStep;
              return (
                <li key={s.id} className="flex flex-1 items-center gap-1 last:flex-none">
                  <button
                    type="button" disabled={!canJump} aria-current={state === "now" ? "step" : undefined} aria-label={`Step ${i + 1}: ${s.title}`}
                    onClick={() => { if (i < stepIdx || validate()) goTo(i); }}
                    className={`grid h-9 min-h-0 w-9 flex-none place-items-center rounded-full transition ${state === "now" ? "bg-[#5E141E] text-white shadow-[0_0_0_4px_rgba(94,20,30,0.12)]" : state === "done" ? "bg-[#f3e6c4] text-[#7a5a10]" : "bg-[#f1ece3] text-stone-400"} ${canJump ? "cursor-pointer hover:scale-105" : "cursor-default"}`}
                  >
                    {state === "done" && i < stepIdx ? <Check className="h-4 w-4" strokeWidth={2.8} /> : <Icon className="h-4 w-4" />}
                  </button>
                  {i < steps.length - 1 && <span className={`h-[3px] flex-1 rounded-full transition-colors ${i < stepIdx ? "bg-[#E3AB32]" : "bg-[#efe8dc]"}`} />}
                </li>
              );
            })}
          </ol>

          <div key={step.id} className="[animation:tpf-in_.32s_ease-out]">
            <p className="mt-5 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#a87a17]">Step {stepIdx + 1} of {steps.length}</p>
            <h2 className="mt-1 font-serif text-[26px] leading-tight text-stone-900">{step.title}</h2>
            <p className="text-[15px] text-stone-500">{step.subtitle}</p>

            <form id="tpf" onSubmit={next} noValidate autoComplete="on">
              {stepQs.map((q) => (
                <div key={q.id} data-q={q.id} hidden={!visible(q)} className="mt-6">
                  <Field
                    q={q}
                    value={answers[q.id]}
                    answers={answers}
                    extra={answers[`${q.id}_other`] as string | undefined}
                    unit={(answers[`${q.id}_unit`] as string | undefined) || q.units?.[0] || q.rateUnits?.[0]}
                    onExtra={(v) => set(`${q.id}_other`, v)}
                    onUnit={(v) => set(`${q.id}_unit`, v)}
                    invalid={invalid.has(q.id)}
                    uploads={uploads[q.id] || []}
                    onChange={(v) => set(q.id, v)}
                    onFiles={(fl) => addFiles(q, fl)}
                    onRemove={(key) => removeUpload(q.id, key)}
                    rentQ={rentQ}
                  />
                </div>
              ))}
              <input ref={honeypot} type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-px w-px opacity-0" />
            </form>
          </div>

          {/* Sticky action bar */}
          <div className="sticky bottom-0 z-10 -mx-5 mt-5 border-t border-[#efe8dc] bg-white/95 px-5 pb-[max(14px,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:-mx-7 sm:px-7">
            {error && <p role="alert" className="mb-2.5 rounded-lg bg-red-50 px-3 py-2 text-[13.5px] text-red-800">{error}</p>}
            {pending && !error && <p className="mb-2.5 flex items-center gap-2 text-[13px] text-stone-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />Uploading your files. You can keep filling in the form.</p>}
            <div className="flex gap-2.5">
              {stepIdx > 0 && (
                <button type="button" onClick={() => goTo(stepIdx - 1)} aria-label="Back"
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-[#f1ece3] px-4 py-3.5 font-semibold text-stone-800 transition active:scale-[.98]">
                  <ArrowLeft className="h-4 w-4" /><span className="hidden sm:inline">Back</span>
                </button>
              )}
              <button type="submit" form="tpf" disabled={submitting}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#5E141E] px-5 py-3.5 font-semibold text-white shadow-[0_6px_16px_rgba(94,20,30,0.25)] transition hover:bg-[#6d1824] active:scale-[.98] disabled:opacity-60">
                {submitting ? <><Loader2 className="h-4 w-4 animate-spin" />{isLast ? "Sending" : "Checking"}</> : isLast ? <><Check className="h-4 w-4" strokeWidth={2.8} />Submit property</> : <>Continue<ArrowRight className="h-4 w-4" /></>}
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section id="done" className="mx-4 mt-4 overflow-hidden rounded-3xl border border-[#ebe3d6] bg-white sm:mx-0 [animation:tpf-in_.4s_ease-out]">
          <div className="px-6 pb-6 pt-8 text-center">
            <div className="mx-auto mb-4 grid h-[72px] w-[72px] place-items-center rounded-full bg-[#5E141E] text-[#f0c660] shadow-[0_0_0_8px_rgba(227,171,50,0.18)]"><Check className="h-9 w-9" strokeWidth={2.6} /></div>
            <h2 className="font-serif text-[27px] text-stone-900">{firstName ? `Thank you, ${firstName}` : "Thank you"}</h2>
            <p className="mx-auto mt-1.5 max-w-[42ch] text-[15px] leading-relaxed text-stone-600">
              We have received your property details{done.photos ? (done.videos ? ", photos and videos" : " and photos") : ""}. Thank you for proposing it to {S.brandName}.
            </p>
          </div>
          <div className="mx-5 mb-5 rounded-2xl bg-[#faf6ef] p-4">
            <p className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#a87a17]">What happens next</p>
            {[
              { icon: <FileText className="h-4 w-4" />, t: "Our team reviews your property", s: "We look at the location, size, photos and terms." },
              { icon: <Phone className="h-4 w-4" />, t: "We call you if it fits", s: "We will reach out on the number you shared." },
              { icon: <CalendarClock className="h-4 w-4" />, t: "Site visit and discussion", s: "We visit the property and talk terms directly with you." },
            ].map((x, i) => (
              <div key={x.t} className="flex gap-3 py-1.5">
                <span className="relative grid h-8 w-8 flex-none place-items-center rounded-full bg-white text-[#5E141E] ring-1 ring-[#ebe3d6]">{x.icon}
                  <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-[#E3AB32] text-[10px] font-bold text-white">{i + 1}</span>
                </span>
                <span><b className="block text-[14.5px] text-stone-900">{x.t}</b><span className="text-[13.5px] text-stone-500">{x.s}</span></span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap justify-center gap-2.5 px-5 pb-6">
            {wa && (
              <a className="inline-flex items-center gap-2 rounded-xl bg-[#1f7a4d] px-5 py-3 font-semibold text-white" target="_blank" rel="noopener"
                href={`https://wa.me/${wa.length === 10 ? "91" + wa : wa}?text=${encodeURIComponent(`Hi, I just shared my property for ${S.brandName} (${answers.name || ""}).`)}`}>
                <MessageCircle className="h-4 w-4" />Message us on WhatsApp
              </a>
            )}
            {S.contactPhone && <a className="inline-flex items-center gap-2 rounded-xl bg-[#f1ece3] px-5 py-3 font-semibold text-stone-800" href={`tel:${S.contactPhone.replace(/[^\d+]/g, "")}`}><Phone className="h-4 w-4" />Call {S.contactPhone}</a>}
            <button type="button" className="inline-flex items-center gap-2 rounded-xl border border-[#e7e1d7] px-5 py-3 font-semibold text-[#5E141E]"
              onClick={() => { setUploads({}); setAnswers((a) => ({ name: a.name, phone: a.phone, whatsapp: a.whatsapp, role: a.role, email: a.email, company: a.company } as Answers)); setStepIdx(1); setMaxStep(1); setDone(null); toCard(); }}>
              <Plus className="h-4 w-4" />Share another property
            </button>
          </div>
        </section>
      )}

      <p className="mt-7 px-4 text-center text-[12.5px] text-stone-500">© {new Date().getFullYear()} {S.brandName}. Your details are used only for this property enquiry.</p>

      {lightbox && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/90" onClick={() => setLightbox(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightbox} alt="" className="max-h-[90vh] max-w-[96vw] rounded-lg" />
          <button aria-label="Close" className="absolute right-4 top-3 text-white"><X className="h-8 w-8" /></button>
        </div>
      )}
    </Shell>
  );
}

// Tressa "T" monogram (512px source in /public, WebP with PNG fallback) inside a
// thin gold ring, as on the brand's own signage.
function Monogram() {
  return (
    <span className="relative inline-flex rounded-full border-2 border-[#E3AB32] p-[3px] shadow-[0_6px_24px_rgba(0,0,0,0.25)]">
      <picture>
        <source srcSet="/tressa-monogram.webp" type="image/webp" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/tressa-monogram.png" alt="Tressa" width={512} height={512} decoding="async"
          className="block h-[72px] w-[72px] rounded-full sm:h-[88px] sm:w-[88px]" />
      </picture>
    </span>
  );
}

const TPF_CSS = "@keyframes tpf-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){[class*=tpf-in]{animation:none!important}}html:has(.tpf-root),html:has(.tpf-root) body{overflow-x:clip}";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="tpf-root min-h-screen bg-[#f7f1e8] text-stone-900">
      {/* overflow-x:hidden on html/body (both sites) stops the action bar from sticking; clip keeps the same look without that side effect */}
      <style dangerouslySetInnerHTML={{ __html: TPF_CSS }} />
      <div className="mx-auto max-w-[640px] pb-12 sm:pt-6">{children}</div>
    </main>
  );
}

function DocCard({ href, title, sub, icon }: { href: string; title: string; sub: string; icon: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener" className="flex items-center gap-3 rounded-2xl border border-[#ebe3d6] bg-white p-3.5 transition hover:border-[#5E141E]">
      <span className="grid h-10 w-10 flex-none place-items-center rounded-xl bg-[#fdf5f5] text-[#5E141E]">{icon}</span>
      <span className="min-w-0 flex-1"><b className="block text-[15px]">{title}</b><small className="text-[12.5px] text-stone-500">{sub}</small></span>
      <ArrowRight className="h-4 w-4 flex-none text-stone-400" />
    </a>
  );
}

const inputCls = (bad: boolean) =>
  `w-full min-w-0 rounded-xl border-[1.5px] bg-[#fffdfa] px-3.5 py-3 text-[16px] outline-none transition placeholder:text-stone-400 focus:border-[#5E141E] focus:bg-white focus:ring-4 focus:ring-[#5E141E]/10 ${bad ? "border-red-600" : "border-[#e7e1d7]"}`;
const badRing = (bad: boolean) => (bad ? "rounded-xl outline outline-[1.5px] outline-offset-4 outline-red-600" : "");

function Field({ q, value, answers, extra, unit, onExtra, onUnit, invalid, uploads, onChange, onFiles, onRemove, rentQ }: {
  q: Question; value: Answers[string] | undefined; answers: Answers; extra?: string; unit?: string;
  onExtra: (v: string) => void; onUnit: (v: string) => void; invalid: boolean; uploads: Upload[];
  onChange: (v: Answers[string] | undefined) => void; onFiles: (f: FileList | File[]) => void; onRemove: (key: string) => void;
  rentQ?: Question;
}) {
  const id = `f_${q.id}`;
  const pickerRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const label = (
    <>
      {q.label}
      {q.required && q.type !== "consent"
        ? <span className="ml-0.5 text-[#5E141E]">*</span>
        : q.type !== "consent" && <span className="ml-2 rounded-full bg-[#f1ece3] px-2 py-0.5 align-middle text-[11px] font-medium text-stone-500">Optional</span>}
    </>
  );
  const help = q.help ? <p className="-mt-1 mb-2.5 text-[13.5px] text-stone-500">{q.help}</p> : null;

  if (["text", "email", "tel", "url", "number"].includes(q.type)) {
    const decimal = !!(q.units || q.rateUnits);
    const input = (
      <input
        id={id} name={q.id}
        type={q.type === "number" || q.type === "tel" ? "text" : q.type}
        inputMode={q.type === "tel" ? "numeric" : q.type === "number" ? (decimal ? "decimal" : "numeric") : q.type === "url" ? "url" : q.type === "email" ? "email" : undefined}
        autoComplete={({ name: "name", email: "email", phone: "tel-national" } as Record<string, string>)[q.id] || "off"}
        placeholder={q.placeholder}
        maxLength={q.type === "tel" ? 14 : q.type === "url" ? 500 : 200}
        value={q.type === "number" ? (decimal ? String(value ?? "") : fmtNum(value)) : String(value ?? "")}
        onChange={(e) => onChange(q.type === "number"
          ? (decimal ? e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 12) : e.target.value.replace(/\D/g, "").slice(0, 11))
          : e.target.value)}
        className={`${inputCls(invalid)} ${q.type === "tel" || q.prefix ? "rounded-l-none" : ""} ${q.suffix || q.units || q.rateUnits ? "rounded-r-none" : ""}`}
      />
    );
    const affix = (t: string, side: "l" | "r") => (
      <span className={`grid place-items-center whitespace-nowrap border-[1.5px] border-[#e7e1d7] bg-[#f1ece3] px-3 font-semibold text-stone-500 ${side === "l" ? "rounded-l-xl border-r-0" : "rounded-r-xl border-l-0"}`}>{t}</span>
    );
    const unitList = q.units || q.rateUnits;
    const rent = q.rateUnits ? rentFigures(answers, q.rateUnits) : null;
    return (
      <>
        <label htmlFor={id} className="mb-2 block text-[15px] font-semibold">{label}</label>
        {help}
        {q.type === "tel" || q.prefix || q.suffix || unitList ? (
          <div className="flex">
            {q.type === "tel" ? affix("+91", "l") : q.prefix ? affix(q.prefix, "l") : null}
            {input}
            {unitList ? (
              <select aria-label="Unit" value={unit || unitList[0]} onChange={(e) => onUnit(e.target.value)}
                className={`max-w-[46%] rounded-r-xl border-[1.5px] border-l-0 border-[#e7e1d7] bg-[#f1ece3] px-2 text-[14.5px] font-semibold text-stone-600 outline-none focus:ring-4 focus:ring-[#5E141E]/10 ${q.rateUnits ? "sm:max-w-none" : ""}`}>
                {unitList.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            ) : q.suffix ? affix(q.suffix, "r") : null}
          </div>
        ) : input}
        {q.rateUnits && rent && (
          <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-[#faf6ef] px-3 py-2 text-[13.5px] text-stone-600">
            <IndianRupee className="mt-0.5 h-3.5 w-3.5 flex-none text-[#a87a17]" />
            {rent.total && rent.sqft
              ? <span>About <b className="text-stone-900">₹{inr(Math.round(rent.total))} per month</b> for {inr(Math.round(rent.sqft))} sq ft{rent.psf && unit === "total" ? `, which is ₹${inr(Math.round(rent.psf * 100) / 100)} per sq ft` : ""}.</span>
              : <span>Add the total area in step 3 and we will work out the monthly total.</span>}
          </p>
        )}
        {q.id === "total_area" && Number(String(value ?? "").replace(/[^\d.]/g, "")) > 0 && unit && unit !== "sq ft" && (
          <p className="mt-1.5 text-[13px] text-stone-500">That is about {inr(Math.round(sqftOf(answers, q.id, q.units)))} sq ft.</p>
        )}
      </>
    );
  }

  if (q.type === "textarea") {
    return (
      <>
        <label htmlFor={id} className="mb-2 block text-[15px] font-semibold">{label}</label>
        {help}
        <textarea id={id} name={q.id} placeholder={q.placeholder} maxLength={1500} value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)} className={`${inputCls(invalid)} min-h-[96px] resize-y`} />
      </>
    );
  }

  if (q.type === "single" || q.type === "multi") {
    const multi = q.type === "multi";
    const selected = multi ? (Array.isArray(value) ? value : []) : [];
    const otherOpen = q.other && (multi ? selected.includes("Other") : value === "Other");
    const otherBox = otherOpen && (
      <input
        autoFocus
        value={extra ?? ""}
        maxLength={120}
        onChange={(e) => onExtra(e.target.value)}
        placeholder={multi ? "Type yours, separated by commas" : "Type your answer"}
        className={`${inputCls(invalid && !(extra || "").trim())} mt-2.5`}
      />
    );
    if (q.tiles && !multi) {
      return (
        <>
          <div id={`${id}_l`} className="mb-2 text-[15px] font-semibold">{label}</div>
          {help}
          <div role="radiogroup" aria-labelledby={`${id}_l`} className={`grid grid-cols-2 gap-2.5 sm:grid-cols-3 ${badRing(invalid)}`}>
            {(q.options || []).map((o) => {
              const on = value === o;
              const Icon = TYPE_ICON[o] || Building2;
              return (
                <button key={o} type="button" role="radio" aria-checked={on} onClick={() => onChange(o)}
                  className={`relative flex min-h-[92px] flex-col items-start justify-between gap-2 rounded-2xl border-[1.5px] p-3.5 text-left text-[14.5px] font-medium leading-snug transition active:scale-[.98] ${on ? "border-[#5E141E] bg-[#5E141E] text-white shadow-[0_6px_16px_rgba(94,20,30,0.2)]" : "border-[#e7e1d7] bg-[#fffdfa] text-stone-800 hover:border-[#c9a46a]"}`}>
                  <span className={`grid h-9 w-9 place-items-center rounded-xl ${on ? "bg-white/15 text-[#f0c660]" : "bg-[#f6efe2] text-[#5E141E]"}`}><Icon className="h-[18px] w-[18px]" /></span>
                  {o}
                  {on && <Check className="absolute right-3 top-3 h-4 w-4 text-[#f0c660]" strokeWidth={3} />}
                </button>
              );
            })}
          </div>
          {otherBox}
        </>
      );
    }
    return (
      <>
        <div id={`${id}_l`} className="mb-2 text-[15px] font-semibold">{label}</div>
        {multi && <p className="-mt-1 mb-2.5 text-[13px] text-stone-500">Tick all that apply</p>}
        {help}
        <div role={multi ? "group" : "radiogroup"} aria-labelledby={`${id}_l`} className={`flex flex-wrap gap-2 ${badRing(invalid)}`}>
          {(q.options || []).map((o) => {
            const on = multi ? selected.includes(o) : value === o;
            return (
              <button key={o} type="button" role={multi ? "checkbox" : "radio"} aria-checked={on}
                onClick={() => (multi ? onChange(on ? selected.filter((x) => x !== o) : [...selected, o]) : onChange(o))}
                className={`inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-4 py-2.5 text-[15px] transition active:scale-[.98] ${on ? "border-[#5E141E] bg-[#5E141E] text-white" : "border-[#e7e1d7] bg-[#fffdfa] text-stone-800 hover:border-[#c9a46a]"}`}>
                {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}{o === "Other" ? <><Plus className={`h-3.5 w-3.5 ${on ? "hidden" : ""}`} />Other</> : o}
              </button>
            );
          })}
        </div>
        {otherBox}
      </>
    );
  }

  if (q.type === "slots") {
    const rows = (Array.isArray(value) ? value : []).length ? (value as string[]) : ["|"];
    const times = q.times || [];
    const setRow = (i: number, d: string, t: string) => onChange(rows.map((r, j) => (j === i ? `${d}|${t}` : r)));
    const min = todayIST();
    return (
      <>
        <div className="mb-2 text-[15px] font-semibold">{label}</div>
        {help}
        <div className={`grid gap-2.5 ${badRing(invalid)}`}>
          {rows.map((r, i) => {
            const [d = "", t = ""] = r.split("|");
            return (
              <div key={i} className="rounded-2xl border-[1.5px] border-[#e7e1d7] bg-[#fffdfa] p-3">
                <div className="mb-2 flex items-center justify-between text-[13px] font-semibold text-stone-500">
                  <span className="inline-flex items-center gap-1.5"><CalendarClock className="h-4 w-4 text-[#5E141E]" />Option {i + 1}{d ? `: ${prettyDate(d)}` : ""}</span>
                  {rows.length > 1 && <button type="button" aria-label="Remove this slot" onClick={() => onChange(rows.filter((_, j) => j !== i))} className="min-h-0 p-1 text-stone-400 hover:text-stone-700"><X className="h-4 w-4" /></button>}
                </div>
                <input type="date" min={min} value={d} aria-label={`Date for option ${i + 1}`} onChange={(e) => setRow(i, e.target.value, t)} className={`${inputCls(false)} py-2.5`} />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {times.map((tm) => (
                    <button key={tm} type="button" aria-pressed={t === tm} onClick={() => setRow(i, d, tm)}
                      className={`rounded-full border-[1.5px] px-3 py-2 text-[13.5px] transition ${t === tm ? "border-[#5E141E] bg-[#5E141E] text-white" : "border-[#e7e1d7] bg-white text-stone-700 hover:border-[#c9a46a]"}`}>
                      {tm}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          {rows.length < (q.max || 3) && (
            <button type="button" onClick={() => onChange([...rows, "|"])}
              className="flex items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-dashed border-[#d8c49a] bg-[#fffdfa] py-3 text-[14.5px] font-semibold text-[#5E141E]">
              <Plus className="h-4 w-4" />Add another option
            </button>
          )}
        </div>
      </>
    );
  }

  if (q.type === "files") {
    const live = uploads.filter((u) => u.status !== "error").length;
    const max = q.max || 1;
    const canAdd = live < max;
    const kind = q.kind || "doc";
    const picker = (
      <input ref={pickerRef} type="file" hidden accept={q.accept} multiple={max > 1}
        onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); e.target.value = ""; }} />
    );
    const dropProps = {
      onDragOver: (e: React.DragEvent) => { e.preventDefault(); if (canAdd) setDrag(true); },
      onDragLeave: () => setDrag(false),
      onDrop: (e: React.DragEvent) => { e.preventDefault(); setDrag(false); if (canAdd && e.dataTransfer.files?.length) onFiles(e.dataTransfer.files); },
    };
    const counter = max > 1 && <span className="ml-auto text-[12.5px] font-medium text-stone-500">{live} of {max}</span>;
    const zone = canAdd && (
      <button type="button" onClick={() => pickerRef.current?.click()}
        className={`flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-[1.5px] border-dashed px-4 py-5 text-center transition ${drag ? "border-[#5E141E] bg-[#fdf5f5]" : "border-[#d8c49a] bg-[#fffdfa] hover:border-[#5E141E]"}`}>
        <span className="grid h-11 w-11 place-items-center rounded-full bg-[#f6efe2] text-[#5E141E]">
          {kind === "photo" ? <Camera className="h-5 w-5" /> : kind === "video" ? <Film className="h-5 w-5" /> : <UploadIcon className="h-5 w-5" />}
        </span>
        <b className="text-[15px] text-[#5E141E]">
          {uploads.length ? (kind === "photo" ? "Add more photos" : kind === "video" ? "Add another video" : "Add another file") : kind === "photo" ? "Add photos" : kind === "video" ? "Add a video" : "Choose a file"}
        </b>
        <span className="text-[12.5px] text-stone-500">
          {kind === "photo" ? "From your gallery or camera" : kind === "video" ? `MP4 or MOV, up to ${LIMIT_MB.video} MB each` : "PDF, Word, Excel or a photo"}
        </span>
      </button>
    );
    return (
      <div {...dropProps}>
        <div className="mb-2 flex items-center text-[15px] font-semibold"><span>{label}</span>{counter}</div>
        {help}
        <div className={`grid gap-2.5 ${badRing(invalid)}`}>
          {kind === "photo" && uploads.length > 0 && (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {uploads.map((u) => (
                <div key={u.key} className={`relative aspect-square overflow-hidden rounded-xl border-[1.5px] bg-[#efe8dc] ${u.status === "error" ? "border-red-600" : "border-transparent"}`}>
                  {u.preview
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={u.preview} alt="" className={`h-full w-full object-cover transition ${u.status === "uploading" ? "opacity-60" : ""}`} />
                    : <div className="grid h-full place-items-center p-2 text-center text-xs text-stone-500"><Camera className="mx-auto mb-1 h-5 w-5" />{u.name}</div>}
                  {u.status === "uploading" && <Progress p={u.progress} />}
                  {u.status === "done" && <span className="absolute bottom-1.5 left-1.5 grid h-5 w-5 place-items-center rounded-full bg-[#1f7a4d] text-white"><Check className="h-3 w-3" strokeWidth={3} /></span>}
                  {u.status === "error" && <div className="absolute inset-x-0 bottom-0 bg-red-700/90 px-1.5 py-1 text-[11px] leading-tight text-white">{u.error}</div>}
                  <RemoveBtn onClick={() => onRemove(u.key)} />
                </div>
              ))}
            </div>
          )}
          {kind === "video" && uploads.map((u) => (
            <div key={u.key} className={`flex items-center gap-3 rounded-2xl border-[1.5px] bg-[#fffdfa] p-2.5 ${u.status === "error" ? "border-red-600" : "border-[#e7e1d7]"}`}>
              <div className="relative h-16 w-24 flex-none overflow-hidden rounded-lg bg-[#2e090e]">
                {u.preview
                  ? <video src={`${u.preview}#t=0.1`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                  : <Film className="absolute inset-0 m-auto h-5 w-5 text-white/80" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14.5px] font-medium">{u.name}</p>
                <p className={`text-[12.5px] ${u.status === "error" ? "text-red-700" : "text-stone-500"}`}>
                  {u.status === "uploading" ? `Uploading ${Math.round(u.progress * 100)}% of ${fmtSize(u.size)}` : u.status === "error" ? u.error : `Uploaded, ${fmtSize(u.size)}`}
                </p>
                {u.status === "uploading" && <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#efe8dc]"><div className="h-full rounded-full bg-[#5E141E] transition-all" style={{ width: `${Math.round(u.progress * 100)}%` }} /></div>}
              </div>
              <button type="button" aria-label="Remove" onClick={() => onRemove(u.key)} className="min-h-0 p-1.5 text-stone-400 hover:text-stone-700"><X className="h-4 w-4" /></button>
            </div>
          ))}
          {kind === "doc" && uploads.map((u) => (
            <div key={u.key} className={`flex items-center gap-2.5 rounded-xl border-[1.5px] bg-[#fffdfa] px-3 py-2.5 ${u.status === "error" ? "border-red-600" : "border-[#e7e1d7]"}`}>
              <span className="grid h-9 w-9 flex-none place-items-center rounded-lg bg-[#fdf5f5] text-[11px] font-bold text-[#5E141E]">{(u.name.split(".").pop() || "FILE").slice(0, 4).toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14.5px]">{u.name}</span>
                <span className={`text-[12.5px] ${u.status === "error" ? "text-red-700" : "text-stone-500"}`}>{u.status === "uploading" ? `Uploading ${Math.round(u.progress * 100)}%` : u.status === "error" ? u.error : `Uploaded, ${fmtSize(u.size)}`}</span>
              </span>
              <button type="button" aria-label="Remove" onClick={() => onRemove(u.key)} className="min-h-0 p-1 text-stone-400 hover:text-stone-700"><X className="h-4 w-4" /></button>
            </div>
          ))}
          {zone}
          {picker}
        </div>
      </div>
    );
  }

  if (q.type === "consent") {
    return (
      <label htmlFor={id} className={`flex cursor-pointer items-start gap-3 rounded-2xl border-[1.5px] bg-[#fffdfa] px-4 py-3.5 text-[14.5px] leading-relaxed ${invalid ? "border-red-600" : "border-[#e7e1d7]"}`}>
        <input id={id} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked || undefined)} className="mt-1 h-5 w-5 flex-none accent-[#5E141E]" />
        <span>{q.label}</span>
      </label>
    );
  }
  return null;
}

function Progress({ p }: { p: number }) {
  return (
    <div className="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden rounded-full bg-white/80">
      <div className="h-full bg-[#5E141E] transition-all" style={{ width: `${Math.max(4, Math.round(p * 100))}%` }} />
    </div>
  );
}
function RemoveBtn({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" aria-label="Remove" onClick={onClick} className="absolute right-1.5 top-1.5 grid h-7 min-h-0 w-7 place-items-center rounded-full bg-black/60 text-white backdrop-blur">
      <X className="h-3.5 w-3.5" />
    </button>
  );
}
