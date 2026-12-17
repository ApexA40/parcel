/**
 * Building blocks shared by the Storage Hub screens: status pills, private photos, the camera scanner and QR labels.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Camera, ImageOff, Keyboard, Loader2, Printer, ScanLine, X } from "lucide-react";
import storageService, { type Item } from "../../services/storageService";
import {
    BOOKING_STATUS_LABEL, DUE_LABEL, INCIDENT_LABEL, INCIDENT_STATUS_LABEL, ITEM_STATUS_LABEL, dueStateOf, qrLink,
    type BookingStatus, type DueState, type IncidentCategory, type IncidentStatus, type ItemStatus, type PhotoKind, type PhotoRef, type StoragePolicy,
} from "../../utils/storageRules";
import { Btn, Modal, Pill, type Tone } from "../Fleet/fleetUi";

export const ITEM_TONE: Record<ItemStatus, Tone> = {
    EXPECTED: "gray", RECEIVED: "blue", IN_STORAGE: "green", MOVEMENT_PENDING: "blue", READY_FOR_COLLECTION: "orange",
    ON_HOLD: "amber", MISSING: "red", DAMAGED_REVIEW: "red", RELEASED: "gray", DECLINED: "gray",
};
export const ItemStatusPill = ({ s }: { s: ItemStatus }) => <Pill tone={ITEM_TONE[s]}>{ITEM_STATUS_LABEL[s]}</Pill>;
const BOOKING_TONE: Record<BookingStatus, Tone> = { DRAFT: "gray", ACTIVE: "green", PART_RELEASED: "orange", CLOSED: "gray", CANCELLED: "gray" };
export const BookingStatusPill = ({ s }: { s: BookingStatus }) => <Pill tone={BOOKING_TONE[s]}>{BOOKING_STATUS_LABEL[s]}</Pill>;
const DUE_TONE: Record<DueState, Tone> = { OK: "gray", DUE_SOON: "amber", DUE: "orange", OVERDUE: "red", ABANDONED: "red" };
export const DuePill = ({ dueAt, policy, now = Date.now() }: { dueAt: number; policy: Pick<StoragePolicy, "reminderDaysBefore" | "abandonedAfterDays">; now?: number }) => {
    const d = dueStateOf(dueAt, now, policy);
    return d === "OK" ? null : <Pill tone={DUE_TONE[d]}>{DUE_LABEL[d]}</Pill>;
};
const INCIDENT_TONE: Record<IncidentStatus, Tone> = { OPEN: "red", INVESTIGATING: "amber", RESOLVED: "green", CLOSED: "gray" };
export const IncidentStatusPill = ({ s }: { s: IncidentStatus }) => <Pill tone={INCIDENT_TONE[s]}>{INCIDENT_STATUS_LABEL[s]}</Pill>;
export const IncidentCategoryText = ({ c }: { c: IncidentCategory }) => <>{INCIDENT_LABEL[c]}</>;

export const PageHead = ({ title, children }: { title?: ReactNode; children?: ReactNode }) => (
    <div className="flex flex-wrap items-center gap-2">{title && <h1 className="mr-auto text-lg font-semibold text-neutral-900">{title}</h1>}{children}</div>
);

// ── Private photos: shown through short-lived links only (SRS 6.2) ──
const links = new Map<string, { url: string; expiresAt: number }>();
export const rememberPhoto = (photoId: string, url: string) => links.set(photoId, { url, expiresAt: Date.now() + 4 * 60e3 });
export const PhotoImg = ({ photoId, className = "h-16 w-16", alt = "" }: { photoId: string; className?: string; alt?: string }) => {
    const [url, setUrl] = useState<string | null>(() => { const l = links.get(photoId); return l && l.expiresAt > Date.now() ? l.url : null; });
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        if (url) return;
        let live = true;
        storageService.photoLink(photoId).then((r) => {
            if (!live) return;
            if (r.success) { links.set(photoId, { url: r.data.url, expiresAt: r.data.expiresAt - 30e3 }); setUrl(r.data.url); } else setFailed(true);
        });
        return () => { live = false; };
    }, [photoId, url]);
    if (failed) return <div className={`flex items-center justify-center rounded-lg border bg-gray-50 text-gray-400 ${className}`} title="Photo unavailable"><ImageOff className="h-4 w-4" /></div>;
    if (!url) return <div className={`animate-pulse rounded-lg bg-gray-100 ${className}`} />;
    return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={alt} className={`rounded-lg border object-cover ${className}`} /></a>;
};
export const PhotoStrip = ({ photos, size = "h-16 w-16" }: { photos: PhotoRef[]; size?: string }) =>
    photos.length ? <div className="flex flex-wrap gap-2">{photos.map((p) => <PhotoImg key={p.photoId} photoId={p.photoId} className={size} alt={p.kind.toLowerCase()} />)}</div> : <span className="text-xs text-[#6b7280]">No photos</span>;

/** Phone photos are large; shrink to 1600 px JPEG before upload. Falls back to the original. */
const shrink = async (f: File): Promise<File> => {
    try {
        if (!/^image\/(jpeg|png|webp)/.test(f.type) || f.size < 600 * 1024 || typeof createImageBitmap === "undefined") return f;
        const bmp = await createImageBitmap(f);
        const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
        const c = document.createElement("canvas");
        c.width = Math.round(bmp.width * scale);
        c.height = Math.round(bmp.height * scale);
        c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
        const blob: Blob | null = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.82));
        return blob && blob.size < f.size ? new File([blob], f.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : f;
    } catch {
        return f;
    }
};

