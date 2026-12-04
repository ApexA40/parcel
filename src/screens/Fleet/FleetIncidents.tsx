import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MapPin, Plus } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import fleetService, { type Incident, type IncidentType } from "../../services/fleetService";
import { useFleet } from "./FleetHub";
import { Btn, Card, Check, Empty, ErrorNote, Field, Input, Loading, Modal, PhotoInput, Pill, Select, Table, TextArea, dayTime, label, money, statusTone, useLoad, useSubmit } from "./fleetUi";

export const INCIDENT_TYPES: { key: IncidentType; label: string; hint: string }[] = [
    { key: "BREAKDOWN", label: "Breakdown", hint: "Vehicle stopped working" },
    { key: "ACCIDENT", label: "Accident", hint: "Collision or fall" },
    { key: "THEFT", label: "Theft / missing vehicle", hint: "Vehicle stolen or can't be found" },
    { key: "NEAR_MISS", label: "Near miss", hint: "Nearly had an accident" },
    { key: "OTHER", label: "Other safety issue", hint: "Hazard, threat, anything else" },
];

const NEXT_STEPS: Record<IncidentType, string[]> = {
    BREAKDOWN: ["Rider safe and off the road", "Send a rescue rider and hand over parcels and cash", "Arrange recovery or a repair", "Open a work order for the repair"],
    ACCIDENT: ["Life safety first: call 112 / ambulance if anyone is hurt", "Report to police where required; record the reference", "Don't admit liability or settle privately", "Hand over parcels and cash", "Tell the insurer; record the claim reference", "Vehicle stays off the road until assessed"],
    THEFT: ["Confirm the last custodian (key register, check-outs)", "Check the tracker location (TracksolidPro), don't confront thieves", "Report to police and record the reference", "List affected parcels and cash", "Tell the insurer"],
    NEAR_MISS: ["Talk to the rider", "Decide if a route or habit needs coaching"],
    OTHER: ["Record what happened and what was done"],
};

