/**
 * Finding and helping with a booking (ticketing officer US-05, US-06): look a ticket up by its reference or the
 * passenger's phone, then reprint it, text it again, change the seat or trip, cancel it, or add luggage.
 *
 * Only ticketing officers change bookings, because changes can take money. Station masters and admins can look.
 */
import { useEffect, useState } from "react";
import { Briefcase, MessageSquare, Printer, Search } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { useStation } from "../../contexts/StationContext";
import { Btn, Card, Empty, ErrorNote, Field, Input, Loading, Modal, Pill, Select, Table, TextArea, dayTime, localDate, money, time, useLoad, useSubmit } from "../Fleet/fleetUi";
import { ticketingService, type BookingView } from "../../services/ticketingService";
import { BOOKING_ISSUE_LABEL, luggageCharge, rolesOf, stopTime, type Luggage, type TripOffer } from "../../utils/ticketingRules";
import { BOOKING_TONE, BOOKING_WORD, SeatBoard, SeatLegend } from "./ticketingUi";
import { PrintableLuggageTag, PrintableTickets } from "./TicketSlip";

type Dialog = "seat" | "trip" | "cancel" | "luggage" | null;

export const TicketingBookings = () => {
    const { currentUser } = useStation();
    const canAct = rolesOf(currentUser).includes("TICKET_OFFICER");
    const [q, setQ] = useState("");
    const [results, setResults] = useState<BookingView[] | null>(null);
    const [open, setOpen] = useState<BookingView | null>(null);
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();

    const find = async () => {
        const r = await run(() => ticketingService.findBookings(q), showToast);
        if (r) { setResults(r); setOpen(r.length === 1 ? r[0] : null); }
    };
    // After any change, show the new state in the list and the detail panel.
    const changed = (v: BookingView) => {
        setOpen(v);
        setResults((rs) => rs?.map((x) => (x.booking.id === v.booking.id ? v : x)) ?? [v]);
    };

    return (
        <div className="space-y-4">
            <Card title="Find a booking">
                <form className="flex flex-wrap items-end gap-3 p-4" onSubmit={(e) => { e.preventDefault(); find(); }}>
                    <Field label="Ticket reference or phone number" error={errors.q} className="min-w-[260px] flex-1">
                        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="TK-AB12CD-7 or 0241234567" autoFocus />
                    </Field>
                    <Btn type="submit" disabled={busy}><Search className="h-4 w-4" />Find</Btn>
                </form>
                {results && (results.length === 0 ? <Empty>No booking matches. Check the reference, or try the phone number.</Empty> : (
                    <Table head={["Ticket", "Passenger", "Journey", "Leaves", "Status", ""]}>
                        {results.map((v) => (
                            <tr key={v.booking.id} className={open?.booking.id === v.booking.id ? "bg-orange-50" : ""}>
                                <td className="px-3 py-2 font-mono text-xs">{v.booking.ref}</td>
                                <td className="px-3 py-2">{v.booking.passenger.name}<div className="text-xs text-[#6b7280]">{v.booking.passenger.phone}</div></td>
                                <td className="px-3 py-2">{stopName(v, v.booking.fromStopId)} → {stopName(v, v.booking.toStopId)}</td>
                                <td className="px-3 py-2">{dayTime(leaves(v))}</td>
                                <td className="px-3 py-2"><Pill tone={BOOKING_TONE[v.booking.status]}>{BOOKING_WORD[v.booking.status]}</Pill></td>
                                <td className="px-3 py-2 text-right"><Btn small kind="outline" onClick={() => setOpen(v)}>Open</Btn></td>
                            </tr>
                        ))}
                    </Table>
                ))}
            </Card>
            {open && <BookingDetail view={open} canAct={canAct} onChanged={changed} />}
        </div>
    );
};

const stopName = (v: Pick<BookingView, "route">, id: string) => v.route.stops.find((s) => s.id === id)?.name ?? id;
const leaves = (v: Pick<BookingView, "route" | "trip" | "booking">) => {
    const from = v.route.stops.find((s) => s.id === v.booking.fromStopId);
    return from ? stopTime(v.trip, from) : v.trip.departureAt;
};

