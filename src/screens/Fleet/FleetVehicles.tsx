import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, Plus, Search } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import fleetService, { type Disposal, type Transfer, type Vehicle, type VehicleInput } from "../../services/fleetService";
import {
    DEFECT_CATEGORIES, DOC_LABEL, FUEL_LEVEL_LABEL, REQUIRED_DOCS, VEHICLE_STATUS_LABEL, VEHICLE_TYPE_LABEL, daysLeft, docState, fuelConsumption,
    requiredDocStates, serviceDue, type DefectCategory, type DocOwner, type DocType, type FleetDocument, type FuelLevel, type Severity, type VehicleStatus, type VehicleType,
} from "../../utils/fleetRules";
import { useFleet } from "./FleetHub";
import { InspectionView } from "./FleetToday";
import {
    Btn, Card, Check, Empty, ErrorNote, FUEL_LEVELS, Field, Input, Loading, Modal, PhotoInput, Pill, Select, Table, TextArea, day, dayTime, fromDateInput,
    km, label, money, statusTone, toDateInput, useLoad, useSubmit,
} from "./fleetUi";

export const FleetVehicles = () => {
    const [params, setParams] = useSearchParams();
    const view = params.get("view") ?? "list";
    const vehicleId = params.get("vehicle");
    const setView = (v: string) => { const n = new URLSearchParams(params); n.set("view", v); n.delete("vehicle"); setParams(n); };
    if (vehicleId) return <VehicleDetailView id={vehicleId} onBack={() => { const n = new URLSearchParams(params); n.delete("vehicle"); setParams(n); }} />;
    return (
        <div className="space-y-4">
            <div className="flex gap-1">
                {[["list", "Fleet register"], ["documents", "Documents & expiry"], ["transfers", "Transfers"]].map(([k, l]) => (
                    <button key={k} onClick={() => setView(k)} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${view === k ? "bg-neutral-900 text-white" : "bg-white ring-1 ring-[#e5e7eb]"}`}>{l}</button>
                ))}
            </div>
            {view === "documents" ? <DocumentsView /> : view === "transfers" ? <TransfersView /> : <VehicleList />}
        </div>
    );
};

const VehicleList = () => {
    const { officeId, settings, go } = useFleet();
    const [q, setQ] = useState("");
    const [status, setStatus] = useState("");
    const [adding, setAdding] = useState(false);
    const list = useLoad(() => fleetService.listVehicles({ officeId }), [officeId]);
    const now = Date.now();
    const rows = (list.data ?? []).filter((v) => (!status || v.status === status) && (!q || `${v.assetId} ${v.plateNumber} ${v.make} ${v.model} ${v.defaultRiderName ?? ""} ${v.currentRiderName ?? ""}`.toLowerCase().includes(q.toLowerCase())));
    return (
        <Card title={`Fleet register (${list.data?.filter((v) => v.status !== "DISPOSED").length ?? 0} in fleet)`} actions={<Btn small onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Add vehicle</Btn>}>
            <div className="flex flex-wrap gap-2 border-b px-4 py-3">
                <div className="relative min-w-[200px] flex-1"><Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Asset ID, plate, make or rider" className="h-9 w-full rounded-lg border border-[#d1d1d1] pl-8 pr-2 text-sm" /></div>
                <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 rounded-lg border border-[#d1d1d1] px-2 text-sm"><option value="">All statuses</option>{Object.entries(VEHICLE_STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </div>
            {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : rows.length === 0 ? <Empty>No vehicles match.</Empty> : (
                <Table head={["Asset", "Vehicle", "Station", "Status", "Rider", "Odometer", "Service", "Documents"]}>
                    {rows.map((v) => {
                        const s = serviceDue(v, now, settings);
                        return (
                            <tr key={v.id} className="cursor-pointer hover:bg-gray-50" onClick={() => go("vehicles", { vehicle: v.id })}>
                                <td className="px-3 py-2.5 font-medium text-[#ea690c]">{v.assetId}<div className="text-xs font-normal text-[#6b7280]">{v.plateNumber}</div></td>
                                <td className="px-3 py-2.5">{v.make} {v.model}<div className="text-xs text-[#6b7280]">{VEHICLE_TYPE_LABEL[v.type]}{v.year ? ` · ${v.year}` : ""}</div></td>
                                <td className="px-3 py-2.5">{v.officeName}</td>
                                <td className="px-3 py-2.5"><Pill tone={statusTone(v.status)} title={v.statusReason ?? undefined}>{VEHICLE_STATUS_LABEL[v.status]}</Pill></td>
                                <td className="px-3 py-2.5">{v.currentRiderName ? <><Pill tone="blue">Out</Pill> {v.currentRiderName}</> : v.defaultRiderName || <span className="text-[#6b7280]">—</span>}</td>
                                <td className="px-3 py-2.5">{km(v.odometerKm)}</td>
                                <td className="px-3 py-2.5">{s.state === "OK" ? <span className="text-xs text-[#6b7280]">{s.kmLeft != null ? `${km(s.kmLeft)} left` : "OK"}</span> : <Pill tone={statusTone(s.state)}>{s.state === "NO_BASELINE" ? "No record" : label(s.state)}</Pill>}</td>
                                <td className="px-3 py-2.5">{v.docsBlocking?.length ? <Pill tone="red">{v.docsBlocking.length} expired/missing</Pill> : <Pill tone="green">OK</Pill>}</td>
                            </tr>
                        );
                    })}
                </Table>
            )}
            {adding && <VehicleForm onClose={() => setAdding(false)} onSaved={(v) => { setAdding(false); list.reload(); go("vehicles", { vehicle: v.id }); }} />}
        </Card>
    );
};

const VehicleForm = ({ vehicle, onClose, onSaved }: { vehicle?: Vehicle; onClose: () => void; onSaved: (v: Vehicle) => void }) => {
    const { showToast } = useToast();
    const { isAdmin, stations, riders, officeId } = useFleet();
    const { busy, errors, run } = useSubmit();
    const [f, setF] = useState<Record<string, any>>(() => ({
        assetId: vehicle?.assetId ?? "", type: vehicle?.type ?? "MOTORCYCLE", make: vehicle?.make ?? "", model: vehicle?.model ?? "", year: vehicle?.year ?? "", colour: vehicle?.colour ?? "",
        plateNumber: vehicle?.plateNumber ?? "", chassisNumber: vehicle?.chassisNumber ?? "", engineNumber: vehicle?.engineNumber ?? "",
        acquiredOn: toDateInput(vehicle?.acquiredOn), purchasePrice: vehicle?.purchasePrice ?? "", ownership: vehicle?.ownership ?? "OWNED", financier: vehicle?.financier ?? "",
        officeId: vehicle?.officeId ?? officeId ?? "", trackerId: vehicle?.trackerId ?? "", trackerImei: vehicle?.trackerImei ?? "", odometerKm: vehicle?.odometerKm ?? "",
        lastServiceKm: vehicle?.lastServiceKm ?? "", lastServiceAt: toDateInput(vehicle?.lastServiceAt), serviceIntervalKm: vehicle?.serviceIntervalKm ?? "", serviceIntervalDays: vehicle?.serviceIntervalDays ?? "",
        expectedLifeKm: vehicle?.expectedLifeKm ?? "", expectedLifeMonths: vehicle?.expectedLifeMonths ?? "", defaultRiderId: vehicle?.defaultRiderId ?? "", notes: vehicle?.notes ?? "", photos: vehicle?.photos ?? [],
    }));
    const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
    const num = (v: any) => (v === "" || v == null ? null : Number(v));
    const save = async () => {
        const body: VehicleInput = {
            ...f, year: num(f.year), purchasePrice: num(f.purchasePrice), odometerKm: Number(f.odometerKm) || 0, lastServiceKm: num(f.lastServiceKm), serviceIntervalKm: num(f.serviceIntervalKm),
            serviceIntervalDays: num(f.serviceIntervalDays), expectedLifeKm: num(f.expectedLifeKm), expectedLifeMonths: num(f.expectedLifeMonths), acquiredOn: fromDateInput(f.acquiredOn), lastServiceAt: fromDateInput(f.lastServiceAt),
            defaultRiderId: f.defaultRiderId || null, financier: f.ownership === "OWNED" ? null : f.financier, type: f.type as VehicleType,
        } as VehicleInput;
        const r = await run(() => (vehicle ? fleetService.updateVehicle(vehicle.id, body) : fleetService.createVehicle(body)), showToast, vehicle ? "Vehicle updated" : `${f.assetId} added to the fleet`);
        if (r) onSaved(r);
    };
    const E = errors;
    return (
        <Modal wide title={vehicle ? `Edit ${vehicle.assetId}` : "Add a vehicle to the fleet"} subtitle="Every company vehicle must be on the register before it's used (FLT-001)." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy}>{vehicle ? "Save" : "Add vehicle"}</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Asset ID *" error={E.assetId} hint="e.g. MM-MC-012"><Input value={f.assetId} onChange={set("assetId")} /></Field>
                <Field label="Type"><Select value={f.type} onChange={set("type")}>{Object.entries(VEHICLE_TYPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                <Field label="Plate number *" error={E.plateNumber}><Input value={f.plateNumber} onChange={set("plateNumber")} /></Field>
                <Field label="Make *" error={E.make}><Input value={f.make} onChange={set("make")} /></Field>
                <Field label="Model"><Input value={f.model} onChange={set("model")} /></Field>
                <Field label="Year"><Input inputMode="numeric" value={f.year} onChange={set("year")} /></Field>
                <Field label="Chassis number"><Input value={f.chassisNumber} onChange={set("chassisNumber")} /></Field>
                <Field label="Engine number"><Input value={f.engineNumber} onChange={set("engineNumber")} /></Field>
                <Field label="Colour"><Input value={f.colour} onChange={set("colour")} /></Field>
                {isAdmin && !vehicle ? (
                    <Field label="Station *" error={E.officeId}><Select value={f.officeId} onChange={set("officeId")}><option value="">Choose…</option>{stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
                ) : <Field label="Station" hint={vehicle ? "Use a transfer to move it." : undefined}><Input disabled value={vehicle?.officeName ?? "Your station"} /></Field>}
                <Field label="Usual rider"><Select value={f.defaultRiderId} onChange={set("defaultRiderId")}><option value="">None</option>{riders.map((r) => <option key={r.riderId} value={r.riderId}>{r.riderName}</option>)}</Select></Field>
                <Field label="Odometer now (km)" error={E.odometerKm}><Input inputMode="numeric" value={f.odometerKm} onChange={set("odometerKm")} /></Field>
            </div>
            <h4 className="mb-2 mt-5 text-sm font-semibold">Purchase</h4>
            <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Acquired on"><Input type="date" value={f.acquiredOn} onChange={set("acquiredOn")} /></Field>
                <Field label="Purchase price (GHS)"><Input inputMode="decimal" value={f.purchasePrice} onChange={set("purchasePrice")} /></Field>
                <Field label="Ownership"><Select value={f.ownership} onChange={set("ownership")}><option value="OWNED">Owned</option><option value="FINANCED">Financed</option><option value="LEASED">Leased</option></Select></Field>
                {f.ownership !== "OWNED" && <Field label="Financier / lessor"><Input value={f.financier} onChange={set("financier")} /></Field>}
                <Field label="Expected life (km)"><Input inputMode="numeric" value={f.expectedLifeKm} onChange={set("expectedLifeKm")} /></Field>
                <Field label="Expected life (months)"><Input inputMode="numeric" value={f.expectedLifeMonths} onChange={set("expectedLifeMonths")} /></Field>
            </div>
            <h4 className="mb-2 mt-5 text-sm font-semibold">Tracker and servicing</h4>
            <div className="grid gap-3 sm:grid-cols-3">
                <Field label="TracksolidPro device name"><Input value={f.trackerId} onChange={set("trackerId")} /></Field>
                <Field label="Tracker IMEI"><Input inputMode="numeric" value={f.trackerImei} onChange={set("trackerImei")} /></Field>
                <div />
                <Field label="Last service (km)"><Input inputMode="numeric" value={f.lastServiceKm} onChange={set("lastServiceKm")} /></Field>
                <Field label="Last service date"><Input type="date" value={f.lastServiceAt} onChange={set("lastServiceAt")} /></Field>
                <div />
                <Field label="Service every (km)" hint="Blank = fleet default"><Input inputMode="numeric" value={f.serviceIntervalKm} onChange={set("serviceIntervalKm")} /></Field>
                <Field label="…or every (days)" hint="Whichever comes first"><Input inputMode="numeric" value={f.serviceIntervalDays} onChange={set("serviceIntervalDays")} /></Field>
            </div>
            <Field label="Photos (condition when registered)" className="mt-4"><PhotoInput urls={f.photos} onChange={(photos) => setF((x) => ({ ...x, photos }))} max={6} capture={false} /></Field>
            <Field label="Notes" className="mt-3"><TextArea value={f.notes} onChange={set("notes")} /></Field>
        </Modal>
    );
};

const VehicleDetailView = ({ id, onBack }: { id: string; onBack: () => void }) => {
    const { settings, isAdmin, go } = useFleet();
    const { showToast } = useToast();
    const d = useLoad(() => fleetService.getVehicle(id), [id]);
    const [modal, setModal] = useState<null | "edit" | "status" | "doc" | "transfer" | "dispose" | "defect" | { doc: FleetDocument } | { insp: string }>(null);
    const [section, setSection] = useState("history");
    const { busy, run } = useSubmit();
    if (d.loading && !d.data) return <Loading />;
    if (d.error || !d.data) return <ErrorNote message={d.error ?? "Not found"} onRetry={d.reload} />;
    const { vehicle: v } = d.data;
    const now = Date.now();
    const s = serviceDue(v, now, settings);
    const docStates = requiredDocStates("VEHICLE", v.id, d.data.documents, now, settings.expiryReminderDays);
    const fuel = fuelConsumption(d.data.fuel, settings.fuelVarianceThresholdPct);
    const close = () => { setModal(null); d.reload(); };
    const disposed = v.status === "DISPOSED";
    const decideDisposal = async (approve: boolean) => {
        const note = approve ? "" : window.prompt("Why is the disposal rejected?") ?? "";
        if (!approve && !note) return;
        if (await run(() => fleetService.decideDisposal(v.id, approve, note), showToast, approve ? "Disposal approved" : "Disposal rejected")) d.reload();
    };

    return (
        <div className="space-y-4">
            <button onClick={onBack} className="flex items-center gap-1 text-sm text-[#ea690c]"><ArrowLeft className="h-4 w-4" />All vehicles</button>
            <Card>
                <div className="flex flex-wrap items-start gap-4 p-4">
                    {v.photos?.[0] && <img src={v.photos[0]} alt="" className="h-20 w-28 rounded-lg border object-cover" />}
                    <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{v.assetId}</h2><Pill tone={statusTone(v.status)}>{VEHICLE_STATUS_LABEL[v.status]}</Pill>{v.currentRiderName && <Pill tone="blue">Out with {v.currentRiderName}</Pill>}</div>
                        <p className="text-sm text-[#4b5563]">{v.make} {v.model} {v.year ?? ""} · {v.plateNumber} · {v.officeName}</p>
                        {v.statusReason && <p className="mt-1 text-sm text-amber-800">{v.statusReason}</p>}
                    </div>
                    {!disposed && (
                        <div className="flex flex-wrap gap-1.5">
                            <Btn small kind="outline" onClick={() => setModal("edit")}>Edit</Btn>
                            <Btn small kind="outline" onClick={() => setModal("defect")}>Report defect</Btn>
                            <Btn small kind="outline" onClick={() => setModal("status")}>Change status</Btn>
                            <Btn small kind="outline" onClick={() => setModal("transfer")} disabled={v.status === "IN_TRANSIT" || !!v.currentRiderId}>Transfer</Btn>
                            {v.status !== "PENDING_DISPOSAL" && <Btn small kind="outline" onClick={() => setModal("dispose")} disabled={!!v.currentRiderId}>Dispose</Btn>}
                        </div>
                    )}
                </div>
                {v.status === "PENDING_DISPOSAL" && d.data.disposal && (
                    <div className="mx-4 mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
                        <b>Disposal requested</b> by {d.data.disposal.requestedByName}: {label(d.data.disposal.reason)}, {label(d.data.disposal.method)}{d.data.disposal.proceeds ? `, proceeds ${money(d.data.disposal.proceeds)}` : ""}.
                        {isAdmin ? <div className="mt-2 flex gap-2"><Btn small onClick={() => decideDisposal(true)} disabled={busy}>Approve disposal</Btn><Btn small kind="outline" onClick={() => decideDisposal(false)} disabled={busy}>Reject</Btn></div> : <div className="text-xs">Waiting for an admin to approve.</div>}
                    </div>
                )}
                <div className="grid grid-cols-2 gap-px border-t bg-[#eef0f2] sm:grid-cols-4">
                    {[
                        ["Odometer", km(v.odometerKm)],
                        ["Next service", s.state === "NO_BASELINE" ? "No service record" : `${s.dueKm != null ? km(s.dueKm) : ""}${s.dueAt ? ` or ${day(s.dueAt)}` : ""}`],
                        ["Tracker", v.trackerId ? `${v.trackerId}${v.trackerImei ? ` · ${v.trackerImei}` : ""}` : "None"],
                        ["Fuel", fuel.medianKmPerLitre ? `${fuel.medianKmPerLitre} km/l usual` : "No fill-ups"],
                        ["Purchased", v.acquiredOn ? `${day(v.acquiredOn)} · ${money(v.purchasePrice)}` : "—"],
                        ["Ownership", `${label(v.ownership)}${v.financier ? ` · ${v.financier}` : ""}`],
                        ["Usual rider", v.defaultRiderName || "—"],
                        ["Chassis / engine", `${v.chassisNumber ?? "—"} / ${v.engineNumber ?? "—"}`],
                    ].map(([l, val]) => <div key={l} className="bg-white px-4 py-2.5"><div className="text-xs text-[#6b7280]">{l}</div><div className="text-sm">{val}</div></div>)}
                </div>
            </Card>

            <Card title="Documents" actions={!disposed && <Btn small kind="outline" onClick={() => setModal("doc")}><Plus className="h-4 w-4" />Add document</Btn>}>
                <ul className="divide-y divide-[#eef0f2]">
                    {docStates.map(({ type, doc, state }) => (
                        <li key={type} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                            <span className="w-48 font-medium">{DOC_LABEL[type]}</span>
                            <Pill tone={statusTone(state)}>{state === "EXPIRING" ? `Expires in ${daysLeft(doc!.expiresOn!, now)} days` : label(state)}</Pill>
                            <span className="flex-1 text-xs text-[#6b7280]">{doc ? `${doc.number ?? ""}${doc.expiresOn ? ` · expires ${day(doc.expiresOn)}` : " · no expiry"}` : "Not on file"}{doc?.fileUrl && <> · <a href={doc.fileUrl} target="_blank" rel="noreferrer" className="text-[#ea690c]">view scan</a></>}</span>
                            {!disposed && <Btn small kind="ghost" onClick={() => setModal(doc ? { doc } : "doc")}>{doc ? "Renew" : "Add"}</Btn>}
                        </li>
                    ))}
                </ul>
            </Card>

            <div className="flex flex-wrap gap-1">
                {[["history", "History"], ["inspections", `Inspections (${d.data.inspections.length})`], ["defects", `Defects & repairs (${d.data.defects.length + d.data.workOrders.length})`], ["fuel", `Fuel (${d.data.fuel.length})`], ["custody", `Check-outs (${d.data.checkouts.length})`], ["incidents", `Incidents & transfers (${d.data.incidents.length + d.data.transfers.length})`]].map(([k, l]) => (
                    <button key={k} onClick={() => setSection(k)} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${section === k ? "bg-neutral-900 text-white" : "bg-white ring-1 ring-[#e5e7eb]"}`}>{l}</button>
                ))}
            </div>
            <Card>
                {section === "history" && (d.data.events.length === 0 ? <Empty>No history yet.</Empty> : (
                    <ol className="divide-y divide-[#eef0f2]">{d.data.events.map((e, i) => <li key={i} className="flex gap-3 px-4 py-2 text-sm"><span className="w-32 shrink-0 text-xs text-[#6b7280]">{dayTime(e.at)}</span><span className="flex-1">{e.text}</span><span className="text-xs text-[#6b7280]">{e.byName}</span></li>)}</ol>
                ))}
                {section === "inspections" && (d.data.inspections.length === 0 ? <Empty>No inspections.</Empty> : (
                    <Table head={["When", "Rider", "Result", "Odometer", "Checked by"]}>
                        {d.data.inspections.map((i) => <tr key={i.id} className="cursor-pointer hover:bg-gray-50" onClick={() => setModal({ insp: i.id })}><td className="px-3 py-2">{dayTime(i.at)}</td><td className="px-3 py-2">{i.riderName}</td><td className="px-3 py-2"><Pill tone={statusTone(i.disposition)}>{label(i.disposition)}</Pill></td><td className="px-3 py-2">{km(i.odometerKm)}</td><td className="px-3 py-2 text-xs">{i.verifiedByName ?? label(i.status)}</td></tr>)}
                    </Table>
                ))}
                {section === "defects" && (
                    <div className="divide-y divide-[#eef0f2]">
                        {d.data.defects.map((x) => <div key={x.id} className="flex flex-wrap gap-2 px-4 py-2 text-sm"><span className="font-medium">{x.ref}</span><Pill tone={statusTone(x.severity)}>{label(x.severity)}</Pill><Pill tone={x.status === "CLOSED" ? "green" : "amber"}>{label(x.status)}</Pill><span className="flex-1">{x.description}</span><span className="text-xs text-[#6b7280]">{day(x.reportedAt)}{x.repeatOfId ? " · repeat" : ""}</span></div>)}
                        {d.data.workOrders.map((w) => <div key={w.id} className="flex flex-wrap gap-2 px-4 py-2 text-sm"><span className="font-medium">{w.ref}</span><Pill tone={statusTone(w.status)}>{label(w.status)}</Pill><span className="flex-1">{w.description}{w.vendorName ? ` · ${w.vendorName}` : ""}</span><span className="text-xs">{money(w.totalCost ?? w.quoteAmount)}</span></div>)}
                        {d.data.defects.length + d.data.workOrders.length === 0 && <Empty>No defects or repairs.</Empty>}
                        <div className="px-4 py-2"><Btn small kind="ghost" onClick={() => go("repairs", { vehicleFilter: v.id })}>Open in Defects & repairs</Btn></div>
                    </div>
                )}
                {section === "fuel" && (fuel.rows.length === 0 ? <Empty>No fill-ups recorded.</Empty> : (
                    <>
                        <div className="grid grid-cols-3 gap-px border-b bg-[#eef0f2]">
                            {[["Usual consumption", fuel.medianKmPerLitre ? `${fuel.medianKmPerLitre} km/l` : "—"], ["Distance", km(fuel.totalKm)], ["Cost per km", fuel.costPerKm != null ? `GHS ${fuel.costPerKm.toFixed(2)}` : "—"]].map(([l, val]) => <div key={l} className="bg-white px-4 py-2"><div className="text-xs text-[#6b7280]">{l}</div><div className="text-sm font-medium">{val}</div></div>)}
                        </div>
                        <Table head={["Date", "Rider", "Litres", "Amount", "Odometer", "km since last", "km/l"]}>
                            {fuel.rows.map((r) => <tr key={r.id} className={r.flagged ? "bg-red-50" : ""}><td className="px-3 py-2">{day(r.at)}</td><td className="px-3 py-2">{r.riderName ?? "—"}</td><td className="px-3 py-2">{r.litres}</td><td className="px-3 py-2">{money(r.amount)}</td><td className="px-3 py-2">{km(r.odometerKm)}</td><td className="px-3 py-2">{r.kmSinceLast ?? "—"}</td><td className="px-3 py-2">{r.kmPerLitre ?? "—"}{r.flagged && <Pill tone="red">check</Pill>}</td></tr>)}
                        </Table>
                    </>
                ))}
                {section === "custody" && (d.data.checkouts.length === 0 ? <Empty>Never checked out.</Empty> : (
                    <Table head={["Rider", "Out", "Back", "Distance", "Keys"]}>
                        {d.data.checkouts.map((c) => <tr key={c.id}><td className="px-3 py-2">{c.riderName}</td><td className="px-3 py-2">{dayTime(c.outAt)}<div className="text-xs text-[#6b7280]">{km(c.outOdometerKm)} · {FUEL_LEVEL_LABEL[c.outFuelLevel]}</div></td><td className="px-3 py-2">{c.inAt ? dayTime(c.inAt) : <Pill tone="blue">Out</Pill>}</td><td className="px-3 py-2">{c.inOdometerKm != null ? km(c.inOdometerKm - c.outOdometerKm) : "—"}</td><td className="px-3 py-2">{c.status === "OUT" ? "With rider" : c.keysReturned ? "Returned" : <span className="text-red-700">Not returned</span>}</td></tr>)}
                    </Table>
                ))}
                {section === "incidents" && (
                    <div className="divide-y divide-[#eef0f2]">
                        {d.data.incidents.map((i) => <button key={i.id} onClick={() => go("incidents", { incident: i.id })} className="flex w-full flex-wrap gap-2 px-4 py-2 text-left text-sm hover:bg-gray-50"><span className="font-medium">{i.ref}</span><Pill tone="red">{label(i.type)}</Pill><Pill tone={statusTone(i.status)}>{label(i.status)}</Pill><span className="flex-1">{i.description}</span><span className="text-xs text-[#6b7280]">{day(i.at)}</span></button>)}
                        {d.data.transfers.map((t) => <div key={t.id} className="flex flex-wrap gap-2 px-4 py-2 text-sm"><Pill tone="blue">Transfer</Pill><span className="flex-1">{t.fromOfficeName} → {t.toOfficeName}: {t.reason}</span><Pill tone={statusTone(t.status)}>{label(t.status)}</Pill><span className="text-xs text-[#6b7280]">{day(t.sentAt)}</span></div>)}
                        {d.data.incidents.length + d.data.transfers.length === 0 && <Empty>None.</Empty>}
                    </div>
                )}
            </Card>

            {modal === "edit" && <VehicleForm vehicle={v} onClose={() => setModal(null)} onSaved={close} />}
            {modal === "status" && <StatusModal vehicle={v} onClose={() => setModal(null)} onSaved={close} />}
            {modal === "doc" && <DocumentForm ownerType="VEHICLE" ownerId={v.id} ownerName={v.assetId} onClose={() => setModal(null)} onSaved={close} />}
            {modal && typeof modal === "object" && "doc" in modal && <DocumentForm ownerType="VEHICLE" ownerId={v.id} ownerName={v.assetId} replaces={modal.doc} onClose={() => setModal(null)} onSaved={close} />}
            {modal && typeof modal === "object" && "insp" in modal && (() => { const i = d.data!.inspections.find((x) => x.id === modal.insp); return i ? <Modal title={`Inspection · ${dayTime(i.at)}`} subtitle={i.riderName} onClose={() => setModal(null)} wide><InspectionView inspection={i} /></Modal> : null; })()}
            {modal === "transfer" && <TransferForm vehicle={v} onClose={() => setModal(null)} onSaved={close} />}
            {modal === "dispose" && <DisposalForm vehicle={v} onClose={() => setModal(null)} onSaved={close} />}
            {modal === "defect" && <DefectForm vehicleId={v.id} onClose={() => setModal(null)} onSaved={close} />}
        </div>
    );
};

