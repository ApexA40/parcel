/**
 * Trips and loading (station master US-01 to US-06).
 *
 * /ticketing/trips lists a day's trips at your terminal; /ticketing/trips?trip=<id> opens one trip with its live
 * seat board, manifest and history. The seat board reloads every 15 seconds, so counter and online sales show up
 * without refreshing.
 */
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Download, Plus } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { useStation } from "../../contexts/StationContext";
import { Btn, Card, Empty, ErrorNote, Field, Input, Loading, Modal, Pill, Select, Stat, Table, TextArea, dayTime, localDate, money, time, useLoad, useSubmit, type Tone } from "../Fleet/fleetUi";
import { ticketingService, type Result, type TripRow, type TripView } from "../../services/ticketingService";
import {
    BOOKING_ISSUE_LABEL, TRIP_STATUS_LABEL, expectedDeparture, licenceState, rolesOf, seatCounts,
    type Booking, type Route, type TransportDriver, type Trip, type TripSeat, type TripStatus, type Vehicle,
} from "../../utils/ticketingRules";
import { BOOKING_TONE, BOOKING_WORD, SEAT_WORD, SeatBoard, SeatLegend } from "./ticketingUi";

const STATUS_TONE: Record<TripStatus, Tone> = { PLANNED: "gray", BOARDING: "blue", DEPARTED: "amber", ARRIVED: "green", CANCELLED: "red" };

/** Station masters and admins change trips; everyone else in the hub only looks. */
const useCanManage = () => {
    const { currentUser } = useStation();
    const roles = rolesOf(currentUser);
    return roles.includes("STATION_MASTER") || roles.includes("ADMIN") || roles.includes("SUPER_ADMIN");
};

export const TicketingTrips = () => {
    const [params] = useSearchParams();
    const id = params.get("trip");
    return id ? <TripDetail id={id} /> : <TripList />;
};

// ── The day's trips ─────────────────────────────────────────────
const loadList = async (date: string): Promise<Result<{ trips: TripRow[]; routes: Route[]; vehicles: Vehicle[]; drivers: TransportDriver[] }>> => {
    const [t, r, v, d] = await Promise.all([ticketingService.listTrips({ date }), ticketingService.listRoutes(), ticketingService.listVehicles(), ticketingService.listDrivers()]);
    if (!t.success) return t;
    if (!r.success) return r;
    if (!v.success) return v;
    if (!d.success) return d;
    return { success: true, data: { trips: t.data, routes: r.data, vehicles: v.data, drivers: d.data } };
};