const BookingDetail = ({ view, canAct, onChanged }: { view: BookingView; canAct: boolean; onChanged: (v: BookingView) => void }) => {
    const [dialog, setDialog] = useState<Dialog>(null);
    // Printing a luggage tag: put the tag on the page, print, then take it away again (see TicketSlip.tsx).
    const [tagToPrint, setTagToPrint] = useState<Luggage | null>(null);
    useEffect(() => {
        if (!tagToPrint) return;
        const t = setTimeout(() => { window.print(); setTagToPrint(null); }, 50);
        return () => clearTimeout(t);
    }, [tagToPrint]);
    const me = useLoad(() => ticketingService.me(), []);
    const { busy, run } = useSubmit();
    const { showToast } = useToast();
    const b = view.booking;
    const valid = b.status === "CONFIRMED" || b.status === "BOARDED";
    const changeable = b.status === "CONFIRMED" && (view.trip.status === "PLANNED" || view.trip.status === "BOARDING");

    const print = async () => {
        const r = await run(() => ticketingService.printTicket(b.id), showToast, b.printCount ? "Reprint counted" : undefined);
        if (r) { onChanged(r); setTimeout(() => window.print(), 50); }
    };
    const sms = () => run(() => ticketingService.smsTicket(b.id), showToast, "Ticket sent by SMS");
    const done = (v: BookingView, msg: string) => { setDialog(null); onChanged(v); showToast(msg, "success"); };

    return (
        <Card title={<span className="font-mono">{b.ref}</span>} actions={canAct && valid && <>
            <Btn small onClick={print} disabled={busy}><Printer className="h-4 w-4" />{b.printCount ? "Reprint" : "Print"}</Btn>
            <Btn small kind="outline" onClick={sms} disabled={busy}><MessageSquare className="h-4 w-4" />Send SMS</Btn>
            <Btn small kind="outline" onClick={() => setDialog("luggage")}><Briefcase className="h-4 w-4" />Add luggage</Btn>
            {changeable && <Btn small kind="outline" onClick={() => setDialog("seat")} >Change seat</Btn>}
            {changeable && <Btn small kind="outline" onClick={() => setDialog("trip")}>Change trip</Btn>}
            {changeable && <Btn small kind="danger" onClick={() => setDialog("cancel")}>Cancel ticket</Btn>}
        </>}>
            <div className="grid gap-4 p-4 lg:grid-cols-[1fr_auto]">
                <div className="space-y-3 text-sm">
                    <div className="flex flex-wrap gap-2">
                        <Pill tone={BOOKING_TONE[b.status]}>{BOOKING_WORD[b.status]}</Pill>
                        {b.issue && <Pill tone="red">{BOOKING_ISSUE_LABEL[b.issue]}</Pill>}
                        {b.channel === "ONLINE" && <Pill tone="blue">Booked online</Pill>}
                        {(b.printCount ?? 0) > 1 && <Pill tone="gray">Printed {b.printCount} times</Pill>}
                    </div>
                    <dl className="grid grid-cols-[140px_1fr] gap-y-1">
                        <dt className="text-[#6b7280]">Passenger</dt><dd>{b.passenger.name} · {b.passenger.phone}</dd>
                        <dt className="text-[#6b7280]">Journey</dt><dd>{stopName(view, b.fromStopId)} → {stopName(view, b.toStopId)} ({view.route.name})</dd>
                        <dt className="text-[#6b7280]">Leaves</dt><dd>{dayTime(leaves(view))}{view.trip.delayMinutes ? ` (delayed ${view.trip.delayMinutes} min)` : ""}</dd>
                        <dt className="text-[#6b7280]">Seat</dt><dd>{view.layout?.numbering === "UNASSIGNED" ? "Any free seat" : b.seatLabel ?? "None: needs a new seat"}</dd>
                        <dt className="text-[#6b7280]">Fare</dt><dd>{money(b.fare)}{b.paymentMethod ? ` · ${b.paymentMethod === "MOMO" ? "Mobile Money" : b.paymentMethod.toLowerCase()}` : ""}{b.soldBy ? ` · sold by ${b.soldBy}` : ""}</dd>
                        {b.status === "CONFIRMED" && <><dt className="text-[#6b7280]">If cancelled now</dt><dd>Refund {money(view.refundIfCancelled)}</dd></>}
                        {b.status === "CONFIRMED" && <><dt className="text-[#6b7280]">Trip change</dt><dd>{view.change.ok ? `Allowed, fee ${money(b.issue === "TRIP_CANCELLED" ? 0 : view.change.fee)}` : b.issue === "TRIP_CANCELLED" ? "Allowed, free (the trip was cancelled)" : view.change.message}</dd></>}
                    </dl>
                    {view.luggage.length > 0 && (
                        <div>
                            <h3 className="mb-1 font-medium">Luggage</h3>
                            <ul className="space-y-1">{view.luggage.map((l) => (
                                <li key={l.id} className="flex flex-wrap items-center gap-2"><span><span className="font-mono">{l.tag}</span> · {l.description} · {l.weightKg} kg · {l.charge ? money(l.charge) : "free"}{l.collected ? " · collected" : ""}</span>
                                    {!l.collected && <Btn small kind="outline" onClick={() => setTagToPrint(l)}><Printer className="h-4 w-4" />Print tag {l.tag}</Btn>}</li>
                            ))}</ul>
                        </div>
                    )}
                    {view.refunds.length > 0 && (
                        <div>
                            <h3 className="mb-1 font-medium">Refunds</h3>
                            <ul className="space-y-1">{view.refunds.map((r) => <li key={r.id}>{money(r.amount)} · {r.status === "PENDING" ? "waiting for finance" : r.status.toLowerCase()} · asked by {r.requestedBy}</li>)}</ul>
                        </div>
                    )}
                </div>
                {valid && me.data && <PrintableTickets skipPrint={!!tagToPrint} slips={[{ booking: b, trip: view.trip, route: view.route, vehicleReg: view.vehicle?.regNumber, numbering: view.layout?.numbering, operatorName: me.data.operator.name }]} />}
                {tagToPrint && me.data && <PrintableLuggageTag luggage={tagToPrint} booking={b} route={view.route} departureAt={view.trip.departureAt} operatorName={me.data.operator.name} />}
            </div>
            {dialog === "seat" && <SeatDialog view={view} onClose={() => setDialog(null)} onDone={(v) => done(v, `Seat changed to ${v.booking.seatLabel}`)} />}
            {dialog === "trip" && <TripDialog view={view} onClose={() => setDialog(null)} onDone={(v) => done(v, "Ticket moved to the new trip and sent by SMS")} />}
            {dialog === "cancel" && <CancelDialog view={view} onClose={() => setDialog(null)} onDone={(v, refund) => done(v, refund ? `Ticket cancelled. Refund of ${money(refund)} sent to finance for approval` : "Ticket cancelled")} />}
            {dialog === "luggage" && <LuggageDialog view={view} onClose={() => setDialog(null)} onDone={async (tag) => {
                setDialog(null);
                showToast(`Luggage tag ${tag} added`, "success");
                const r = await ticketingService.getBooking(b.id);
                if (r.success) { onChanged(r.data); const added = r.data.luggage.find((l) => l.tag === tag); if (added) setTagToPrint(added); }
            }} />}
        </Card>
    );
};

