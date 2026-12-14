/**
 * Parcels on bus company trips (PMS US-01 to US-05), inside the Parcel Hub.
 *
 * Parcel staff see upcoming trips on the shared Trip ID with the bus's free cargo space, load or unload parcels
 * before departure, follow departures, delays and arrivals, and confirm the handover at the other end. The bus
 * arriving doesn't mark a parcel received: someone has to confirm it. No passenger details are shown here.
 */
import { useState } from "react";
import { Navigate } from "react-router-dom";
import { Bus } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, Empty, ErrorNote, Field, Input, Loading, Modal, Pill, Select, Table, dayTime, time, useLoad, useSubmit, type Tone } from "../Fleet/fleetUi";
import { ticketingService, type CargoTrip } from "../../services/ticketingService";
import { TICKETING_LIVE, TRIP_STATUS_LABEL, type CargoItem, type TripStatus } from "../../utils/ticketingRules";

const TONE: Record<TripStatus, Tone> = { PLANNED: "gray", BOARDING: "blue", DEPARTED: "amber", ARRIVED: "green", CANCELLED: "red" };

export const BusCargo = () => {
    if (!TICKETING_LIVE) return <Navigate to="/parcel/search" replace />;
    return <BusCargoPage />;
};

const BusCargoPage = () => {
    const trips = useLoad(() => ticketingService.cargoTrips(), []);
    const [openId, setOpenId] = useState<string | null>(null);
    const [adding, setAdding] = useState<CargoTrip | null>(null);
    const [handing, setHanding] = useState<{ trip: CargoTrip; item: CargoItem } | null>(null);
    const { busy, run } = useSubmit();
    const { showToast } = useToast();
    const replace = (t: CargoTrip) => trips.setData((xs) => xs?.map((x) => (x.tripId === t.tripId ? t : x)) ?? null);
    const remove = async (t: CargoTrip, ref: string) => { const r = await run(() => ticketingService.removeCargo(t.tripId, ref), showToast, `${ref} taken off the bus`); if (r) replace(r); };

    if (trips.loading && !trips.data) return <Loading />;
    if (trips.error) return <ErrorNote message={trips.error} onRetry={trips.reload} />;
    return (
        <div className="space-y-4 p-4">
            <div className="flex items-center gap-2"><Bus className="h-5 w-5" /><h1 className="text-xl font-semibold">Parcels on bus trips</h1><Btn small kind="outline" className="ml-auto" onClick={trips.reload}>Refresh</Btn></div>
            <Card title="Today and tomorrow">
                {!trips.data?.length ? <Empty>No bus trips are planned.</Empty> : (
                    <Table head={["Leaves", "Route", "Bus", "Status", "Cargo space", "Parcels", ""]}>
                        {trips.data.map((t) => (
                            <tr key={t.tripId} className={openId === t.tripId ? "bg-orange-50" : ""}>
                                <td className="px-3 py-2">{dayTime(t.expectedAt)}{t.delayMinutes > 0 && <div className="text-xs text-amber-700">Delayed {t.delayMinutes} min</div>}</td>
                                <td className="px-3 py-2">{t.routeName}<div className="text-xs text-[#6b7280]">{t.operatorName}</div></td>
                                <td className="px-3 py-2 font-mono text-xs">{t.vehicleReg ?? "—"}</td>
                                <td className="px-3 py-2"><Pill tone={TONE[t.status]}>{TRIP_STATUS_LABEL[t.status]}</Pill>{t.arrivedAt && <div className="text-xs">Arrived {time(t.arrivedAt)}</div>}</td>
                                <td className="px-3 py-2">{t.spaceLeftKg} of {t.capacityKg} kg free</td>
                                <td className="px-3 py-2">{t.cargo.length}</td>
                                <td className="px-3 py-2 text-right"><Btn small kind="outline" onClick={() => setOpenId(openId === t.tripId ? null : t.tripId)}>{openId === t.tripId ? "Close" : "Open"}</Btn></td>
                            </tr>
                        ))}
                    </Table>
                )}
            </Card>
            {(() => {
                const t = trips.data?.find((x) => x.tripId === openId);
                if (!t) return null;
                const loading = t.status === "PLANNED" || t.status === "BOARDING";
                const stop = (id: string) => t.stops.find((s) => s.id === id)?.name ?? id;
                return (
                    <Card title={`Cargo manifest: ${t.routeName}, ${dayTime(t.expectedAt)}`} actions={loading && <Btn small onClick={() => setAdding(t)} disabled={t.spaceLeftKg <= 0}>Load a parcel</Btn>}>
                        {t.cargo.length === 0 ? <Empty>No parcels on this bus.</Empty> : (
                            <Table head={["Parcel", "What", "Weight", "Comes off at", "Handover", ""]}>
                                {t.cargo.map((c) => (
                                    <tr key={c.ref}>
                                        <td className="px-3 py-2 font-mono">{c.ref}</td>
                                        <td className="px-3 py-2">{c.description}</td>
                                        <td className="px-3 py-2">{c.weightKg} kg</td>
                                        <td className="px-3 py-2">{stop(c.toStopId)}</td>
                                        <td className="px-3 py-2">{c.handedOverAt ? <Pill tone="green">Received by {c.receivedBy}, {time(c.handedOverAt)}</Pill> : t.status === "ARRIVED" ? <Pill tone="amber">Waiting for handover</Pill> : "—"}</td>
                                        <td className="whitespace-nowrap px-3 py-2 text-right">
                                            {loading && <Btn small kind="ghost" onClick={() => remove(t, c.ref)} disabled={busy}>Take off</Btn>}
                                            {t.status === "ARRIVED" && !c.handedOverAt && <Btn small onClick={() => setHanding({ trip: t, item: c })}>Confirm handover</Btn>}
                                        </td>
                                    </tr>
                                ))}
                            </Table>
                        )}
                        {!loading && t.status !== "ARRIVED" && <p className="px-4 pb-3 text-xs text-[#6b7280]">The bus has left: the cargo manifest is final. Confirm each handover once it arrives.</p>}
                    </Card>
                );
            })()}
            {adding && <AddDialog trip={adding} onClose={() => setAdding(null)} onDone={(t) => { setAdding(null); replace(t); }} />}
            {handing && <HandoverDialog {...handing} onClose={() => setHanding(null)} onDone={(t) => { setHanding(null); replace(t); }} />}
        </div>
    );
};

