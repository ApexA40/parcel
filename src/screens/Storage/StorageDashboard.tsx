/** Storage dashboard (SRS 11.1): what's held, today's flow, what's due, what needs attention. */
import { AlertTriangle, ArchiveRestore, PackagePlus, ScanLine } from "lucide-react";
import storageService from "../../services/storageService";
import { EVENT_LABEL, ITEM_STATUS_LABEL } from "../../utils/storageRules";
import { Btn, Card, Empty, ErrorNote, Loading, Stat, dayTime, money, useLoad } from "../Fleet/fleetUi";
import { useStorage } from "./StorageHub";
import { BookingStatusPill, DuePill } from "./storageUi";

export const StorageDashboard = () => {
    const { facilityId, go, can, policyOf, facilityName, facilities } = useStorage();
    const d = useLoad(() => storageService.dashboard(facilityId || undefined), [facilityId]);
    if (d.loading && !d.data) return <Loading />;
    if (d.error || !d.data) return <ErrorNote message={d.error ?? "Couldn't load the dashboard."} onRetry={d.reload} />;
    const { kpis: k, byLocation, recentMovements, dueBookings, incomplete } = d.data;
    const full = byLocation.reduce((s, l) => s + l.items, 0);
    const attention = [
        k.openExceptions && { n: k.openExceptions, t: "open exceptions", to: () => go("exceptions") },
        k.pendingOverrides && can("approveOverride") && { n: k.pendingOverrides, t: "approvals waiting for you", to: () => go("approvals") },
        k.incompleteIntake && { n: k.incompleteIntake, t: "items with intake not finished", to: () => go("items", { incomplete: "1" }) },
        k.uncollected && { n: k.uncollected, t: "bookings uncollected past the deadline", to: () => go("bookings", { due: "abandoned" }) },
    ].filter(Boolean) as { n: number; t: string; to: () => void }[];

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
                {can("intake") && <Btn onClick={() => go("intake")}><PackagePlus className="h-4 w-4" />New intake</Btn>}
                {can("release") && <Btn kind="outline" onClick={() => go("release")}><ArchiveRestore className="h-4 w-4" />Collection</Btn>}
                <Btn kind="outline" onClick={() => go("find")}><ScanLine className="h-4 w-4" />Find / scan</Btn>
            </div>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
                <Stat label="Items in storage" value={k.held} hint={k.capacity ? `${Math.round((full / k.capacity) * 100)}% of ${k.capacity} spaces` : undefined} />
                <Stat label="Received today" value={k.receivedToday} />
                <Stat label="Released today" value={k.releasedToday} />
                <Stat label="Ready for collection" value={k.readyForCollection} />
                <Stat label="Due soon" hint="Due today or within the reminder window" value={k.dueSoon} tone={k.dueSoon ? "amber" : undefined} />
                <Stat label="Overdue" value={k.overdue} tone={k.overdue ? "red" : undefined} />
                <Stat label="On hold" value={k.onHold} tone={k.onHold ? "amber" : undefined} />
                <Stat label="Missing" value={k.missing} tone={k.missing ? "red" : undefined} />
                <Stat label="Damaged / under review" value={k.damaged} tone={k.damaged ? "red" : undefined} />
                <Stat label="Intake not finished" value={k.incompleteIntake} tone={k.incompleteIntake ? "amber" : undefined} hint="No location, photo, seal or label" />
                <Stat label="Open exceptions" value={k.openExceptions} tone={k.openExceptions ? "red" : undefined} />
                <Stat label="Uncollected" value={k.uncollected} tone={k.uncollected ? "red" : undefined} hint="Past the abandonment date" />
            </div>

            {!!attention.length && (
                <Card title={<span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" />Needs attention</span>}>
                    <ul className="divide-y">
                        {attention.map((a) => <li key={a.t}><button onClick={a.to} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-gray-50"><span className="w-8 text-right font-semibold">{a.n}</span>{a.t}</button></li>)}
                    </ul>
                </Card>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Due and overdue bookings" actions={<Btn kind="ghost" small onClick={() => go("bookings", { due: "overdue" })}>All overdue</Btn>}>
                    {!dueBookings.length ? <Empty>Nothing due in the next few days.</Empty> : (
                        <ul className="divide-y">
                            {dueBookings.map((b) => (
                                <li key={b.id}>
                                    <button onClick={() => go("bookings", { id: b.id })} className="flex w-full flex-wrap items-center gap-2 px-4 py-2.5 text-left text-sm hover:bg-gray-50">
                                        <span className="font-mono text-xs">{b.ref}</span>
                                        <span className="font-medium">{b.customer.fullName}</span>
                                        <span className="text-xs text-[#6b7280]">{b.heldCount} item{b.heldCount === 1 ? "" : "s"}{facilities.length > 1 ? ` · ${facilityName(b.facilityId)}` : ""}</span>
                                        <span className="ml-auto flex items-center gap-1.5"><DuePill dueAt={b.dueAt} policy={policyOf(b.facilityId)} /><BookingStatusPill s={b.status} />{b.feesDue > b.paid && <span className="text-xs text-red-600">{money(b.feesDue - b.paid)} owed</span>}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
                <Card title="Recent movements">
                    {!recentMovements.length ? <Empty>No movements yet.</Empty> : (
                        <ul className="divide-y text-sm">
                            {recentMovements.map((e) => (
                                <li key={e.id} className="flex flex-wrap items-center gap-2 px-4 py-2">
                                    <span className="w-24 text-xs text-[#6b7280]">{dayTime(e.at)}</span>
                                    <button className="font-mono text-xs text-[#ea690c] hover:underline" onClick={() => go("items", { id: e.itemId })}>{e.itemRef}</button>
                                    <span>{EVENT_LABEL[e.type]}{e.toStatus && !["RECEIVED", "PLACED", "MOVED"].includes(e.type) && ITEM_STATUS_LABEL[e.toStatus] !== EVENT_LABEL[e.type] ? ` · ${ITEM_STATUS_LABEL[e.toStatus]}` : ""}</span>
                                    <span className="ml-auto text-xs text-[#6b7280]">{e.byName}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Intake not finished">
                    {!incomplete.length ? <Empty>Every item has a photo, a location and a label.</Empty> : (
                        <ul className="divide-y text-sm">
                            {incomplete.slice(0, 10).map((x) => (
                                <li key={x.itemId}><button onClick={() => go("items", { id: x.itemId })} className="flex w-full items-center gap-2 px-4 py-2 text-left hover:bg-gray-50">
                                    <span className="font-mono text-xs">{x.ref}</span><span className="ml-auto text-xs text-amber-700">Missing {x.missing.join(", ")}</span>
                                </button></li>
                            ))}
                        </ul>
                    )}
                </Card>
                <Card title="Shelves">
                    {!byLocation.length ? <Empty>No shelves yet.</Empty> : (
                        <div className="max-h-80 space-y-1.5 overflow-y-auto p-4">
                            {byLocation.map((l) => {
                                const pct = l.capacity ? Math.min(100, Math.round((l.items / l.capacity) * 100)) : null;
                                return (
                                    <button key={l.locationId} onClick={() => go("items", { location: l.locationId })} className="flex w-full items-center gap-2 text-left text-xs hover:text-[#ea690c]">
                                        <span className="w-48 truncate sm:w-64">{l.path}</span>
                                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100"><span className={`block h-full ${pct != null && pct >= 100 ? "bg-red-500" : pct != null && pct >= 80 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${pct ?? Math.min(100, l.items * 10)}%` }} /></span>
                                        <span className="w-12 text-right">{l.items}{l.capacity ? `/${l.capacity}` : ""}</span>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </Card>
            </div>
        </div>
    );
};
