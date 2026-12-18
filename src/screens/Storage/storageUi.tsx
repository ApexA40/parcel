/**
 * Building blocks shared by the Storage Hub screens: status pills, private photos, the camera scanner and QR labels.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { QRCodeSVG } from "qrcode.react";
import { Camera, ChevronLeft, ChevronRight, Flashlight, ImageOff, Keyboard, Loader2, Printer, ScanLine, X } from "lucide-react";
import storageService, { STORAGE_BASE, type Item } from "../../services/storageService";
import {
    BOOKING_STATUS_LABEL, DUE_LABEL, INCIDENT_LABEL, INCIDENT_STATUS_LABEL, ITEM_STATUS_LABEL, dueStateOf, qrLink,
    type BookingStatus, type DueState, type IncidentCategory, type IncidentStatus, type ItemStatus, type PhotoKind, type PhotoRef, type StoragePolicy,
} from "../../utils/storageRules";
import { Btn, Modal, Pill, type Tone } from "../Fleet/fleetUi";
import { hasTorch, openBackCamera, openPlainBackCamera, setTorch, waitForPicture } from "../../utils/camera";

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
/** Photos taken on this device: shown from the phone's own copy, so the preview is instant and sharp. */
const local = new Map<string, string>();
export const rememberPhoto = (photoId: string, url: string) => links.set(photoId, { url, expiresAt: Date.now() + 4 * 60e3 });
/** A server link like "/files/…" is on the API host, not this site. */
const fullUrl = (u: string) => {
    if (/^(https?:|blob:|data:)/i.test(u)) return u;
    try { return new URL(u, new URL(STORAGE_BASE, window.location.href)).href; } catch { return u; }
};
const cachedUrl = (photoId: string) => {
    const mine = local.get(photoId);
    if (mine) return mine;
    const l = links.get(photoId);
    return l && l.expiresAt > Date.now() ? l.url : null;
};

/** Loads a photo's link and retries once with a fresh link if the image won't load (an expired link, say). */
const usePhotoUrl = (photoId: string) => {
    const [url, setUrl] = useState<string | null>(() => cachedUrl(photoId));
    const [failed, setFailed] = useState(false);
    const [tries, setTries] = useState(0);
    useEffect(() => {
        setFailed(false);
        const c = cachedUrl(photoId);
        if (c) { setUrl(c); return; }
        setUrl(null);
        let live = true;
        storageService.photoLink(photoId).then((r) => {
            if (!live) return;
            if (r.success && r.data?.url) {
                const u = fullUrl(r.data.url);
                links.set(photoId, { url: u, expiresAt: (r.data.expiresAt || Date.now() + 4 * 60e3) - 30e3 });
                setUrl(u);
            } else setFailed(true);
        });
        return () => { live = false; };
    }, [photoId, tries]);
    const broken = () => {
        if (local.has(photoId) && url === local.get(photoId)) { local.delete(photoId); setTries((t) => t + 1); return; }
        links.delete(photoId);
        if (tries < 1) setTries((t) => t + 1); else setFailed(true);
    };
    return { url, failed, broken };
};

const PhotoPic = ({ photoId, className, alt }: { photoId: string; className: string; alt: string }) => {
    const { url, failed, broken } = usePhotoUrl(photoId);
    if (failed) return <div className={`flex items-center justify-center rounded-lg border bg-gray-50 text-gray-400 ${className}`} title="Photo unavailable"><ImageOff className="h-4 w-4" /></div>;
    if (!url) return <div className={`animate-pulse rounded-lg bg-gray-100 ${className}`} />;
    return <img src={url} alt={alt} onError={broken} className={`rounded-lg border bg-gray-50 object-cover ${className}`} />;
};

