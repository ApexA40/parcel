import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, Trash2 } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import fleetService, { type Defect, type WorkOrder } from "../../services/fleetService";
import {
    DISPOSITION_OF_DEFECT_LABEL, WORK_ORDER_STATUS_LABEL, allowedDefectDispositions, approverFor, downtimeHours, serviceDue, workOrderTotal,
    type DefectDisposition, type PartLine, type Severity, type WorkOrderKind,
} from "../../utils/fleetRules";
import { useFleet } from "./FleetHub";
import { DefectForm } from "./FleetVehicles";
import { Btn, Card, Check, Empty, ErrorNote, Field, Input, Loading, Modal, PhotoInput, Pill, Select, Table, TextArea, day, dayTime, fromDateInput, km, label, money, statusTone, useLoad, useSubmit } from "./fleetUi";

export const FleetRepairs = () => {
    const { officeId, settings, isAdmin } = useFleet();
    const [params, setParams] = useSearchParams();
    const vehicleFilter = params.get("vehicleFilter") ?? "";
    const [showClosed, setShowClosed] = useState(false);
    const defects = useLoad(() => fleetService.listDefects({ officeId, vehicleId: vehicleFilter || undefined, status: showClosed ? undefined : "OPEN,IN_REPAIR,FIXED" }), [officeId, vehicleFilter, showClosed]);
    const orders = useLoad(() => fleetService.listWorkOrders({ officeId, vehicleId: vehicleFilter || undefined }), [officeId, vehicleFilter]);
    const vehicles = useLoad(() => fleetService.listVehicles({ officeId }), [officeId]);
    const [decide, setDecide] = useState<Defect | null>(null);
    const [newWo, setNewWo] = useState<null | { vehicleId?: string; kind: WorkOrderKind; defects?: Defect[] }>(null);
    const [openWo, setOpenWo] = useState<WorkOrder | null>(null);
    const [reporting, setReporting] = useState(false);
    const reload = () => { defects.reload(); orders.reload(); vehicles.reload(); };

    useEffect(() => {
        const v = params.get("newService");
        if (v) {
            setNewWo({ vehicleId: v, kind: "PREVENTIVE" });
            const n = new URLSearchParams(params); n.delete("newService"); setParams(n, { replace: true });
        }
    }, [params, setParams]);

    const now = Date.now();
    const schedule = (vehicles.data ?? []).filter((v) => !["DISPOSED", "PENDING_DISPOSAL"].includes(v.status)).map((v) => ({ v, s: serviceDue(v, now, settings) }))
        .sort((a, b) => (a.s.kmLeft ?? 1e9) - (b.s.kmLeft ?? 1e9));
    const activeOrders = (orders.data ?? []).filter((w) => !["VERIFIED", "CANCELLED"].includes(w.status));
    const closedOrders = (orders.data ?? []).filter((w) => ["VERIFIED", "CANCELLED"].includes(w.status));
    const vName = (id: string) => vehicles.data?.find((v) => v.id === id)?.assetId ?? "";

    return (
        <div className="space-y-4">
            {vehicleFilter && <div className="flex items-center gap-2 text-sm">Showing {vName(vehicleFilter)} only <button className="text-[#ea690c]" onClick={() => { const n = new URLSearchParams(params); n.delete("vehicleFilter"); setParams(n); }}>Show all</button></div>}
            <Card title="Defects" actions={<>
                <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} className="accent-[#ea690c]" />Include closed</label>
                <Btn small onClick={() => setReporting(true)}><Plus className="h-4 w-4" />Report defect</Btn>
            </>}>
                {defects.loading && !defects.data ? <Loading /> : defects.error ? <ErrorNote message={defects.error} onRetry={defects.reload} /> : (defects.data ?? []).length === 0 ? <Empty>No open defects.</Empty> : (
                    <Table head={["Defect", "Vehicle", "Problem", "Reported", "Decision", "Repair", ""]}>
                        {(defects.data ?? []).map((d) => {
                            const wo = orders.data?.find((w) => w.id === d.workOrderId);
                            return (
                                <tr key={d.id} className="align-top">
                                    <td className="px-3 py-2"><span className="font-medium">{d.ref}</span><div className="mt-0.5 flex gap-1"><Pill tone={statusTone(d.severity)}>{label(d.severity)}</Pill>{d.repeatOfId && <Pill tone="red">Repeat</Pill>}</div></td>
                                    <td className="whitespace-nowrap px-3 py-2">{d.assetId}</td>
                                    <td className="max-w-xs px-3 py-2">{label(d.category)}: {d.description}{d.photos?.length ? <div className="mt-1 flex gap-1">{d.photos.map((p) => <a key={p} href={p} target="_blank" rel="noreferrer"><img src={p} alt="" className="h-10 w-10 rounded object-cover" /></a>)}</div> : null}</td>
                                    <td className="px-3 py-2 text-xs">{dayTime(d.reportedAt)}<div className="text-[#6b7280]">{d.reportedByName} · {label(d.source)}</div></td>
                                    <td className="px-3 py-2">{d.disposition ? <><Pill tone={d.disposition === "REMOVE_FROM_SERVICE" ? "red" : d.disposition === "RESTRICTED" ? "amber" : "gray"}>{DISPOSITION_OF_DEFECT_LABEL[d.disposition]}</Pill><div className="text-xs text-[#6b7280]">{d.dispositionByName}</div></> : <Pill tone="red">Needs decision</Pill>}</td>
                                    <td className="px-3 py-2">{wo ? <button className="text-[#ea690c]" onClick={() => setOpenWo(wo)}>{wo.ref} · {WORK_ORDER_STATUS_LABEL[wo.status]}</button> : d.status === "CLOSED" ? <span className="text-xs text-[#6b7280]">{d.closeNote}</span> : "—"}</td>
                                    <td className="px-3 py-2 text-right">
                                        {d.status !== "CLOSED" && (
                                            <div className="flex flex-wrap justify-end gap-1">
                                                <Btn small kind={d.disposition ? "outline" : "primary"} onClick={() => setDecide(d)}>{d.disposition ? "Change" : "Decide"}</Btn>
                                                {!d.workOrderId && <Btn small kind="outline" onClick={() => setNewWo({ vehicleId: d.vehicleId, kind: "REPAIR", defects: [d] })}>Repair</Btn>}
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </Table>
                )}
            </Card>

            <Card title="Work orders" actions={<Btn small onClick={() => setNewWo({ kind: "REPAIR" })}><Plus className="h-4 w-4" />New work order</Btn>}>
                <p className="border-b px-4 py-2 text-xs text-[#6b7280]">Quotes up to {money(settings.repairApprovalLimit)} are approved by the branch manager; above that, by an admin. Riders can't commission repairs themselves except in an approved emergency.</p>
                {orders.loading && !orders.data ? <Loading /> : activeOrders.length === 0 ? <Empty>No repairs in progress.</Empty> : (
                    <Table head={["Order", "Vehicle", "Work", "Workshop", "Amount", "Status", ""]}>
                        {activeOrders.map((w) => {
                            const canApprove = w.status === "AWAITING_APPROVAL" && (isAdmin || !w.needsAdminApproval);
                            return (
                                <tr key={w.id} className="cursor-pointer hover:bg-gray-50" onClick={() => setOpenWo(w)}>
                                    <td className="px-3 py-2 font-medium">{w.ref}<div className="text-xs font-normal text-[#6b7280]">{label(w.kind)}{w.emergency ? " · emergency" : ""}</div></td>
                                    <td className="px-3 py-2">{w.assetId}</td>
                                    <td className="max-w-xs px-3 py-2">{w.description}</td>
                                    <td className="px-3 py-2">{w.vendorName ?? "—"}</td>
                                    <td className="px-3 py-2">{money(w.totalCost ?? w.quoteAmount)}{w.needsAdminApproval && w.status === "AWAITING_APPROVAL" && <div className="text-xs text-amber-700">Admin approval</div>}</td>
                                    <td className="px-3 py-2"><Pill tone={statusTone(w.status)}>{WORK_ORDER_STATUS_LABEL[w.status]}</Pill></td>
                                    <td className="px-3 py-2 text-right">{canApprove ? <Btn small>Review quote</Btn> : w.status === "DONE" ? <Btn small>Check repair</Btn> : null}</td>
                                </tr>
                            );
                        })}
                    </Table>
                )}
                {closedOrders.length > 0 && (
                    <details className="border-t">
                        <summary className="cursor-pointer px-4 py-2 text-xs text-[#6b7280]">{closedOrders.length} closed work order{closedOrders.length === 1 ? "" : "s"}</summary>
                        <Table head={["Order", "Vehicle", "Work", "Cost", "Downtime", "Verified"]}>
                            {closedOrders.map((w) => <tr key={w.id} className="cursor-pointer hover:bg-gray-50" onClick={() => setOpenWo(w)}><td className="px-3 py-2">{w.ref}</td><td className="px-3 py-2">{w.assetId}</td><td className="px-3 py-2">{w.description}</td><td className="px-3 py-2">{money(w.totalCost)}</td><td className="px-3 py-2">{downtimeHours(w.sentAt, w.returnedAt)} h</td><td className="px-3 py-2 text-xs">{w.status === "CANCELLED" ? "Cancelled" : `${day(w.verifiedAt)} · ${w.verifiedByName}`}</td></tr>)}
                        </Table>
                    </details>
                )}
            </Card>

            <Card title="Service schedule">
                {schedule.length === 0 ? <Empty>No vehicles.</Empty> : (
                    <Table head={["Vehicle", "Odometer", "Last service", "Next due", "Status", ""]}>
                        {schedule.map(({ v, s }) => (
                            <tr key={v.id}>
                                <td className="px-3 py-2 font-medium">{v.assetId}</td>
                                <td className="px-3 py-2">{km(v.odometerKm)}</td>
                                <td className="px-3 py-2">{v.lastServiceKm != null ? km(v.lastServiceKm) : "—"}<div className="text-xs text-[#6b7280]">{day(v.lastServiceAt)}</div></td>
                                <td className="px-3 py-2">{s.dueKm != null ? km(s.dueKm) : "—"}<div className="text-xs text-[#6b7280]">{day(s.dueAt)}</div></td>
                                <td className="px-3 py-2"><Pill tone={statusTone(s.state)}>{s.state === "NO_BASELINE" ? "No record" : label(s.state)}</Pill></td>
                                <td className="px-3 py-2 text-right"><Btn small kind="ghost" onClick={() => setNewWo({ vehicleId: v.id, kind: "PREVENTIVE" })}>Book service</Btn></td>
                            </tr>
                        ))}
                    </Table>
                )}
            </Card>

            {reporting && <DefectForm onClose={() => setReporting(false)} onSaved={() => { setReporting(false); reload(); }} />}
            {decide && <DecideDefect defect={decide} onClose={() => setDecide(null)} onSaved={() => { setDecide(null); reload(); }} />}
            {newWo && <NewWorkOrder {...newWo} onClose={() => setNewWo(null)} onSaved={() => { setNewWo(null); reload(); }} />}
            {openWo && <WorkOrderDetail order={openWo} onClose={() => setOpenWo(null)} onChanged={(w) => { setOpenWo(w); reload(); }} />}
        </div>
    );
};

const DecideDefect = ({ defect: d, onClose, onSaved }: { defect: Defect; onClose: () => void; onSaved: () => void }) => {
    const { showToast } = useToast();
    const { busy, run } = useSubmit();
    const [severity, setSeverity] = useState<Severity>(d.severity);
    const allowed = allowedDefectDispositions(d.category, severity);
    const [disposition, setDisposition] = useState<DefectDisposition>(d.disposition && allowed.includes(d.disposition) ? d.disposition : allowed[0]);
    const [note, setNote] = useState(d.dispositionNote ?? "");
    const effective = allowed.includes(disposition) ? disposition : allowed[0];
    const save = async () => { if (await run(() => fleetService.decideDefect(d.id, { disposition: effective, severity, note }), showToast, "Decision recorded")) onSaved(); };
    const close = async () => {
        const n = window.prompt("How was it fixed? (closes the defect without a work order)");
        if (!n) return;
        if (await run(() => fleetService.closeDefect(d.id, n), showToast, "Defect closed")) onSaved();
    };
    return (
        <Modal title={`${d.ref} · ${d.assetId}`} subtitle={d.description} onClose={onClose}
            footer={<>{!d.workOrderId && <Btn kind="outline" onClick={close} disabled={busy}>Fixed without a repair job</Btn>}<Btn onClick={save} disabled={busy}>Save decision</Btn></>}>
            <div className="space-y-3">
                <Field label="How serious"><Select value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>{(["LOW", "MEDIUM", "HIGH", "CRITICAL"] as Severity[]).map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select></Field>
                <div className="space-y-1.5">
                    <div className="text-sm font-medium">Can the vehicle still be used?</div>
                    {(["CONTINUE_MONITOR", "RESTRICTED", "REMOVE_FROM_SERVICE"] as DefectDisposition[]).map((o) => (
                        <label key={o} className={`flex items-center gap-2 text-sm ${allowed.includes(o) ? "" : "text-gray-400"}`}>
                            <input type="radio" name="disp" disabled={!allowed.includes(o)} checked={effective === o} onChange={() => setDisposition(o)} className="accent-[#ea690c]" />{DISPOSITION_OF_DEFECT_LABEL[o]}
                        </label>
                    ))}
                    {allowed.length === 1 && <p className="text-xs text-red-700">Safety-critical: the vehicle must stay off the road until it's repaired, even if no other bike is free.</p>}
                </div>
                <Field label="Note"><TextArea value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Only short local trips until repaired" /></Field>
            </div>
        </Modal>
    );
};

const NewWorkOrder = ({ vehicleId, kind: k0, defects, onClose, onSaved }: { vehicleId?: string; kind: WorkOrderKind; defects?: Defect[]; onClose: () => void; onSaved: () => void }) => {
    const { showToast } = useToast();
    const { officeId, settings } = useFleet();
    const { busy, errors, run } = useSubmit();
    const vehicles = useLoad(() => fleetService.listVehicles({ officeId }), [officeId]);
    const open = useLoad(() => fleetService.listDefects({ officeId, status: "OPEN" }), [officeId]);
    const [vid, setVid] = useState(vehicleId ?? "");
    const [kind, setKind] = useState<WorkOrderKind>(k0);
    const [ids, setIds] = useState<string[]>((defects ?? []).map((d) => d.id));
    const [description, setDescription] = useState(k0 === "PREVENTIVE" ? `${settings.defaultServiceIntervalKm.toLocaleString()} km service` : defects?.map((d) => d.description).join("; ") ?? "");
    const [vendorName, setVendor] = useState("");
    const [vendorPhone, setPhone] = useState("");
    const [quote, setQuote] = useState("");
    const [quoteFile, setQuoteFile] = useState<string[]>([]);
    const [emergency, setEmergency] = useState(false);
    const vDefects = (open.data ?? []).filter((d) => d.vehicleId === vid && !d.workOrderId);
    const amount = Number(quote) || 0;
    const save = async () => {
        if (await run(() => fleetService.createWorkOrder({ vehicleId: vid, kind, defectIds: ids, description, vendorName, vendorPhone, quoteAmount: quote ? amount : null, quoteUrl: quoteFile[0], emergency }), showToast, quote ? "Work order created and sent for approval" : "Work order created; add a quote next")) onSaved();
    };
    return (
        <Modal title="New work order" onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy || !vid}>Create</Btn></>}>
            <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Vehicle"><Select value={vid} onChange={(e) => { setVid(e.target.value); setIds([]); }}><option value="">Choose…</option>{(vehicles.data ?? []).filter((v) => v.status !== "DISPOSED").map((v) => <option key={v.id} value={v.id}>{v.assetId}</option>)}</Select></Field>
                    <Field label="Kind"><Select value={kind} onChange={(e) => setKind(e.target.value as WorkOrderKind)}><option value="REPAIR">Repair</option><option value="PREVENTIVE">Service</option><option value="ACCIDENT">Accident repair</option></Select></Field>
                </div>
                {vDefects.length > 0 && (
                    <div><div className="text-sm font-medium">Defects this fixes</div>
                        <div className="mt-1 space-y-1">{vDefects.map((d) => <Check key={d.id} checked={ids.includes(d.id)} onChange={(c) => setIds(c ? [...ids, d.id] : ids.filter((x) => x !== d.id))}>{d.ref}: {d.description}</Check>)}</div></div>
                )}
                <Field label="Work to be done" error={errors.description}><TextArea value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Workshop / mechanic"><Input value={vendorName} onChange={(e) => setVendor(e.target.value)} /></Field>
                    <Field label="Their phone"><Input value={vendorPhone} onChange={(e) => setPhone(e.target.value)} /></Field>
                </div>
                <Field label="Quote (GHS)" hint={quote ? (approverFor(amount, settings.repairApprovalLimit) === "ADMIN" ? `Above ${money(settings.repairApprovalLimit)}: an admin must approve.` : "You can approve this yourself.") : "Add later if you don't have one yet."}><Input inputMode="decimal" value={quote} onChange={(e) => setQuote(e.target.value)} /></Field>
                <Field label="Quotation"><PhotoInput urls={quoteFile} onChange={setQuoteFile} max={1} capture={false} label="Upload" /></Field>
                <Check checked={emergency} onChange={setEmergency}>Emergency roadside repair (already authorised by phone)</Check>
            </div>
        </Modal>
    );
};

const WorkOrderDetail = ({ order: w, onClose, onChanged }: { order: WorkOrder; onClose: () => void; onChanged: (w: WorkOrder) => void }) => {
    const { showToast } = useToast();
    const { isAdmin, settings } = useFleet();
    const { busy, errors, run } = useSubmit();
    const [vendor, setVendor] = useState(w.vendorName ?? "");
    const [quote, setQuote] = useState(w.quoteAmount ? String(w.quoteAmount) : "");
    const [reason, setReason] = useState("");
    const [parts, setParts] = useState<PartLine[]>(w.parts?.length ? w.parts : [{ name: "", qty: 1, unitCost: 0 }]);
    const [labour, setLabour] = useState(String(w.labourCost ?? ""));
    const [odo, setOdo] = useState(String(w.odometerKm ?? ""));
    const [invoice, setInvoice] = useState<string[]>(w.invoiceUrl ? [w.invoiceUrl] : []);
    const [warranty, setWarranty] = useState("");
    const [note, setNote] = useState("");
    const total = workOrderTotal(parts.filter((p) => p.name), Number(labour) || 0);
    const act = async (fn: () => ReturnType<typeof fleetService.decideWorkOrder>, msg: string) => { const r = await run(fn, showToast, msg); if (r) onChanged(r); };
    const canApprove = isAdmin || !w.needsAdminApproval;

    let footer: React.ReactNode = <Btn kind="outline" onClick={onClose}>Close</Btn>;
    if (["REQUESTED", "REJECTED"].includes(w.status)) footer = <><Btn kind="outline" onClick={() => act(() => fleetService.cancelWorkOrder(w.id, "Not needed"), "Cancelled")} disabled={busy}>Cancel order</Btn><Btn onClick={() => act(() => fleetService.quoteWorkOrder(w.id, { vendorName: vendor, quoteAmount: Number(quote) }), "Quote added")} disabled={busy || !quote}>Save quote</Btn></>;
    if (w.status === "AWAITING_APPROVAL") footer = canApprove
        ? <><Btn kind="outline" onClick={() => act(() => fleetService.decideWorkOrder(w.id, false, reason), "Quote rejected")} disabled={busy}>Reject</Btn><Btn onClick={() => act(() => fleetService.decideWorkOrder(w.id, true), "Repair approved")} disabled={busy}>Approve {money(w.quoteAmount)}</Btn></>
        : <span className="text-sm text-amber-700">Waiting for an admin (quote above {money(settings.repairApprovalLimit)}).</span>;
    if (w.status === "APPROVED") footer = <Btn onClick={() => act(() => fleetService.sendToWorkshop(w.id, Number(odo) || 0), "Vehicle sent to the workshop")} disabled={busy}>Vehicle handed to workshop</Btn>;
    if (w.status === "AT_WORKSHOP") footer = <Btn onClick={() => act(() => fleetService.completeWorkOrder(w.id, { parts: parts.filter((p) => p.name), labourCost: Number(labour) || 0, invoiceUrl: invoice[0], warrantyUntil: fromDateInput(warranty), odometerKm: Number(odo) || 0 }), "Recorded; now test it before closing")} disabled={busy}>Vehicle back: record the work</Btn>;
    if (w.status === "DONE") footer = <><Btn kind="outline" onClick={() => act(() => fleetService.verifyWorkOrder(w.id, false, note), "Sent back to the workshop")} disabled={busy || !note.trim()}>Not fixed, send back</Btn><Btn onClick={() => act(() => fleetService.verifyWorkOrder(w.id, true, note), "Repair verified; defects closed")} disabled={busy}>Tested OK, close</Btn></>;

    return (
        <Modal wide title={`${w.ref} · ${w.assetId}`} subtitle={`${label(w.kind)} · ${WORK_ORDER_STATUS_LABEL[w.status]} · opened ${dayTime(w.createdAt)} by ${w.createdByName ?? "—"}`} onClose={onClose} footer={footer}>
            <div className="space-y-3 text-sm">
                <p>{w.description}</p>
                <div className="grid grid-cols-2 gap-2 rounded-lg bg-gray-50 p-3 sm:grid-cols-4">
                    <div><div className="text-xs text-[#6b7280]">Workshop</div>{w.vendorName ?? "—"}{w.vendorPhone ? ` · ${w.vendorPhone}` : ""}</div>
                    <div><div className="text-xs text-[#6b7280]">Quote</div>{money(w.quoteAmount)}{w.quoteUrl && <> · <a href={w.quoteUrl} target="_blank" rel="noreferrer" className="text-[#ea690c]">view</a></>}</div>
                    <div><div className="text-xs text-[#6b7280]">Approved</div>{w.approvedByName ? `${w.approvedByName}, ${day(w.approvedAt)}` : "—"}</div>
                    <div><div className="text-xs text-[#6b7280]">Downtime</div>{w.sentAt ? `${downtimeHours(w.sentAt, w.returnedAt)} h` : "—"}</div>
                </div>
                {w.rejectionReason && <p className="text-red-700">Rejected: {w.rejectionReason}</p>}
                {["REQUESTED", "REJECTED"].includes(w.status) && (
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Workshop"><Input value={vendor} onChange={(e) => setVendor(e.target.value)} /></Field>
                        <Field label="Quote (GHS)" error={errors.quoteAmount}><Input inputMode="decimal" value={quote} onChange={(e) => setQuote(e.target.value)} /></Field>
                    </div>
                )}
                {w.status === "AWAITING_APPROVAL" && canApprove && <Field label="Reason (if rejecting)" error={errors.reason}><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
                {(w.status === "APPROVED" || w.status === "AT_WORKSHOP") && <Field label="Odometer (km)"><Input inputMode="numeric" value={odo} onChange={(e) => setOdo(e.target.value.replace(/\D/g, ""))} /></Field>}
                {w.status === "AT_WORKSHOP" && (
                    <div className="space-y-2 rounded-lg border p-3">
                        <div className="font-medium">Parts and labour (from the invoice)</div>
                        {parts.map((p, i) => (
                            <div key={i} className="flex gap-2">
                                <input className="h-9 flex-1 rounded-lg border px-2" placeholder="Part" value={p.name} onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                                <input className="h-9 w-14 rounded-lg border px-2" inputMode="numeric" value={p.qty} onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) || 0 } : x)))} />
                                <input className="h-9 w-24 rounded-lg border px-2" inputMode="decimal" placeholder="Unit GHS" value={p.unitCost || ""} onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, unitCost: Number(e.target.value) || 0 } : x)))} />
                                <button type="button" aria-label="Remove part" onClick={() => setParts(parts.filter((_, j) => j !== i))} className="text-gray-400"><Trash2 className="h-4 w-4" /></button>
                            </div>
                        ))}
                        <Btn small kind="ghost" onClick={() => setParts([...parts, { name: "", qty: 1, unitCost: 0 }])}><Plus className="h-4 w-4" />Add part</Btn>
                        <div className="grid grid-cols-2 gap-3">
                            <Field label="Labour (GHS)"><Input inputMode="decimal" value={labour} onChange={(e) => setLabour(e.target.value)} /></Field>
                            <Field label="Warranty until"><Input type="date" value={warranty} onChange={(e) => setWarranty(e.target.value)} /></Field>
                        </div>
                        <Field label="Invoice"><PhotoInput urls={invoice} onChange={setInvoice} max={1} capture={false} label="Upload" /></Field>
                        <div className="text-right font-medium">Total {money(total)}{w.quoteAmount && total > w.quoteAmount ? <span className="ml-2 text-xs text-red-700">{money(total - w.quoteAmount)} over the quote</span> : null}</div>
                        <p className="text-xs text-[#6b7280]">Keep replaced parts where policy requires.</p>
                    </div>
                )}
                {(w.status === "DONE" || w.status === "VERIFIED") && (
                    <div className="rounded-lg border p-3">
                        <div className="font-medium">Work done · {money(w.totalCost)}</div>
                        {(w.parts ?? []).map((p, i) => <div key={i} className="flex justify-between text-xs"><span>{p.qty} × {p.name}</span><span>{money(p.qty * p.unitCost)}</span></div>)}
                        <div className="flex justify-between text-xs"><span>Labour</span><span>{money(w.labourCost)}</span></div>
                        {w.invoiceUrl && <a href={w.invoiceUrl} target="_blank" rel="noreferrer" className="text-xs text-[#ea690c]">View invoice</a>}
                        {w.verifiedByName && <p className="mt-1 text-xs text-[#6b7280]">Verified by {w.verifiedByName} {day(w.verifiedAt)}{w.verificationNote ? `: ${w.verificationNote}` : ""}</p>}
                    </div>
                )}
                {w.status === "DONE" && <Field label="Your check (test ride, parts seen)" hint="Needed when sending it back."><TextArea value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
            </div>
        </Modal>
    );
};
