import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import fleetService from "../../services/fleetService";
import { DAY_MS, fuelConsumption } from "../../utils/fleetRules";
import { useFleet } from "./FleetHub";
import { Btn, Card, Empty, ErrorNote, Field, Input, Loading, Modal, PhotoInput, Pill, Select, Stat, Table, day, km, money, useLoad, useSubmit } from "./fleetUi";

export const FleetFuel = () => {
    const { officeId, settings } = useFleet();
    const [days, setDays] = useState(60);
    const from = useMemo(() => Date.now() - days * DAY_MS, [days]);
    const fuel = useLoad(() => fleetService.listFuel({ officeId, from }), [officeId, from]);
    const vehicles = useLoad(() => fleetService.listVehicles({ officeId }), [officeId]);
    const [adding, setAdding] = useState(false);
    const [vehicleId, setVehicleId] = useState("");

    const perVehicle = useMemo(() => {
        const by = new Map<string, typeof fuel.data>();
        for (const f of fuel.data ?? []) by.set(f.vehicleId, [...(by.get(f.vehicleId) ?? []), f]);
        return [...by.entries()].map(([vid, entries]) => ({ vid, assetId: entries![0].assetId ?? vid, ...fuelConsumption(entries!, settings.fuelVarianceThresholdPct), spend: entries!.reduce((t, e) => t + e.amount, 0), litres: entries!.reduce((t, e) => t + e.litres, 0) }))
            .sort((a, b) => b.rows.filter((r) => r.flagged).length - a.rows.filter((r) => r.flagged).length || b.spend - a.spend);
    }, [fuel.data, settings.fuelVarianceThresholdPct]);
    const total = perVehicle.reduce((t, v) => t + v.spend, 0);
    const totalKm = perVehicle.reduce((t, v) => t + v.totalKm, 0);
    const flagged = perVehicle.flatMap((v) => v.rows.filter((r) => r.flagged));
    const selected = perVehicle.find((v) => v.vid === vehicleId);

    return (
        <div className="space-y-4">
            <div className="rounded-lg border border-[#e5e7eb] bg-white px-4 py-3 text-sm text-[#4b5563]">
                Each fill-up is recorded against a vehicle with the odometer and receipt, so consumption can be checked. Fuel requests from riders still work as before; when one is completed, record the fill-up here.
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label={`Fuel spend (${days} days)`} value={money(total)} />
                <Stat label="Distance" value={km(totalKm)} />
                <Stat label="Cost per km" value={totalKm ? `GHS ${(total / totalKm).toFixed(2)}` : "—"} />
                <Stat label="Fill-ups to check" value={flagged.length} tone={flagged.length ? "red" : "green"} hint={`km/l over ${settings.fuelVarianceThresholdPct}% below usual`} />
            </div>
            <Card title="By vehicle" actions={<>
                <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-8 rounded-lg border border-[#d1d1d1] px-2 text-xs"><option value={30}>30 days</option><option value={60}>60 days</option><option value={90}>90 days</option></select>
                <Btn small onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Record fill-up</Btn>
            </>}>
                {fuel.loading && !fuel.data ? <Loading /> : fuel.error ? <ErrorNote message={fuel.error} onRetry={fuel.reload} /> : perVehicle.length === 0 ? <Empty>No fill-ups recorded.</Empty> : (
                    <Table head={["Vehicle", "Fill-ups", "Litres", "Spend", "Distance", "Usual km/l", "Cost per km", "To check"]}>
                        {perVehicle.map((v) => (
                            <tr key={v.vid} className={`cursor-pointer hover:bg-gray-50 ${vehicleId === v.vid ? "bg-orange-50" : ""}`} onClick={() => setVehicleId(v.vid === vehicleId ? "" : v.vid)}>
                                <td className="px-3 py-2 font-medium">{v.assetId}</td>
                                <td className="px-3 py-2">{v.rows.length}</td>
                                <td className="px-3 py-2">{v.litres.toFixed(1)}</td>
                                <td className="px-3 py-2">{money(v.spend)}</td>
                                <td className="px-3 py-2">{km(v.totalKm)}</td>
                                <td className="px-3 py-2">{v.medianKmPerLitre ?? "—"}</td>
                                <td className="px-3 py-2">{v.costPerKm != null ? `GHS ${v.costPerKm.toFixed(2)}` : "—"}</td>
                                <td className="px-3 py-2">{v.rows.some((r) => r.flagged) ? <Pill tone="red">{v.rows.filter((r) => r.flagged).length}</Pill> : <span className="text-[#6b7280]">—</span>}</td>
                            </tr>
                        ))}
                    </Table>
                )}
            </Card>
            {selected && (
                <Card title={`${selected.assetId} fill-ups`}>
                    <Table head={["Date", "Rider", "Station", "Litres", "Amount", "Odometer", "km since last", "km/l", "Receipt"]}>
                        {selected.rows.map((r) => (
                            <tr key={r.id} className={r.flagged ? "bg-red-50" : ""}>
                                <td className="px-3 py-2">{day(r.at)}</td><td className="px-3 py-2">{r.riderName ?? "—"}</td><td className="px-3 py-2">{r.station ?? "—"}</td>
                                <td className="px-3 py-2">{r.litres}</td><td className="px-3 py-2">{money(r.amount)}</td><td className="px-3 py-2">{km(r.odometerKm)}</td>
                                <td className="px-3 py-2">{r.kmSinceLast ?? "—"}</td>
                                <td className="px-3 py-2">{r.kmPerLitre ?? "—"} {r.flagged && <Pill tone="red">{r.kmSinceLast != null && r.kmSinceLast < 0 ? "odometer went back" : "low"}</Pill>}</td>
                                <td className="px-3 py-2">{r.receiptUrl ? <a href={r.receiptUrl} target="_blank" rel="noreferrer" className="text-[#ea690c]">View</a> : <span className="text-xs text-amber-700">None</span>}</td>
                            </tr>
                        ))}
                    </Table>
                    <p className="border-t px-4 py-2 text-xs text-[#6b7280]">A low figure can mean waste, fuel taken for other use, or a mechanical problem. Check with the rider and consider an inspection of the engine.</p>
                </Card>
            )}
            {adding && <AddFuel vehicles={(vehicles.data ?? []).filter((v) => v.status !== "DISPOSED")} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); fuel.reload(); }} />}
        </div>
    );
};