export const FleetIncidents = () => {
    const { officeId } = useFleet();
    const [params, setParams] = useSearchParams();
    const openId = params.get("incident");
    const [status, setStatus] = useState("OPEN,HANDOVER_DONE,UNDER_REVIEW");
    const [reporting, setReporting] = useState(false);
    const list = useLoad(() => fleetService.listIncidents({ officeId, status: status || undefined }), [officeId, status]);
    const setOpen = (id: string | null) => { const n = new URLSearchParams(params); if (id) n.set("incident", id); else n.delete("incident"); setParams(n); };
    return (
        <div className="space-y-4">
            <Card title="Incidents" actions={<>
                <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-8 rounded-lg border border-[#d1d1d1] px-2 text-xs"><option value="OPEN,HANDOVER_DONE,UNDER_REVIEW">Not closed</option><option value="">All</option><option value="CLOSED">Closed</option></select>
                <Btn small onClick={() => setReporting(true)}><Plus className="h-4 w-4" />Record incident</Btn>
            </>}>
                {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : (list.data ?? []).length === 0 ? <Empty>No incidents.</Empty> : (
                    <Table head={["Incident", "When", "Rider / vehicle", "What happened", "Status"]}>
                        {(list.data ?? []).map((i) => (
                            <tr key={i.id} className="cursor-pointer hover:bg-gray-50" onClick={() => setOpen(i.id)}>
                                <td className="px-3 py-2"><span className="font-medium">{i.ref}</span><div><Pill tone={i.type === "NEAR_MISS" ? "amber" : "red"}>{label(i.type)}</Pill></div></td>
                                <td className="px-3 py-2">{dayTime(i.at)}</td>
                                <td className="px-3 py-2">{i.riderName || "—"}<div className="text-xs text-[#6b7280]">{i.assetId}</div></td>
                                <td className="max-w-sm px-3 py-2">{i.description}{i.injuries && <Pill tone="red">Injuries</Pill>}</td>
                                <td className="px-3 py-2"><Pill tone={statusTone(i.status)}>{label(i.status)}</Pill>{i.status === "OPEN" && (i.parcelsOnBoard?.length ?? 0) > 0 && <div className="text-xs text-red-700">{i.parcelsOnBoard!.length} parcels to hand over</div>}</td>
                            </tr>
                        ))}
                    </Table>
                )}
            </Card>
            {reporting && <ReportIncident onClose={() => setReporting(false)} onSaved={(i) => { setReporting(false); list.reload(); setOpen(i.id); }} />}
            {openId && <IncidentDetail id={openId} onClose={() => setOpen(null)} onChanged={list.reload} />}
        </div>
    );
};

const ReportIncident = ({ onClose, onSaved }: { onClose: () => void; onSaved: (i: Incident) => void }) => {
    const { showToast } = useToast();
    const { officeId, riders } = useFleet();
    const { busy, errors, run } = useSubmit();
    const vehicles = useLoad(() => fleetService.listVehicles({ officeId }), [officeId]);
    const [f, setF] = useState({ type: "BREAKDOWN" as IncidentType, riderId: "", vehicleId: "", locationText: "", description: "", injuries: false, emergencyCalled: false, policeReported: false, thirdParties: "", witnesses: "", cashOnHand: "", photos: [] as string[] });
    const save = async () => {
        const r = await run(() => fleetService.reportIncident({ type: f.type, riderId: f.riderId || null, vehicleId: f.vehicleId || null, at: Date.now(), locationText: f.locationText, description: f.description, injuries: f.injuries, emergencyCalled: f.emergencyCalled, policeReported: f.policeReported, thirdParties: f.thirdParties, witnesses: f.witnesses, cashOnHand: f.cashOnHand ? Number(f.cashOnHand) : null, photos: f.photos }), showToast, "Incident recorded");
        if (r) onSaved(r);
    };
    return (
        <Modal title="Record an incident" subtitle="Riders can report from the app; use this when they phone it in." onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy}>Save</Btn></>}>
            <div className="space-y-3">
                <Field label="Type"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as IncidentType })}>{INCIDENT_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</Select></Field>
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Rider"><Select value={f.riderId} onChange={(e) => { const r = riders.find((x) => x.riderId === e.target.value); setF({ ...f, riderId: e.target.value, vehicleId: r?.vehicleId ?? f.vehicleId }); }}><option value="">—</option>{riders.map((r) => <option key={r.riderId} value={r.riderId}>{r.riderName}</option>)}</Select></Field>
                    <Field label="Vehicle"><Select value={f.vehicleId} onChange={(e) => setF({ ...f, vehicleId: e.target.value })}><option value="">—</option>{(vehicles.data ?? []).map((v) => <option key={v.id} value={v.id}>{v.assetId}</option>)}</Select></Field>
                </div>
                <Field label="Where"><Input value={f.locationText} onChange={(e) => setF({ ...f, locationText: e.target.value })} /></Field>
                <Field label="What happened" error={errors.description}><TextArea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    <Check checked={f.injuries} onChange={(c) => setF({ ...f, injuries: c })}>Someone was hurt</Check>
                    <Check checked={f.emergencyCalled} onChange={(c) => setF({ ...f, emergencyCalled: c })}>Emergency services called</Check>
                    <Check checked={f.policeReported} onChange={(c) => setF({ ...f, policeReported: c })}>Reported to police</Check>
                </div>
                {(f.type === "ACCIDENT" || f.type === "THEFT") && <>
                    <Field label="Other people / vehicles involved"><TextArea value={f.thirdParties} onChange={(e) => setF({ ...f, thirdParties: e.target.value })} placeholder="Names, plates, phone numbers" /></Field>
                    <Field label="Witnesses"><Input value={f.witnesses} onChange={(e) => setF({ ...f, witnesses: e.target.value })} /></Field>
                </>}
                <Field label="Cash the rider was holding (GHS)"><Input inputMode="decimal" value={f.cashOnHand} onChange={(e) => setF({ ...f, cashOnHand: e.target.value })} /></Field>
                <Field label="Photos"><PhotoInput urls={f.photos} onChange={(photos) => setF({ ...f, photos })} max={6} /></Field>
            </div>
        </Modal>
    );
};

