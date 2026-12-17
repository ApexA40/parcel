/**
 * Put away and move (SRS 4.2, BR-03, BR-04): scan the item, then scan the shelf it goes on. The server records a
 * from/to custody event. An item that isn't where it should be is reported as an exception, never quietly moved.
 */
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowRight, CheckCircle2, MapPin, ShieldAlert } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import storageService, { type Item } from "../../services/storageService";
import { isStorable, locationPath, moveProblems, parseScan } from "../../utils/storageRules";
import { Btn, Card, Empty, ErrorNote, Select, useLoad } from "../Fleet/fleetUi";
import { useStorage } from "./StorageHub";
import { OpenException } from "./StorageItemPanel";
import { ItemStatusPill, PhotoStrip, ScanBox } from "./storageUi";

export const StorageMove = () => {
    const { facilityId, locations, reloadLocations } = useStorage();
    const [params] = useSearchParams();
    const { showToast } = useToast();
    const [item, setItem] = useState<Item | null>(null);
    const [err, setErr] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [destId, setDestId] = useState("");
    const [log, setLog] = useState<{ ref: string; to: string }[]>([]);
    const [report, setReport] = useState(false);
    const shelves = locations.filter(isStorable);
    const bookingId = params.get("booking");
    const todo = useLoad(() => (bookingId ? storageService.getBooking(bookingId) : Promise.resolve({ success: true as const, data: null })), [bookingId]);
    const unplaced = (todo.data?.items ?? []).filter((i) => !i.locationId && ["RECEIVED", "IN_STORAGE"].includes(i.status) && !log.some((l) => l.ref === i.ref));

    const findItem = async (code: string) => {
        setErr(null);
        setBusy(true);
        const r = await storageService.lookup(code, facilityId);
        setBusy(false);
        if (!r.success) { setErr(r.message); return; }
        if (r.data.match !== "ITEM" || !r.data.item) { setErr(r.data.match === "LOCATION" ? "That's a shelf label. Scan the item first." : "That isn't an item label."); return; }
        setItem(r.data.item);
        setDestId("");
    };
    useEffect(() => { const ref = params.get("item"); if (ref) findItem(ref); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

    const scanDest = (code: string) => {
        const s = parseScan(code);
        const l = locations.find((x) => x.qrToken === s.value || x.code.toUpperCase() === code.trim().toUpperCase());
        if (!l) { showToast("That location isn't in this facility.", "error"); return; }
        setDestId(l.id);
        move(l.id, code);
    };
    const move = async (toId: string, scannedCode?: string) => {
        if (!item) return;
        const dest = locations.find((l) => l.id === toId);
        const p = moveProblems(item, dest, dest?.itemCount ?? 0);
        if (p) { showToast(p, "error"); return; }
        setBusy(true);
        const r = await storageService.move(item.id, { toLocationId: toId, scannedCode });
        setBusy(false);
        if (!r.success) { showToast(r.fieldErrors?.toLocationId ?? r.message, "error"); return; }
        showToast(`${item.ref} → ${dest!.name}`, "success");
        setLog((x) => [{ ref: item.ref, to: locationPath(toId, locations) }, ...x].slice(0, 20));
        setItem(null);
        setDestId("");
        reloadLocations();
    };

    return (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
            <div className="space-y-4">
                <Card title={<span className="flex items-center gap-2"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#ea690c] text-xs text-white">1</span>Scan the item</span>}>
                    <div className="space-y-3 p-4">
                        {!item ? <ScanBox onCode={findItem} busy={busy} autoFocus placeholder="Scan the item's label or type its ref" /> : (
                            <div className="flex flex-wrap items-start gap-3">
                                <PhotoStrip photos={item.photos.slice(0, 1)} size="h-20 w-20" />
                                <div className="min-w-0 flex-1 text-sm">
                                    <div className="font-mono font-semibold">{item.ref}</div>
                                    <div>{item.description}</div>
                                    <div className="mt-1 flex flex-wrap items-center gap-2"><ItemStatusPill s={item.status} /><span className="flex items-center gap-1 text-xs text-[#6b7280]"><MapPin className="h-3 w-3" />{item.locationPath ?? "Not put away yet"}</span></div>
                                </div>
                                <Btn kind="ghost" small onClick={() => setItem(null)}>Change</Btn>
                            </div>
                        )}
                        {err && <ErrorNote message={err} />}
                    </div>
                </Card>
                {item && (
                    <Card title={<span className="flex items-center gap-2"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#ea690c] text-xs text-white">2</span>Scan where it goes</span>}>
                        <div className="space-y-3 p-4">
                            <ScanBox onCode={scanDest} busy={busy} autoFocus placeholder="Scan the shelf label or type its code (e.g. LA1-R1-S2)" label="Move" />
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                                <span className="text-[#6b7280]">or choose:</span>
                                <Select aria-label="Destination" value={destId} onChange={(e) => setDestId(e.target.value)} className="!mt-0 max-w-sm flex-1">
                                    <option value="">Choose a shelf…</option>
                                    {shelves.map((l) => <option key={l.id} value={l.id} disabled={l.id === item.locationId}>{locationPath(l.id, locations)}{l.capacity != null ? ` (${l.itemCount ?? 0}/${l.capacity})` : ""}</option>)}
                                </Select>
                                <Btn onClick={() => move(destId)} disabled={!destId || busy}><ArrowRight className="h-4 w-4" />Move</Btn>
                            </div>
                            <button onClick={() => setReport(true)} className="flex items-center gap-1.5 text-xs text-red-600 hover:underline"><ShieldAlert className="h-3.5 w-3.5" />It wasn't where the system says, or something's wrong with it</button>
                        </div>
                    </Card>
                )}
            </div>
            <div className="space-y-4">
                {bookingId && (
                    <Card title="Still to put away">
                        {!unplaced.length ? <Empty>All items from this booking are on a shelf.</Empty> : (
                            <ul className="divide-y text-sm">{unplaced.map((i) => <li key={i.id}><button onClick={() => { setItem(i); setDestId(""); }} className="w-full px-4 py-2 text-left font-mono text-xs hover:bg-gray-50">{i.ref} <span className="font-sans text-[#6b7280]">{i.description}</span></button></li>)}</ul>
                        )}
                    </Card>
                )}
                <Card title="Moved this session">
                    {!log.length ? <Empty>Nothing yet.</Empty> : (
                        <ul className="divide-y text-sm">{log.map((l, k) => <li key={k} className="flex items-start gap-2 px-4 py-2"><CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-emerald-600" /><span><span className="font-mono text-xs">{l.ref}</span><span className="block text-xs text-[#6b7280]">{l.to}</span></span></li>)}</ul>
                    )}
                </Card>
            </div>
            {report && item && <OpenException items={[item]} initial="LOCATION_MISMATCH" onClose={() => setReport(false)} onDone={() => { setReport(false); setItem(null); }} />}
        </div>
    );
};