const StatusModal = ({ vehicle: v, onClose, onSaved }: { vehicle: Vehicle; onClose: () => void; onSaved: () => void }) => {
    const { showToast } = useToast();
    const { busy, errors, run } = useSubmit();
    const options: VehicleStatus[] = ["ACTIVE", "RESTRICTED", "OUT_OF_SERVICE"];
    const [status, setStatus] = useState<VehicleStatus>(v.status === "ACTIVE" ? "RESTRICTED" : "ACTIVE");
    const [reason, setReason] = useState("");
    const save = async () => { if (await run(() => fleetService.setVehicleStatus(v.id, status, reason), showToast, "Status changed")) onSaved(); };
    return (
        <Modal title={`Change status of ${v.assetId}`} onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy || status === v.status}>Save</Btn></>}>
            <div className="space-y-3">
                <Field label="New status"><Select value={status} onChange={(e) => setStatus(e.target.value as VehicleStatus)}>{options.map((o) => <option key={o} value={o} disabled={o === v.status}>{VEHICLE_STATUS_LABEL[o]}</option>)}</Select></Field>
                <p className="text-xs text-[#6b7280]">Restricted: can't be dispatched until lifted. Out of service: off the road. Returning to service is refused while documents are expired or a defect still keeps it off the road.</p>
                <Field label="Reason" error={errors.reason}><TextArea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            </div>
        </Modal>
    );
};

