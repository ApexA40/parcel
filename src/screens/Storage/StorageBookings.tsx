/** Bookings: list with due-date filters, and one booking with its items, payments, representatives and history. */
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArchiveRestore, CalendarClock, ExternalLink, MessageSquare, Printer, UserPlus, XCircle } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import storageService, { type BookingDetail } from "../../services/storageService";
import { CATEGORY_LABEL, DAY_MS, EVENT_LABEL, INCIDENT_LABEL, authorisationState, type BookingStatus } from "../../utils/storageRules";
import { Btn, Card, Empty, ErrorNote, Field, Input, Loading, Modal, Select, Table, TextArea, dayTime, fromDateInput, money, toDateInput, useLoad, useSubmit } from "../Fleet/fleetUi";
import { useStorage } from "./StorageHub";
import { ItemPanel } from "./StorageItemPanel";
import { AddAuthorisation, PaymentModal } from "./StorageRelease";
import { BookingStatusPill, DuePill, IncidentStatusPill, ItemStatusPill, Kv, LabelPrint, PhotoStrip, itemLabel } from "./storageUi";

export const StorageBookings = () => {
    const [params] = useSearchParams();
    const id = params.get("id");
    return id ? <BookingView key={id} id={id} /> : <BookingList />;
};

const BookingList = () => {
    const { facilityId, go, policyOf, facilityName, facilities } = useStorage();
    const [params, setParams] = useSearchParams();
    const due = (params.get("due") ?? "") as "" | "soon" | "overdue" | "abandoned";
    const status = (params.get("status") ?? "OPEN") as BookingStatus | "OPEN" | "";
    const [q, setQ] = useState(params.get("q") ?? "");
    const [page, setPage] = useState(0);
    const list = useLoad(() => storageService.listBookings({ facilityId: facilityId || undefined, due: due || undefined, status: status || undefined, q: params.get("q") || undefined, page }), [facilityId, due, status, params.get("q"), page]);
    const setP = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n); setPage(0); };
    const total = list.data?.total ?? 0;

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <form onSubmit={(e) => { e.preventDefault(); setP("q", q.trim()); }} className="flex min-w-[220px] flex-1 gap-2">
                    <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Booking ref, name, phone or student ID" className="!mt-0" aria-label="Search bookings" />
                    <Btn type="submit" kind="outline">Search</Btn>
                </form>
                <Select aria-label="Status" value={status} onChange={(e) => setP("status", e.target.value)} className="!mt-0 !w-auto">
                    <option value="OPEN">Open</option><option value="">All</option><option value="CLOSED">Closed</option><option value="CANCELLED">Cancelled</option>
                </Select>
                <div className="flex gap-1" role="group" aria-label="Due">
                    {([["", "Any date"], ["soon", "Due soon"], ["overdue", "Overdue"], ["abandoned", "Uncollected"]] as const).map(([k, l]) => (
                        <button key={k} onClick={() => setP("due", k)} aria-pressed={due === k} className={`rounded-full px-3 py-1.5 text-xs ${due === k ? "bg-[#ea690c] text-white" : "bg-white text-gray-700 ring-1 ring-gray-200"}`}>{l}</button>
                    ))}
                </div>
            </div>
            <Card>
                {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !list.data?.items.length ? <Empty>No bookings match.</Empty> : (
                    <Table head={["Booking", "Student", "Items", "Collect by", "Fees", "Status"]}>
                        {list.data.items.map((b) => (
                            <tr key={b.id} className="cursor-pointer hover:bg-gray-50" onClick={() => go("bookings", { id: b.id })}>
                                <td className="px-3 py-2 font-mono text-xs">{b.ref}{facilities.length > 1 && <span className="block font-sans text-[11px] text-gray-500">{facilityName(b.facilityId)}</span>}</td>
                                <td className="px-3 py-2"><span className="font-medium">{b.customer.fullName}</span><span className="block text-xs text-gray-500">{b.customer.phone}</span></td>
                                <td className="px-3 py-2">{b.heldCount} held{b.releasedCount ? ` · ${b.releasedCount} out` : ""}</td>
                                <td className="px-3 py-2"><span className="flex flex-wrap items-center gap-1">{dayTime(b.dueAt)} <DuePill dueAt={b.dueAt} policy={policyOf(b.facilityId)} /></span></td>
                                <td className="px-3 py-2">{b.feesDue > b.paid ? <span className="text-red-600">{money(b.feesDue - b.paid)} owed</span> : <span className="text-emerald-700">Paid</span>}</td>
                                <td className="px-3 py-2"><BookingStatusPill s={b.status} /></td>
                            </tr>
                        ))}
                    </Table>
                )}
                {total > 25 && (
                    <div className="flex items-center justify-end gap-2 border-t px-4 py-2 text-xs">
                        <span>{page * 25 + 1}–{Math.min(total, page * 25 + 25)} of {total}</span>
                        <Btn small kind="outline" disabled={!page} onClick={() => setPage(page - 1)}>Previous</Btn>
                        <Btn small kind="outline" disabled={(page + 1) * 25 >= total} onClick={() => setPage(page + 1)}>Next</Btn>
                    </div>
                )}
            </Card>
        </div>
    );
};