const KIND_LABEL: Record<PhotoKind, string> = { OVERALL: "Whole item", DETAIL: "Close-up", SEAL: "Seal / tag", DAMAGE: "Damage", LABEL: "Label", EVIDENCE: "Evidence", OTHER: "Other" };
/** Takes photos with the phone camera and uploads them privately. */
export const StoragePhotoInput = ({ photos, onChange, kinds = ["OVERALL", "DETAIL", "SEAL", "DAMAGE"], max = 6, error }: {
    photos: PhotoRef[]; onChange: (p: PhotoRef[]) => void; kinds?: PhotoKind[]; max?: number; error?: string;
}) => {
    const [kind, setKind] = useState<PhotoKind>(photos.some((p) => p.kind === "OVERALL") ? kinds.find((k) => k !== "OVERALL") ?? kinds[0] : kinds[0]);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const pick = async (files: FileList | null) => {
        if (!files?.length) return;
        setBusy(true);
        setErr(null);
        const added: PhotoRef[] = [];
        for (const raw of Array.from(files).slice(0, max - photos.length)) {
            const f = await shrink(raw);
            if (f.size > 8 * 1024 * 1024) { setErr("Photos must be under 8 MB."); continue; }
            const r = await storageService.uploadPhoto(f, kind);
            if (r.success) { rememberPhoto(r.data.photoId, r.data.url); added.push({ photoId: r.data.photoId, kind: r.data.kind, takenAt: r.data.takenAt, takenByName: r.data.takenByName }); }
            else setErr(r.message);
        }
        setBusy(false);
        const next = [...photos, ...added];
        onChange(next);
        if (kind === "OVERALL" && next.some((p) => p.kind === "OVERALL")) setKind(kinds.find((k) => k !== "OVERALL") ?? kind);
    };
    return (
        <div className="mt-1 space-y-2">
            <div className="flex flex-wrap gap-2">
                {photos.map((p) => (
                    <div key={p.photoId} className="relative">
                        <PhotoImg photoId={p.photoId} className="h-20 w-20" />
                        <span className="absolute bottom-0.5 left-0.5 rounded bg-black/60 px-1 text-[10px] text-white">{KIND_LABEL[p.kind]}</span>
                        <button type="button" aria-label="Remove photo" onClick={() => onChange(photos.filter((x) => x.photoId !== p.photoId))} className="absolute right-0.5 top-0.5 rounded-full bg-black/60 p-0.5 text-white"><X className="h-3 w-3" /></button>
                    </div>
                ))}
                {photos.length < max && (
                    <label className={`flex h-20 w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-2 text-center text-[11px] hover:bg-gray-50 ${error ? "border-red-400 text-red-600" : "border-[#d1d1d1] text-[#6b7280]"}`}>
                        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
                        {busy ? "Uploading" : `Take ${KIND_LABEL[kind].toLowerCase()} photo`}
                        <input type="file" accept="image/*" capture="environment" className="hidden" disabled={busy} aria-label={`Take ${KIND_LABEL[kind].toLowerCase()} photo`} onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
                    </label>
                )}
            </div>
            {kinds.length > 1 && (
                <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Photo type">
                    {kinds.map((k) => (
                        <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
                            className={`rounded-full px-2.5 py-1 text-xs ${kind === k ? "bg-[#ea690c] text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}>{KIND_LABEL[k]}</button>
                    ))}
                </div>
            )}
            {(err || error) && <p className="text-xs text-red-600">{err || error}</p>}
        </div>
    );
};

// ── Scanner: camera (BarcodeDetector, or jsQR where the browser lacks it), a USB/Bluetooth scanner, or typing ──
type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
const makeDetector = async (): Promise<(v: HTMLVideoElement, c: HTMLCanvasElement) => Promise<string | null>> => {
    const BD = (window as any).BarcodeDetector;
    if (BD) {
        try {
            const formats: string[] = await BD.getSupportedFormats?.() ?? ["qr_code"];
            if (formats.includes("qr_code")) {
                const d: Detector = new BD({ formats: ["qr_code", "code_128"].filter((f) => formats.includes(f)) });
                return async (v) => (await d.detect(v))[0]?.rawValue ?? null;
            }
        } catch { /* fall back */ }
    }
    const jsQR = (await import("jsqr")).default;
    return async (v, c) => {
        const w = v.videoWidth, h = v.videoHeight;
        if (!w || !h) return null;
        const scale = Math.min(1, 640 / Math.max(w, h));
        c.width = Math.round(w * scale);
        c.height = Math.round(h * scale);
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(v, 0, 0, c.width, c.height);
        const img = ctx.getImageData(0, 0, c.width, c.height);
        return jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? null;
    };
};

const CameraScan = ({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) => {
    const video = useRef<HTMLVideoElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const [err, setErr] = useState<string | null>(null);
    useEffect(() => {
        let stream: MediaStream | null = null;
        let stop = false;
        (async () => {
            try {
                if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't use the camera. Type the code or use a scanner.");
                stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
                if (stop) return;
                video.current!.srcObject = stream;
                await video.current!.play();
                const detect = await makeDetector();
                const loop = async () => {
                    if (stop) return;
                    const code = video.current && canvas.current ? await detect(video.current, canvas.current).catch(() => null) : null;
                    if (code && !stop) { stop = true; navigator.vibrate?.(60); onCode(code); return; }
                    setTimeout(loop, 180);
                };
                loop();
            } catch (e: any) {
                setErr(e?.name === "NotAllowedError" ? "Camera permission was refused. Allow the camera in the browser settings, or type the code." : e?.message || "The camera didn't start.");
            }
        })();
        return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
    }, [onCode]);
    return (
        <Modal title="Scan a label" subtitle="Hold the QR code inside the frame" onClose={onClose}>
            {err ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p> : (
                <div className="relative overflow-hidden rounded-xl bg-black">
                    <video ref={video} playsInline muted className="aspect-square w-full object-cover" />
                    <div className="pointer-events-none absolute inset-10 rounded-2xl border-4 border-white/80" />
                </div>
            )}
            <canvas ref={canvas} className="hidden" />
        </Modal>
    );
};

/**
 * One box for every way of entering a code: the camera button, a handheld scanner (types and presses Enter), or typing.
 */
export const ScanBox = ({ onCode, placeholder = "Scan or type a code", autoFocus, busy, label = "Find", clearAfter = true }: {
    onCode: (code: string) => void; placeholder?: string; autoFocus?: boolean; busy?: boolean; label?: string; clearAfter?: boolean;
}) => {
    const [v, setV] = useState("");
    const [camera, setCamera] = useState(false);
    const input = useRef<HTMLInputElement>(null);
    const submit = (code: string) => {
        const c = code.trim();
        if (!c) return;
        onCode(c);
        if (clearAfter) setV("");
        input.current?.focus();
    };
    return (
        <>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submit(v); }}>
                <div className="relative flex-1">
                    <Keyboard className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <input ref={input} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} aria-label={placeholder} autoComplete="off" autoCapitalize="characters"
                        className="h-11 w-full rounded-lg border border-[#d1d1d1] bg-white pl-9 pr-3 text-sm focus:border-[#ea690c] focus:outline-none focus:ring-1 focus:ring-[#ea690c]" />
                </div>
                <Btn kind="outline" onClick={() => setCamera(true)} className="h-11"><ScanLine className="h-4 w-4" /><span className="hidden sm:inline">Camera</span></Btn>
                <Btn type="submit" disabled={busy || !v.trim()} className="h-11">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : label}</Btn>
            </form>
            {camera && <CameraScan onClose={() => setCamera(false)} onCode={(c) => { setCamera(false); submit(c); }} />}
        </>
    );
};

// ── QR labels ──────────────────────────────────────────────────
export interface LabelData { ref: string; qrToken: string; bookingRef: string; line1: string; line2?: string; facility: string; count?: string }
export const itemLabel = (i: Item, facility: string, of?: number): LabelData => ({
    ref: i.ref, qrToken: i.qrToken, bookingRef: i.bookingRef, facility,
    // First name and initial only: labels are seen by everyone in the store (no phone numbers, no student IDs).
    line1: i.customerName.split(" ").map((p, k) => (k === 0 ? p : `${p[0]}.`)).join(" "), line2: i.description.slice(0, 40),
    count: of ? `Item ${Number(i.ref.slice(-2))} of ${of}` : undefined,
});
type LabelSize = "62x40" | "A4";
const LABEL_CSS: Record<LabelSize, string> = {
    "62x40": "@page{size:62mm 40mm;margin:0}.lbl{width:62mm;height:40mm;page-break-after:always;break-after:page}",
    A4: "@page{size:A4;margin:10mm}.sheet{display:grid;grid-template-columns:repeat(2,1fr);gap:4mm}.lbl{height:44mm;border:1px dashed #bbb;break-inside:avoid}",
};
export const LabelPrint = ({ labels, onClose, onPrinted }: { labels: LabelData[]; onClose: () => void; onPrinted?: () => void }) => {
    const [size, setSize] = useState<LabelSize>("62x40");
    const ref = useRef<HTMLDivElement>(null);
    const print = () => {
        const html = ref.current?.innerHTML;
        if (!html) return;
        const iframe = document.createElement("iframe");
        iframe.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;border:none;visibility:hidden;";
        document.body.appendChild(iframe);
        const doc = iframe.contentDocument!;
        doc.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"/><title>Labels</title><style>*{margin:0;padding:0;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:Arial,sans-serif;color:#000}.lbl{display:flex;gap:2.5mm;padding:2.5mm;overflow:hidden}.lbl svg{width:30mm;height:30mm;flex:none}.t{display:flex;flex-direction:column;min-width:0;font-size:8pt;line-height:1.25}.ref{font-weight:700;font-size:9pt;word-break:break-all}.big{font-weight:700;font-size:11pt}.muted{color:#444}${LABEL_CSS[size]}</style></head><body>${html}</body></html>`);
        doc.close();
        setTimeout(() => {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
            onPrinted?.();
            setTimeout(() => iframe.remove(), 1000);
        }, 300);
    };
    return (
        <Modal title={`Print ${labels.length} label${labels.length === 1 ? "" : "s"}`} subtitle="The QR holds only a random code: no name, phone or student ID" onClose={onClose} wide
            footer={<><Btn kind="outline" onClick={onClose}>Close</Btn><Btn onClick={print}><Printer className="h-4 w-4" />Print</Btn></>}>
            <div className="mb-3 flex gap-2" role="radiogroup" aria-label="Label size">
                {([["62x40", "Label printer (62 × 40 mm)"], ["A4", "A4 sheet"]] as const).map(([k, l]) => (
                    <button key={k} type="button" role="radio" aria-checked={size === k} onClick={() => setSize(k)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${size === k ? "border-[#ea690c] bg-orange-50 text-[#ea690c]" : "border-[#d1d1d1]"}`}>{l}</button>
                ))}
            </div>
            <div ref={ref}>
                <div className="sheet grid gap-3 sm:grid-cols-2">
                    {labels.map((l) => (
                        <div key={l.ref} className="lbl flex gap-3 rounded-lg border p-3">
                            <QRCodeSVG value={qrLink(l.qrToken)} size={104} level="M" />
                            <div className="t flex min-w-0 flex-col text-xs">
                                <span className="ref font-mono font-bold">{l.ref}</span>
                                <span className="big text-sm font-bold">{l.line1}</span>
                                {l.line2 && <span className="muted text-gray-600">{l.line2}</span>}
                                <span className="muted text-gray-600">{l.bookingRef}{l.count ? ` · ${l.count}` : ""}</span>
                                <span className="muted mt-auto text-gray-600">{l.facility}</span>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </Modal>
    );
};

/** Downloads rows as CSV (Excel opens it). */
export const csvDownload = (name: string, columns: string[], rows: (string | number | null | undefined)[][]) => {
    const esc = (v: unknown) => {
        const s = v == null ? "" : String(v);
        // Stop spreadsheet formula injection from user-typed text.
        const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
        return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const csv = [columns, ...rows].map((r) => r.map(esc).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

export const Kv = ({ k, children }: { k: string; children: ReactNode }) => (
    <div className="flex justify-between gap-3 py-1 text-sm"><span className="text-[#6b7280]">{k}</span><span className="text-right font-medium text-neutral-900">{children}</span></div>
);