export const DocumentForm = ({ ownerType, ownerId, ownerName, replaces, onClose, onSaved }: { ownerType: DocOwner; ownerId: string; ownerName: string; replaces?: FleetDocument; onClose: () => void; onSaved: () => void }) => {
    const { showToast } = useToast();
    const { busy, errors, run } = useSubmit();
    const types: DocType[] = ownerType === "VEHICLE" ? [...REQUIRED_DOCS.VEHICLE, "OTHER"] : ["DRIVING_LICENCE", "OTHER"];
    const [docType, setDocType] = useState<DocType>(replaces?.docType ?? types[0]);
    const [number, setNumber] = useState("");
    const [issued, setIssued] = useState("");
    const [expires, setExpires] = useState("");
    const [files, setFiles] = useState<string[]>([]);
    const save = async () => {
        const r = await run(() => fleetService.addDocument({ ownerType, ownerId, docType, number, issuedOn: fromDateInput(issued) ?? undefined, expiresOn: fromDateInput(expires), fileUrl: files[0], replacesId: replaces?.id }), showToast, replaces ? "Document renewed" : "Document added");
        if (r) onSaved();
    };
    return (
        <Modal title={`${replaces ? "Renew" : "Add"} ${replaces ? DOC_LABEL[replaces.docType].toLowerCase() : "document"} · ${ownerName}`} subtitle="Check the original before saving: records must be verified, not assumed." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy}>Save</Btn></>}>
            <div className="space-y-3">
                {!replaces && <Field label="Type" error={errors.docType}><Select value={docType} onChange={(e) => setDocType(e.target.value as DocType)}>{types.map((t) => <option key={t} value={t}>{DOC_LABEL[t]}</option>)}</Select></Field>}
                <Field label="Document / policy number"><Input value={number} onChange={(e) => setNumber(e.target.value)} /></Field>
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Issued on"><Input type="date" value={issued} onChange={(e) => setIssued(e.target.value)} /></Field>
                    <Field label={docType === "REGISTRATION" ? "Expires on (if any)" : "Expires on *"} error={errors.expiresOn}><Input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></Field>
                </div>
                <Field label="Scan or photo"><PhotoInput urls={files} onChange={setFiles} max={1} capture={false} label="Upload" /></Field>
                {replaces && <p className="text-xs text-[#6b7280]">The old document ({replaces.number ?? "no number"}, expired {day(replaces.expiresOn)}) stays in the history as evidence.</p>}
            </div>
        </Modal>
    );
};