const BookingView = ({ id }: { id: string }) => {
    const { go, can, facilityName, policyOf } = useStorage();
    const { showToast } = useToast();
    const bk = useLoad(() => storageService.getBooking(id), [id]);
    const [itemId, setItemId] = useState<string | null>(null);
    const [modal, setModal] = useState<null | "labels" | "auth" | "pay" | "due" | "cancel">(null);
    const b = bk.data;
    if (bk.loading && !b) return <Loading />;
    if (bk.error || !b) return <ErrorNote message={bk.error ?? "Not found"} onRetry={bk.reload} />;
    const open = b.status === "ACTIVE" || b.status === "PART_RELEASED";
    const now = Date.now();
    const done = () => { setModal(null); bk.reload(); };

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <Btn kind="ghost" small onClick={() => go("bookings")}>← Bookings</Btn>
                <h1 className="font-mono text-lg font-semibold">{b.ref}</h1>
                <BookingStatusPill s={b.status} /><DuePill dueAt={b.dueAt} policy={policyOf(b.facilityId)} />
                <div className="ml-auto flex flex-wrap gap-2">
                    {open && can("release") && <Btn small onClick={() => go("release", { booking: b.id })}><ArchiveRestore className="h-4 w-4" />Collect</Btn>}
                    <Btn small kind="outline" onClick={() => setModal("labels")}><Printer className="h-4 w-4" />Labels</Btn>
                    <Btn small kind="outline" onClick={async () => { const r = await storageService.resendReceipt(b.id); showToast(r.success ? `Receipt sent to ${r.data.sentTo}` : r.message, r.success ? "success" : "error"); }}><MessageSquare className="h-4 w-4" />Send receipt</Btn>
                    <a href={`/s/${b.receiptToken}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#d1d1d1] px-3 text-xs font-medium hover:bg-gray-50"><ExternalLink className="h-3.5 w-3.5" />Student's page</a>
                </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
                <Card title="Student">
                    <div className="p-4">
                        <Kv k="Name">{b.customer.fullName}</Kv>
                        <Kv k="Phone">{b.customer.phone}</Kv>
                        <Kv k="Student ID">{b.customer.studentId ?? "—"}</Kv>
                        {b.customer.email && <Kv k="Email">{b.customer.email}</Kv>}
                        <Kv k="Institution">{b.customer.institution ?? "—"}</Kv>
                        <Kv k="Hall / room">{b.customer.hostelOrRoom ?? "—"}</Kv>
                    </div>
                </Card>
                <Card title="Booking" actions={open && can("intake") && <Btn kind="ghost" small onClick={() => setModal("due")}><CalendarClock className="h-4 w-4" />Change date</Btn>}>
                    <div className="p-4">
                        <Kv k="Facility">{facilityName(b.facilityId)}</Kv>
                        <Kv k="Booked">{dayTime(b.createdAt)} by {b.createdByName}</Kv>
                        <Kv k="Collect by">{dayTime(b.dueAt)}</Kv>
                        <Kv k="Terms">{b.consent.termsVersion} · accepted {dayTime(b.consent.acceptedAt)}</Kv>
                        <Kv k="Prohibited items">{b.consent.prohibitedDeclared ? "Declared none" : "Not declared"}</Kv>
                        {b.notes && <Kv k="Notes">{b.notes}</Kv>}
                        {b.status === "DRAFT" && can("intake") && <Btn kind="ghost" small className="mt-2 text-red-600" onClick={() => setModal("cancel")}><XCircle className="h-4 w-4" />Cancel booking</Btn>}
                    </div>
                </Card>
                <Card title="Fees" actions={open && can("payments") && <Btn kind="ghost" small onClick={() => setModal("pay")}>Record payment</Btn>}>
                    <div className="p-4">
                        <Kv k="Storage">{money(b.feesDue - b.lateFee)}</Kv>
                        {!!b.lateFee && <Kv k="Late">{money(b.lateFee)}</Kv>}
                        <Kv k="Paid">{money(b.paid)}</Kv>
                        <Kv k="Balance"><span className={b.feesDue > b.paid ? "text-red-600" : "text-emerald-700"}>{money(Math.max(0, b.feesDue - b.paid))}</span></Kv>
                        {!!b.payments.length && (
                            <ul className="mt-2 space-y-1 border-t pt-2 text-xs text-[#6b7280]">
                                {b.payments.map((p) => <li key={p.id}>{dayTime(p.at)} · {p.method.toLowerCase()} {money(p.amount)}{p.reference ? ` · ${p.reference}` : ""} · {p.byName}</li>)}
                            </ul>
                        )}
                    </div>
                </Card>
            </div>

            <Card title={`Items (${b.items.length})`}>
                <ul className="divide-y">
                    {b.items.map((i) => (
                        <li key={i.id}>
                            <button onClick={() => setItemId(i.id)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-gray-50">
                                <PhotoStrip photos={i.photos.slice(0, 1)} size="h-12 w-12" />
                                <span className="min-w-0 flex-1"><span className="block font-mono text-xs font-semibold">{i.ref}</span><span className="block truncate text-sm">{CATEGORY_LABEL[i.category]} · {i.description}</span></span>
                                <span className="text-xs text-[#6b7280]">{i.status === "RELEASED" ? `Released ${dayTime(i.releasedAt)} to ${i.releasedToName}` : i.locationPath ?? "Not put away"}</span>
                                <ItemStatusPill s={i.status} />
                            </button>
                        </li>
                    ))}
                </ul>
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Who can collect" actions={open && can("authorise") && policyOf(b.facilityId).allowRepresentatives && <Btn kind="ghost" small onClick={() => setModal("auth")}><UserPlus className="h-4 w-4" />Authorise someone</Btn>}>
                    <ul className="divide-y text-sm">
                        <li className="px-4 py-2">{b.customer.fullName} <span className="text-xs text-gray-500">(the student)</span></li>
                        {b.authorisations.map((a) => {
                            const st = authorisationState(a, now);
                            return (
                                <li key={a.id} className="flex flex-wrap items-center gap-2 px-4 py-2">
                                    <span>{a.name} <span className="text-xs text-gray-500">{a.relationship ?? ""} · {a.phone} · ID …{a.idLast4}</span></span>
                                    <span className={`text-xs ${st === "VALID" ? "text-emerald-700" : "text-gray-500"}`}>{st === "VALID" ? `Valid until ${dayTime(a.validUntil)}` : st.toLowerCase().replace("_", " ")}</span>
                                    {st === "VALID" && can("authorise") && <Btn kind="ghost" small className="ml-auto" onClick={async () => {
                                        const reason = window.prompt("Why is this authorisation being revoked?");
                                        if (!reason) return;
                                        const r = await storageService.revokeAuthorisation(a.id, reason);
                                        showToast(r.success ? "Revoked" : r.message, r.success ? "success" : "error");
                                        bk.reload();
                                    }}>Revoke</Btn>}
                                </li>
                            );
                        })}
                    </ul>
                </Card>
                <Card title="Exceptions and receipts">
                    {!b.incidents.length && !b.receipts.length ? <Empty>None.</Empty> : (
                        <ul className="divide-y text-sm">
                            {b.incidents.map((x) => <li key={x.id}><button onClick={() => go("exceptions", { id: x.id })} className="flex w-full items-center gap-2 px-4 py-2 text-left hover:bg-gray-50"><span className="font-mono text-xs">{x.ref}</span>{INCIDENT_LABEL[x.category]}<span className="ml-auto"><IncidentStatusPill s={x.status} /></span></button></li>)}
                            {b.receipts.map((r) => <li key={r.id} className="px-4 py-2 text-xs text-[#6b7280]">{r.kind === "INTAKE" ? "Intake" : "Release"} receipt · {dayTime(r.at)} · {r.itemRefs.length} item(s){r.collectorName ? ` to ${r.collectorName}` : ""}{r.sentTo ? ` · sent to ${r.sentTo}` : ""}</li>)}
                        </ul>
                    )}
                </Card>
            </div>

            <Card title="History">
                <ul className="max-h-96 divide-y overflow-y-auto text-sm">
                    {b.events.map((e) => (
                        <li key={e.id} className="flex flex-wrap gap-2 px-4 py-2">
                            <span className="w-28 text-xs text-[#6b7280]">{dayTime(e.at)}</span>
                            <span className="font-mono text-xs">{b.items.find((i) => i.id === e.itemId)?.ref.slice(-2)}</span>
                            <span>{EVENT_LABEL[e.type]}</span>
                            {e.note && <span className="text-xs text-[#6b7280]">{e.note}</span>}
                            <span className="ml-auto text-xs text-[#6b7280]">{e.byName}</span>
                        </li>
                    ))}
                </ul>
            </Card>

            {itemId && <ItemPanel itemId={itemId} onClose={() => setItemId(null)} onChanged={bk.reload} />}
            {modal === "labels" && <LabelPrint labels={b.items.filter((i) => i.status !== "RELEASED").map((i) => itemLabel(i, facilityName(b.facilityId), b.items.length))} onClose={() => setModal(null)} onPrinted={() => storageService.labelsPrinted(b.items.map((i) => i.id))} />}
            {modal === "auth" && <AddAuthorisation booking={b} onClose={() => setModal(null)} onDone={done} />}
            {modal === "pay" && <PaymentModal booking={b} balance={Math.max(0, b.feesDue - b.paid)} onClose={() => setModal(null)} onDone={done} />}
            {modal === "due" && <DueModal booking={b} onClose={() => setModal(null)} onDone={done} />}
            {modal === "cancel" && <CancelModal booking={b} onClose={() => setModal(null)} onDone={done} />}
        </div>
    );
};

const DueModal = ({ booking, onClose, onDone }: { booking: BookingDetail; onClose: () => void; onDone: () => void }) => {
    const { showToast } = useToast();
    const s = useSubmit();
    const [v, setV] = useState(toDateInput(booking.dueAt));
    const save = async () => { if (await s.run(() => storageService.updateBooking(booking.id, { dueAt: (fromDateInput(v) ?? booking.dueAt) + 17 * 3600e3 }), showToast, "Collection date changed")) onDone(); };
    return (
        <Modal title="Change collection date" onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={s.busy}>Save</Btn></>}>
            <Field label="Collect by" error={s.errors.dueAt} hint="Only a supervisor can bring the date forward. Fees for the extra time follow the facility's rules.">
                <Input type="date" value={v} min={toDateInput(Date.now() + DAY_MS)} onChange={(e) => setV(e.target.value)} />
            </Field>
        </Modal>
    );
};

const CancelModal = ({ booking, onClose, onDone }: { booking: BookingDetail; onClose: () => void; onDone: () => void }) => {
    const { showToast } = useToast();
    const s = useSubmit();
    const [reason, setReason] = useState("");
    const save = async () => { if (await s.run(() => storageService.cancelBooking(booking.id, reason), showToast, "Booking cancelled")) onDone(); };
    return (
        <Modal title="Cancel booking" subtitle={booking.ref} onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Keep it</Btn><Btn kind="danger" onClick={save} disabled={s.busy}>Cancel booking</Btn></>}>
            <Field label="Reason" error={s.errors.reason}><TextArea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </Modal>
    );
};
