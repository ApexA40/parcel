import { useMemo, useState } from "react";
import { Loader2, PackageSearch, Search, X } from "lucide-react";
import { Button } from "../../components/ui/button";
import { useStation } from "../../contexts/StationContext";
import { useLocation as useLocations } from "../../contexts/LocationContext";
import smsService from "../../services/smsService";
import { isReturnToSender, returnLabel } from "../../utils/returnRules";
import { SMS_MAX_NUMBERS } from "../../utils/smsMath";
import { categoriesFor, phonesFor, receiverPhone, registeredWithin, type SmsRole } from "../../utils/smsAudience";

const RANGES: [number, string][] = [[0, "Any time"], [7, "Last 7 days"], [30, "Last 30 days"], [90, "Last 90 days"]];
const statusOf = (p: any) =>
    isReturnToSender(p) ? returnLabel(p) : p.delivered ? "Delivered" : p.pickedUp ? "Collected" : p.parcelAssigned || p.riderInfo ? "With rider" : p.homeDelivery ? "Delivery booked" : p.shelfName || p.hasArrivedAtOffice ? "At station" : "On the way";

/** Pick a parcel category, review the parcels, and add their receivers' numbers to the SMS list. */
export const ImportFromParcels = ({ onAdd, onClose, alreadyCount }: { onAdd: (numbers: string[]) => void; onClose: () => void; alreadyCount: number }) => {
    const { userRole } = useStation();
    const { stations } = useLocations();
    const role: SmsRole = userRole === "ADMIN" || userRole === "SUPER_ADMIN" ? "ADMIN" : userRole === "CALLER" ? "CALLER" : "MANAGER";
    const categories = categoriesFor(role);
    const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
    const [officeId, setOfficeId] = useState("");
    const [registered, setRegistered] = useState(0);
    const [waitingDays, setWaitingDays] = useState(7);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [parcels, setParcels] = useState<any[] | null>(null);
    const [truncated, setTruncated] = useState(false);
    const [picked, setPicked] = useState<Set<string>>(new Set());
    const [q, setQ] = useState("");
    const [includeAlt, setIncludeAlt] = useState(false);
    const category = categories.find((c) => c.id === categoryId);

    const load = async () => {
        if (!category) return;
        const source = category.sources[role]!;
        setLoading(true);
        setError(null);
        setParcels(null);
        const r = await smsService.loadAudience(source, role === "ADMIN" ? officeId || undefined : undefined);
        setLoading(false);
        if (!r.success) { setError(r.message); return; }
        const list = r.parcels
            .filter((p) => !category.keep || category.keep(p, { waitingDays }))
            .filter((p) => registeredWithin(p, registered))
            .filter((p) => !!receiverPhone(p));
        // One row per parcel id (lists can repeat across pages).
        const unique = [...new Map(list.map((p) => [p.parcelId, p])).values()];
        setParcels(unique);
        setTruncated(r.truncated);
        setPicked(new Set(unique.map((p) => p.parcelId)));
    };

    const shown = useMemo(() => {
        const t = q.trim().toLowerCase();
        return (parcels ?? []).filter((p) => !t || [p.parcelId, p.receiverName, receiverPhone(p)].some((v) => String(v ?? "").toLowerCase().includes(t)));
    }, [parcels, q]);
    const chosen = (parcels ?? []).filter((p) => picked.has(p.parcelId));
    const numbers = phonesFor(chosen, includeAlt);
    const overLimit = alreadyCount + numbers.length > SMS_MAX_NUMBERS;
    const toggleAllShown = (on: boolean) => setPicked((s) => { const n = new Set(s); shown.forEach((p) => (on ? n.add(p.parcelId) : n.delete(p.parcelId))); return n; });

    return (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Import numbers from parcels">
            <div className="flex h-[100dvh] w-full flex-col bg-white sm:h-auto sm:max-h-[92vh] sm:max-w-2xl sm:rounded-2xl">
                <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#ececec] px-4 py-3 sm:px-5">
                    <div>
                        <h3 className="text-base font-bold text-neutral-900">Import numbers from parcels</h3>
                        <p className="text-xs text-[#6b7280]">Choose a group of parcels; their receivers' numbers are added to the list.</p>
                    </div>
                    <button onClick={onClose} aria-label="Close" className="-mr-2 flex h-10 w-10 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
                </div>

                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
                    <fieldset className="grid gap-2 sm:grid-cols-2">
                        <legend className="mb-1.5 text-xs font-semibold text-neutral-700">Parcels</legend>
                        {categories.map((c) => (
                            <label key={c.id} className={`flex cursor-pointer gap-2.5 rounded-xl border p-3 ${categoryId === c.id ? "border-[#ea690c] bg-orange-50/60" : "border-[#e5e7eb] hover:bg-gray-50"}`}>
                                <input type="radio" name="sms-category" className="mt-0.5 h-4 w-4 accent-[#ea690c]" checked={categoryId === c.id} onChange={() => { setCategoryId(c.id); setParcels(null); }} />
                                <span><span className="block text-sm font-medium text-neutral-900">{c.label}</span><span className="block text-xs text-[#6b7280]">{c.hint}</span></span>
                            </label>
                        ))}
                    </fieldset>

                    <div className="flex flex-wrap items-end gap-3">
                        {role === "ADMIN" && (
                            <label className="text-xs font-semibold text-neutral-700">Station
                                <select value={officeId} onChange={(e) => { setOfficeId(e.target.value); setParcels(null); }} className="mt-1 block h-9 min-w-[160px] rounded-lg border border-[#d1d1d1] px-2 text-sm font-normal">
                                    <option value="">All stations</option>
                                    {stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                                </select></label>
                        )}
                        <label className="text-xs font-semibold text-neutral-700">Registered
                            <select value={registered} onChange={(e) => { setRegistered(Number(e.target.value)); setParcels(null); }} className="mt-1 block h-9 rounded-lg border border-[#d1d1d1] px-2 text-sm font-normal">
                                {RANGES.map(([d, l]) => <option key={d} value={d}>{l}</option>)}
                            </select></label>
                        {category?.usesWaitingDays && (
                            <label className="text-xs font-semibold text-neutral-700">Waiting more than (days)
                                <input type="number" min={1} value={waitingDays} onChange={(e) => { setWaitingDays(Math.max(1, Number(e.target.value) || 1)); setParcels(null); }} className="mt-1 block h-9 w-24 rounded-lg border border-[#d1d1d1] px-2 text-sm font-normal" /></label>
                        )}
                        <Button onClick={load} disabled={loading || !category} className="h-9 bg-[#ea690c] text-white hover:bg-[#d45d0a]">
                            {loading ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <PackageSearch className="mr-1.5 h-4 w-4" />}Find parcels
                        </Button>
                    </div>

                    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

                    {parcels && (
                        <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                                <span className="font-semibold text-neutral-800">{parcels.length} parcel{parcels.length === 1 ? "" : "s"} with a phone number</span>
                                {truncated && <span className="text-xs text-amber-700">(first 3,000 parcels only; narrow the dates for the rest)</span>}
                                <div className="relative ml-auto">
                                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, ID or phone" aria-label="Search parcels" className="h-8 w-48 rounded-lg border border-[#d1d1d1] pl-8 pr-2 text-xs" />
                                </div>
                            </div>
                            {parcels.length === 0 ? (
                                <p className="rounded-lg border border-dashed border-[#d1d1d1] px-3 py-6 text-center text-sm text-[#6b7280]">No parcels in this group.</p>
                            ) : (
                                <div className="max-h-72 overflow-y-auto rounded-xl border border-[#e5e7eb]">
                                    <label className="sticky top-0 flex items-center gap-2 border-b border-[#ececec] bg-gray-50 px-3 py-2 text-xs font-semibold text-neutral-700">
                                        <input type="checkbox" className="h-4 w-4 accent-[#ea690c]" checked={shown.length > 0 && shown.every((p) => picked.has(p.parcelId))} onChange={(e) => toggleAllShown(e.target.checked)} />
                                        Select all {q ? "shown" : ""} ({shown.length})
                                    </label>
                                    {shown.map((p) => (
                                        <label key={p.parcelId} className="flex cursor-pointer items-center gap-2.5 border-b border-[#f3f4f6] px-3 py-2 text-sm last:border-0 hover:bg-gray-50">
                                            <input type="checkbox" className="h-4 w-4 shrink-0 accent-[#ea690c]" checked={picked.has(p.parcelId)} onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(p.parcelId); else n.delete(p.parcelId); return n; })} />
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate font-medium text-neutral-900">{p.receiverName || "Receiver"}</span>
                                                <span className="block truncate font-mono text-[11px] text-[#6b7280]">{p.parcelId} · {receiverPhone(p)}</span>
                                            </span>
                                            <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600">{statusOf(p)}</span>
                                        </label>
                                    ))}
                                </div>
                            )}
                            <label className="flex items-center gap-2 text-xs text-neutral-700">
                                <input type="checkbox" className="h-4 w-4 accent-[#ea690c]" checked={includeAlt} onChange={(e) => setIncludeAlt(e.target.checked)} />
                                Also include receivers' alternative numbers
                            </label>
                        </div>
                    )}
                </div>

                <div className="shrink-0 border-t border-[#ececec] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
                    {overLimit && <p className="mb-2 text-xs text-amber-700">That would make {alreadyCount + numbers.length} numbers; one SMS can go to at most {SMS_MAX_NUMBERS}. Untick some, or send in batches.</p>}
                    <div className="flex gap-2">
                        <Button variant="outline" className="flex-1 border-[#d1d1d1]" onClick={onClose}>Cancel</Button>
                        <Button className="flex-[2] bg-[#ea690c] text-white hover:bg-[#d45d0a] disabled:opacity-50" disabled={numbers.length === 0} onClick={() => onAdd(numbers)}>
                            Add {numbers.length} number{numbers.length === 1 ? "" : "s"}
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    );
};