const TransferForm = ({ vehicle: v, onClose, onSaved }: { vehicle: Vehicle; onClose: () => void; onSaved: () => void }) => {
    const { showToast } = useToast();
    const { stations } = useFleet();
    const { busy, errors, run } = useSubmit();
    const [f, setF] = useState({ toOfficeId: "", reason: "", transporterName: "", odometerKm: String(v.odometerKm), fuelLevel: "HALF" as FuelLevel, condition: "", accessories: "Box, keys, documents" });
    const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
    const save = async () => { if (await run(() => fleetService.createTransfer({ ...f, vehicleId: v.id, odometerKm: Number(f.odometerKm) }), showToast, "Transfer started; the receiving station must sign for it")) onSaved(); };
    return (
        <Modal title={`Transfer ${v.assetId} to another station`} subtitle="The vehicle stays on your register until the receiving station accepts it." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy || !f.toOfficeId}>Send</Btn></>}>
            <div className="space-y-3">
                <Field label="To station" error={errors.toOfficeId}><Select value={f.toOfficeId} onChange={set("toOfficeId")}><option value="">Choose…</option>{stations.filter((s) => s.id !== v.officeId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
                <Field label="Reason" error={errors.reason}><Input value={f.reason} onChange={set("reason")} /></Field>
                <Field label="Who is moving it"><Input value={f.transporterName} onChange={set("transporterName")} /></Field>
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Odometer (km)"><Input inputMode="numeric" value={f.odometerKm} onChange={set("odometerKm")} /></Field>
                    <Field label="Fuel"><Select value={f.fuelLevel} onChange={set("fuelLevel")}>{FUEL_LEVELS.map((x) => <option key={x} value={x}>{FUEL_LEVEL_LABEL[x]}</option>)}</Select></Field>
                </div>
                <Field label="Condition before transfer"><TextArea value={f.condition} onChange={set("condition")} /></Field>
                <Field label="Keys, documents and accessories sent"><Input value={f.accessories} onChange={set("accessories")} /></Field>
            </div>
        </Modal>
    );
};