const TripList = () => {
    const [date, setDate] = useState(localDate());
    const { data, error, loading, reload } = useLoad(() => loadList(date), [date]);
    const [adding, setAdding] = useState(false);
    const canManage = useCanManage();
    const { busy, run } = useSubmit();
    const { showToast } = useToast();

    const generate = async () => {
        const r = await run(() => ticketingService.generateTrips(date), showToast);
        if (r) { showToast(r.created ? `${r.created} trip${r.created > 1 ? "s" : ""} created from the schedules` : "Every scheduled trip for this day already exists", "success"); reload(); }
    };
    const queue = (data?.trips ?? []).filter((t) => t.kind === "FILL_AND_GO" && (t.status === "PLANNED" || t.status === "BOARDING") && t.queuePosition).sort((a, b) => a.queuePosition! - b.queuePosition!);

    return (
        <div className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">
            <div className="flex flex-wrap items-end gap-3">
                <Field label="Day" className="w-48"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
                {canManage && <>
                    <Btn kind="outline" onClick={generate} disabled={busy}>Create trips from schedules</Btn>
                    <Btn onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Extra trip</Btn>
                </>}
            </div>
            {loading && !data ? <Loading /> : error || !data ? <ErrorNote message={error ?? "Couldn't load the trips."} onRetry={reload} /> : <>
                {queue.length > 0 && (
                    <Card title="Fill-and-go loading queue">
                        <ol className="divide-y divide-[#eef0f2]">
                            {queue.map((t) => (
                                <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
                                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-xs font-semibold text-amber-900">{t.queuePosition}</span>
                                    <span>{data.routes.find((r) => r.id === t.routeId)?.name}</span>
                                    <span className="text-[#6b7280]">{data.vehicles.find((v) => v.id === t.vehicleId)?.regNumber ?? "No bus yet"}</span>
                                    <Pill tone="blue">{seatCounts(t.seats).SOLD + seatCounts(t.seats).BOARDED} of {t.seats.length} sold</Pill>
                                    <Link to={`/ticketing/trips?trip=${t.id}`} className="ml-auto text-xs font-medium text-[#ea690c] hover:underline">Open</Link>
                                </li>
                            ))}
                        </ol>
                    </Card>
                )}
                <Card title={`Trips on ${new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}`}>
                    {data.trips.length === 0 ? <Empty>No trips on this day yet. {canManage && "Create them from the schedules."}</Empty> : (
                        <Table head={["Departs", "Route", "Bus", "Driver", "Seats", "Status", ""]}>
                            {data.trips.map((t) => {
                                const c = seatCounts(t.seats);
                                const route = data.routes.find((r) => r.id === t.routeId);
                                return (
                                    <tr key={t.id}>
                                        <td className="px-3 py-2">
                                            <span className="font-mono">{time(t.departureAt)}</span>
                                            {t.delayMinutes > 0 && <span className="ml-1 text-xs text-red-600">now {time(expectedDeparture(t))}</span>}
                                            {t.kind === "FILL_AND_GO" && <div className="text-xs text-amber-700">Fill and go</div>}
                                        </td>
                                        <td className="px-3 py-2">{route?.code}<div className="text-xs text-[#6b7280]">{route?.name}</div></td>
                                        <td className="px-3 py-2">{data.vehicles.find((v) => v.id === t.vehicleId)?.regNumber ?? <Pill tone="amber">No bus</Pill>}</td>
                                        <td className="px-3 py-2">{data.drivers.find((d) => d.id === t.driverId)?.name ?? <Pill tone="amber">No driver</Pill>}</td>
                                        <td className="px-3 py-2 text-xs">{t.seats.length ? <>{c.SOLD + c.BOARDED} sold, {c.HELD} held, {c.AVAILABLE} free</> : "—"}</td>
                                        <td className="px-3 py-2">
                                            <Pill tone={STATUS_TONE[t.status]}>{TRIP_STATUS_LABEL[t.status]}</Pill>
                                            {t.conflicts > 0 && <Pill tone="red">{t.conflicts} to sort out</Pill>}
                                        </td>
                                        <td className="px-3 py-2 text-right"><Link to={`/ticketing/trips?trip=${t.id}`} className="text-xs font-medium text-[#ea690c] hover:underline">Open<span className="sr-only"> {route?.code} {time(t.departureAt)}</span></Link></td>
                                    </tr>
                                );
                            })}
                        </Table>
                    )}
                </Card>
            </>}
            {adding && data && <AddTrip routes={data.routes.filter((r) => r.active)} date={date} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />}
        </div>
    );
};

const AddTrip = ({ routes, date, onClose, onSaved }: { routes: Route[]; date: string; onClose: () => void; onSaved: () => void }) => {
    const [f, setF] = useState({ routeId: "", kind: "SCHEDULED" as Trip["kind"], time: "12:00" });
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const submit = async () => {
        const departureAt = new Date(`${date}T${f.time}:00`).getTime();
        if (await run(() => ticketingService.createTrip({ routeId: f.routeId, kind: f.kind, departureAt }), showToast, "Trip added")) onSaved();
    };
    return (
        <Modal title="Add an extra trip" subtitle="For a departure that isn't on the schedules, such as a busy holiday." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy}>Add trip</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Route" error={errors.routeId} className="sm:col-span-2">
                    <Select value={f.routeId} onChange={(e) => setF({ ...f, routeId: e.target.value })}>
                        <option value="">Pick a route</option>
                        {routes.map((r) => <option key={r.id} value={r.id}>{r.code}: {r.name}</option>)}
                    </Select>
                </Field>
                <Field label="Kind">
                    <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Trip["kind"] })}>
                        <option value="SCHEDULED">Fixed departure time</option><option value="FILL_AND_GO">Fill and go</option>
                    </Select>
                </Field>
                <Field label="Time" error={errors.departureAt}><Input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>
            </div>
        </Modal>
    );
};