/** Full-screen photo viewer: tap a thumbnail to see it properly. Arrows or swipe for the next photo. */
export const PhotoViewer = ({ photos, start = 0, onClose }: { photos: PhotoRef[]; start?: number; onClose: () => void }) => {
    const [i, setI] = useState(Math.min(start, photos.length - 1));
    const touch = useRef<number | null>(null);
    const p = photos[i];
    const { url, failed, broken } = usePhotoUrl(p.photoId);
    const step = (d: number) => setI((x) => (x + d + photos.length) % photos.length);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); };
        window.addEventListener("keydown", onKey);
        const prev = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [onClose, photos.length]);
    return createPortal(
        <div role="dialog" aria-modal="true" aria-label="Photo" className="fixed inset-0 z-[100] flex flex-col bg-black text-white" onClick={onClose}
            onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
            onTouchEnd={(e) => { const s = touch.current; touch.current = null; if (s != null && photos.length > 1 && Math.abs(e.changedTouches[0].clientX - s) > 50) step(e.changedTouches[0].clientX < s ? 1 : -1); }}>
            <div className="flex items-center gap-3 px-4 py-3 text-sm" onClick={(e) => e.stopPropagation()}>
                <span className="font-medium">{KIND_LABEL[p.kind] ?? "Photo"}</span>
                {photos.length > 1 && <span className="text-white/60">{i + 1} of {photos.length}</span>}
                {p.takenByName && <span className="hidden truncate text-white/60 sm:inline">by {p.takenByName}</span>}
                <button type="button" aria-label="Close photo" onClick={onClose} className="ml-auto rounded-full bg-white/10 p-2 hover:bg-white/20"><X className="h-5 w-5" /></button>
            </div>
            <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-4">
                {failed ? <p className="flex items-center gap-2 text-white/70"><ImageOff className="h-5 w-5" /> This photo couldn't be loaded.</p>
                    : !url ? <Loader2 className="h-8 w-8 animate-spin text-white/70" />
                    : <img src={url} alt={KIND_LABEL[p.kind] ?? "Photo"} onError={broken} onClick={(e) => e.stopPropagation()} className="max-h-full max-w-full rounded object-contain" />}
                {photos.length > 1 && <>
                    <button type="button" aria-label="Previous photo" onClick={(e) => { e.stopPropagation(); step(-1); }} className="absolute left-2 rounded-full bg-white/10 p-2 hover:bg-white/20"><ChevronLeft className="h-6 w-6" /></button>
                    <button type="button" aria-label="Next photo" onClick={(e) => { e.stopPropagation(); step(1); }} className="absolute right-2 rounded-full bg-white/10 p-2 hover:bg-white/20"><ChevronRight className="h-6 w-6" /></button>
                </>}
            </div>
        </div>,
        document.body,
    );
};

export const PhotoImg = ({ photoId, className = "h-16 w-16", alt = "", onOpen }: { photoId: string; className?: string; alt?: string; onOpen?: () => void }) => {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button type="button" aria-label={`View ${alt || "photo"}`} onClick={() => (onOpen ? onOpen() : setOpen(true))} className="block shrink-0 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ea690c]">
                <PhotoPic photoId={photoId} className={className} alt={alt} />
            </button>
            {open && !onOpen && <PhotoViewer photos={[{ photoId, kind: "OTHER", takenAt: 0 } as PhotoRef]} onClose={() => setOpen(false)} />}
        </>
    );
};
export const PhotoStrip = ({ photos, size = "h-16 w-16" }: { photos: PhotoRef[]; size?: string }) => {
    const [open, setOpen] = useState<number | null>(null);
    if (!photos.length) return <span className="text-xs text-[#6b7280]">No photos</span>;
    return (
        <div className="flex flex-wrap gap-2">
            {photos.map((p, n) => <PhotoImg key={p.photoId} photoId={p.photoId} className={size} alt={KIND_LABEL[p.kind]?.toLowerCase() ?? "photo"} onOpen={() => setOpen(n)} />)}
            {open != null && <PhotoViewer photos={photos} start={open} onClose={() => setOpen(null)} />}
        </div>
    );
};

/** Target for uploads: many servers turn away files over 1 MB, and a smaller file also uploads faster on mobile data. */
export const PHOTO_MAX_PX = 1600;
export const PHOTO_TARGET_BYTES = 900 * 1024;