const DisposalForm = ({ vehicle: v, onClose, onSaved }: { vehicle: Vehicle; onClose: () => void; onSaved: () => void }) => {
    const { showToast } = useToast();
    const { busy, run } = useSubmit();
    const [f, setF] = useState({ reason: "UNECONOMIC_REPAIR" as Disposal["reason"], method: "SALE" as Disposal["method"], proceeds: "", buyer: "", notes: "", brandingRemoved: false, trackerRemoved: false, documentsRetained: false, evidence: [] as string[] });
    const ready = f.brandingRemoved && f.trackerRemoved && f.documentsRetained;
    const save = async () => {
        const r = await run(() => fleetService.requestDisposal(v.id, { reason: f.reason, method: f.method, proceeds: f.proceeds ? Number(f.proceeds) : null, buyer: f.buyer, notes: f.notes, brandingRemoved: f.brandingRemoved, trackerRemoved: f.trackerRemoved, documentsRetained: f.documentsRetained, evidenceUrl: f.evidence[0] }), showToast, "Disposal sent to an admin for approval");
        if (r) onSaved();
    };
    return (
        <Modal title={`Dispose of ${v.assetId}`} subtitle="Needs management approval (FLT-019). The vehicle leaves the active fleet and tracking once approved." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn kind="danger" onClick={save} disabled={busy || !ready}>Request disposal</Btn></>}>
            <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Reason"><Select value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value as Disposal["reason"] })}>{["UNSAFE", "UNECONOMIC_REPAIR", "OBSOLETE", "ACCIDENT_WRITE_OFF", "SALE", "OTHER"].map((x) => <option key={x} value={x}>{label(x)}</option>)}</Select></Field>
                    <Field label="How"><Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value as Disposal["method"] })}>{["SALE", "WRITE_OFF", "SCRAP", "RETURN_TO_LESSOR"].map((x) => <option key={x} value={x}>{label(x)}</option>)}</Select></Field>
                    <Field label="Proceeds (GHS)"><Input inputMode="decimal" value={f.proceeds} onChange={(e) => setF({ ...f, proceeds: e.target.value })} /></Field>
                    <Field label="Buyer"><Input value={f.buyer} onChange={(e) => setF({ ...f, buyer: e.target.value })} /></Field>
                </div>
                <Field label="Notes"><TextArea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
                <div className="space-y-1.5 rounded-lg border p-3">
                    <Check checked={f.brandingRemoved} onChange={(c) => setF({ ...f, brandingRemoved: c })}>M&M branding and identifiers removed</Check>
                    <Check checked={f.trackerRemoved} onChange={(c) => setF({ ...f, trackerRemoved: c })}>Tracker removed (or recorded as staying)</Check>
                    <Check checked={f.documentsRetained} onChange={(c) => setF({ ...f, documentsRetained: c })}>Company documents and records kept</Check>
                </div>
                <Field label="Sale agreement / write-off evidence"><PhotoInput urls={f.evidence} onChange={(evidence) => setF({ ...f, evidence })} max={1} capture={false} label="Upload" /></Field>
            </div>
        </Modal>
    );
};

