import { useState } from "react";
import { CheckCircle2, KeyRound, XCircle } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import fleetService, { type Checkout, type Inspection, type Vehicle } from "../../services/fleetService";
import {
    DEFECT_CATEGORIES, DISPOSITION_LABEL, FUEL_LEVEL_LABEL, INSPECTION_SECTIONS, READINESS_ITEMS, evaluateReadiness, isAfterHours,
    type DefectCategory, type FuelLevel, type RiderReadinessRow, type Severity,
} from "../../utils/fleetRules";
import { useFleet } from "./FleetHub";
import { Btn, Card, Check, Empty, ErrorNote, FUEL_LEVELS, Field, Input, Loading, Modal, Pill, Select, Table, TextArea, km, label, localDate, statusTone, time, useLoad, useSubmit } from "./fleetUi";

const EQUIPMENT = ["Delivery box", "Helmet", "Reflector vest", "Rain gear", "Vehicle documents", "Spare key"];

export const FleetToday = () => {
    const { riders, reloadRiders, settings, officeId } = useFleet();
    const inspections = useLoad(() => fleetService.listInspections({ date: localDate(), officeId }), [officeId]);
    const checkouts = useLoad(() => fleetService.listCheckouts({ date: localDate(), officeId }), [officeId]);
    const vehicles = useLoad(() => fleetService.listVehicles({ officeId }), [officeId]);
    const [verify, setVerify] = useState<Inspection | null>(null);
    const [checkoutFor, setCheckoutFor] = useState<RiderReadinessRow | null>(null);
    const [checkinOf, setCheckinOf] = useState<Checkout | null>(null);
    const reloadAll = () => { reloadRiders(); inspections.reload(); checkouts.reload(); vehicles.reload(); };
    const now = Date.now();
    const inspById = new Map((inspections.data ?? []).map((i) => [i.id, i]));
    const out = (checkouts.data ?? []).filter((c) => c.status === "OUT");

    return (
        <div className="space-y-4">
            <div className="rounded-lg border border-[#e5e7eb] bg-white px-4 py-3 text-sm text-[#4b5563]">
                Each rider inspects their vehicle in the rider app before work. You verify the inspection, then check the vehicle out to them.
                {settings.inspectionPolicy === "BLOCK"
                    ? <> Parcels <b>can't</b> be assigned to a rider until both are done.</>
                    : <> Parcels can still be assigned without them, but you'll be warned.</>}
            </div>
            <Card title={`Riders today · ${new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}`}>
                {riders.length === 0 ? <Empty>No riders at this station.</Empty> : (
                    <Table head={["Rider", "Vehicle", "Inspection", "Check-out", "Can take parcels?", ""]}>
                        {riders.map((r) => {
                            const res = evaluateReadiness(r, now, settings);
                            const insp = r.inspection ? inspById.get(r.inspection.id) : undefined;
                            return (
                                <tr key={r.riderId} className="align-top hover:bg-gray-50">
                                    <td className="px-3 py-2.5"><div className="font-medium">{r.riderName}</div><div className="text-xs text-[#6b7280]">{r.phoneNumber}</div></td>
                                    <td className="whitespace-nowrap px-3 py-2.5">{r.assetId ?? <span className="text-[#6b7280]">None</span>}</td>
                                    <td className="px-3 py-2.5">
                                        {r.inspection ? (
                                            <div className="space-y-1">
                                                <Pill tone={statusTone(r.inspection.disposition)}>{DISPOSITION_LABEL[r.inspection.disposition]}</Pill>
                                                <div className="text-xs text-[#6b7280]">{time(r.inspection.at)} · {r.inspection.status === "SUBMITTED" ? "not verified" : label(r.inspection.status)}</div>
                                            </div>
                                        ) : <Pill tone="red">Not done</Pill>}
                                    </td>
                                    <td className="px-3 py-2.5">{r.checkout ? <div><Pill tone="blue">Out since {time(r.checkout.outAt)}</Pill></div> : <span className="text-xs text-[#6b7280]">Not out</span>}</td>
                                    <td className="px-3 py-2.5">
                                        {res.ready ? <span className="flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-4 w-4" />Yes</span> : (
                                            <div className="text-xs text-red-700"><span className="flex items-center gap-1 font-medium"><XCircle className="h-4 w-4" />{settings.inspectionPolicy === "BLOCK" ? "No" : "Warning"}</span>{res.blockers.join(" · ")}</div>
                                        )}
                                        {res.warnings.length > 0 && <div className="mt-1 text-xs text-amber-700">{res.warnings.join(" · ")}</div>}
                                    </td>
                                    <td className="px-3 py-2.5 text-right">
                                        <div className="flex flex-wrap justify-end gap-1.5">
                                            {insp?.status === "SUBMITTED" && <Btn small onClick={() => setVerify(insp)}>Verify inspection</Btn>}
                                            {insp && insp.status !== "SUBMITTED" && <Btn small kind="outline" onClick={() => setVerify(insp)}>View inspection</Btn>}
                                            {!r.checkout && <Btn small kind={insp?.status === "VERIFIED" ? "primary" : "outline"} onClick={() => setCheckoutFor(r)}>Check out vehicle</Btn>}
                                            {r.checkout && <Btn small kind="outline" onClick={() => setCheckinOf((checkouts.data ?? []).find((c) => c.id === r.checkout!.id) ?? null)}>Check in</Btn>}
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </Table>
                )}
            </Card>

            <Card title={<span className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-[#ea690c]" />Key register · today</span>}>
                {checkouts.loading && !checkouts.data ? <Loading /> : checkouts.error ? <ErrorNote message={checkouts.error} onRetry={checkouts.reload} /> : (checkouts.data ?? []).length === 0 ? <Empty>No vehicles checked out today.</Empty> : (
                    <Table head={["Vehicle", "Rider", "Out", "Back", "Distance", "Keys", "After hours", ""]}>
                        {(checkouts.data ?? []).map((c) => (
                            <tr key={c.id}>
                                <td className="px-3 py-2 font-medium">{c.assetId}</td>
                                <td className="px-3 py-2">{c.riderName}</td>
                                <td className="px-3 py-2">{time(c.outAt)}<div className="text-xs text-[#6b7280]">{km(c.outOdometerKm)} · {FUEL_LEVEL_LABEL[c.outFuelLevel]} tank · by {c.issuedByName}</div></td>
                                <td className="px-3 py-2">{c.inAt ? <>{time(c.inAt)}<div className="text-xs text-[#6b7280]">{km(c.inOdometerKm)} · by {c.receivedByName}</div></> : <Pill tone="blue">Out</Pill>}</td>
                                <td className="px-3 py-2">{c.inOdometerKm != null ? km(c.inOdometerKm - c.outOdometerKm) : "—"}</td>
                                <td className="px-3 py-2">{!c.keysIssued ? "Not issued" : c.status === "OUT" ? "With rider" : c.keysReturned ? <span className="text-emerald-700">Returned</span> : <span className="font-medium text-red-700">Not returned</span>}</td>
                                <td className="px-3 py-2 text-xs">{c.afterHoursApproved ? `Approved: ${c.afterHoursReason}` : "—"}</td>
                                <td className="px-3 py-2 text-right">{c.status === "OUT" && <Btn small kind="outline" onClick={() => setCheckinOf(c)}>Check in</Btn>}</td>
                            </tr>
                        ))}
                    </Table>
                )}
                {out.length > 0 && <p className="border-t px-4 py-2 text-xs text-[#6b7280]">{out.length} vehicle{out.length === 1 ? "" : "s"} still out. Park and collect keys at {settings.afterHoursStart} unless after-hours use is approved.</p>}
            </Card>

            {verify && <VerifyInspection inspection={verify} onClose={() => setVerify(null)} onDone={() => { setVerify(null); reloadAll(); }} />}
            {checkoutFor && <CheckOutModal rider={checkoutFor} vehicles={vehicles.data ?? []} inspections={inspections.data ?? []} onClose={() => setCheckoutFor(null)} onDone={() => { setCheckoutFor(null); reloadAll(); }} />}
            {checkinOf && <CheckInModal checkout={checkinOf} onClose={() => setCheckinOf(null)} onDone={() => { setCheckinOf(null); reloadAll(); }} />}
        </div>
    );
};

export const InspectionView = ({ inspection: i }: { inspection: Inspection }) => {
    const byKey = new Map(i.items.map((x) => [x.key, x]));
    const issues = i.items.filter((x) => x.result === "FAIL" || x.result === "MONITOR");
    return (
        <div className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2">
                <Pill tone={statusTone(i.disposition)}>{DISPOSITION_LABEL[i.disposition]}</Pill>
                <Pill>{km(i.odometerKm)}</Pill>
                <Pill>Fuel {FUEL_LEVEL_LABEL[i.fuelLevel]}</Pill>
            </div>
            {issues.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                    <div className="mb-1 font-medium text-amber-900">Problems found</div>
                    <ul className="space-y-2">
                        {issues.map((x) => {
                            const item = INSPECTION_SECTIONS.flatMap((s) => s.items).find((it) => it.key === x.key);
                            return (
                                <li key={x.key} className="flex gap-2">
                                    <Pill tone={x.result === "FAIL" ? "red" : "amber"}>{x.result === "FAIL" ? "Fail" : "Watch"}</Pill>
                                    <div className="flex-1"><div className="font-medium">{item?.label}{item?.critical && x.result === "FAIL" && " (critical)"}</div><div className="text-xs text-[#4b5563]">{x.note}</div>
                                        {x.photoUrl && <a href={x.photoUrl} target="_blank" rel="noreferrer"><img src={x.photoUrl} alt="" className="mt-1 h-20 rounded border object-cover" /></a>}</div>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}
            <details className="rounded-lg border p-3">
                <summary className="cursor-pointer font-medium">Full checklist ({i.items.filter((x) => x.result === "OK").length} OK)</summary>
                {INSPECTION_SECTIONS.map((s) => (
                    <div key={s.key} className="mt-2">
                        <div className="text-xs font-semibold uppercase text-[#6b7280]">{s.title}</div>
                        {s.items.map((it) => <div key={it.key} className="flex justify-between gap-2 py-0.5"><span>{it.label}</span><span className="text-xs">{label(byKey.get(it.key)?.result ?? "—")}</span></div>)}
                    </div>
                ))}
            </details>
            <div className="rounded-lg border p-3">
                <div className="mb-1 font-medium">Rider's readiness</div>
                {READINESS_ITEMS.map((r) => <div key={r.key} className="flex justify-between gap-2 py-0.5"><span>{r.label}</span><span className={i.readiness?.[r.key] ? "text-emerald-700" : "text-red-700"}>{i.readiness?.[r.key] ? "Yes" : "No"}</span></div>)}
            </div>
            {i.notes && <p className="text-[#4b5563]">Rider's note: {i.notes}</p>}
            {i.verifiedByName && <p className="text-xs text-[#6b7280]">{label(i.status)} by {i.verifiedByName}{i.verifierNote ? `: ${i.verifierNote}` : ""}</p>}
        </div>
    );
};

const VerifyInspection = ({ inspection, onClose, onDone }: { inspection: Inspection; onClose: () => void; onDone: () => void }) => {
    const { showToast } = useToast();
    const { busy, errors, run } = useSubmit();
    const [note, setNote] = useState("");
    const decide = async (approve: boolean) => {
        const r = await run(() => fleetService.verifyInspection(inspection.id, approve, note), showToast, approve ? "Inspection verified" : "Inspection rejected; the rider must redo it");
        if (r) onDone();
    };
    const open = inspection.status === "SUBMITTED";
    return (
        <Modal title={`${inspection.assetId} · ${inspection.riderName}`} subtitle={`Inspection at ${time(inspection.at)}`} onClose={onClose} wide
            footer={open ? <>
                <Btn kind="outline" onClick={() => decide(false)} disabled={busy}>Reject, redo it</Btn>
                <Btn onClick={() => decide(true)} disabled={busy}>{inspection.disposition === "DO_NOT_DISPATCH" ? "Confirm: take off the road" : "Verify"}</Btn>
            </> : <Btn kind="outline" onClick={onClose}>Close</Btn>}>
            <InspectionView inspection={inspection} />
            {open && (
                <Field label="Your note" error={errors.note} hint="Needed when rejecting." className="mt-3">
                    <TextArea value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Checked the rear brake myself, agree it's soft" />
                </Field>
            )}
            {open && inspection.disposition === "DO_NOT_DISPATCH" && <p className="mt-2 text-xs text-red-700">A critical item failed. Verifying takes the vehicle off the road until the defect is repaired and checked.</p>}
        </Modal>
    );
};

const CheckOutModal = ({ rider, vehicles, inspections, onClose, onDone }: { rider: RiderReadinessRow; vehicles: Vehicle[]; inspections: Inspection[]; onClose: () => void; onDone: () => void }) => {
    const { showToast } = useToast();
    const { settings } = useFleet();
    const { busy, errors, run } = useSubmit();
    const free = vehicles.filter((v) => v.status === "ACTIVE" && !v.currentRiderId);
    const [vehicleId, setVehicleId] = useState(rider.vehicleId && free.some((v) => v.id === rider.vehicleId) ? rider.vehicleId : free[0]?.id ?? "");
    const v = vehicles.find((x) => x.id === vehicleId);
    const insp = inspections.filter((i) => i.riderId === rider.riderId && i.vehicleId === vehicleId).sort((a, b) => b.at - a.at)[0];
    const [odo, setOdo] = useState(String(v?.odometerKm ?? ""));
    const [fuel, setFuel] = useState<FuelLevel>(insp?.fuelLevel ?? "HALF");
    const [condition, setCondition] = useState("");
    const [keys, setKeys] = useState(true);
    const [equipment, setEquipment] = useState<string[]>(["Delivery box", "Helmet", "Reflector vest"]);
    const afterHours = isAfterHours(Date.now(), settings.afterHoursStart, settings.afterHoursEnd);
    const [ah, setAh] = useState(false);
    const [ahReason, setAhReason] = useState("");
    const [override, setOverride] = useState("");
    const row = { ...rider, vehicleId, assetId: v?.assetId, vehicleStatus: v?.status, vehicleDocsBlocking: v?.docsBlocking ?? [], checkout: { id: "new", outAt: Date.now() }, inspection: insp ? { id: insp.id, disposition: insp.disposition, status: insp.status, at: insp.at } : null };
    const res = evaluateReadiness(row, Date.now(), settings);
    const blocked = !res.ready && settings.inspectionPolicy === "BLOCK";

    const submit = async () => {
        const r = await run(() => fleetService.checkOut({ vehicleId, riderId: rider.riderId, inspectionId: insp?.id ?? null, odometerKm: Number(odo), fuelLevel: fuel, condition, keysIssued: keys, equipment, afterHoursApproved: ah, afterHoursReason: ah ? ahReason : undefined, override: res.ready ? undefined : override }), showToast, `${v?.assetId} checked out to ${rider.riderName}`);
        if (r) onDone();
    };
    return (
        <Modal title={`Check out a vehicle to ${rider.riderName}`} subtitle="One rider is responsible for the vehicle until it's checked back in." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy || !vehicleId || blocked}>Check out</Btn></>}>
            <div className="space-y-3">
                <Field label="Vehicle" error={errors.vehicleId}>
                    <Select value={vehicleId} onChange={(e) => { setVehicleId(e.target.value); const nv = vehicles.find((x) => x.id === e.target.value); setOdo(String(nv?.odometerKm ?? "")); }}>
                        {free.length === 0 && <option value="">No vehicles available</option>}
                        {free.map((x) => <option key={x.id} value={x.id}>{x.assetId} · {x.make} {x.model} · {x.plateNumber}{x.id === rider.vehicleId ? " (usual)" : ""}</option>)}
                    </Select>
                </Field>
                {!res.ready && (
                    <div className={`rounded-lg border p-3 text-sm ${blocked ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
                        <div className="font-medium">{blocked ? "Can't check out yet" : "Not everything is in order"}</div>
                        <ul className="ml-4 list-disc">{res.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
                        {blocked && <p className="mt-1 text-xs">Fleet rules block this. Ask the rider to inspect this vehicle in the app, then verify it.</p>}
                    </div>
                )}
                {res.warnings.length > 0 && <p className="text-xs text-amber-700">{res.warnings.join(" · ")}</p>}
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Odometer (km)" error={errors.odometerKm}><Input inputMode="numeric" value={odo} onChange={(e) => setOdo(e.target.value.replace(/\D/g, ""))} /></Field>
                    <Field label="Fuel level"><Select value={fuel} onChange={(e) => setFuel(e.target.value as FuelLevel)}>{FUEL_LEVELS.map((f) => <option key={f} value={f}>{FUEL_LEVEL_LABEL[f]}</option>)}</Select></Field>
                </div>
                <Field label="Existing damage or marks" hint="Record what's already there so nobody is blamed for it later."><TextArea value={condition} onChange={(e) => setCondition(e.target.value)} placeholder="e.g. Scratch on left side of the box" /></Field>
                <div>
                    <div className="text-sm font-medium">Handed over</div>
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                        <Check checked={keys} onChange={setKeys}>Keys</Check>
                        {EQUIPMENT.map((e) => <Check key={e} checked={equipment.includes(e)} onChange={(c) => setEquipment(c ? [...equipment, e] : equipment.filter((x) => x !== e))}>{e}</Check>)}
                    </div>
                </div>
                {(afterHours || ah) && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                        <Check checked={ah} onChange={setAh}>Approve after-hours use ({settings.afterHoursStart}–{settings.afterHoursEnd})</Check>
                        {errors.afterHoursApproved && <p className="mt-1 text-xs text-red-600">{errors.afterHoursApproved}</p>}
                        {ah && <Field label="Reason" error={errors.afterHoursReason} className="mt-2"><Input value={ahReason} onChange={(e) => setAhReason(e.target.value)} placeholder="e.g. Late corporate delivery to Tema" /></Field>}
                    </div>
                )}
                {!afterHours && !ah && <button type="button" className="text-xs text-[#ea690c]" onClick={() => setAh(true)}>This vehicle will be used after {settings.afterHoursStart}</button>}
                {!res.ready && !blocked && <Field label="Reason to go ahead anyway" error={errors.override}><Input value={override} onChange={(e) => setOverride(e.target.value)} /></Field>}
            </div>
        </Modal>
    );
};

const CheckInModal = ({ checkout: c, onClose, onDone }: { checkout: Checkout; onClose: () => void; onDone: () => void }) => {
    const { showToast } = useToast();
    const { busy, errors, run } = useSubmit();
    const [odo, setOdo] = useState("");
    const [fuel, setFuel] = useState<FuelLevel>("HALF");
    const [condition, setCondition] = useState("");
    const [keys, setKeys] = useState(true);
    const [damage, setDamage] = useState(false);
    const [cat, setCat] = useState<DefectCategory>("BODY");
    const [sev, setSev] = useState<Severity>("LOW");
    const [desc, setDesc] = useState("");
    const submit = async () => {
        const r = await run(() => fleetService.checkIn(c.id, { odometerKm: Number(odo), fuelLevel: fuel, condition, keysReturned: keys, newDamage: damage ? { category: cat, severity: sev, description: desc } : null }), showToast, `${c.assetId} checked in`);
        if (r) onDone();
    };
    return (
        <Modal title={`Check in ${c.assetId} from ${c.riderName}`} subtitle={`Out since ${time(c.outAt)} at ${km(c.outOdometerKm)}`} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy || !odo || (damage && !desc.trim())}>Check in</Btn></>}>
            <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Odometer (km)" error={errors.odometerKm}><Input inputMode="numeric" value={odo} onChange={(e) => setOdo(e.target.value.replace(/\D/g, ""))} placeholder={String(c.outOdometerKm)} /></Field>
                    <Field label="Fuel level"><Select value={fuel} onChange={(e) => setFuel(e.target.value as FuelLevel)}>{FUEL_LEVELS.map((f) => <option key={f} value={f}>{FUEL_LEVEL_LABEL[f]}</option>)}</Select></Field>
                </div>
                {odo && Number(odo) >= c.outOdometerKm && <p className="text-xs text-[#6b7280]">{km(Number(odo) - c.outOdometerKm)} ridden on this shift.</p>}
                <Check checked={keys} onChange={setKeys}>Keys returned</Check>
                {!keys && <p className="text-xs text-red-700">Keys not returned is recorded on the key register and flagged.</p>}
                <Field label="Condition note"><TextArea value={condition} onChange={(e) => setCondition(e.target.value)} /></Field>
                <Check checked={damage} onChange={setDamage}>New damage or a fault since check-out</Check>
                {damage && (
                    <div className="space-y-2 rounded-lg border p-3">
                        <div className="grid grid-cols-2 gap-2">
                            <Field label="Type"><Select value={cat} onChange={(e) => setCat(e.target.value as DefectCategory)}>{DEFECT_CATEGORIES.map((x) => <option key={x} value={x}>{label(x)}</option>)}</Select></Field>
                            <Field label="How serious"><Select value={sev} onChange={(e) => setSev(e.target.value as Severity)}>{(["LOW", "MEDIUM", "HIGH", "CRITICAL"] as Severity[]).map((x) => <option key={x} value={x}>{label(x)}</option>)}</Select></Field>
                        </div>
                        <Field label="What's wrong"><TextArea value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
                        <p className="text-xs text-[#6b7280]">This opens a defect. If it came from a crash or theft, also record an incident.</p>
                    </div>
                )}
            </div>
        </Modal>
    );
};