// ── Dialogs ─────────────────────────────────────────────────────
type DialogProps = { view: BookingView; onClose: () => void; onDone: (v: BookingView) => void };

const SeatDialog = ({ view, onClose, onDone }: DialogProps) => {
    const trip = useLoad(() => ticketingService.getTrip(view.trip.id), [view.trip.id]);
    const [seat, setSeat] = useState<string | null>(null);
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const save = async () => { if (seat) { const r = await run(() => ticketingService.changeSeat(view.booking.id, seat), showToast); if (r) onDone(r); } };
    return (
        <Modal title="Change seat" subtitle={`Now in seat ${view.booking.seatLabel ?? "none"}. Pick a free seat.`} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Close</Btn><Btn onClick={save} disabled={busy || !seat}>Move to seat {seat ?? ""}</Btn></>}>
            {trip.loading ? <Loading /> : trip.error ? <ErrorNote message={trip.error} /> : trip.data?.layout && (
                <div>
                    <SeatBoard trip={trip.data.trip} layout={trip.data.layout} selected={seat ? [seat] : []} onSeat={(s) => setSeat(s.label)} disabled={(s) => s.state !== "AVAILABLE"} />
                    <SeatLegend />
                    {errors.seatLabel && <p className="mt-2 text-sm text-red-600">{errors.seatLabel}</p>}
                </div>
            )}
        </Modal>
    );
};