export const DefectForm = ({ vehicleId, onClose, onSaved }: { vehicleId?: string; onClose: () => void; onSaved: () => void }) => {
    const { showToast } = useToast();
    const { officeId } = useFleet();
    const { busy, errors, run } = useSubmit();
    const vehicles = useLoad(() => fleetService.listVehicles({ officeId }), [officeId]);
    const [vid, setVid] = useState(vehicleId ?? "");
    const [category, setCategory] = useState<DefectCategory>("OTHER");
    const [severity, setSeverity] = useState<Severity>("MEDIUM");
    const [description, setDescription] = useState("");
    const [photos, setPhotos] = useState<string[]>([]);
    const save = async () => { if (await run(() => fleetService.reportDefect({ vehicleId: vid, category, severity, description, photos }), showToast, "Defect recorded")) onSaved(); };
    return (
        <Modal title="Report a defect" onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy || !vid}>Save</Btn></>}>
            <div className="space-y-3">
                {!vehicleId && <Field label="Vehicle"><Select value={vid} onChange={(e) => setVid(e.target.value)}><option value="">Choose…</option>{(vehicles.data ?? []).filter((v) => v.status !== "DISPOSED").map((v) => <option key={v.id} value={v.id}>{v.assetId} · {v.plateNumber}</option>)}</Select></Field>}
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Type"><Select value={category} onChange={(e) => setCategory(e.target.value as DefectCategory)}>{DEFECT_CATEGORIES.map((c) => <option key={c} value={c}>{label(c)}</option>)}</Select></Field>
                    <Field label="How serious"><Select value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>{(["LOW", "MEDIUM", "HIGH", "CRITICAL"] as Severity[]).map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select></Field>
                </div>
                {severity === "CRITICAL" && <p className="text-xs text-red-700">A critical defect takes the vehicle off the road straight away.</p>}
                <Field label="What's wrong" error={errors.description}><TextArea value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
                <Field label="Photos"><PhotoInput urls={photos} onChange={setPhotos} /></Field>
            </div>
        </Modal>
    );
};

