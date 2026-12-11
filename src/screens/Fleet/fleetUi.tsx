/**
 * Small building blocks shared by the fleet screens.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Camera, Loader2, X } from "lucide-react";
import fleetService, { type Result } from "../../services/fleetService";
import type { DocState, FuelLevel } from "../../utils/fleetRules";

export const money = (n?: number | null) => (n == null ? "—" : `GHS ${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export const km = (n?: number | null) => (n == null ? "—" : `${Math.round(n).toLocaleString("en-GB")} km`);
export const day = (t?: number | null) => (t ? new Date(t).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—");
export const dayTime = (t?: number | null) => (t ? new Date(t).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
export const time = (t?: number | null) => (t ? new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "—");
export const label = (s?: string | null) => (s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ") : "—");
/** yyyy-mm-dd for <input type="date">, and back to a timestamp (local midnight). */
export const toDateInput = (t?: number | null) => {
    if (!t) return "";
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const fromDateInput = (s: string) => (s ? new Date(`${s}T00:00:00`).getTime() : null);
export const localDate = (t = Date.now()) => toDateInput(t);

export const FUEL_LEVELS: FuelLevel[] = ["EMPTY", "QUARTER", "HALF", "THREE_QUARTER", "FULL"];

const TONES: Record<string, string> = {
    green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    amber: "bg-amber-50 text-amber-800 ring-amber-200",
    red: "bg-red-50 text-red-700 ring-red-200",
    blue: "bg-sky-50 text-sky-700 ring-sky-200",
    gray: "bg-gray-100 text-gray-700 ring-gray-200",
    orange: "bg-orange-50 text-orange-700 ring-orange-200",
};
export type Tone = keyof typeof TONES;

export const Pill = ({ tone = "gray", children, title }: { tone?: Tone; children: ReactNode; title?: string }) => (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}>{children}</span>
);

export const statusTone = (s?: string | null): Tone => {
    switch (s) {
        case "ACTIVE": case "PASS": case "VERIFIED": case "VALID": case "CLOSED": case "RECEIVED": case "APPROVED": case "OK": return "green";
        case "RESTRICTED": case "PASS_WITH_MONITORING": case "EXPIRING": case "AWAITING_APPROVAL": case "SUBMITTED": case "DUE_SOON": case "DONE": case "HANDOVER_DONE": case "UNDER_REVIEW": case "PENDING_DISPOSAL": case "MEDIUM": return "amber";
        case "OUT_OF_SERVICE": case "DO_NOT_DISPATCH": case "EXPIRED": case "MISSING": case "REJECTED": case "OVERDUE": case "OPEN": case "CRITICAL": case "HIGH": return "red";
        case "IN_REPAIR": case "AT_WORKSHOP": case "IN_TRANSIT": case "OUT": case "REQUESTED": case "IN_REPAIR_DEFECT": return "blue";
        default: return "gray";
    }
};

export const docTone = (s: DocState): Tone => statusTone(s);

export const Card = ({ title, actions, children, className = "" }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) => (
    <section className={`rounded-xl border border-[#e5e7eb] bg-white ${className}`}>
        {(title || actions) && (
            <div className="flex flex-wrap items-center gap-2 border-b border-[#eef0f2] px-4 py-3">
                {title && <h2 className="text-sm font-semibold text-neutral-800">{title}</h2>}
                {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
            </div>
        )}
        {children}
    </section>
);

export const Stat = ({ label: l, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) => (
    <div className="rounded-xl border border-[#e5e7eb] bg-white p-3">
        <div className="text-xs text-[#6b7280]">{l}</div>
        <div className={`mt-1 text-xl font-semibold ${tone === "red" ? "text-red-600" : tone === "amber" ? "text-amber-700" : tone === "green" ? "text-emerald-700" : "text-neutral-900"}`}>{value}</div>
        {hint && <div className="mt-0.5 text-xs text-[#6b7280]">{hint}</div>}
    </div>
);

export const Btn = ({ children, onClick, kind = "primary", disabled, type = "button", small, className = "" }: {
    children: ReactNode; onClick?: () => void; kind?: "primary" | "outline" | "danger" | "ghost"; disabled?: boolean; type?: "button" | "submit"; small?: boolean; className?: string;
}) => {
    const k = {
        primary: "bg-[#ea690c] text-white hover:bg-[#d55f0b]",
        outline: "border border-[#d1d1d1] bg-white text-neutral-800 hover:bg-gray-50",
        danger: "bg-red-600 text-white hover:bg-red-700",
        ghost: "text-[#ea690c] hover:bg-orange-50",
    }[kind];
    return (
        <button type={type} onClick={onClick} disabled={disabled}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ea690c] disabled:cursor-not-allowed disabled:opacity-50 ${small ? "h-8 px-3 text-xs" : "h-10 px-4 text-sm"} ${k} ${className}`}>
            {children}
        </button>
    );
};

export const Modal = ({ title, subtitle, onClose, children, footer, wide }: { title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) => {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        const prev = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
    }, [onClose]);
    return (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={onClose}>
            <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}
                className={`flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}>
                <div className="flex items-start gap-3 border-b px-5 py-4">
                    <div className="min-w-0 flex-1">
                        <h3 className="text-base font-semibold text-neutral-900">{title}</h3>
                        {subtitle && <p className="mt-0.5 text-xs text-[#6b7280]">{subtitle}</p>}
                    </div>
                    <button onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-gray-500 hover:bg-gray-100"><X className="h-5 w-5" /></button>
                </div>
                <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
                {footer && <div className="flex flex-wrap justify-end gap-2 border-t px-5 py-3">{footer}</div>}
            </div>
        </div>
    );
};