/** Decodes a photo: createImageBitmap where it works, else an <img> (older iPhones, HEIC on Safari). */
const decode = async (f: File): Promise<{ src: CanvasImageSource; w: number; h: number; done: () => void }> => {
    try {
        const bmp = await createImageBitmap(f, { imageOrientation: "from-image" } as ImageBitmapOptions);
        return { src: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close?.() };
    } catch {
        const url = URL.createObjectURL(f);
        const img = new Image();
        img.src = url;
        await img.decode();
        return { src: img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
    }
};
const withTimeout = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);

/**
 * Phone photos are 3–6 MB: re-encode every photo as a JPEG of at most 1600 px, lowering the quality until it's
 * under 900 KB. Falls back to the original file if the phone can't decode it.
 */
export const shrink = async (f: File): Promise<File> => {
    try {
        if (/^image\/(jpeg|png|webp)/.test(f.type) && f.size <= 300 * 1024) return f;
        const img = await withTimeout(decode(f), 10000);
        try {
            let scale = Math.min(1, PHOTO_MAX_PX / Math.max(img.w, img.h));
            let best: Blob | null = null;
            for (let attempt = 0; attempt < 6; attempt++) {
                const c = document.createElement("canvas");
                c.width = Math.max(1, Math.round(img.w * scale));
                c.height = Math.max(1, Math.round(img.h * scale));
                c.getContext("2d")!.drawImage(img.src, 0, 0, c.width, c.height);
                const quality = [0.82, 0.72, 0.62][Math.min(attempt, 2)];
                const blob: Blob | null = await new Promise((res) => c.toBlob(res, "image/jpeg", quality));
                c.width = c.height = 0; // free the memory at once (iPhone Safari is tight on canvas memory)
                if (!blob) break;
                best = blob;
                if (blob.size <= PHOTO_TARGET_BYTES) break;
                if (attempt >= 2) scale *= 0.8;
            }
            return best ? new File([best], (f.name || "photo").replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : f;
        } finally {
            img.done();
        }
    } catch {
        return f;
    }
};

const KIND_LABEL: Record<PhotoKind, string> = { OVERALL: "Whole item", DETAIL: "Close-up", SEAL: "Seal / tag", DAMAGE: "Damage", LABEL: "Label", EVIDENCE: "Evidence", OTHER: "Other" };
/** Photos still uploading anywhere on the page, so a form can wait for them before it saves. */
const pendingUploads = new Set<string>();
const pendingListeners = new Set<(n: number) => void>();
const setPending = (id: string, on: boolean) => {
    if (on) pendingUploads.add(id); else pendingUploads.delete(id);
    pendingListeners.forEach((l) => l(pendingUploads.size));
};
/** How many photos are still uploading (0 when the form can be saved). */
export const usePhotoUploadsPending = () => {
    const [n, setN] = useState(pendingUploads.size);
    useEffect(() => { pendingListeners.add(setN); return () => { pendingListeners.delete(setN); }; }, []);
    return n;
};
export const photoUploadsPending = () => pendingUploads.size;

type Upload = { key: string; url: string; file: File; kind: PhotoKind; progress: number | null; error: string | null };

/**
 * Takes photos with the phone camera. The phone's own camera already asks "Retake / Use photo", so the photo
 * is added straight away and uploads in the background while staff carry on with the form. A photo that
 * didn't upload stays on screen with "Tap to retry"; tap any photo to see it full size.
 */
export const StoragePhotoInput = ({ photos, onChange, kinds = ["OVERALL", "DETAIL", "SEAL", "DAMAGE"], max = 6, error }: {
    photos: PhotoRef[]; onChange: (p: PhotoRef[]) => void; kinds?: PhotoKind[]; max?: number; error?: string;
}) => {
    const [kind, setKind] = useState<PhotoKind>(photos.some((p) => p.kind === "OVERALL") ? kinds.find((k) => k !== "OVERALL") ?? kinds[0] : kinds[0]);
    const [err, setErr] = useState<string | null>(null);
    const [uploads, setUploads] = useState<Upload[]>([]);
    const [open, setOpen] = useState<number | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const camera = useRef<HTMLInputElement>(null);
    const gallery = useRef<HTMLInputElement>(null);
    // The latest photos, so an upload that finishes later adds to the current list rather than an old one.
    const latest = useRef(photos);
    latest.current = photos;
    const alive = useRef(true);
    useEffect(() => () => { alive.current = false; }, []);

    const patch = (key: string, p: Partial<Upload>) => { if (alive.current) setUploads((u) => u.map((x) => (x.key === key ? { ...x, ...p } : x))); };
    const send = async (up: Upload) => {
        setPending(up.key, true);
        patch(up.key, { progress: 0, error: null });
        try {
            const f = await shrink(up.file);
            if (f.size > 8 * 1024 * 1024) { patch(up.key, { progress: null, error: "Too large. Retake it." }); return; }
            const onProgress = (n: number) => patch(up.key, { progress: n });
            let r = await storageService.uploadPhoto(f, up.kind, onProgress);
            if (!r.success && !r.status) r = await storageService.uploadPhoto(f, up.kind, onProgress); // a dropped connection: try once more
            if (!r.success || !r.data?.photoId) {
                const why = !r.success
                    ? (r.status ? `${r.message} (error ${r.status})` : "No connection to the server")
                    : "The server didn't confirm the photo";
                patch(up.key, { progress: null, error: why });
                return;
            }
            local.set(r.data.photoId, up.url);
            if (r.data.url) rememberPhoto(r.data.photoId, fullUrl(r.data.url));
            if (alive.current) setUploads((u) => u.filter((x) => x.key !== up.key));
            const kindDone = (r.data.kind as PhotoKind) ?? up.kind;
            onChange([...latest.current, { photoId: r.data.photoId, kind: kindDone, takenAt: r.data.takenAt, takenByName: r.data.takenByName }]);
        } finally {
            setPending(up.key, false);
        }
    };

    const pick = (files: FileList | null) => {
        const f = files?.[0];
        if (!f) return;
        if (!f.type.startsWith("image/") && !/\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)) { setErr("That isn't a photo. Take or choose a picture."); return; }
        setErr(null);
        const up: Upload = { key: `${Date.now()}-${Math.random().toString(36).slice(2)}`, url: URL.createObjectURL(f), file: f, kind, progress: 0, error: null };
        setUploads((u) => [...u, up]);
        if (kind === "OVERALL") setKind(kinds.find((k) => k !== "OVERALL") ?? kind);
        void send(up);
    };
    const drop = (key: string) => setUploads((u) => {
        const x = u.find((y) => y.key === key);
        if (x) URL.revokeObjectURL(x.url);
        return u.filter((y) => y.key !== key);
    });
    const count = photos.length + uploads.length;
    const failed = uploads.some((u) => u.error);

    return (
        <div className="mt-1 space-y-2">
            <div className="flex flex-wrap gap-2">
                {photos.map((p, n) => (
                    <div key={p.photoId} className="relative">
                        <PhotoImg photoId={p.photoId} className="h-24 w-24" alt={KIND_LABEL[p.kind].toLowerCase()} onOpen={() => setOpen(n)} />
                        <span className="pointer-events-none absolute bottom-0.5 left-0.5 rounded bg-black/60 px-1 text-[10px] text-white">{KIND_LABEL[p.kind]}</span>
                        <button type="button" aria-label="Remove photo" onClick={() => onChange(photos.filter((x) => x.photoId !== p.photoId))} className="absolute right-0.5 top-0.5 rounded-full bg-black/60 p-1 text-white"><X className="h-3.5 w-3.5" /></button>
                    </div>
                ))}
                {uploads.map((u) => (
                    <div key={u.key} className="relative h-24 w-24 overflow-hidden rounded-lg bg-gray-100">
                        <button type="button" aria-label={u.error ? "Retry uploading photo" : `View ${KIND_LABEL[u.kind].toLowerCase()} photo`}
                            onClick={() => (u.error ? void send(u) : setPreview(u.url))} className="block h-full w-full">
                            <img src={u.url} alt="" className="h-full w-full object-cover" />
                        </button>
                        <div className={`pointer-events-none absolute inset-x-0 bottom-0 px-1 py-0.5 text-center text-[10px] font-medium text-white ${u.error ? "bg-red-600/90" : "bg-black/60"}`}>
                            {u.error ? "Not saved · tap to retry" : u.progress && u.progress < 100 ? `Uploading ${u.progress}%` : u.progress === 100 ? "Saving…" : "Uploading…"}
                        </div>
                        {!u.error && <Loader2 className="pointer-events-none absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 animate-spin text-white drop-shadow" />}
                        {u.error && <button type="button" aria-label="Remove photo" onClick={() => drop(u.key)} className="absolute right-0.5 top-0.5 rounded-full bg-black/60 p-1 text-white"><X className="h-3.5 w-3.5" /></button>}
                    </div>
                ))}
                {count < max && (
                    <div className="flex flex-col gap-1">
                        <label className={`flex h-24 w-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-2 text-center text-[11px] hover:bg-gray-50 ${error ? "border-red-400 text-red-600" : "border-[#d1d1d1] text-[#6b7280]"}`}>
                            <Camera className="h-5 w-5" />
                            {`Take ${KIND_LABEL[kind].toLowerCase()} photo`}
                            <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" aria-label={`Take ${KIND_LABEL[kind].toLowerCase()} photo`} onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
                        </label>
                        <button type="button" onClick={() => gallery.current?.click()} className="text-[11px] text-[#ea690c] underline-offset-2 hover:underline">Choose from gallery</button>
                        <input ref={gallery} type="file" accept="image/*" className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
                    </div>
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
            {failed && <p className="text-xs text-red-600">A photo didn't save: {uploads.find((u) => u.error)?.error}. Tap it to try again, or remove it.</p>}
            {(err || error) && <p className="text-xs text-red-600">{err || error}</p>}
            {open != null && <PhotoViewer photos={photos} start={open} onClose={() => setOpen(null)} />}
            {preview && createPortal(
                <div role="dialog" aria-modal="true" aria-label="Photo" className="fixed inset-0 z-[100] flex flex-col bg-black text-white" onClick={() => setPreview(null)}>
                    <div className="flex items-center px-4 py-3 text-sm"><span>Uploading…</span>
                        <button type="button" aria-label="Close photo" className="ml-auto rounded-full bg-white/10 p-2"><X className="h-5 w-5" /></button></div>
                    <div className="flex min-h-0 flex-1 items-center justify-center px-2 pb-4"><img src={preview} alt="Photo being uploaded" className="max-h-full max-w-full rounded object-contain" /></div>
                </div>,
                document.body,
            )}
        </div>
    );
};

// ── Scanner: camera (BarcodeDetector, or jsQR where the browser lacks it), a USB/Bluetooth scanner, or typing ──
type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type Frame = HTMLVideoElement | ImageBitmap;
const frameSize = (f: Frame) => (f instanceof HTMLVideoElement ? [f.videoWidth, f.videoHeight] : [f.width, f.height]);
/** Reads a QR (or Code 128) code from a video frame or a photo. */
const makeDetector = async (): Promise<(f: Frame, c: HTMLCanvasElement) => Promise<string | null>> => {
    const BD = (window as any).BarcodeDetector;
    if (BD) {
        try {
            const formats: string[] = await BD.getSupportedFormats?.() ?? ["qr_code"];
            if (formats.includes("qr_code")) {
                const d: Detector = new BD({ formats: ["qr_code", "code_128"].filter((f) => formats.includes(f)) });
                return async (f) => (await d.detect(f))[0]?.rawValue ?? null;
            }
        } catch { /* fall back */ }
    }
    const jsQR = (await import("jsqr")).default;
    return async (f, c) => {
        const [w, h] = frameSize(f);
        if (!w || !h) return null;
        // Big enough to keep a small label sharp, small enough to stay quick.
        const scale = Math.min(1, 1024 / Math.max(w, h));
        c.width = Math.round(w * scale);
        c.height = Math.round(h * scale);
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(f, 0, 0, c.width, c.height);
        const img = ctx.getImageData(0, 0, c.width, c.height);
        return jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
    };
};

const CameraScan = ({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) => {
    const video = useRef<HTMLVideoElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const photo = useRef<HTMLInputElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const [err, setErr] = useState<string | null>(null);
    const [photoErr, setPhotoErr] = useState<string | null>(null);
    const [reading, setReading] = useState(false);
    const [torch, setTorchOn] = useState<boolean | null>(null); // null = this camera has no light
    useEffect(() => {
        let stop = false;
        (async () => {
            try {
                const show = async (stream: MediaStream) => {
                    if (stop) { stream.getTracks().forEach((t) => t.stop()); return false; }
                    streamRef.current = stream;
                    const v = video.current!;
                    v.srcObject = stream;
                    await v.play().catch(() => { /* iOS may need the metadata first; retried below */ });
                    if (!v.videoWidth) await new Promise((r) => { v.onloadedmetadata = r; setTimeout(r, 1500); });
                    await v.play().catch(() => null);
                    return waitForPicture(v);
                };
                let ok = await show(await openBackCamera());
                if (stop) return;
                if (!ok) {
                    // Black picture (seen on some iPhones): start again with the plainest camera request.
                    streamRef.current?.getTracks().forEach((t) => t.stop());
                    ok = await show(await openPlainBackCamera());
                    if (stop) return;
                    if (!ok) throw new Error("no picture");
                }
                if (hasTorch(streamRef.current)) setTorchOn(false);
                const detect = await makeDetector();
                const loop = async () => {
                    if (stop) return;
                    const code = video.current && canvas.current ? await detect(video.current, canvas.current).catch(() => null) : null;
                    if (code && !stop) { stop = true; navigator.vibrate?.(60); onCode(code); return; }
                    setTimeout(loop, 150);
                };
                loop();
            } catch (e: any) {
                setErr(e?.name === "NotAllowedError"
                    ? "Camera permission was refused. Allow the camera for this site in the browser settings, or take a photo of the label instead."
                    : "The live camera didn't show a picture on this phone. Tap Take a photo instead (it uses the phone's camera and reads the code from the photo), or type the code.");
            }
        })();
        return () => { stop = true; streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; };
    }, [onCode]);

    /** Reads the code from a still photo taken with the phone's own camera app (which always focuses). */
    const fromPhoto = async (file?: File | null) => {
        if (!file) return;
        setReading(true);
        setPhotoErr(null);
        try {
            const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
            const code = await (await makeDetector())(bmp, canvas.current!);
            if (code) { navigator.vibrate?.(60); onCode(code); return; }
            setPhotoErr("Couldn't read a code in that photo. Hold the phone closer, keep the label flat and in good light, and try again.");
        } catch {
            setPhotoErr("Couldn't open that photo. Try again.");
        } finally {
            setReading(false);
        }
    };

    return (
        <Modal title="Scan a label" subtitle="Hold the QR code inside the frame, about a hand's length away" onClose={onClose}
            footer={<div className="flex w-full flex-wrap items-center gap-2">
                <Btn kind="outline" onClick={() => photo.current?.click()} disabled={reading}>
                    {reading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}{reading ? "Reading the photo" : "Take a photo instead"}
                </Btn>
                {torch !== null && (
                    <Btn kind="outline" onClick={async () => { if (await setTorch(streamRef.current, !torch)) setTorchOn(!torch); }} aria-pressed={torch}>
                        <Flashlight className="h-4 w-4" />{torch ? "Light off" : "Light on"}
                    </Btn>
                )}
                <Btn kind="outline" onClick={onClose} className="ml-auto">Close</Btn>
            </div>}>
            {err ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{err}</p> : (
                <div className="relative overflow-hidden rounded-xl bg-black">
                    <video ref={video} playsInline muted autoPlay className="aspect-square w-full object-cover" />
                    <div className="pointer-events-none absolute inset-10 rounded-2xl border-4 border-white/80" />
                </div>
            )}
            {photoErr && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{photoErr}</p>}
            <p className="mt-2 text-xs text-[#6b7280]">Blurry or not reading? Tap <b>Take a photo instead</b>: the phone's camera focuses on the label and the code is read from the photo.</p>
            <input ref={photo} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Take a photo of the label"
                onChange={(e) => { void fromPhoto(e.target.files?.[0]); e.target.value = ""; }} />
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
