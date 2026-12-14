/**
 * The driver's page (driver US-01 to US-03): their own trips, the route with expected times, who gets off where,
 * the luggage and cargo on board, and two reports to the station master: a delay, and arrival.
 *
 * Read-only on purpose: drivers never change bookings, payments or the manifest, and never see phone numbers.
 * It is a web page that works on a phone, so no separate driver app is needed.
 */
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, Empty, ErrorNote, Field, Input, Loading, Modal, Pill, Stat, Table, TextArea, dayTime, time, useLoad, useSubmit, type Tone } from "../Fleet/fleetUi";
import { ticketingService, type DriverView } from "../../services/ticketingService";
import { TRIP_STATUS_LABEL, expectedDeparture, stopTime, type TripStatus } from "../../utils/ticketingRules";

const TONE: Record<TripStatus, Tone> = { PLANNED: "gray", BOARDING: "blue", DEPARTED: "amber", ARRIVED: "green", CANCELLED: "red" };

export const TicketingDriver = () => {
    const [params] = useSearchParams();
    const id = params.get("trip");
    return id ? <DriverTrip id={id} /> : <MyTrips />;
};

const MyTrips = () => {
    const trips = useLoad(() => ticketingService.driverTrips(), []);
    if (trips.loading && !trips.data) return <Loading />;
    if (trips.error) return <ErrorNote message={trips.error} onRetry={trips.reload} />;
    return (
        <Card title="My trips">
            {!trips.data?.length ? <Empty>No trips are assigned to you.</Empty> : (
                <ul className="divide-y divide-[#eef0f2]">
                    {trips.data.map((t) => (
                        <li key={t.id}>
                            <Link to={`/ticketing/my-trips?trip=${t.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-gray-50" aria-label={`${t.routeName}, ${dayTime(expectedDeparture(t))}`}>
                                <span className="w-32 font-semibold">{dayTime(expectedDeparture(t))}</span>
                                <span className="flex-1">{t.routeName}</span>
                                <span className="font-mono text-xs">{t.vehicleReg ?? "No bus yet"}</span>
                                <span className="text-sm">{t.passengers} passengers</span>
                                <Pill tone={TONE[t.status]}>{TRIP_STATUS_LABEL[t.status]}</Pill>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </Card>
    );
};

const DriverTrip = ({ id }: { id: string }) => {
    const v = useLoad(() => ticketingService.driverTrip(id), [id]);
    const [report, setReport] = useState<"DELAY" | "ARRIVED" | null>(null);
    if (v.loading && !v.data) return <Loading />;
    if (v.error || !v.data) return <ErrorNote message={v.error ?? "Trip not found."} onRetry={v.reload} />;
    const { trip, route, vehicle, passengers, luggage, cargo } = v.data;
    const travelling = passengers.filter((p) => p.status === "BOARDED" || p.status === "CONFIRMED");
    const onRoad = trip.status === "DEPARTED";
    const over = trip.status === "ARRIVED" || trip.status === "CANCELLED";

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
                <Link to="/ticketing/my-trips" className="inline-flex items-center gap-1 text-sm text-[#6b7280] hover:underline"><ArrowLeft className="h-4 w-4" />My trips</Link>
                <h2 className="text-lg font-semibold">{route.name}</h2>
                <Pill tone={TONE[trip.status]}>{TRIP_STATUS_LABEL[trip.status]}</Pill>
                <div className="ml-auto flex gap-2">
                    {!over && <Btn small kind="outline" onClick={() => setReport("DELAY")}>Report a delay</Btn>}
                    {onRoad && <Btn small onClick={() => setReport("ARRIVED")}>Report arrival</Btn>}
                </div>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat label="Leaves" value={time(expectedDeparture(trip))} hint={trip.delayMinutes ? `Delayed ${trip.delayMinutes} min` : dayTime(trip.departureAt)} />
                <Stat label="Bus" value={vehicle?.regNumber ?? "—"} />
                <Stat label="Passengers" value={travelling.length} hint={`${passengers.filter((p) => p.status === "BOARDED").length} boarded`} />
                <Stat label="Luggage and cargo" value={luggage.length + cargo.length} hint={`${luggage.length} bags · ${cargo.length} parcels`} />
            </div>
            {(trip.reports ?? []).length > 0 && (
                <Card title="Your reports">
                    <ul className="divide-y divide-[#eef0f2] text-sm">
                        {[...(trip.reports ?? [])].reverse().map((r, i) => <li key={i} className="px-4 py-2">{time(r.at)} · {r.kind === "DELAY" ? `Delay of about ${r.minutes} min` : "Arrived"}{r.note ? `: ${r.note}` : ""}</li>)}
                    </ul>
                </Card>
            )}
            <Card title="Route and stops">
                <Table head={["Stop", "Expected", "Getting off here"]}>
                    {route.stops.map((s) => (
                        <tr key={s.id}>
                            <td className="px-3 py-2">{s.name}</td>
                            <td className="px-3 py-2">{time(stopTime(trip, s))}</td>
                            <td className="px-3 py-2">{travelling.filter((p) => p.toStopId === s.id).length || "—"}</td>
                        </tr>
                    ))}
                </Table>
            </Card>
            <Card title={`Passenger manifest (${travelling.length})`}>
                {travelling.length === 0 ? <Empty>No passengers yet.</Empty> : (
                    <Table head={["Seat", "Passenger", "From", "To", "Status"]}>
                        {[...travelling].sort((a, b) => Number(a.seatLabel ?? 999) - Number(b.seatLabel ?? 999)).map((p) => (
                            <tr key={p.ref}>
                                <td className="px-3 py-2 font-mono">{p.seatLabel ?? "—"}</td>
                                <td className="px-3 py-2">{p.name}</td>
                                <td className="px-3 py-2">{route.stops.find((s) => s.id === p.fromStopId)?.name}</td>
                                <td className="px-3 py-2">{route.stops.find((s) => s.id === p.toStopId)?.name}</td>
                                <td className="px-3 py-2"><Pill tone={p.status === "BOARDED" ? "green" : "gray"}>{p.status === "BOARDED" ? "On board" : "Not boarded"}</Pill></td>
                            </tr>
                        ))}
                    </Table>
                )}
            </Card>
            <Card title="Luggage and cargo">
                {luggage.length + cargo.length === 0 ? <Empty>No luggage or parcels on this trip.</Empty> : (
                    <Table head={["Tag", "Item", "Weight", "Ticket or parcel"]}>
                        {luggage.map((l) => <tr key={l.tag}><td className="px-3 py-2 font-mono">{l.tag}</td><td className="px-3 py-2">{l.description}</td><td className="px-3 py-2">{l.weightKg} kg</td><td className="px-3 py-2 font-mono text-xs">{l.bookingRef}</td></tr>)}
                        {cargo.map((c) => <tr key={c.ref}><td className="px-3 py-2 font-mono">{c.ref}</td><td className="px-3 py-2">{c.description}</td><td className="px-3 py-2">{c.weightKg} kg</td><td className="px-3 py-2">Parcel</td></tr>)}
                    </Table>
                )}
            </Card>
            {report && <ReportDialog id={id} kind={report} onClose={() => setReport(null)} onDone={(d) => { setReport(null); v.setData(d); }} />}
        </div>
    );
};

const ReportDialog = ({ id, kind, onClose, onDone }: { id: string; kind: "DELAY" | "ARRIVED"; onClose: () => void; onDone: (v: DriverView) => void }) => {
    const [minutes, setMinutes] = useState("");
    const [note, setNote] = useState("");
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const save = async () => {
        const r = await run(() => ticketingService.driverReport(id, { kind, minutes: kind === "DELAY" ? Number(minutes) : undefined, note: note || undefined }), showToast,
            kind === "DELAY" ? "Delay reported to the station master" : "Arrival recorded");
        if (r) onDone(r);
    };
    return (
        <Modal title={kind === "DELAY" ? "Report a delay" : "Report arrival"} subtitle={kind === "DELAY" ? "The station master sees this and updates the passengers." : "Confirm the bus has reached its last stop."} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Back</Btn><Btn onClick={save} disabled={busy}>{kind === "DELAY" ? "Send report" : "Confirm arrival"}</Btn></>}>
            <div className="space-y-3">
                {kind === "DELAY" && <Field label="About how many minutes late?" error={errors.minutes}><Input type="number" min={5} max={720} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></Field>}
                <Field label={kind === "DELAY" ? "What's causing it?" : "Note (optional)"} error={errors.note}><TextArea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            </div>
        </Modal>
    );
};
