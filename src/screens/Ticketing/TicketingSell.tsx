/**
 * Selling at the counter (ticketing officer US-01 to US-04): find a trip, pick seats, take the passengers'
 * details and payment, then print or text the ticket.
 *
 * The page is a small step machine: search → seats → pay → (waiting) → done. Each step keeps what the next one
 * needs in state, so going back never loses the passenger's journey.
 *
 * Seats are held on the server for 10 minutes the moment they are picked. Counter and online share one list of
 * seats, so a seat that shows free here can still be taken a second later; the server's answer is what counts.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Loader2, MessageSquare, Printer, Search } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, Empty, Field, Input, Loading, Pill, Select, Table, TextArea, localDate, money, time, useLoad, useSubmit } from "../Fleet/fleetUi";
import { ticketingService, type HoldResult, type TripView } from "../../services/ticketingService";
import { cashChange, type Booking, type Passenger, type Payment, type TripOffer, type TripSeat } from "../../utils/ticketingRules";
import { SeatBoard, SeatLegend } from "./ticketingUi";
import { PrintableTickets, type SlipData } from "./TicketSlip";

type Step =
    | { at: "search" }
    | { at: "seats"; offer: TripOffer }
    | { at: "pay"; offer: TripOffer; hold: HoldResult }
    | { at: "waiting"; offer: TripOffer; hold: HoldResult; payment: Payment }
    | { at: "done"; offer: TripOffer; bookings: Booking[]; change: number | null };

export const TicketingSell = () => {
    const [step, setStep] = useState<Step>({ at: "search" });
    const [view, setView] = useState<TripView | null>(null);
    // Kept here, not in the payment step, so a declined Mobile Money prompt doesn't wipe what the officer typed.
    const [people, setPeople] = useState<Passenger[]>([]);
    const shift = useLoad(() => ticketingService.currentShift(), []);
    const me = useLoad(() => ticketingService.me(), []);
    const { showToast } = useToast();

    // Load the chosen trip's seat board once a trip is picked.
    const tripId = step.at === "search" ? null : step.offer.tripId;
    useEffect(() => {
        if (!tripId) { setView(null); return; }
        let live = true;
        ticketingService.getTrip(tripId).then((r) => { if (live && r.success) setView(r.data); });
        return () => { live = false; };
    }, [tripId, step.at]);

    const restart = () => { setStep({ at: "search" }); shift.reload(); };

    return (
        <div className="space-y-4">
            {!shift.loading && !shift.data && (
                <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <AlertTriangle className="h-4 w-4" />Your shift isn't open, so you can't take cash or Mobile Money yet.
                    <Link to="/ticketing/shift" className="font-medium underline">Open your shift</Link>
                </div>
            )}
            {step.at === "search" && <SearchStep onPick={(offer) => setStep({ at: "seats", offer })} />}
            {step.at === "seats" && <SeatsStep offer={step.offer} view={view} onBack={restart} onHeld={(hold) => { setPeople(hold.bookings.map(() => ({ name: "", phone: "", nextOfKinPhone: "" }))); setStep({ at: "pay", offer: step.offer, hold }); }} />}
            {step.at === "pay" && (
                <PayStep offer={step.offer} hold={step.hold} people={people} setPeople={setPeople} onBack={() => setStep({ at: "seats", offer: step.offer })}
                    onPending={(payment) => setStep({ ...step, at: "waiting", payment })}
                    onPaid={(bookings, change) => { setStep({ at: "done", offer: step.offer, bookings, change }); showToast("Ticket issued", "success"); }} />
            )}
            {step.at === "waiting" && (
                <WaitingStep payment={step.payment}
                    onPaid={(bookings) => { setStep({ at: "done", offer: step.offer, bookings, change: null }); showToast("Payment received. Ticket issued", "success"); }}
                    onFailed={(why) => { showToast(why, "error"); setStep({ at: "pay", offer: step.offer, hold: step.hold }); }} />
            )}
            {step.at === "done" && view && (
                <DoneStep bookings={step.bookings} change={step.change} view={view} operatorName={me.data?.operator.name ?? ""} onNext={restart} />
            )}
        </div>
    );
};

// ── 1. Find a trip ──────────────────────────────────────────────
const SearchStep = ({ onPick }: { onPick: (o: TripOffer) => void }) => {
    const stops = useLoad(() => ticketingService.listStops(), []);
    const [q, setQ] = useState({ from: "", to: "", date: localDate() });
    const [offers, setOffers] = useState<TripOffer[] | null>(null);
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const find = async () => {
        const r = await run(() => ticketingService.search(q), showToast);
        if (r) setOffers(r);
    };
    return (
        <Card title="Find a trip">
            {/* A <form> lets the officer press Enter to search. preventDefault stops the browser reloading the page. */}
            <form className="grid gap-3 p-4 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); find(); }}>
                <datalist id="ticketing-stops">{(stops.data ?? []).map((s) => <option key={s} value={s} />)}</datalist>
                <Field label="From" error={errors.from}><Input list="ticketing-stops" value={q.from} onChange={(e) => setQ({ ...q, from: e.target.value })} placeholder="Boarding point" /></Field>
                <Field label="To" error={errors.to}><Input list="ticketing-stops" value={q.to} onChange={(e) => setQ({ ...q, to: e.target.value })} placeholder="Destination" /></Field>
                <Field label="Date" error={errors.date}><Input type="date" value={q.date} min={localDate()} onChange={(e) => setQ({ ...q, date: e.target.value })} /></Field>
                <div className="flex items-end"><Btn type="submit" disabled={busy} className="w-full"><Search className="h-4 w-4" />Search</Btn></div>
            </form>
            {offers && (offers.length === 0 ? <Empty>No trips with open sales for this journey on that day.</Empty> : (
                <Table head={["Leaves", "Route", "Bus", "Fare", "Seats free", ""]}>
                    {offers.map((o) => (
                        <tr key={o.tripId}>
                            <td className="px-3 py-2"><span className="font-medium">{time(o.boardingAt)}</span><div className="text-xs text-[#6b7280]">Report by {time(o.reportBy)}</div></td>
                            <td className="px-3 py-2">{o.routeName} {o.kind === "FILL_AND_GO" && <Pill tone="amber">Fill and go</Pill>}</td>
                            <td className="px-3 py-2 font-mono text-xs">{o.vehicleReg ?? "—"}</td>
                            <td className="px-3 py-2">{money(o.fare)}</td>
                            <td className="px-3 py-2">{o.seatsFree}</td>
                            <td className="px-3 py-2 text-right"><Btn small onClick={() => onPick(o)} disabled={o.seatsFree === 0}>Choose</Btn></td>
                        </tr>
                    ))}
                </Table>
            ))}
        </Card>
    );
};