const inputCls = "mt-1 block w-full rounded-lg border border-[#d1d1d1] bg-white px-3 py-2 text-sm focus:border-[#ea690c] focus:outline-none focus:ring-1 focus:ring-[#ea690c]";

export const Field = ({ label: l, error, hint, children, className = "" }: { label: ReactNode; error?: string; hint?: ReactNode; children: ReactNode; className?: string }) => (
    <label className={`block text-sm ${className}`}>
        <span className="font-medium text-neutral-800">{l}</span>
        {children}
        {hint && !error && <span className="mt-1 block text-xs text-[#6b7280]">{hint}</span>}
        {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
);

export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${inputCls} ${p.className ?? ""}`} />;
export const Select = (p: React.SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`${inputCls} ${p.className ?? ""}`} />;
export const TextArea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={`${inputCls} ${p.className ?? ""}`} />;

export const Check = ({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) => (
    <label className="flex cursor-pointer items-start gap-2 text-sm text-neutral-800">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#ea690c]" />
        <span>{children}</span>
    </label>
);

export const Empty = ({ children }: { children: ReactNode }) => <div className="px-4 py-10 text-center text-sm text-[#6b7280]">{children}</div>;
export const Loading = () => <div className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-[#6b7280]"><Loader2 className="h-4 w-4 animate-spin" />Loading…</div>;
export const ErrorNote = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
    <div className="m-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
        {message} {onRetry && <button onClick={onRetry} className="ml-2 font-medium underline">Try again</button>}
    </div>
);

/** Loads with a fleet service call and reloads on demand. */
export function useLoad<T>(fn: () => Promise<Result<T>>, deps: unknown[]) {
    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const seq = useRef(0);
    const reload = useCallback(async () => {
        const n = ++seq.current;
        setLoading(true);
        const r = await fn();
        if (n !== seq.current) return;
        setLoading(false);
        if (r.success) { setData(r.data); setError(null); } else setError(r.message);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, deps);
    useEffect(() => { reload(); }, [reload]);
    return { data, error, loading, reload, setData };
}

/**
 * Runs a save: blocks double clicks, keeps 400 field errors, shows a toast. Returns the data on success.
 */
export function useSubmit() {
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const busyRef = useRef(false);
    const run = useCallback(async <T,>(fn: () => Promise<Result<T>>, toast: (m: string, t?: "success" | "error" | "warning" | "info") => void, okMessage?: string): Promise<T | null> => {
        if (busyRef.current) return null;
        busyRef.current = true;
        setBusy(true);
        setErrors({});
        const r = await fn();
        busyRef.current = false;
        setBusy(false);
        if (r.success) {
            if (okMessage) toast(okMessage, "success");
            return r.data;
        }
        setErrors(r.fieldErrors ?? {});
        const firstField = r.fieldErrors ? Object.values(r.fieldErrors).find(Boolean) : undefined;
        toast(firstField && r.message === "Check the highlighted fields" ? firstField : r.message, "error");
        return null;
    }, []);
    return { busy, errors, setErrors, run };
}

/** Photo picker that uploads straight away and gives back URLs. */
export const PhotoInput = ({ urls, onChange, max = 4, label: l = "Add photo", capture = true }: { urls: string[]; onChange: (urls: string[]) => void; max?: number; label?: string; capture?: boolean }) => {
    const [uploading, setUploading] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const pick = async (files: FileList | null) => {
        if (!files?.length) return;
        setUploading(true);
        setErr(null);
        const added: string[] = [];
        for (const f of Array.from(files).slice(0, max - urls.length)) {
            if (f.size > 8 * 1024 * 1024) { setErr("Photos must be under 8 MB."); continue; }
            const r = await fleetService.upload(f);
            if (r.success) added.push(r.data.url);
            else setErr(r.message);
        }
        setUploading(false);
        onChange([...urls, ...added]);
    };
    return (
        <div className="mt-1">
            <div className="flex flex-wrap gap-2">
                {urls.map((u) => (
                    <div key={u} className="relative h-16 w-16 overflow-hidden rounded-lg border">
                        <img src={u} alt="" className="h-full w-full object-cover" />
                        <button type="button" aria-label="Remove photo" onClick={() => onChange(urls.filter((x) => x !== u))} className="absolute right-0.5 top-0.5 rounded-full bg-black/60 p-0.5 text-white"><X className="h-3 w-3" /></button>
                    </div>
                ))}
                {urls.length < max && (
                    <label className="flex h-16 min-w-16 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-[#d1d1d1] px-2 text-[11px] text-[#6b7280] hover:bg-gray-50">
                        {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                        {uploading ? "Uploading" : l}
                        <input type="file" accept="image/*,application/pdf" {...(capture ? { capture: "environment" as const } : {})} multiple={max > 1} className="hidden" disabled={uploading} onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
                    </label>
                )}
            </div>
            {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
        </div>
    );
};

/** Table that turns into stacked rows on phones. */
export const Table = ({ head, children }: { head: string[]; children: ReactNode }) => (
    <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b bg-gray-50 text-left text-xs uppercase text-[#6b7280]">{head.map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-[#eef0f2]">{children}</tbody>
        </table>
    </div>
);