const DocumentsView = () => {
    const { officeId, settings, riders } = useFleet();
    const docs = useLoad(() => fleetService.listDocuments({ officeId }), [officeId]);
    const vehicles = useLoad(() => fleetService.listVehicles({ officeId }), [officeId]);
    const [add, setAdd] = useState<null | { ownerType: DocOwner; ownerId: string; ownerName: string; replaces?: FleetDocument }>(null);
    const [filter, setFilter] = useState<"problems" | "all">("problems");
    const now = Date.now();
    const rows = useMemo(() => {
        const out: { ownerType: DocOwner; ownerId: string; ownerName: string; type: DocType; doc?: FleetDocument; state: ReturnType<typeof docState> }[] = [];
        for (const v of (vehicles.data ?? []).filter((x) => x.status !== "DISPOSED")) for (const s of requiredDocStates("VEHICLE", v.id, docs.data ?? [], now, settings.expiryReminderDays)) out.push({ ownerType: "VEHICLE", ownerId: v.id, ownerName: v.assetId, ...s });
        for (const r of riders) for (const s of requiredDocStates("RIDER", r.riderId, docs.data ?? [], now, settings.expiryReminderDays)) out.push({ ownerType: "RIDER", ownerId: r.riderId, ownerName: r.riderName, ...s });
        const rank = { EXPIRED: 0, MISSING: 1, EXPIRING: 2, VALID: 3 };
        return out.sort((a, b) => rank[a.state] - rank[b.state] || (a.doc?.expiresOn ?? 0) - (b.doc?.expiresOn ?? 0));
    }, [docs.data, vehicles.data, riders, settings.expiryReminderDays, now]);
    const shown = filter === "problems" ? rows.filter((r) => r.state !== "VALID") : rows;
    return (
        <Card title="Documents & expiry" actions={<select value={filter} onChange={(e) => setFilter(e.target.value as "problems" | "all")} className="h-8 rounded-lg border border-[#d1d1d1] px-2 text-xs"><option value="problems">Expired, missing or expiring</option><option value="all">All required documents</option></select>}>
            <p className="border-b px-4 py-2 text-xs text-[#6b7280]">A vehicle with an expired or missing document can't be checked out, and a rider without a valid licence can't take parcels. Reminders start {settings.expiryReminderDays} days before expiry.</p>
            {docs.loading && !docs.data ? <Loading /> : docs.error ? <ErrorNote message={docs.error} onRetry={docs.reload} /> : shown.length === 0 ? <Empty>All documents are valid.</Empty> : (
                <Table head={["For", "Document", "Number", "Expires", "Status", ""]}>
                    {shown.map((r) => (
                        <tr key={`${r.ownerId}-${r.type}`}>
                            <td className="px-3 py-2"><span className="font-medium">{r.ownerName}</span><div className="text-xs text-[#6b7280]">{r.ownerType === "VEHICLE" ? "Vehicle" : "Rider"}</div></td>
                            <td className="px-3 py-2">{DOC_LABEL[r.type]}</td>
                            <td className="px-3 py-2">{r.doc?.number ?? "—"}</td>
                            <td className="px-3 py-2">{r.doc?.expiresOn ? day(r.doc.expiresOn) : r.doc ? "No expiry" : "—"}</td>
                            <td className="px-3 py-2"><Pill tone={statusTone(r.state)}>{r.state === "EXPIRING" ? `${daysLeft(r.doc!.expiresOn!, now)} days left` : r.state === "EXPIRED" ? `Expired ${-daysLeft(r.doc!.expiresOn!, now)} days ago` : label(r.state)}</Pill></td>
                            <td className="px-3 py-2 text-right"><Btn small kind="ghost" onClick={() => setAdd({ ownerType: r.ownerType, ownerId: r.ownerId, ownerName: r.ownerName, replaces: r.doc })}>{r.doc ? "Renew" : "Add"}</Btn></td>
                        </tr>
                    ))}
                </Table>
            )}
            {add && <DocumentForm {...add} onClose={() => setAdd(null)} onSaved={() => { setAdd(null); docs.reload(); vehicles.reload(); }} />}
        </Card>
    );
};