// ── 2. Pick seats ───────────────────────────────────────────────
const SeatsStep = ({ offer, view, onBack, onHeld }: { offer: TripOffer; view: TripView | null; onBack: () => void; onHeld: (h: HoldResult) => void }) => {
    const [picked, setPicked] = useState<string[]>([]);
    const [count, setCount] = useState(1);
    const { busy, run } = useSubmit();
    const { showToast } = useToast();
    const numbered = offer.numbering === "NUMBERED";
    const toggle = (s: TripSeat) => setPicked((p) => (p.includes(s.label) ? p.filter((x) => x !== s.label) : [...p, s.label]));
    const hold = async () => {
        const r = await run(() => ticketingService.hold({ tripId: offer.tripId, fromStopId: offer.fromStopId, toStopId: offer.toStopId, ...(numbered ? { seats: picked } : { count }) }), showToast);
        if (r) onHeld(r);
    };
    const n = numbered ? picked.length : count;
    return (
        <Card title={`${offer.routeName}, leaves ${time(offer.boardingAt)}`} actions={<Btn small kind="outline" onClick={onBack}>Change trip</Btn>}>
            <div className="grid gap-4 p-4 md:grid-cols-[auto_1fr]">
                {!view?.layout ? <Loading /> : numbered ? (
                    <div>
                        <SeatBoard trip={view.trip} layout={view.layout} onSeat={toggle} selected={picked} disabled={(s) => s.state !== "AVAILABLE"} />
                        <SeatLegend />
                    </div>
                ) : (
                    <Field label="How many seats?" hint="This bus has no seat numbers: passengers sit anywhere.">
                        <Input type="number" min={1} max={offer.seatsFree} value={count} onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))} className="w-28" />
                    </Field>
                )}
                <div className="space-y-2 text-sm">
                    <p>{offer.seatsFree} seats free · {money(offer.fare)} each</p>
                    {numbered && <p>{picked.length ? <>Seats <strong>{picked.join(", ")}</strong></> : "Tap free seats to pick them."}</p>}
                    <p className="text-base font-semibold">Total {money(offer.fare * n)}</p>
                    <Btn onClick={hold} disabled={busy || n === 0}>Hold {n || ""} seat{n === 1 ? "" : "s"} and take details</Btn>
                    <p className="text-xs text-[#6b7280]">Seats are kept for the passenger for 10 minutes while they pay.</p>
                </div>
            </div>
        </Card>
    );
};