const TripDialog = ({ view, onClose, onDone }: DialogProps) => {
    const from = stopName(view, view.booking.fromStopId), to = stopName(view, view.booking.toStopId);
    const [date, setDate] = useState(localDate(view.trip.departureAt));
    const offers = useLoad(() => ticketingService.search({ from, to, date }), [date]);
    const [pick, setPick] = useState<TripOffer | null>(null);
    const [method, setMethod] = useState<"CASH" | "MOMO">("CASH");
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const fee = view.booking.issue === "TRIP_CANCELLED" ? 0 : view.change.ok ? view.change.fee : 0;
    const list = (offers.data ?? []).filter((o) => o.routeId === view.route.id && o.tripId !== view.trip.id && o.seatsFree > 0);
    const save = async () => { if (pick) { const r = await run(() => ticketingService.reschedule(view.booking.id, { tripId: pick.tripId, method }), showToast); if (r) onDone(r); } };
    return (
        <Modal title="Change trip" subtitle={`${from} → ${to}. The passenger keeps their fare and gets the first free seat.`} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Close</Btn><Btn onClick={save} disabled={busy || !pick}>Move ticket{fee ? ` and take ${money(fee)}` : ""}</Btn></>}>
            <div className="space-y-3">
                <Field label="Date"><Input type="date" value={date} min={localDate()} onChange={(e) => { setDate(e.target.value); setPick(null); }} /></Field>
                {offers.loading ? <Loading /> : list.length === 0 ? <p className="text-sm text-[#6b7280]">No other trip with free seats on this day.</p> : (
                    <ul className="space-y-1" role="radiogroup" aria-label="Trips">
                        {list.map((o) => (
                            <li key={o.tripId}><label className="flex items-center gap-2 text-sm"><input type="radio" name="trip" checked={pick?.tripId === o.tripId} onChange={() => setPick(o)} className="accent-[#ea690c]" />
                                {time(o.boardingAt)} · {o.seatsFree} seats free{o.kind === "FILL_AND_GO" ? " · fill and go" : ""}</label></li>
                        ))}
                    </ul>
                )}
                {errors.tripId && <p className="text-sm text-red-600">{errors.tripId}</p>}
                {fee > 0 && (
                    <Field label={`Change fee ${money(fee)}, paid by`}>
                        <Select value={method} onChange={(e) => setMethod(e.target.value as "CASH" | "MOMO")}><option value="CASH">Cash</option><option value="MOMO">Mobile Money</option></Select>
                    </Field>
                )}
            </div>
        </Modal>
    );
};

const CancelDialog = ({ view, onClose, onDone }: Omit<DialogProps, "onDone"> & { onDone: (v: BookingView, refund: number | null) => void }) => {
    const [reason, setReason] = useState("");
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const save = async () => { const r = await run(() => ticketingService.cancelBooking(view.booking.id, reason), showToast); if (r) onDone(r, r.refund?.amount ?? null); };
    return (
        <Modal title="Cancel this ticket?" subtitle="The seat goes back on sale straight away." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Keep ticket</Btn><Btn kind="danger" onClick={save} disabled={busy}>Cancel ticket</Btn></>}>
            <div className="space-y-3 text-sm">
                <p>{view.refundIfCancelled > 0 ? <>The policy allows a refund of <strong>{money(view.refundIfCancelled)}</strong>. Finance approves and pays it; you don't hand out cash.</> : "The policy allows no refund this close to departure."}</p>
                <Field label="Reason" error={errors.reason}><TextArea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            </div>
        </Modal>
    );
};

const LuggageDialog = ({ view, onClose, onDone }: Omit<DialogProps, "onDone"> & { onDone: (tag: string) => void }) => {
    const policy = useLoad(() => ticketingService.getPolicy(), []);
    const [l, setL] = useState({ weightKg: "", description: "", method: "CASH" as "CASH" | "MOMO" });
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const kg = Number(l.weightKg);
    const charge = policy.data && kg > 0 ? luggageCharge(policy.data, kg) : 0;
    const save = async () => { const r = await run(() => ticketingService.addLuggage(view.booking.id, { weightKg: kg, description: l.description, method: l.method }), showToast); if (r) onDone(r.tag); };
    return (
        <Modal title="Add luggage" subtitle={policy.data ? `${policy.data.luggage.freeKg} kg free, then ${money(policy.data.luggage.chargePerKg)} per kg.` : undefined} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Close</Btn><Btn onClick={save} disabled={busy}>Add and print tag</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Weight (kg)" error={errors.weightKg}><Input type="number" min={0.1} step="0.1" value={l.weightKg} onChange={(e) => setL({ ...l, weightKg: e.target.value })} /></Field>
                <Field label="Description" error={errors.description}><Input value={l.description} onChange={(e) => setL({ ...l, description: e.target.value })} placeholder="Blue suitcase" /></Field>
                <p className="text-sm sm:col-span-2">Charge: <strong>{charge ? money(charge) : "free"}</strong></p>
                {charge > 0 && (
                    <Field label="Paid by"><Select value={l.method} onChange={(e) => setL({ ...l, method: e.target.value as "CASH" | "MOMO" })}><option value="CASH">Cash</option><option value="MOMO">Mobile Money</option></Select></Field>
                )}
            </div>
        </Modal>
    );
};

