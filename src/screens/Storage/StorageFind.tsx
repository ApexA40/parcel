/** Find anything (FR-012): scan a label, or search by booking ref, item ref, phone, student ID or name. */
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MapPin } from "lucide-react";
import storageService, { type LookupResult } from "../../services/storageService";
import { Card, Empty, ErrorNote, dayTime } from "../Fleet/fleetUi";
import { useStorage } from "./StorageHub";
import { ItemPanel } from "./StorageItemPanel";
import { BookingStatusPill, DuePill, ScanBox } from "./storageUi";

export const StorageFind = () => {
    const { facilityId, go, policyOf, facilityName, facilities } = useStorage();
    const [params, setParams] = useSearchParams();
    const [busy, setBusy] = useState(false);
    const [res, setRes] = useState<LookupResult | null>(null);
    const [err, setErr] = useState<string | null>(null);
    const [itemId, setItemId] = useState<string | null>(null);

    const look = async (q: string) => {
        setBusy(true);
        setErr(null);
        const r = await storageService.lookup(q, facilityId || undefined);
        setBusy(false);
        if (!r.success) { setErr(r.message); setRes(null); return; }
        setRes(r.data);
        if (r.data.match === "ITEM" && r.data.item) setItemId(r.data.item.id);
        if (r.data.match === "BOOKING" && r.data.bookings.length === 1) go("bookings", { id: r.data.bookings[0].id });
    };

    // A label scanned with the phone's own camera opens /storage/scan?c=<token>, which lands here.
    useEffect(() => {
        const c = params.get("c");
        if (c) {
            look(c);
            const n = new URLSearchParams(params);
            n.delete("c");
            setParams(n, { replace: true });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <div className="space-y-4">
            <Card>
                <div className="space-y-2 p-4">
                    <ScanBox onCode={look} busy={busy} autoFocus placeholder="Scan a label, or type a booking ref, phone, student ID or name" />
                    <p className="text-xs text-[#6b7280]">Phone numbers search only full numbers. Every search is recorded in the audit log.</p>
                </div>
            </Card>
            {err && <ErrorNote message={err} />}
            {res && res.match === "LOCATION" && res.location && (
                <Card>
                    <button onClick={() => go("items", { location: res.location!.id, f: res.location!.facilityId })} className="flex w-full items-center gap-3 p-4 text-left hover:bg-gray-50">
                        <MapPin className="h-5 w-5 text-[#ea690c]" />
                        <span><span className="block font-medium">{res.location.name} <span className="font-mono text-xs text-gray-500">{res.location.code}</span></span><span className="text-sm text-[#6b7280]">{res.location.itemCount ?? 0} items here · tap to list them</span></span>
                    </button>
                </Card>
            )}
            {res && res.match !== "LOCATION" && (
                <Card title={res.match === "NONE" ? undefined : `${res.bookings.length} booking${res.bookings.length === 1 ? "" : "s"}`}>
                    {!res.bookings.length ? <Empty>Nothing matches. Check the code, or try the student's phone number or ID.</Empty> : (
                        <ul className="divide-y">
                            {res.bookings.map((b) => (
                                <li key={b.id}>
                                    <button onClick={() => go("bookings", { id: b.id })} className="flex w-full flex-wrap items-center gap-2 px-4 py-3 text-left hover:bg-gray-50">
                                        <span className="font-mono text-xs">{b.ref}</span>
                                        <span className="font-medium">{b.customer.fullName}</span>
                                        <span className="text-xs text-[#6b7280]">{b.customer.phone}{b.customer.studentId ? ` · ID ${b.customer.studentId}` : ""}</span>
                                        <span className="ml-auto flex items-center gap-1.5">
                                            <span className="text-xs text-[#6b7280]">{b.heldCount}/{b.itemCount} held · due {dayTime(b.dueAt)}{facilities.length > 1 ? ` · ${facilityName(b.facilityId)}` : ""}</span>
                                            <DuePill dueAt={b.dueAt} policy={policyOf(b.facilityId)} /><BookingStatusPill s={b.status} />
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
            )}
            {itemId && <ItemPanel itemId={itemId} onClose={() => setItemId(null)} />}
        </div>
    );
};