const AddFuel = ({ vehicles, onClose, onSaved }: { vehicles: { id: string; assetId: string; odometerKm: number; currentRiderId?: string | null; defaultRiderId?: string | null }[]; onClose: () => void; onSaved: () => void }) => {
    const { showToast } = useToast();
    const { riders } = useFleet();
    const { busy, errors, run } = useSubmit();
    const [f, setF] = useState({ vehicleId: "", riderId: "", litres: "", amount: "", odometerKm: "", station: "", paymentMethod: "MOMO", receipt: [] as string[] });
    const save = async () => {
        if (await run(() => fleetService.addFuel({ vehicleId: f.vehicleId, riderId: f.riderId || undefined, litres: Number(f.litres), amount: Number(f.amount), odometerKm: Number(f.odometerKm), station: f.station, paymentMethod: f.paymentMethod, receiptUrl: f.receipt[0], at: Date.now(), fullTank: true }), showToast, "Fill-up recorded")) onSaved();
    };
    return (
        <Modal title="Record a fill-up" subtitle="Fuel is a vehicle expense, not rider cash: always keep the receipt." onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy || !f.vehicleId}>Save</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Vehicle"><Select value={f.vehicleId} onChange={(e) => { const v = vehicles.find((x) => x.id === e.target.value); setF({ ...f, vehicleId: e.target.value, riderId: v?.currentRiderId ?? v?.defaultRiderId ?? "", odometerKm: v ? String(v.odometerKm) : "" }); }}><option value="">Choose…</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.assetId}</option>)}</Select></Field>
                <Field label="Rider"><Select value={f.riderId} onChange={(e) => setF({ ...f, riderId: e.target.value })}><option value="">—</option>{riders.map((r) => <option key={r.riderId} value={r.riderId}>{r.riderName}</option>)}</Select></Field>
                <Field label="Litres" error={errors.litres}><Input inputMode="decimal" value={f.litres} onChange={(e) => setF({ ...f, litres: e.target.value })} /></Field>
                <Field label="Amount (GHS)" error={errors.amount}><Input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
                <Field label="Odometer (km)" error={errors.odometerKm}><Input inputMode="numeric" value={f.odometerKm} onChange={(e) => setF({ ...f, odometerKm: e.target.value.replace(/\D/g, "") })} /></Field>
                <Field label="Fuel station"><Input value={f.station} onChange={(e) => setF({ ...f, station: e.target.value })} /></Field>
                <Field label="Paid by"><Select value={f.paymentMethod} onChange={(e) => setF({ ...f, paymentMethod: e.target.value })}><option value="MOMO">Mobile money</option><option value="CASH">Cash</option><option value="CARD">Fuel card</option><option value="ACCOUNT">Station account</option></Select></Field>
                <Field label="Receipt"><PhotoInput urls={f.receipt} onChange={(receipt) => setF({ ...f, receipt })} max={1} /></Field>
            </div>
        </Modal>
    );
};
