/**
 * The public bus booking site (passenger US-01 to US-08), at /book and /book/manage. No account needed.
 *
 * Flow: search → compare trips → pick seats → passenger details and the full price → pay by Mobile Money or
 * card → ticket with QR code. "Manage a booking" finds a ticket by its reference and phone number.
 *
 * Built mobile-first: most passengers book on a phone. It uses the same seat list as the counter, so a seat shown
 * free can still be taken a moment later; the server's answer decides, and the page says so plainly.
 */
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { Bus, Loader2, Printer, Search } from "lucide-react";
import { publicBookingService as api, type PublicHold, type PublicOffer, type PublicTicket } from "../../services/publicBookingService";
import { TICKETING_LIVE, stopTime, type Booking, type Passenger } from "../../utils/ticketingRules";
import { PrintableTickets, type SlipData } from "../Ticketing/TicketSlip";

const money = (n: number) => `GHS ${n.toFixed(2)}`;
const time = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const day = (t: number) => new Date(t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// ── Small building blocks (the staff UI kit is styled for the back office; passengers get bigger targets) ──
const inputCls = "mt-1 block w-full rounded-xl border border-gray-300 bg-white px-3 py-3 text-base focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20";
const FieldBox = ({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) => (
    <label className="block text-sm">
        <span className="font-medium text-gray-800">{label}</span>
        {children}
        {hint && !error && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
        {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
);
const Button = ({ children, onClick, type = "button", disabled, kind = "primary" }: { children: ReactNode; onClick?: () => void; type?: "button" | "submit"; disabled?: boolean; kind?: "primary" | "outline" | "danger" }) => (
    <button type={type} onClick={onClick} disabled={disabled}
        className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold disabled:opacity-50 ${kind === "primary" ? "bg-emerald-700 text-white hover:bg-emerald-800" : kind === "danger" ? "bg-red-600 text-white hover:bg-red-700" : "border border-gray-300 bg-white text-gray-800 hover:bg-gray-50"}`}>{children}</button>
);
const Panel = ({ title, children }: { title?: ReactNode; children: ReactNode }) => (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">{title && <h2 className="mb-4 text-lg font-semibold text-gray-900">{title}</h2>}{children}</section>
);
const Alert = ({ children, tone = "red" }: { children: ReactNode; tone?: "red" | "amber" | "green" }) => (
    <div role="alert" className={`rounded-xl px-4 py-3 text-sm ${tone === "red" ? "bg-red-50 text-red-800" : tone === "amber" ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900"}`}>{children}</div>
);

const Shell = ({ children }: { children: ReactNode }) => (
    <div className="min-h-screen bg-gray-50">
        <header className="border-b bg-white">
            <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
                <Link to="/book" className="flex items-center gap-2 text-lg font-bold text-emerald-800"><Bus className="h-6 w-6" />Bus tickets</Link>
                <Link to="/book/manage" className="ml-auto text-sm font-medium text-emerald-800 underline">Manage a booking</Link>
            </div>
        </header>
        <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">{children}</main>
    </div>
);

export const PublicBooking = () => {
    const { pathname } = useLocation();
    // Hidden on the live site until the ticketing backend is ready, like the staff hub.
    if (!TICKETING_LIVE) return <Navigate to="/" replace />;
    return <Shell>{pathname.startsWith("/book/manage") ? <ManageBooking /> : <BookFlow />}</Shell>;
};

// ── Booking ─────────────────────────────────────────────────────
type Step =
    | { at: "search" }
    | { at: "seats"; offer: PublicOffer; n: number }
    | { at: "details"; offer: PublicOffer; hold: PublicHold }
    | { at: "paying"; offer: PublicOffer; hold: PublicHold; paymentId: string; method: "MOMO" | "CARD" }
    | { at: "done"; tickets: PublicTicket[] };

const BookFlow = () => {
    const [step, setStep] = useState<Step>({ at: "search" });
    const [people, setPeople] = useState<Passenger[]>([]);
    return (
        <>
            {step.at === "search" && <SearchStep onPick={(offer, n) => setStep({ at: "seats", offer, n })} />}
            {step.at === "seats" && <SeatStep offer={step.offer} n={step.n} onBack={() => setStep({ at: "search" })}
                onHeld={(hold) => { setPeople(hold.bookingIds.map(() => ({ name: "", phone: "", email: "" }))); setStep({ at: "details", offer: step.offer, hold }); }} />}
            {step.at === "details" && <DetailsStep offer={step.offer} hold={step.hold} people={people} setPeople={setPeople}
                onBack={() => { api.release(step.hold.bookingIds); setStep({ at: "seats", offer: step.offer, n: step.hold.bookingIds.length }); }}
                onPaying={(paymentId, method) => setStep({ ...step, at: "paying", paymentId, method })} />}
            {step.at === "paying" && <PayingStep id={step.paymentId} method={step.method} onDone={(tickets) => setStep({ at: "done", tickets })}
                onFailed={() => setStep({ at: "details", offer: step.offer, hold: step.hold })} />}
            {step.at === "done" && <TicketsView tickets={step.tickets} heading="You're booked" />}
        </>
    );
};

const SearchStep = ({ onPick }: { onPick: (o: PublicOffer, n: number) => void }) => {
    const [stops, setStops] = useState<string[]>([]);
    const [q, setQ] = useState({ from: "", to: "", date: today(), passengers: 1 });
    const [offers, setOffers] = useState<PublicOffer[] | null>(null);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => { api.stops().then((r) => r.success && setStops(r.data)); }, []);
    const find = async () => {
        setBusy(true); setError(null); setErrors({});
        const r = await api.search(q);
        setBusy(false);
        if (r.success) setOffers(r.data); else { setErrors(r.fieldErrors ?? {}); setError(r.fieldErrors ? null : r.message); }
    };
    return (
        <>
            <Panel title="Where are you going?">
                <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); find(); }}>
                    <datalist id="book-stops">{stops.map((s) => <option key={s} value={s} />)}</datalist>
                    <FieldBox label="From" error={errors.from}><input className={inputCls} list="book-stops" value={q.from} onChange={(e) => setQ({ ...q, from: e.target.value })} /></FieldBox>
                    <FieldBox label="To" error={errors.to}><input className={inputCls} list="book-stops" value={q.to} onChange={(e) => setQ({ ...q, to: e.target.value })} /></FieldBox>
                    <FieldBox label="Date" error={errors.date}><input className={inputCls} type="date" min={today()} value={q.date} onChange={(e) => setQ({ ...q, date: e.target.value })} /></FieldBox>
                    <FieldBox label="Passengers" error={errors.passengers}><input className={inputCls} type="number" min={1} max={6} value={q.passengers} onChange={(e) => setQ({ ...q, passengers: Math.max(1, Number(e.target.value) || 1) })} /></FieldBox>
                    <div className="sm:col-span-2"><Button type="submit" disabled={busy}><Search className="h-5 w-5" />Find buses</Button></div>
                </form>
            </Panel>
            {error && <Alert>{error}</Alert>}
            {offers && (offers.length === 0 ? <Alert tone="amber">No buses with seats for this journey on that day. Try another date.</Alert> : (
                <ul className="space-y-3" aria-label="Buses">
                    {offers.map((o) => (
                        <li key={o.tripId}>
                            <article className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm" aria-label={`${o.operatorName} at ${time(o.boardingAt)}`} style={{ borderLeft: `6px solid ${o.brandColour ?? "#047857"}` }}>
                                <div className="flex flex-wrap items-baseline gap-x-3">
                                    <span className="text-2xl font-bold">{time(o.boardingAt)}</span>
                                    <span className="font-medium">{o.operatorName}</span>
                                    <span className="ml-auto text-xl font-bold">{money(o.fare)}</span>
                                </div>
                                <p className="mt-1 text-sm text-gray-600">Board at {o.boardingPoint} · report by {time(o.reportBy)} · get off at {o.dropPoint}</p>
                                <p className="text-sm text-gray-600">{o.seatsFree} seats left{o.numbering === "UNASSIGNED" ? " · sit anywhere" : ""} · + {money(o.fee)} booking fee per seat</p>
                                <div className="mt-3"><Button onClick={() => onPick(o, q.passengers)}>Choose</Button></div>
                            </article>
                        </li>
                    ))}
                </ul>
            ))}
        </>
    );
};

const SeatStep = ({ offer, n, onBack, onHeld }: { offer: PublicOffer; n: number; onBack: () => void; onHeld: (h: PublicHold) => void }) => {
    const [plan, setPlan] = useState<Awaited<ReturnType<typeof api.seats>> | null>(null);
    const [picked, setPicked] = useState<string[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const load = () => api.seats(offer.tripId).then(setPlan);
    useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [offer.tripId]);
    const numbered = offer.numbering === "NUMBERED";
    const free = useMemo(() => new Set(plan?.success ? plan.data.seats.filter((s) => s.free).map((s) => s.label) : []), [plan]);
    const toggle = (l: string) => setPicked((p) => (p.includes(l) ? p.filter((x) => x !== l) : p.length < n ? [...p, l] : p));
    const hold = async () => {
        setBusy(true); setError(null);
        const r = await api.hold({ tripId: offer.tripId, fromStopId: offer.fromStopId, toStopId: offer.toStopId, ...(numbered ? { seats: picked } : { count: n }) });
        setBusy(false);
        if (r.success) onHeld(r.data);
        else { setError(r.message); setPicked([]); load(); }
    };
    return (
        <Panel title={`${offer.operatorName}, ${day(offer.boardingAt)} at ${time(offer.boardingAt)}`}>
            {!plan ? <Loader2 className="h-6 w-6 animate-spin" /> : !numbered ? (
                <p className="mb-4 text-sm">This bus has no seat numbers: you sit in any free seat. We'll keep {n} seat{n > 1 ? "s" : ""} for you.</p>
            ) : plan.success && plan.data.layout ? (
                <div className="mb-4">
                    <p className="mb-2 text-sm">Pick {n} seat{n > 1 ? "s" : ""}. {picked.length ? `Chosen: ${picked.join(", ")}` : ""}</p>
                    <div className="inline-block rounded-xl border bg-gray-50 p-3">
                        <div className="mb-2 text-center text-[10px] uppercase tracking-wider text-gray-500">Front</div>
                        {plan.data.layout.rows.map((row, i) => (
                            <div key={i} className="mb-1 flex gap-1">
                                {row.map((c, j) => c.kind !== "SEAT" ? <div key={j} className="h-10 w-10" /> : (
                                    <button key={j} type="button" disabled={!free.has(c.label)} onClick={() => toggle(c.label)} aria-pressed={picked.includes(c.label)}
                                        aria-label={`Seat ${c.label}, ${picked.includes(c.label) ? "chosen" : free.has(c.label) ? "free" : "taken"}`}
                                        className={`h-10 w-10 rounded-lg border text-sm font-medium ${picked.includes(c.label) ? "border-emerald-700 bg-emerald-700 text-white" : free.has(c.label) ? "border-emerald-400 bg-white" : "cursor-not-allowed border-gray-200 bg-gray-200 text-gray-400"}`}>{c.label}</button>
                                ))}
                            </div>
                        ))}
                    </div>
                </div>
            ) : <Alert>Couldn't load the seats. Go back and try again.</Alert>}
            {error && <div className="mb-3"><Alert>{error}</Alert></div>}
            <div className="flex flex-wrap gap-2">
                <Button kind="outline" onClick={onBack}>Back</Button>
                <Button onClick={hold} disabled={busy || (numbered && picked.length !== n)}>Continue</Button>
            </div>
        </Panel>
    );
};

const DetailsStep = ({ offer, hold, people, setPeople, onBack, onPaying }: {
    offer: PublicOffer; hold: PublicHold; people: Passenger[]; setPeople: (p: Passenger[]) => void; onBack: () => void; onPaying: (id: string, m: "MOMO" | "CARD") => void;
}) => {
    const [method, setMethod] = useState<"MOMO" | "CARD">("MOMO");
    const [momo, setMomo] = useState({ payerPhone: "", network: "MTN" });
    const [agree, setAgree] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [now, setNow] = useState(Date.now());
    useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
    const left = Math.max(0, hold.holdExpiresAt - now);
    const n = hold.bookingIds.length;
    const total = (hold.fare + hold.fee) * n;
    const set = (i: number, k: keyof Passenger, v: string) => setPeople(people.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
    const pay = async () => {
        setBusy(true); setError(null); setErrors({});
        const r = await api.pay({ bookingIds: hold.bookingIds, passengers: people, method, ...(method === "MOMO" ? { payerPhone: momo.payerPhone || people[0]?.phone, network: momo.network } : {}) });
        setBusy(false);
        if (r.success) onPaying(r.data.paymentId, method); else { setErrors(r.fieldErrors ?? {}); setError(r.message); }
    };
    if (left === 0) return <Panel title="Your seats were released"><p className="mb-4 text-sm">We keep seats for a few minutes while you pay, and the time ran out. Please choose again.</p><Button onClick={onBack}>Choose seats again</Button></Panel>;
    return (
        <Panel title="Passenger details and payment">
            <p className="mb-4 text-sm text-amber-800">Seats kept for {Math.floor(left / 60000)}:{String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}</p>
            <div className="space-y-4">
                {hold.bookingIds.map((id, i) => (
                    <fieldset key={id} className="grid gap-3 rounded-xl border p-3 sm:grid-cols-2">
                        <legend className="px-1 text-sm font-semibold">{hold.seats[i] && hold.numbering === "NUMBERED" ? `Seat ${hold.seats[i]}` : `Passenger ${i + 1}`}</legend>
                        <FieldBox label="Full name" error={errors[`${i}.name`]}><input className={inputCls} autoComplete="name" value={people[i]?.name ?? ""} onChange={(e) => set(i, "name", e.target.value)} /></FieldBox>
                        <FieldBox label="Phone number" hint="Your ticket comes by SMS" error={errors[`${i}.phone`]}><input className={inputCls} inputMode="tel" autoComplete="tel" value={people[i]?.phone ?? ""} onChange={(e) => set(i, "phone", e.target.value)} /></FieldBox>
                        {/* The other details are the ones the bus company asks for. */}
                        {hold.passengerFields.nextOfKinPhone !== "OFF" && <FieldBox label={`Next of kin phone${hold.passengerFields.nextOfKinPhone === "OPTIONAL" ? " (optional)" : ""}`} error={errors[`${i}.nextOfKinPhone`]}><input className={inputCls} inputMode="tel" value={people[i]?.nextOfKinPhone ?? ""} onChange={(e) => set(i, "nextOfKinPhone", e.target.value)} /></FieldBox>}
                        {hold.passengerFields.idNumber !== "OFF" && <FieldBox label={`ID number${hold.passengerFields.idNumber === "OPTIONAL" ? " (optional)" : ""}`} hint="Ghana Card or passport" error={errors[`${i}.idNumber`]}><input className={inputCls} value={people[i]?.idNumber ?? ""} onChange={(e) => set(i, "idNumber", e.target.value)} /></FieldBox>}
                        {i === 0 && hold.passengerFields.email !== "OFF" && <FieldBox label={`Email${hold.passengerFields.email === "OPTIONAL" ? " (optional)" : ""}`} error={errors[`${i}.email`]}><input className={inputCls} type="email" autoComplete="email" value={people[i]?.email ?? ""} onChange={(e) => set(i, "email", e.target.value)} /></FieldBox>}
                    </fieldset>
                ))}

                <div className="rounded-xl bg-gray-50 p-4 text-sm" aria-label="Price">
                    <div className="flex justify-between"><span>Fare × {n}</span><span>{money(hold.fare * n)}</span></div>
                    <div className="flex justify-between"><span>Booking fee × {n}</span><span>{money(hold.fee * n)}</span></div>
                    <div className="mt-2 flex justify-between border-t pt-2 text-base font-bold"><span>Total to pay</span><span>{money(total)}</span></div>
                </div>
                <div className="text-sm">
                    <p className="font-semibold">Cancellation and changes</p>
                    <ul className="ml-5 list-disc text-gray-700">{offer.conditions.map((c) => <li key={c}>{c}</li>)}</ul>
                </div>

                <div className="space-y-3" role="radiogroup" aria-label="Pay with">
                    <label className="flex items-center gap-2 text-base"><input type="radio" name="pay" checked={method === "MOMO"} onChange={() => setMethod("MOMO")} className="h-5 w-5 accent-emerald-700" />Mobile Money</label>
                    {method === "MOMO" && (
                        <div className="grid gap-3 sm:grid-cols-2">
                            <FieldBox label="Mobile Money number" hint="Leave empty to use the first passenger's phone" error={errors.payerPhone}><input className={inputCls} inputMode="tel" value={momo.payerPhone} onChange={(e) => setMomo({ ...momo, payerPhone: e.target.value })} /></FieldBox>
                            <FieldBox label="Network" error={errors.network}><select className={inputCls} value={momo.network} onChange={(e) => setMomo({ ...momo, network: e.target.value })}><option value="MTN">MTN</option><option value="TELECEL">Telecel</option><option value="AIRTELTIGO">AirtelTigo</option></select></FieldBox>
                        </div>
                    )}
                    <label className="flex items-center gap-2 text-base"><input type="radio" name="pay" checked={method === "CARD"} onChange={() => setMethod("CARD")} className="h-5 w-5 accent-emerald-700" />Bank card</label>
                </div>
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 accent-emerald-700" />I've read the price and the cancellation rules.</label>
                {error && <Alert>{error}</Alert>}
                <div className="flex flex-wrap gap-2">
                    <Button kind="outline" onClick={onBack}>Back</Button>
                    <Button onClick={pay} disabled={busy || !agree}>Pay {money(total)}</Button>
                </div>
            </div>
        </Panel>
    );
};

const PayingStep = ({ id, method, onDone, onFailed }: { id: string; method: "MOMO" | "CARD"; onDone: (t: PublicTicket[]) => void; onFailed: () => void }) => {
    const [failed, setFailed] = useState<string | null>(null);
    useEffect(() => {
        let live = true;
        const t = setInterval(async () => {
            const r = await api.checkPayment(id);
            if (!live || !r.success) return;
            if (r.data.status === "SUCCESS" && r.data.tickets.length) { clearInterval(t); onDone(r.data.tickets); }
            else if (r.data.status === "FAILED" || r.data.failureReason) { clearInterval(t); setFailed(r.data.failureReason || "The payment didn't go through."); }
        }, 2000);
        return () => { live = false; clearInterval(t); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);
    if (failed) return <Panel title="Payment didn't go through"><div className="space-y-3"><Alert>{failed}</Alert><Button onClick={onFailed}>Try again</Button></div></Panel>;
    return (
        <Panel title={method === "MOMO" ? "Approve the payment on your phone" : "Completing your card payment"}>
            <p role="status" className="flex items-center gap-2 text-base"><Loader2 className="h-5 w-5 animate-spin text-emerald-700" />{method === "MOMO" ? "Enter your Mobile Money PIN when the prompt appears. Keep this page open." : "Waiting for your bank to confirm. Keep this page open."}</p>
        </Panel>
    );
};

/** The passenger's tickets, with QR codes, ready to show or print (passenger US-05). */
const TicketsView = ({ tickets, heading }: { tickets: PublicTicket[]; heading: string }) => {
    const slips: SlipData[] = tickets.map((t) => ({
        // The slip is shared with the counter. A passenger's own ticket has every field it prints.
        booking: { ...t.booking, id: t.booking.ref, printCount: 1, soldBy: null } as unknown as Booking,
        trip: t.trip, route: t.route, vehicleReg: t.vehicleReg, numbering: t.numbering, operatorName: t.operatorName,
    }));
    return (
        <Panel title={heading}>
            <div className="space-y-4">
                <Alert tone="green">Your ticket{tickets.length > 1 ? "s were" : " was"} sent by SMS to {tickets[0].booking.passenger.phone}. Keep the reference: <strong className="font-mono">{tickets.map((t) => t.booking.ref).join(", ")}</strong></Alert>
                <PrintableTickets slips={slips} />
                <Button kind="outline" onClick={() => window.print()}><Printer className="h-5 w-5" />Print or save as PDF</Button>
            </div>
        </Panel>
    );
};

// ── Manage a booking ────────────────────────────────────────────
const ManageBooking = () => {
    const [q, setQ] = useState({ ref: "", phone: "" });
    const [t, setT] = useState<PublicTicket | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [mode, setMode] = useState<"cancel" | "change" | null>(null);
    const find = async () => {
        setBusy(true); setError(null);
        const r = await api.find(q.ref, q.phone);
        setBusy(false);
        if (r.success) setT(r.data); else { setT(null); setError(r.message); }
    };
    return (
        <>
            <Panel title="Find your booking">
                <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); find(); }}>
                    <FieldBox label="Ticket reference"><input className={inputCls} value={q.ref} onChange={(e) => setQ({ ...q, ref: e.target.value })} placeholder="TK-AB12CD-7" /></FieldBox>
                    <FieldBox label="Phone number used to book"><input className={inputCls} inputMode="tel" value={q.phone} onChange={(e) => setQ({ ...q, phone: e.target.value })} /></FieldBox>
                    <div className="sm:col-span-2"><Button type="submit" disabled={busy}>Find booking</Button></div>
                </form>
            </Panel>
            {error && <Alert>{error}</Alert>}
            {t && (
                <>
                    <Panel title={`${t.operatorName}: ${t.route.stops.find((s) => s.id === t.booking.fromStopId)?.name} to ${t.route.stops.find((s) => s.id === t.booking.toStopId)?.name}`}>
                        <dl className="grid grid-cols-[130px_1fr] gap-y-1 text-sm">
                            <dt className="text-gray-500">Status</dt><dd className="font-semibold">{t.booking.status === "CONFIRMED" ? "Valid" : t.booking.status === "BOARDED" ? "Used" : t.booking.status === "CANCELLED" ? "Cancelled" : "Missed"}{t.booking.issue === "TRIP_CANCELLED" ? ": the bus company cancelled this trip" : ""}</dd>
                            <dt className="text-gray-500">Leaves</dt><dd>{day(t.trip.departureAt)} at {time(stopTime(t.trip, t.route.stops.find((s) => s.id === t.booking.fromStopId)!))}{t.trip.delayMinutes ? ` (delayed ${t.trip.delayMinutes} min)` : ""}</dd>
                            <dt className="text-gray-500">Seat</dt><dd>{t.numbering === "UNASSIGNED" ? "Any free seat" : t.booking.seatLabel ?? "—"}</dd>
                            <dt className="text-gray-500">Passenger</dt><dd>{t.booking.passenger.name}</dd>
                            {t.refunds.map((r, i) => <Fragment key={i}><dt className="text-gray-500">Refund</dt><dd>{money(r.amount)}: {r.status === "PENDING" ? "being processed" : r.status.toLowerCase()}</dd></Fragment>)}
                        </dl>
                        {t.booking.status === "CONFIRMED" && (
                            <div className="mt-4 flex flex-wrap gap-2">
                                <Button kind="outline" onClick={() => setMode("change")}>Change trip</Button>
                                <Button kind="danger" onClick={() => setMode("cancel")}>Cancel booking</Button>
                            </div>
                        )}
                    </Panel>
                    {mode === "cancel" && <CancelPanel t={t} phone={q.phone} onDone={(x) => { setT(x); setMode(null); }} onClose={() => setMode(null)} />}
                    {mode === "change" && <ChangePanel t={t} phone={q.phone} onDone={(x) => { setT(x); setMode(null); }} onClose={() => setMode(null)} />}
                    {(t.booking.status === "CONFIRMED") && !mode && <TicketsView tickets={[t]} heading="Your ticket" />}
                </>
            )}
        </>
    );
};

const CancelPanel = ({ t, phone, onDone, onClose }: { t: PublicTicket; phone: string; onDone: (t: PublicTicket) => void; onClose: () => void }) => {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const go = async () => { setBusy(true); const r = await api.cancel(t.booking.ref, phone); setBusy(false); if (r.success) onDone(r.data); else setError(r.message); };
    return (
        <Panel title="Cancel this booking?">
            <div className="space-y-3 text-sm">
                <p>{t.refundIfCancelled > 0 ? <>You'll get <strong>{money(t.refundIfCancelled)}</strong> back to the way you paid. Refunds are checked by the bus company first.</> : "This close to departure the rules give no refund."}</p>
                {error && <Alert>{error}</Alert>}
                <div className="flex gap-2"><Button kind="outline" onClick={onClose}>Keep booking</Button><Button kind="danger" onClick={go} disabled={busy}>Cancel booking</Button></div>
            </div>
        </Panel>
    );
};

const ChangePanel = ({ t, phone, onDone, onClose }: { t: PublicTicket; phone: string; onDone: (t: PublicTicket) => void; onClose: () => void }) => {
    const from = t.route.stops.find((s) => s.id === t.booking.fromStopId)!.name, to = t.route.stops.find((s) => s.id === t.booking.toStopId)!.name;
    const [date, setDate] = useState(today());
    const [offers, setOffers] = useState<PublicOffer[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => { api.search({ from, to, date, passengers: 1 }).then((r) => setOffers(r.success ? r.data.filter((o) => o.routeId === t.route.id && o.tripId !== t.trip.id) : [])); }, [date, from, to, t.route.id, t.trip.id]);
    const fee = t.booking.issue === "TRIP_CANCELLED" ? 0 : t.change.ok ? t.change.fee : 0;
    const go = async (tripId: string) => { const r = await api.reschedule(t.booking.ref, phone, tripId); if (r.success) onDone(r.data); else setError(r.message); };
    if (!t.change.ok && t.booking.issue !== "TRIP_CANCELLED") return <Panel title="Change trip"><div className="space-y-3"><Alert tone="amber">{t.change.message}</Alert><Button kind="outline" onClick={onClose}>Back</Button></div></Panel>;
    return (
        <Panel title="Change to another trip">
            <div className="space-y-3 text-sm">
                <p>{fee ? `Changing costs ${money(fee)}, charged by Mobile Money to ${phone}.` : "Changing is free because the bus company cancelled your trip."}</p>
                <FieldBox label="New date"><input className={inputCls} type="date" min={today()} value={date} onChange={(e) => setDate(e.target.value)} /></FieldBox>
                {offers === null ? <Loader2 className="h-5 w-5 animate-spin" /> : offers.length === 0 ? <p>No other buses with seats on this day.</p> : (
                    <ul className="space-y-2">{offers.map((o) => <li key={o.tripId} className="flex items-center gap-3"><span className="font-semibold">{time(o.boardingAt)}</span><span>{o.seatsFree} seats</span><Button onClick={() => go(o.tripId)}>Move here</Button></li>)}</ul>
                )}
                {error && <Alert>{error}</Alert>}
                <Button kind="outline" onClick={onClose}>Back</Button>
            </div>
        </Panel>
    );
};
