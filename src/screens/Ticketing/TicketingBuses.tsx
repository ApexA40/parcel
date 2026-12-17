/** Buses and their owners (operator admin US-01, US-04). */
import { useState } from "react";
import { Plus } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, ErrorNote, Field, Input, Loading, Modal, Pill, Select, Table, label, statusTone, useLoad, useSubmit } from "../Fleet/fleetUi";
import { ticketingService, type Result, type VehicleInput } from "../../services/ticketingService";
import { ownerProblems, vehicleProblems, type SeatLayout, type Vehicle, type VehicleOwner } from "../../utils/ticketingRules";

const loadAll = async (): Promise<Result<{ vehicles: Vehicle[]; owners: VehicleOwner[]; layouts: SeatLayout[] }>> => {
    const [v, o, l] = await Promise.all([ticketingService.listVehicles(), ticketingService.listOwners(), ticketingService.listLayouts()]);
    if (!v.success) return v;
    if (!o.success) return o;
    if (!l.success) return l;
    return { success: true, data: { vehicles: v.data, owners: o.data, layouts: l.data } };
};

export const TicketingBuses = () => {
    const { data, error, loading, reload } = useLoad(loadAll, []);
    const [bus, setBus] = useState<Vehicle | "new" | null>(null);
    const [owner, setOwner] = useState<VehicleOwner | "new" | null>(null);

    if (loading && !data) return <div className="p-4 sm:p-6"><Loading /></div>;
    if (error || !data) return <div className="p-4 sm:p-6"><ErrorNote message={error ?? "Couldn't load the buses."} onRetry={reload} /></div>;
    const layoutOf = (id: string) => data.layouts.find((l) => l.id === id);
    const ownerOf = (id?: string | null) => data.owners.find((o) => o.id === id);

    return (
        <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
            <Card title="Buses" actions={<Btn small onClick={() => setBus("new")}><Plus className="h-4 w-4" />Add bus</Btn>}>
                <Table head={["Number plate", "Bus", "Seat plan", "Cargo", "Owner", "Status", ""]}>
                    {data.vehicles.map((v) => (
                        <tr key={v.id}>
                            <td className="px-3 py-2 font-mono text-xs">{v.regNumber}</td>
                            <td className="px-3 py-2">{v.make} {v.model}</td>
                            <td className="px-3 py-2">{layoutOf(v.layoutId)?.name} ({layoutOf(v.layoutId)?.capacity} seats)</td>
                            <td className="px-3 py-2">{v.cargoCapacityKg} kg</td>
                            <td className="px-3 py-2">{ownerOf(v.ownerId)?.name ?? "—"}</td>
                            <td className="px-3 py-2"><Pill tone={statusTone(v.status)}>{label(v.status)}</Pill></td>
                            <td className="px-3 py-2 text-right"><Btn small kind="ghost" onClick={() => setBus(v)}>Edit<span className="sr-only"> {v.regNumber}</span></Btn></td>
                        </tr>
                    ))}
                </Table>
            </Card>
            <Card title="Bus owners" actions={<Btn small kind="outline" onClick={() => setOwner("new")}><Plus className="h-4 w-4" />Add owner</Btn>}>
                <Table head={["Owner", "Phone", "Buses", ""]}>
                    {data.owners.map((o) => (
                        <tr key={o.id}>
                            <td className="px-3 py-2">{o.name}</td>
                            <td className="px-3 py-2">{o.phone}</td>
                            <td className="px-3 py-2">{data.vehicles.filter((v) => v.ownerId === o.id).length}</td>
                            <td className="px-3 py-2 text-right"><Btn small kind="ghost" onClick={() => setOwner(o)}>Edit<span className="sr-only"> {o.name}</span></Btn></td>
                        </tr>
                    ))}
                </Table>
            </Card>
            {bus && <BusForm bus={bus === "new" ? null : bus} layouts={data.layouts} owners={data.owners} onClose={() => setBus(null)} onSaved={() => { setBus(null); reload(); }} />}
            {owner && <OwnerForm owner={owner === "new" ? null : owner} onClose={() => setOwner(null)} onSaved={() => { setOwner(null); reload(); }} />}
        </div>
    );
};