// ── One trip ────────────────────────────────────────────────────
type Dialog = "assign" | "sales" | "delay" | "cancel" | "depart" | { seat: TripSeat } | { move: Booking } | null;

const TripDetail = ({ id }: { id: string }) => {
    const { data, error, loading, reload, setData } = useLoad(() => ticketingService.getTrip(id), [id]);
    const [dialog, setDialog] = useState<Dialog>(null);
    const canManage = useCanManage();
    const { busy, run } = useSubmit();
    const { showToast } = useToast();

    // The live seat board: reload every 15 seconds while the page is open and no dialog is up.
    useEffect(() => {
        if (dialog) return;
        const t = window.setInterval(reload, 15_000);
        return () => window.clearInterval(t);
    }, [reload, dialog]);

    if (loading && !data) return <div className="p-4 sm:p-6"><Loading /></div>;
    if (error || !data) return <div className="p-4 sm:p-6"><ErrorNote message={error ?? "Couldn't load the trip."} onRetry={reload} /></div>;
    const { trip, route, vehicle, driver, layout, bookings, conflicts, blockers } = data;
    const c = seatCounts(trip.seats);
    const open = trip.status === "PLANNED" || trip.status === "BOARDING";
    const done = (v: TripView | null, message?: string) => { if (v) { setData(v); setDialog(null); if (message) showToast(message, "success"); } };
    const act = async (fn: () => Promise<Result<TripView>>, ok: string) => done(await run(fn, showToast), ok);

    return (
        <div className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">
            <Link to="/ticketing/trips" className="inline-flex items-center gap-1 text-sm text-[#6b7280] hover:text-neutral-900"><ArrowLeft className="h-4 w-4" />All trips</Link>
            <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                    <h1 className="text-xl font-semibold text-neutral-900">{route.name} <span className="font-mono text-base text-[#6b7280]">{time(trip.departureAt)}</span></h1>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[#4b5563]">
                        <Pill tone={STATUS_TONE[trip.status]}>{TRIP_STATUS_LABEL[trip.status]}</Pill>
                        {trip.kind === "FILL_AND_GO" && <Pill tone="amber">Fill and go</Pill>}
                        {trip.delayMinutes > 0 && <Pill tone="red">Delayed {trip.delayMinutes} min, now {time(expectedDeparture(trip))}</Pill>}
                        <span>{dayTime(trip.departureAt)}</span>
                        <span>{trip.salesOpen ? "Sales open" : "Sales closed"}</span>
                    </p>
                </div>
                {canManage && open && (
                    <div className="flex flex-wrap gap-2">
                        <Btn small kind="outline" onClick={() => setDialog("assign")}>Bus and driver</Btn>
                        <Btn small kind="outline" onClick={() => setDialog("sales")}>Sales</Btn>
                        <Btn small kind="outline" onClick={() => setDialog("delay")}>Delay</Btn>
                        <Btn small kind="danger" onClick={() => setDialog("cancel")}>Cancel trip</Btn>
                        {trip.status === "PLANNED" && <Btn small onClick={() => act(() => ticketingService.startBoarding(trip.id), "Boarding started")} disabled={busy}>Start boarding</Btn>}
                        <Btn small onClick={() => setDialog("depart")}>Confirm departure</Btn>
                    </div>
                )}
                {canManage && trip.status === "DEPARTED" && <Btn small onClick={() => act(() => ticketingService.arriveTrip(trip.id), "Arrival recorded")} disabled={busy}>Record arrival</Btn>}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                <Stat label="Bus" value={vehicle?.regNumber ?? "None"} hint={layout ? `${layout.name}, ${layout.capacity} seats` : undefined} tone={vehicle ? undefined : "amber"} />
                <Stat label="Driver" value={driver?.name ?? "None"} tone={driver ? undefined : "amber"} />
                <Stat label="Sold" value={c.SOLD + c.BOARDED} />
                <Stat label="Boarded" value={c.BOARDED} tone="green" />
                <Stat label="Held for payment" value={c.HELD} tone={c.HELD ? "amber" : undefined} />
                <Stat label="Online allowance" value={trip.onlineSeats} hint={`${trip.seats.filter((s) => s.channel === "ONLINE" && s.state !== "AVAILABLE").length} used`} />
            </div>

            {/* The driver's latest delay report. The station master decides whether to change the timetable. */}
            {(() => {
                const r = [...(trip.reports ?? [])].reverse().find((x) => x.kind === "DELAY");
                return r && (trip.status === "PLANNED" || trip.status === "BOARDING" || trip.status === "DEPARTED") ? (
                    <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                        <AlertTriangle className="h-4 w-4" />{r.by} reported a delay of about {r.minutes} min at {time(r.at)}{r.note ? `: ${r.note}` : ""}.
                        {canManage && open && <Btn small kind="outline" onClick={() => setDialog("delay")}>Record a delay</Btn>}
                    </div>
                ) : null;
            })()}
            {conflicts.length > 0 && (
                <Card title={<span className="flex items-center gap-2 text-red-700"><AlertTriangle className="h-4 w-4" />Passengers to sort out ({conflicts.length})</span>}>
                    <Table head={["Ticket", "Passenger", "Phone", "Problem", ""]}>
                        {conflicts.map((b) => (
                            <tr key={b.id}>
                                <td className="px-3 py-2 font-mono text-xs">{b.ref}</td>
                                <td className="px-3 py-2">{b.passenger.name}</td>
                                <td className="px-3 py-2">{b.passenger.phone}</td>
                                <td className="px-3 py-2">{BOOKING_ISSUE_LABEL[b.issue!]}{b.refundDue ? `, ${money(b.refundDue)} refund due if not moved` : ""}</td>
                                <td className="px-3 py-2 text-right">{canManage && <Btn small kind="ghost" onClick={() => setDialog({ move: b })}>Move<span className="sr-only"> {b.passenger.name}</span></Btn>}</td>
                            </tr>
                        ))}
                    </Table>
                </Card>
            )}

            <div className="grid gap-4 lg:grid-cols-[auto_1fr]">
                <Card title="Seat board">
                    <div className="p-4">
                        {!layout ? <Empty>Assign a bus to see its seats.</Empty> : <SeatBoard trip={trip} layout={layout} onSeat={(seat) => setDialog({ seat })} />}
                        <SeatLegend />
                    </div>
                </Card>
                <Card title="Passenger manifest" actions={<Btn small kind="outline" onClick={() => downloadManifest(data)}><Download className="h-4 w-4" />Download</Btn>}>
                    {bookings.length === 0 ? <Empty>No passengers yet.</Empty> : <Manifest bookings={bookings} route={route} />}
                </Card>
            </div>

            <CargoManifest trip={trip} route={route} capacityKg={vehicle?.cargoCapacityKg ?? null} />

            <Card title="History">
                <ol className="divide-y divide-[#eef0f2] text-sm">
                    {[...trip.history].reverse().map((h, i) => (
                        <li key={i} className="flex flex-wrap gap-x-3 px-4 py-2">
                            <span className="w-28 shrink-0 text-xs text-[#6b7280]">{dayTime(h.at)}</span>
                            <span className="flex-1">{h.what}{h.reason && <span className="text-[#6b7280]">: {h.reason}</span>}</span>
                            <span className="text-xs text-[#6b7280]">{h.by}</span>
                        </li>
                    ))}
                </ol>
            </Card>

            {dialog === "assign" && <AssignDialog view={data} onClose={() => setDialog(null)} onDone={(v) => done(v, "Trip updated")} />}
            {dialog === "sales" && <SalesDialog view={data} onClose={() => setDialog(null)} onDone={(v) => done(v, "Sales updated")} />}
            {dialog === "delay" && <DelayDialog trip={trip} onClose={() => setDialog(null)} onDone={(v, n) => done(v, `Delay recorded; ${n} passenger${n === 1 ? "" : "s"} notified by SMS`)} />}
            {dialog === "cancel" && <CancelDialog trip={trip} sold={c.SOLD} onClose={() => setDialog(null)} onDone={(v) => done(v, "Trip cancelled")} />}
            {dialog === "depart" && (
                <Modal title="Confirm departure?" subtitle="Passengers who haven't boarded become no-shows, and the manifest is final." onClose={() => setDialog(null)}
                    footer={<><Btn kind="outline" onClick={() => setDialog(null)}>Not yet</Btn><Btn onClick={() => act(() => ticketingService.departTrip(trip.id), "Departure confirmed")} disabled={busy || blockers.length > 0}>Confirm departure</Btn></>}>
                    {blockers.length ? (
                        <div role="alert" className="space-y-1 text-sm text-red-700"><p className="font-medium">This trip can't leave yet:</p><ul className="list-disc pl-5">{blockers.map((b) => <li key={b}>{b}</li>)}</ul></div>
                    ) : <p className="text-sm">{c.BOARDED} passengers on board. {c.SOLD} paid passengers haven't boarded.</p>}
                </Modal>
            )}
            {dialog && typeof dialog === "object" && "seat" in dialog && (
                <SeatDialog trip={trip} seat={dialog.seat} booking={bookings.find((b) => b.id === dialog.seat.bookingId)} canManage={canManage && open}
                    onClose={() => setDialog(null)} onBlock={(blocked) => act(() => ticketingService.blockSeat(trip.id, dialog.seat.label, blocked), blocked ? "Seat blocked" : "Seat unblocked")}
                    onMove={(b) => setDialog({ move: b })} />
            )}
            {dialog && typeof dialog === "object" && "move" in dialog && <MoveDialog view={data} booking={dialog.move} onClose={() => setDialog(null)} onDone={(v) => done(v, "Passenger moved")} />}
        </div>
    );
};

/** The bus from above, each seat coloured by its state. Tap a seat for its passenger, or to block it. */


const Manifest = ({ bookings, route }: { bookings: Booking[]; route: Route }) => {
    const stop = (id: string) => route.stops.find((s) => s.id === id)?.name ?? id;
    const sorted = [...bookings].sort((a, b) => Number(a.seatLabel ?? 999) - Number(b.seatLabel ?? 999));
    return (
        <Table head={["Seat", "Ticket", "Passenger", "Phone", "Journey", "Paid by", "Status"]}>
            {sorted.map((b) => (
                <tr key={b.id}>
                    <td className="px-3 py-2 font-mono">{b.seatLabel ?? "—"}</td>
                    <td className="px-3 py-2 font-mono text-xs">{b.ref}</td>
                    <td className="px-3 py-2">{b.passenger.name}</td>
                    <td className="px-3 py-2">{b.passenger.phone}</td>
                    <td className="px-3 py-2 text-xs">{stop(b.fromStopId)} → {stop(b.toStopId)}</td>
                    <td className="px-3 py-2 text-xs">{b.paymentMethod ? b.paymentMethod === "MOMO" ? "Mobile Money" : b.paymentMethod.charAt(0) + b.paymentMethod.slice(1).toLowerCase() : "—"}{b.channel === "ONLINE" && " (online)"}</td>
                    <td className="px-3 py-2"><Pill tone={BOOKING_TONE[b.status]}>{BOOKING_WORD[b.status]}</Pill></td>
                </tr>
            ))}
        </Table>
    );
};

/**
 * Parcels the Parcel Hub has loaded on this bus (station master US-05). Read-only here: parcel staff add, remove
 * and hand over parcels on their Bus Cargo page.
 */
const CargoManifest = ({ trip, route, capacityKg }: { trip: TripView["trip"]; route: Route; capacityKg: number | null }) => {
    const cargo = trip.cargo ?? [];
    const kg = cargo.reduce((n, c) => n + c.weightKg, 0);
    const stop = (id: string) => route.stops.find((x) => x.id === id)?.name ?? id;
    return (
        <Card title="Cargo manifest" actions={<span className="text-xs text-[#6b7280]">{kg} kg{capacityKg != null ? ` of ${capacityKg} kg` : ""}</span>}>
            {cargo.length === 0 ? <Empty>No parcels on this bus.</Empty> : (
                <Table head={["Parcel", "What", "Weight", "Drop at", "Loaded by", "Handed over"]}>
                    {cargo.map((c) => (
                        <tr key={c.ref}>
                            <td className="px-3 py-2 font-mono text-xs">{c.ref}</td>
                            <td className="px-3 py-2">{c.description}</td>
                            <td className="px-3 py-2">{c.weightKg} kg</td>
                            <td className="px-3 py-2">{stop(c.toStopId)}</td>
                            <td className="px-3 py-2">{c.addedBy}</td>
                            <td className="px-3 py-2">{c.handedOverAt ? `${dayTime(c.handedOverAt)} to ${c.receivedBy ?? "—"}` : "Not yet"}</td>
                        </tr>
                    ))}
                </Table>
            )}
        </Card>
    );
};

/** Manifest export (brief: operational readiness). A CSV opens in Excel and prints as a list. */
const downloadManifest = ({ trip, route, vehicle, driver, bookings }: TripView) => {
    const stop = (id: string) => route.stops.find((s) => s.id === id)?.name ?? id;
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = [`${route.name} ${dayTime(trip.departureAt)}`, `Bus ${vehicle?.regNumber ?? "-"}`, `Driver ${driver?.name ?? "-"}`].map(q).join(",");
    const rows = [...bookings].filter((b) => b.status !== "CANCELLED").map((b) =>
        [b.seatLabel ?? "", b.ref, b.passenger.name, b.passenger.phone, b.passenger.nextOfKinPhone ?? "", stop(b.fromStopId), stop(b.toStopId), BOOKING_WORD[b.status]].map(q).join(","));
    const csv = [head, ["Seat", "Ticket", "Passenger", "Phone", "Next of kin", "From", "To", "Status"].map(q).join(","), ...rows].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `manifest-${route.code}-${new Date(trip.departureAt).toISOString().slice(0, 16).replace(/[T:]/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
};

// ── Dialogs ─────────────────────────────────────────────────────
const loadFleet = async (): Promise<Result<{ vehicles: Vehicle[]; drivers: TransportDriver[]; layouts: NonNullable<TripView["layout"]>[] }>> => {
    const [v, d, l] = await Promise.all([ticketingService.listVehicles(), ticketingService.listDrivers(), ticketingService.listLayouts()]);
    if (!v.success) return v;
    if (!d.success) return d;
    if (!l.success) return l;
    return { success: true, data: { vehicles: v.data, drivers: d.data, layouts: l.data } };
};

const AssignDialog = ({ view, onClose, onDone }: { view: TripView; onClose: () => void; onDone: (v: TripView) => void }) => {
    const { data } = useLoad(loadFleet, []);
    const [f, setF] = useState({ vehicleId: view.trip.vehicleId ?? "", driverId: view.trip.driverId ?? "", reason: "" });
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const changingBus = !!view.trip.vehicleId && f.vehicleId !== view.trip.vehicleId;
    const newLayout = data?.layouts.find((l) => l.id === data.vehicles.find((v) => v.id === f.vehicleId)?.layoutId);
    const taken = view.trip.seats.filter((s) => s.state === "SOLD" || s.state === "HELD" || s.state === "BOARDED");
    const lost = newLayout ? taken.filter((s) => !newLayout.rows.flat().some((c) => c.kind === "SEAT" && c.label === s.label)).length : 0;
    const submit = async () => {
        const body = { vehicleId: f.vehicleId && f.vehicleId !== view.trip.vehicleId ? f.vehicleId : undefined, driverId: f.driverId && f.driverId !== view.trip.driverId ? f.driverId : undefined, reason: f.reason };
        const v = await run(() => ticketingService.assignTrip(view.trip.id, body), showToast);
        if (v) onDone(v);
    };
    return (
        <Modal title="Bus and driver" onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy}>Save</Btn></>}>
            {!data ? <Loading /> : (
                <div className="grid gap-3">
                    <Field label="Bus" error={errors.vehicleId}>
                        <Select value={f.vehicleId} onChange={(e) => setF({ ...f, vehicleId: e.target.value })}>
                            <option value="">Pick a bus</option>
                            {data.vehicles.filter((v) => v.status === "ACTIVE").map((v) => <option key={v.id} value={v.id}>{v.regNumber} ({data.layouts.find((l) => l.id === v.layoutId)?.capacity} seats)</option>)}
                        </Select>
                    </Field>
                    {changingBus && lost > 0 && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{lost} booked passenger{lost > 1 ? "s have" : " has"} a seat number this bus doesn't have. They'll be listed to move before the trip can leave.</p>}
                    {changingBus && taken.length > 0 && <Field label="Why is the bus being replaced?" error={errors.reason}><TextArea value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>}
                    <Field label="Driver" error={errors.driverId}>
                        <Select value={f.driverId} onChange={(e) => setF({ ...f, driverId: e.target.value })}>
                            <option value="">Pick a driver</option>
                            {data.drivers.map((d) => <option key={d.id} value={d.id} disabled={licenceState(d.licenceExpiry) === "EXPIRED"}>{d.name}{licenceState(d.licenceExpiry) === "EXPIRED" ? " (licence expired)" : ""}</option>)}
                        </Select>
                    </Field>
                </div>
            )}
        </Modal>
    );
};

const SalesDialog = ({ view, onClose, onDone }: { view: TripView; onClose: () => void; onDone: (v: TripView) => void }) => {
    const [open, setOpen] = useState(view.trip.salesOpen);
    const [online, setOnline] = useState(String(view.trip.onlineSeats));
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const submit = async () => {
        const v = await run(() => ticketingService.setSales(view.trip.id, { open, onlineSeats: Number(online) }), showToast);
        if (v) onDone(v);
    };
    return (
        <Modal title="Sales for this trip" onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy}>Save</Btn></>}>
            <div className="grid gap-3">
                <Field label="Sales">
                    <Select value={open ? "open" : "closed"} onChange={(e) => setOpen(e.target.value === "open")}>
                        <option value="open">Open: counter and online can sell</option><option value="closed">Closed: no more tickets</option>
                    </Select>
                </Field>
                <Field label="Seats offered online" error={errors.onlineSeats} hint={`Out of ${view.trip.seats.length}. The rest are kept for the counter.`}>
                    <Input type="number" min={0} max={view.trip.seats.length} value={online} onChange={(e) => setOnline(e.target.value)} />
                </Field>
            </div>
        </Modal>
    );
};

const DelayDialog = ({ trip, onClose, onDone }: { trip: Trip; onClose: () => void; onDone: (v: TripView, notified: number) => void }) => {
    const [minutes, setMinutes] = useState("30");
    const [reason, setReason] = useState("");
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const submit = async () => {
        const v = await run(() => ticketingService.delayTrip(trip.id, Number(minutes), reason), showToast);
        if (v) onDone(v, v.notified);
    };
    return (
        <Modal title="Delay this trip" subtitle="Paid passengers get an SMS with the new time and the reason." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy}>Record delay</Btn></>}>
            <div className="grid gap-3">
                <Field label="Extra delay (minutes)" error={errors.minutes} hint={`Now leaving at ${time(expectedDeparture(trip))}`}><Input type="number" min={1} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></Field>
                <Field label="Reason" error={errors.reason}><TextArea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="The bus is in for a tyre change." /></Field>
            </div>
        </Modal>
    );
};

const CancelDialog = ({ trip, sold, onClose, onDone }: { trip: Trip; sold: number; onClose: () => void; onDone: (v: TripView) => void }) => {
    const [reason, setReason] = useState("");
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const submit = async () => {
        const v = await run(() => ticketingService.cancelTrip(trip.id, reason), showToast);
        if (v) onDone(v);
    };
    return (
        <Modal title="Cancel this trip?" subtitle={`${sold} paid passenger${sold === 1 ? "" : "s"} will need moving to another trip or a full refund. This can't be undone.`} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Keep the trip</Btn><Btn kind="danger" onClick={submit} disabled={busy}>Cancel trip</Btn></>}>
            <Field label="Reason" error={errors.reason}><TextArea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </Modal>
    );
};

const SeatDialog = ({ trip, seat, booking, canManage, onClose, onBlock, onMove }: {
    trip: Trip; seat: TripSeat; booking?: Booking; canManage: boolean; onClose: () => void; onBlock: (blocked: boolean) => void; onMove: (b: Booking) => void;
}) => (
    <Modal title={`Seat ${seat.label}`} subtitle={SEAT_WORD[seat.state]} onClose={onClose} footer={<Btn kind="outline" onClick={onClose}>Close</Btn>}>
        {booking ? (
            <div className="space-y-2 text-sm">
                <p><strong>{booking.passenger.name}</strong>, {booking.passenger.phone}</p>
                <p className="font-mono text-xs">{booking.ref}</p>
                <p>{money(booking.fare)} · {BOOKING_WORD[booking.status]}{booking.channel === "ONLINE" ? " · booked online" : ""}</p>
                {canManage && booking.status === "CONFIRMED" && <Btn small kind="outline" onClick={() => onMove(booking)}>Move to another seat or trip</Btn>}
            </div>
        ) : canManage && (seat.state === "AVAILABLE" || seat.state === "BLOCKED") ? (
            <div className="space-y-2 text-sm">
                <p>{seat.state === "AVAILABLE" ? "Block this seat if it's broken or kept for staff. Nobody can buy it." : "This seat is blocked and can't be sold."}</p>
                <Btn small kind="outline" onClick={() => onBlock(seat.state === "AVAILABLE")}>{seat.state === "AVAILABLE" ? "Block seat" : "Unblock seat"}</Btn>
            </div>
        ) : <p className="text-sm text-[#6b7280]">Trip {TRIP_STATUS_LABEL[trip.status].toLowerCase()}.</p>}
    </Modal>
);

/** Move a passenger to a free seat on this trip, or on another trip on the same route. */
const MoveDialog = ({ view, booking, onClose, onDone }: { view: TripView; booking: Booking; onClose: () => void; onDone: (v: TripView) => void }) => {
    const [tripId, setTripId] = useState(view.trip.status === "CANCELLED" ? "" : view.trip.id);
    const { data: options } = useLoad(async (): Promise<Result<TripRow[]>> => {
        const days = [0, 1].map((d) => localDate(Date.now() + d * 86_400_000));
        const res = await Promise.all(days.map((date) => ticketingService.listTrips({ date })));
        for (const r of res) if (!r.success) return r;
        return { success: true, data: res.flatMap((r) => (r.success ? r.data : [])).filter((t) => t.routeId === view.trip.routeId && (t.status === "PLANNED" || t.status === "BOARDING")) };
    }, [view.trip.routeId]);
    const target = options?.find((t) => t.id === tripId);
    const free = (target?.seats ?? []).filter((s) => s.state === "AVAILABLE");
    const [seatLabel, setSeatLabel] = useState("");
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const submit = async () => {
        const v = await run(() => ticketingService.moveBooking(booking.id, { tripId: tripId !== view.trip.id ? tripId : undefined, seatLabel }), showToast);
        if (v) onDone(v);
    };
    return (
        <Modal title={`Move ${booking.passenger.name}`} subtitle={`Ticket ${booking.ref}. The passenger keeps their ticket and price.`} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy || !seatLabel}>Move passenger</Btn></>}>
            {!options ? <Loading /> : (
                <div className="grid gap-3">
                    <Field label="Trip" error={errors.tripId}>
                        <Select value={tripId} onChange={(e) => { setTripId(e.target.value); setSeatLabel(""); }}>
                            <option value="">Pick a trip</option>
                            {options.map((t) => <option key={t.id} value={t.id}>{dayTime(t.departureAt)}{t.id === view.trip.id ? " (this trip)" : ""}, {t.seats.filter((s) => s.state === "AVAILABLE").length} free</option>)}
                        </Select>
                    </Field>
                    <Field label="Seat" error={errors.seatLabel}>
                        <Select value={seatLabel} onChange={(e) => setSeatLabel(e.target.value)} disabled={!target}>
                            <option value="">{target ? (free.length ? "Pick a free seat" : "No free seats") : "Pick a trip first"}</option>
                            {free.map((s) => <option key={s.label} value={s.label}>Seat {s.label}</option>)}
                        </Select>
                    </Field>
                </div>
            )}
        </Modal>
    );
};