const TransfersView = () => {
    const { officeId, isAdmin } = useFleet();
    const list = useLoad(() => fleetService.listTransfers({ officeId }), [officeId]);
    const [receive, setReceive] = useState<Transfer | null>(null);
    return (
        <Card title="Transfers between stations">
            {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : (list.data ?? []).length === 0 ? <Empty>No transfers.</Empty> : (
                <Table head={["Vehicle", "From → to", "Reason", "Sent", "Status", ""]}>
                    {(list.data ?? []).map((t) => (
                        <tr key={t.id}>
                            <td className="px-3 py-2 font-medium">{t.assetId}</td>
                            <td className="px-3 py-2">{t.fromOfficeName} → {t.toOfficeName}</td>
                            <td className="px-3 py-2">{t.reason}<div className="text-xs text-[#6b7280]">{t.condition}</div></td>
                            <td className="px-3 py-2">{dayTime(t.sentAt)}<div className="text-xs text-[#6b7280]">{km(t.odometerKm)} · by {t.sentByName}</div></td>
                            <td className="px-3 py-2"><Pill tone={statusTone(t.status)}>{label(t.status)}</Pill>{t.discrepancy && <div className="text-xs text-red-700">{t.discrepancy}</div>}</td>
                            <td className="px-3 py-2 text-right">{t.status === "IN_TRANSIT" && (isAdmin || !officeId) && <Btn small onClick={() => setReceive(t)}>Receive</Btn>}</td>
                        </tr>
                    ))}
                </Table>
            )}
            {receive && <ReceiveTransfer transfer={receive} onClose={() => setReceive(null)} onSaved={() => { setReceive(null); list.reload(); }} />}
        </Card>
    );
};

const ReceiveTransfer = ({ transfer: t, onClose, onSaved }: { transfer: Transfer; onClose: () => void; onSaved: () => void }) => {
    const { showToast } = useToast();
    const { busy, run } = useSubmit();
    const [odo, setOdo] = useState(String(t.odometerKm));
    const [note, setNote] = useState("");
    const [discrepancy, setDiscrepancy] = useState("");
    const go = async (accept: boolean) => { if (await run(() => fleetService.receiveTransfer(t.id, { accept, odometerKm: Number(odo), note, discrepancy }), showToast, accept ? `${t.assetId} is now on your register` : "Transfer refused")) onSaved(); };
    return (
        <Modal title={`Receive ${t.assetId}`} subtitle={`From ${t.fromOfficeName}. Inspect it before accepting: you inherit any damage you don't record.`} onClose={onClose}
            footer={<><Btn kind="outline" onClick={() => go(false)} disabled={busy}>Refuse</Btn><Btn onClick={() => go(true)} disabled={busy}>Accept</Btn></>}>
            <div className="space-y-3 text-sm">
                <p>Sent with: {t.accessories || "—"}. Condition noted by sender: {t.condition || "—"}.</p>
                <Field label="Odometer on arrival (km)"><Input inputMode="numeric" value={odo} onChange={(e) => setOdo(e.target.value.replace(/\D/g, ""))} /></Field>
                <Field label="Damage or missing items not listed by the sender" hint="Opens a defect so it's on record."><TextArea value={discrepancy} onChange={(e) => setDiscrepancy(e.target.value)} /></Field>
                <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            </div>
        </Modal>
    );
};