// ── 3. Passengers and payment ───────────────────────────────────
type Method = "CASH" | "MOMO" | "COMPLIMENTARY";

const useCountdown = (until: number) => {
    const [now, setNow] = useState(Date.now());
    useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
    const left = Math.max(0, until - now);
    return { left, label: `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}` };
};

const PayStep = ({ offer, hold, people, setPeople, onBack, onPending, onPaid }: {
    offer: TripOffer; hold: HoldResult; people: Passenger[]; setPeople: React.Dispatch<React.SetStateAction<Passenger[]>>; onBack: () => void; onPending: (p: Payment) => void; onPaid: (b: Booking[], change: number | null) => void;
}) => {
    const [method, setMethod] = useState<Method>("CASH");
    const [tendered, setTendered] = useState("");
    const [momo, setMomo] = useState({ payerPhone: "", network: "MTN" as "MTN" | "TELECEL" | "AIRTELTIGO" });
    const [reason, setReason] = useState("");
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const { left, label } = useCountdown(hold.holdExpiresAt);
    const total = hold.bookings.reduce((s, b) => s + b.fare, 0);
    const change = tendered ? cashChange(total, Number(tendered)) : null;
    const ids = hold.bookings.map((b) => b.id);

    const set = (i: number, k: keyof Passenger, v: string) => setPeople((p) => p.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
    const cancel = async () => { await ticketingService.releaseHold(ids); onBack(); };
    const pay = async () => {
        const r = await run(() => ticketingService.pay({
            bookingIds: ids, passengers: people, method,
            ...(method === "CASH" ? { tendered: Number(tendered) } : method === "MOMO" ? { payerPhone: momo.payerPhone || people[0].phone, network: momo.network } : { reason }),
        }), showToast);
        if (!r) return;
        if (r.payment.status === "SUCCESS") onPaid(r.bookings, r.change?.ok ? r.change.change : null);
        else onPending(r.payment);
    };

    if (left === 0) {
        return (
            <Card title="The hold ran out">
                <div className="space-y-3 p-4 text-sm"><p>The seats went back on sale after 10 minutes. Pick seats again.</p><Btn onClick={onBack}>Pick seats again</Btn></div>
            </Card>
        );
    }
    return (
        <Card title="Passengers and payment" actions={<><Pill tone={left < 120_000 ? "red" : "amber"}>Seats held for {label}</Pill><Btn small kind="outline" onClick={cancel}>Release seats</Btn></>}>
            <div className="space-y-4 p-4">
                {hold.bookings.map((b, i) => (
                    <fieldset key={b.id} className="grid gap-3 rounded-lg border border-[#eef0f2] p-3 sm:grid-cols-3">
                        <legend className="px-1 text-sm font-medium">{hold.numbering === "NUMBERED" ? `Seat ${b.seatLabel}` : `Passenger ${i + 1}`}</legend>
                        <Field label="Full name" error={errors[`${i}.name`]}><Input value={people[i].name} onChange={(e) => set(i, "name", e.target.value)} autoComplete="off" /></Field>
                        <Field label="Phone (for the ticket SMS)" error={errors[`${i}.phone`]}><Input inputMode="tel" value={people[i].phone} onChange={(e) => set(i, "phone", e.target.value)} placeholder="024 000 0000" /></Field>
                        {/* The other details are the ones the company asks for (Set-up, Policies). */}
                        {hold.passengerFields.nextOfKinPhone !== "OFF" && <Field label="Next of kin phone" hint={hold.passengerFields.nextOfKinPhone === "OPTIONAL" ? "Optional" : undefined} error={errors[`${i}.nextOfKinPhone`]}><Input inputMode="tel" value={people[i].nextOfKinPhone ?? ""} onChange={(e) => set(i, "nextOfKinPhone", e.target.value)} /></Field>}
                        {hold.passengerFields.idNumber !== "OFF" && <Field label="ID number" hint={hold.passengerFields.idNumber === "OPTIONAL" ? "Optional" : "Ghana Card or passport"} error={errors[`${i}.idNumber`]}><Input value={people[i].idNumber ?? ""} onChange={(e) => set(i, "idNumber", e.target.value)} autoComplete="off" /></Field>}
                        {i === 0 && hold.passengerFields.email !== "OFF" && <Field label="Email" hint={hold.passengerFields.email === "OPTIONAL" ? "Optional" : undefined} error={errors[`${i}.email`]}><Input type="email" value={people[i].email ?? ""} onChange={(e) => set(i, "email", e.target.value)} /></Field>}
                    </fieldset>
                ))}

                <div className="rounded-lg border border-[#eef0f2] p-3">
                    <div className="mb-3 flex flex-wrap items-center gap-4 text-sm" role="radiogroup" aria-label="How the passenger pays">
                        {([["CASH", "Cash"], ["MOMO", "Mobile Money"], ["COMPLIMENTARY", "Free (needs approval)"]] as [Method, string][]).map(([m, l]) => (
                            <label key={m} className="flex items-center gap-1.5"><input type="radio" name="method" checked={method === m} onChange={() => setMethod(m)} className="accent-[#ea690c]" />{l}</label>
                        ))}
                        <span className="ml-auto text-base font-semibold">To pay {money(method === "COMPLIMENTARY" ? 0 : total)}</span>
                    </div>
                    {method === "CASH" && (
                        <div className="grid gap-3 sm:grid-cols-3">
                            <Field label="Cash received" error={errors.tendered}><Input type="number" min={0} step="0.5" value={tendered} onChange={(e) => setTendered(e.target.value)} /></Field>
                            <div className="flex items-end pb-2 text-sm">{change && (change.ok ? <span>Change: <strong>{money(change.change)}</strong></span> : <span className="text-red-600">{change.message}</span>)}</div>
                        </div>
                    )}
                    {method === "MOMO" && (
                        <div className="grid gap-3 sm:grid-cols-3">
                            <Field label="Mobile Money number" hint="Leave empty to use the first passenger's phone" error={errors.payerPhone}><Input inputMode="tel" value={momo.payerPhone} onChange={(e) => setMomo({ ...momo, payerPhone: e.target.value })} /></Field>
                            <Field label="Network" error={errors.network}>
                                <Select value={momo.network} onChange={(e) => setMomo({ ...momo, network: e.target.value as typeof momo.network })}>
                                    <option value="MTN">MTN</option><option value="TELECEL">Telecel</option><option value="AIRTELTIGO">AirtelTigo</option>
                                </Select>
                            </Field>
                        </div>
                    )}
                    {method === "COMPLIMENTARY" && (
                        <Field label="Why is this ticket free?" hint="A station master must approve it before the ticket is issued." error={errors.reason}>
                            <TextArea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
                        </Field>
                    )}
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                    <Btn kind="outline" onClick={onBack}>Back</Btn>
                    <Btn onClick={pay} disabled={busy}>{method === "CASH" ? "Take cash and issue ticket" : method === "MOMO" ? "Send payment prompt" : "Ask for approval"}</Btn>
                </div>
                <p className="text-xs text-[#6b7280]">{offer.routeName} · {time(offer.boardingAt)} · the price comes from the company's fares and can't be changed here.</p>
            </div>
        </Card>
    );
};

// ── 3b. Waiting for Mobile Money or an approval ─────────────────
const WaitingStep = ({ payment, onPaid, onFailed }: { payment: Payment; onPaid: (b: Booking[]) => void; onFailed: (why: string) => void }) => {
    const [p, setP] = useState(payment);
    const approval = payment.method === "COMPLIMENTARY";
    // Ask the server every 3 seconds. The server checks with the provider; repeating never issues two tickets.
    useEffect(() => {
        let live = true;
        const tick = async () => {
            const r = await ticketingService.checkPayment(payment.id);
            if (!live || !r.success) return;
            setP(r.data.payment);
            if (r.data.payment.status === "SUCCESS" && r.data.bookings.every((b) => b.status === "CONFIRMED")) onPaid(r.data.bookings);
            else if (r.data.payment.status === "FAILED") onFailed(r.data.payment.failureReason || (approval ? "The station master refused the free ticket." : "The payment failed."));
            else if (r.data.bookings.some((b) => b.status === "CANCELLED")) onFailed("The hold ran out before the payment arrived. Any money received will be refunded by finance.");
        };
        const t = setInterval(tick, 3000);
        return () => { live = false; clearInterval(t); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [payment.id]);
    return (
        <Card title={approval ? "Waiting for approval" : "Waiting for Mobile Money"}>
            <div className="flex items-start gap-3 p-4 text-sm" role="status">
                <Loader2 className="mt-0.5 h-5 w-5 animate-spin text-[#ea690c]" />
                <div className="space-y-1">
                    {approval
                        ? <p>A station master has been asked to approve this free ticket. It is issued as soon as they do.</p>
                        : <p>A prompt for {money(p.amount)} was sent to <strong>{p.payerPhone}</strong> ({p.network}). Ask the passenger to enter their PIN.</p>}
                    <p className="text-xs text-[#6b7280]">The seats stay held while you wait.</p>
                </div>
            </div>
        </Card>
    );
};

// ── 4. Ticket issued ────────────────────────────────────────────
const DoneStep = ({ bookings: first, change, view, operatorName, onNext }: { bookings: Booking[]; change: number | null; view: TripView; operatorName: string; onNext: () => void }) => {
    const [bookings, setBookings] = useState(first);
    const { busy, run } = useSubmit();
    const { showToast } = useToast();
    const slips: SlipData[] = useMemo(() => bookings.map((b) => ({ booking: b, trip: view.trip, route: view.route, vehicleReg: view.vehicle?.regNumber, numbering: view.layout?.numbering, operatorName })), [bookings, view, operatorName]);

    const print = async () => {
        const out: Booking[] = [];
        for (const b of bookings) {
            const r = await run(() => ticketingService.printTicket(b.id), showToast);
            if (!r) return;
            out.push(r.booking);
        }
        setBookings(out);
        // Let React draw the updated slips before the print dialog takes a snapshot of the page.
        setTimeout(() => window.print(), 50);
    };
    const sms = async () => {
        for (const b of bookings) await run(() => ticketingService.smsTicket(b.id), showToast);
        showToast("Ticket sent by SMS", "success");
    };
    return (
        <Card title={`Ticket${bookings.length > 1 ? "s" : ""} issued`} actions={<>
            <Btn small onClick={print} disabled={busy}><Printer className="h-4 w-4" />Print</Btn>
            <Btn small kind="outline" onClick={sms} disabled={busy}><MessageSquare className="h-4 w-4" />Send SMS again</Btn>
            <Btn small kind="outline" onClick={onNext}>Sell another</Btn>
        </>}>
            <div className="space-y-3 p-4">
                {change != null && <p className="text-base">Give change: <strong>{money(change)}</strong></p>}
                <p className="text-sm text-[#6b7280]">The ticket was also sent to the passenger by SMS.</p>
                <PrintableTickets slips={slips} />
            </div>
        </Card>
    );
};