const BusForm = ({ bus, layouts, owners, onClose, onSaved }: { bus: Vehicle | null; layouts: SeatLayout[]; owners: VehicleOwner[]; onClose: () => void; onSaved: () => void }) => {
    const [f, setF] = useState<VehicleInput>(bus
        ? { regNumber: bus.regNumber, make: bus.make, model: bus.model, layoutId: bus.layoutId, ownerId: bus.ownerId ?? null, cargoCapacityKg: bus.cargoCapacityKg, status: bus.status }
        : { regNumber: "", make: "", model: "", layoutId: "", ownerId: null, cargoCapacityKg: 0, status: "ACTIVE" });
    const { busy, errors, setErrors, run } = useSubmit();
    const { showToast } = useToast();
    const set = <K extends keyof VehicleInput>(k: K, v: VehicleInput[K]) => setF((x) => ({ ...x, [k]: v }));
    const submit = async () => {
        const e = vehicleProblems(f);
        if (Object.keys(e).length) return setErrors(e);
        if (await run(() => ticketingService.saveVehicle(bus?.id ?? null, f), showToast, "Bus saved")) onSaved();
    };
    return (
        <Modal title={bus ? `Edit ${bus.regNumber}` : "Add a bus"} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy}>Save bus</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Number plate" error={errors.regNumber}><Input value={f.regNumber} placeholder="GR 2451-24" onChange={(e) => set("regNumber", e.target.value.toUpperCase())} /></Field>
                <Field label="Status">
                    <Select value={f.status} onChange={(e) => set("status", e.target.value as Vehicle["status"])}>
                        <option value="ACTIVE">In service</option><option value="OUT_OF_SERVICE">Out of service</option>
                    </Select>
                </Field>
                <Field label="Make" error={errors.make}><Input value={f.make} onChange={(e) => set("make", e.target.value)} /></Field>
                <Field label="Model" error={errors.model}><Input value={f.model} onChange={(e) => set("model", e.target.value)} /></Field>
                <Field label="Seat plan" error={errors.layoutId}>
                    <Select value={f.layoutId} onChange={(e) => set("layoutId", e.target.value)}>
                        <option value="">Pick a seat plan</option>
                        {layouts.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.capacity} seats)</option>)}
                    </Select>
                </Field>
                <Field label="Cargo space (kg)" error={errors.cargoCapacityKg} hint="What the Parcel Hub may load on a trip">
                    <Input type="number" min={0} value={f.cargoCapacityKg} onChange={(e) => set("cargoCapacityKg", Number(e.target.value))} />
                </Field>
                <Field label="Owner" error={errors.ownerId} className="sm:col-span-2">
                    <Select value={f.ownerId ?? ""} onChange={(e) => set("ownerId", e.target.value || null)}>
                        <option value="">No owner recorded</option>
                        {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </Select>
                </Field>
            </div>
        </Modal>
    );
};

const OwnerForm = ({ owner, onClose, onSaved }: { owner: VehicleOwner | null; onClose: () => void; onSaved: () => void }) => {
    const [f, setF] = useState({ name: owner?.name ?? "", phone: owner?.phone ?? "" });
    const { busy, errors, setErrors, run } = useSubmit();
    const { showToast } = useToast();
    const submit = async () => {
        const e = ownerProblems(f);
        if (Object.keys(e).length) return setErrors(e);
        if (await run(() => ticketingService.saveOwner(owner?.id ?? null, f), showToast, "Owner saved")) onSaved();
    };
    return (
        <Modal title={owner ? `Edit ${owner.name}` : "Add a bus owner"} subtitle="Owners are paid their share in the settlements (phase 7)." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy}>Save owner</Btn></>}>
            <div className="grid gap-3">
                <Field label="Name" error={errors.name}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
                <Field label="Phone" error={errors.phone}><Input value={f.phone} inputMode="tel" onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
            </div>
        </Modal>
    );
};