const AddDialog = ({ trip, onClose, onDone }: { trip: CargoTrip; onClose: () => void; onDone: (t: CargoTrip) => void }) => {
    const [c, setC] = useState({ ref: "", description: "", weightKg: "", toStopId: trip.stops[trip.stops.length - 1]?.id ?? "" });
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const save = async () => { const r = await run(() => ticketingService.addCargo(trip.tripId, { ...c, weightKg: Number(c.weightKg) }), showToast, `${c.ref.toUpperCase()} loaded`); if (r) onDone(r); };
    return (
        <Modal title="Load a parcel" subtitle={`${trip.spaceLeftKg} kg of space left on ${trip.vehicleReg}.`} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy}>Load</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Tracking number" error={errors.ref}><Input value={c.ref} onChange={(e) => setC({ ...c, ref: e.target.value })} autoFocus /></Field>
                <Field label="Weight (kg)" error={errors.weightKg}><Input type="number" min={0.1} step="0.1" value={c.weightKg} onChange={(e) => setC({ ...c, weightKg: e.target.value })} /></Field>
                <Field label="What it is" error={errors.description}><Input value={c.description} onChange={(e) => setC({ ...c, description: e.target.value })} /></Field>
                <Field label="Comes off at" error={errors.toStopId}><Select value={c.toStopId} onChange={(e) => setC({ ...c, toStopId: e.target.value })}>{trip.stops.slice(1).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
            </div>
        </Modal>
    );
};

const HandoverDialog = ({ trip, item, onClose, onDone }: { trip: CargoTrip; item: CargoItem; onClose: () => void; onDone: (t: CargoTrip) => void }) => {
    const [who, setWho] = useState("");
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const save = async () => { const r = await run(() => ticketingService.handOverCargo(trip.tripId, item.ref, who), showToast, `${item.ref} received`); if (r) onDone(r); };
    return (
        <Modal title={`Confirm ${item.ref} was handed over`} subtitle="Only confirm once you hold the parcel. The bus arriving isn't enough." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Back</Btn><Btn onClick={save} disabled={busy}>Confirm handover</Btn></>}>
            <Field label="Received by" error={errors.receivedBy}><Input value={who} onChange={(e) => setWho(e.target.value)} /></Field>
        </Modal>
    );
};