const IncidentDetail = ({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) => {
    const { showToast } = useToast();
    const { riders, go } = useFleet();
    const { busy, errors, run } = useSubmit();
    const d = useLoad(() => fleetService.getIncident(id), [id]);
    const [toRider, setToRider] = useState("");
    const [picked, setPicked] = useState<string[] | null>(null);
    const [cash, setCash] = useState("");
    const [hNote, setHNote] = useState("");
    const [policeRef, setPoliceRef] = useState("");
    const [insuranceRef, setInsuranceRef] = useState("");
    const [outcome, setOutcome] = useState("");
    const [lessons, setLessons] = useState("");
    const done = (i: Incident | null) => { if (i) { d.setData(i); onChanged(); } };
    if (d.loading && !d.data) return <Modal title="Incident" onClose={onClose}><Loading /></Modal>;
    if (!d.data) return <Modal title="Incident" onClose={onClose}><ErrorNote message={d.error ?? "Not found"} /></Modal>;
    const i = d.data;
    const parcels = i.parcelsOnBoard ?? [];
    const assignmentIds = [...new Set(parcels.map((p) => p.assignmentId))];
    const chosen = picked ?? assignmentIds;
    const closed = i.status === "CLOSED";

    return (
        <Modal wide title={`${i.ref} · ${label(i.type)}`} subtitle={`${dayTime(i.at)} · reported by ${i.reportedByName ?? "—"}`} onClose={onClose}>
            <div className="space-y-4 text-sm">
                <div className="grid gap-2 rounded-lg bg-gray-50 p-3 sm:grid-cols-3">
                    <div><div className="text-xs text-[#6b7280]">Rider</div>{i.riderName || "—"}</div>
                    <div><div className="text-xs text-[#6b7280]">Vehicle</div>{i.assetId ? <button className="text-[#ea690c]" onClick={() => go("vehicles", { vehicle: i.vehicleId! })}>{i.assetId}</button> : "—"}</div>
                    <div><div className="text-xs text-[#6b7280]">Where</div>{i.locationText || "—"}{i.latitude != null && <a className="ml-1 inline-flex items-center text-[#ea690c]" href={`https://www.google.com/maps?q=${i.latitude},${i.longitude}`} target="_blank" rel="noreferrer"><MapPin className="h-3.5 w-3.5" />map</a>}</div>
                </div>
                <p>{i.description}</p>
                <div className="flex flex-wrap gap-1.5">
                    {i.injuries && <Pill tone="red">Injuries</Pill>}
                    {i.emergencyCalled && <Pill>Emergency called</Pill>}
                    {i.policeReported && <Pill>Police informed{i.policeRef ? `: ${i.policeRef}` : ""}</Pill>}
                    {i.insuranceRef && <Pill>Insurance: {i.insuranceRef}</Pill>}
                    {i.cashOnHand ? <Pill tone="amber">Cash held {money(i.cashOnHand)}</Pill> : null}
                </div>
                {i.thirdParties && <p><b>Others involved:</b> {i.thirdParties}</p>}
                {i.witnesses && <p><b>Witnesses:</b> {i.witnesses}</p>}
                {i.photos?.length ? <div className="flex flex-wrap gap-2">{i.photos.map((p) => <a key={p} href={p} target="_blank" rel="noreferrer"><img src={p} alt="" className="h-20 w-20 rounded border object-cover" /></a>)}</div> : null}

                {!closed && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                        <div className="mb-1 font-medium text-amber-900">What to do (SOP)</div>
                        <ul className="ml-4 list-disc text-amber-900">{NEXT_STEPS[i.type].map((s) => <li key={s}>{s}</li>)}</ul>
                    </div>
                )}

                <div className="rounded-lg border p-3">
                    <div className="mb-2 font-medium">Parcels and cash</div>
                    {i.handover ? (
                        <p>Handed to <b>{i.handover.toRiderName}</b> at {dayTime(i.handover.at)} by {i.handover.byName}: {i.handover.parcelIds.length} parcel{i.handover.parcelIds.length === 1 ? "" : "s"} ({i.handover.parcelIds.join(", ")}) and {money(i.handover.cashAmount)} cash.{i.handover.note ? ` ${i.handover.note}` : ""}</p>
                    ) : i.status !== "OPEN" || parcels.length === 0 ? <p className="text-[#6b7280]">{i.riderId ? "The rider had no parcels out." : "No rider parcels involved."}</p> : (
                        <div className="space-y-2">
                            <p className="text-xs text-[#6b7280]">A breakdown doesn't pause parcel and cash accountability. Count the parcels and cash with the rescue rider, then record the new custodian.</p>
                            {assignmentIds.map((aid) => (
                                <Check key={aid} checked={chosen.includes(aid)} onChange={(c) => setPicked(c ? [...chosen, aid] : chosen.filter((x) => x !== aid))}>
                                    {parcels.filter((p) => p.assignmentId === aid).map((p) => `${p.parcelId}${p.receiverName ? ` (${p.receiverName})` : ""}`).join(", ")}
                                </Check>
                            ))}
                            <div className="grid gap-3 sm:grid-cols-2">
                                <Field label="Rescue rider" error={errors.toRiderId}><Select value={toRider} onChange={(e) => setToRider(e.target.value)}><option value="">Choose…</option>{riders.filter((r) => r.riderId !== i.riderId).map((r) => <option key={r.riderId} value={r.riderId}>{r.riderName}</option>)}</Select></Field>
                                <Field label="Cash counted and handed over (GHS)"><Input inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value)} placeholder={i.cashOnHand ? String(i.cashOnHand) : "0"} /></Field>
                            </div>
                            <Field label="Note"><Input value={hNote} onChange={(e) => setHNote(e.target.value)} /></Field>
                            <Btn small onClick={async () => done(await run(() => fleetService.handover(i.id, { toRiderId: toRider, assignmentIds: chosen, cashAmount: Number(cash) || 0, note: hNote }), showToast, "Parcels moved to the rescue rider"))} disabled={busy || !toRider || chosen.length === 0}>Record handover</Btn>
                        </div>
                    )}
                </div>

                {!closed && (
                    <div className="rounded-lg border p-3">
                        <div className="mb-2 font-medium">References</div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <Field label="Police reference"><Input value={policeRef} onChange={(e) => setPoliceRef(e.target.value)} placeholder={i.policeRef ?? ""} /></Field>
                            <Field label="Insurance claim reference"><Input value={insuranceRef} onChange={(e) => setInsuranceRef(e.target.value)} placeholder={i.insuranceRef ?? ""} /></Field>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                            <Btn small kind="outline" onClick={async () => done(await run(() => fleetService.updateIncident(i.id, { policeRef: policeRef || undefined, insuranceRef: insuranceRef || undefined, status: i.status === "OPEN" && i.handover ? "HANDOVER_DONE" : undefined }), showToast, "Saved"))} disabled={busy || (!policeRef && !insuranceRef)}>Save references</Btn>
                            {i.status !== "UNDER_REVIEW" && <Btn small kind="outline" onClick={async () => done(await run(() => fleetService.updateIncident(i.id, { status: "UNDER_REVIEW" }), showToast, "Marked under review"))} disabled={busy}>Mark under review</Btn>}
                            {i.vehicleId && !i.workOrderId && <Btn small kind="outline" onClick={() => go("repairs", { vehicleFilter: i.vehicleId! })}>Open repair</Btn>}
                        </div>
                    </div>
                )}

                {closed ? (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3"><b>Closed</b> by {i.closedByName} {dayTime(i.closedAt)}: {i.outcome}{i.lessons && <p className="mt-1">Lessons / control improvements: {i.lessons}</p>}</div>
                ) : (
                    <div className="rounded-lg border p-3">
                        <div className="mb-2 font-medium">Close the incident</div>
                        <Field label="Outcome" error={errors.outcome}><TextArea value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder="e.g. Bike towed, repaired under WO-0004; parcels delivered by rescue rider" /></Field>
                        <Field label="Lessons / what we'll change" className="mt-2"><TextArea value={lessons} onChange={(e) => setLessons(e.target.value)} /></Field>
                        {i.vehicleId && <p className="mt-1 text-xs text-[#6b7280]">The vehicle stays off the road until you return it to service after a safety check (Vehicles → Change status).</p>}
                        <Btn small className="mt-2" onClick={async () => done(await run(() => fleetService.closeIncident(i.id, { outcome, lessons }), showToast, "Incident closed"))} disabled={busy}>Close incident</Btn>
                    </div>
                )}
            </div>
        </Modal>
    );
};
