/** Exceptions (SRS 4.4, FR-019…FR-021): damage, missing items, seal problems, wrong items and disputes, to resolution. */
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useToast } from "../../components/ui/toast";
import storageService, { type Incident } from "../../services/storageService";
import {
    INCIDENT_CATEGORIES, INCIDENT_LABEL, ITEM_STATUS_LABEL, RESOLUTION_ITEM_STATUSES, isStorable, locationPath, resolutionProblems,
    type IncidentCategory, type ItemStatus, type PhotoRef,
} from "../../utils/storageRules";
import { Btn, Card, Check, Empty, ErrorNote, Field, Loading, Modal, Pill, Select, Table, TextArea, dayTime, useLoad, useSubmit } from "../Fleet/fleetUi";
import { useStorage } from "./StorageHub";
import { ItemPanel } from "./StorageItemPanel";
import { IncidentStatusPill, Kv, PhotoStrip, StoragePhotoInput, photoUploadsPending } from "./storageUi";

const SEV_TONE = { LOW: "gray", MEDIUM: "amber", HIGH: "red" } as const;

export const StorageExceptions = () => {
    const { facilityId } = useStorage();
    const [params, setParams] = useSearchParams();
    const status = params.get("status") ?? "ACTIVE";
    const category = (params.get("category") ?? "") as IncidentCategory | "";
    const list = useLoad(() => storageService.listIncidents({ facilityId: facilityId || undefined, status: (status || undefined) as any, category: category || undefined }), [facilityId, status, category]);
    const setP = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n); };
    const id = params.get("id");
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
                <Select aria-label="Status" value={status} onChange={(e) => setP("status", e.target.value)} className="!mt-0 !w-auto">
                    <option value="ACTIVE">Open and investigating</option><option value="RESOLVED">Resolved</option><option value="">All</option>
                </Select>
                <Select aria-label="Category" value={category} onChange={(e) => setP("category", e.target.value)} className="!mt-0 !w-auto">
                    <option value="">Any kind</option>{INCIDENT_CATEGORIES.map((c) => <option key={c} value={c}>{INCIDENT_LABEL[c]}</option>)}
                </Select>
            </div>
            <Card>
                {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !list.data?.length ? <Empty>No exceptions. Report one from an item, during a move or at collection.</Empty> : (
                    <Table head={["Ref", "What", "Items", "Reported", "Severity", "Status"]}>
                        {list.data.map((x) => (
                            <tr key={x.id} className="cursor-pointer hover:bg-gray-50" onClick={() => setP("id", x.id)}>
                                <td className="px-3 py-2 font-mono text-xs">{x.ref}</td>
                                <td className="px-3 py-2">{INCIDENT_LABEL[x.category]}<span className="block max-w-xs truncate text-xs text-gray-500">{x.description}</span></td>
                                <td className="px-3 py-2 font-mono text-xs">{x.itemRefs.length ? x.itemRefs.join(", ") : `${x.itemIds.length} item${x.itemIds.length === 1 ? "" : "s"}`}</td>
                                <td className="px-3 py-2 text-xs">{dayTime(x.reportedAt)}<span className="block text-gray-500">{x.reportedByName}</span></td>
                                <td className="px-3 py-2"><Pill tone={SEV_TONE[x.severity]}>{x.severity.toLowerCase()}</Pill></td>
                                <td className="px-3 py-2"><IncidentStatusPill s={x.status} /></td>
                            </tr>
                        ))}
                    </Table>
                )}
            </Card>
            {id && <IncidentView id={id} onClose={() => setP("id", "")} onChanged={list.reload} />}
        </div>
    );
};

const IncidentView = ({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) => {
    const { can, go } = useStorage();
    const { showToast } = useToast();
    const x = useLoad(() => storageService.getIncident(id), [id]);
    const [note, setNote] = useState("");
    const [evidence, setEvidence] = useState<PhotoRef[]>([]);
    const [investigating, setInvestigating] = useState(false);
    const [resolving, setResolving] = useState(false);
    const [itemId, setItemId] = useState<string | null>(null);
    const s = useSubmit();
    const inc = x.data;
    const open = inc && (inc.status === "OPEN" || inc.status === "INVESTIGATING");
    const addAction = async () => {
        if (photoUploadsPending()) { showToast("Wait a moment: photos are still uploading", "error"); return; }
        if (await s.run(() => storageService.incidentAction(id, { note, evidencePhotoIds: evidence.map((p) => p.photoId), status: investigating ? "INVESTIGATING" : undefined }), showToast, "Added")) {
            setNote(""); setEvidence([]); setInvestigating(false); x.reload(); onChanged();
        }
    };
    return (
        <Modal wide onClose={onClose} title={inc ? `${inc.ref} · ${INCIDENT_LABEL[inc.category]}` : "Exception"} subtitle={inc ? `Reported ${dayTime(inc.reportedAt)} by ${inc.reportedByName}` : undefined}
            footer={inc && can("resolveException") && (open
                ? <Btn onClick={() => setResolving(true)}>Resolve</Btn>
                : inc.status === "RESOLVED" && <Btn kind="outline" disabled={s.busy} onClick={async () => { if (await s.run(() => storageService.closeIncident(id), showToast, "Closed")) { x.reload(); onChanged(); } }}>Close exception</Btn>)}>
            {x.loading && !inc ? <Loading /> : x.error || !inc ? <ErrorNote message={x.error ?? "Not found"} /> : (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2"><IncidentStatusPill s={inc.status} /><Pill tone={SEV_TONE[inc.severity]}>{inc.severity.toLowerCase()} severity</Pill></div>
                    <p className="text-sm">{inc.description}</p>
                    <div>
                        <Kv k="Booking">{inc.bookingId ? <button className="text-[#ea690c] hover:underline" onClick={() => { onClose(); go("bookings", { id: inc.bookingId! }); }}>{inc.bookingRef ?? "Open booking"}</button> : "—"}</Kv>
                        <Kv k="Items">{inc.itemIds.map((iid, k) => <button key={iid} className="ml-2 font-mono text-xs text-[#ea690c] hover:underline" onClick={() => setItemId(iid)}>{inc.itemRefs[k] ?? `Item ${k + 1}`}</button>)}</Kv>
                        {inc.resolution && <Kv k="Resolution">{inc.resolution} ({inc.resolvedByName}, {dayTime(inc.resolvedAt)})</Kv>}
                    </div>
                    {!!inc.evidence.length && <div><h3 className="mb-1 text-sm font-semibold">Evidence</h3><PhotoStrip photos={inc.evidence} size="h-20 w-20" /></div>}
                    <div>
                        <h3 className="mb-1 text-sm font-semibold">Actions</h3>
                        {!inc.actions.length ? <p className="text-xs text-[#6b7280]">Nothing yet.</p> : (
                            <ul className="space-y-1 text-sm">{inc.actions.map((a, k) => <li key={k}><span className="text-xs text-[#6b7280]">{dayTime(a.at)} · {a.byName}:</span> {a.note}</li>)}</ul>
                        )}
                    </div>
                    {open && can("openException") && (
                        <div className="space-y-2 rounded-lg border p-3">
                            <Field label="Add what was done" error={s.errors.note}><TextArea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
                            <StoragePhotoInput photos={evidence} onChange={setEvidence} kinds={["DAMAGE", "DETAIL", "SEAL"]} />
                            <div className="flex flex-wrap items-center gap-3">
                                {inc.status === "OPEN" && <Check checked={investigating} onChange={setInvestigating}>Mark as investigating</Check>}
                                <Btn small className="ml-auto" onClick={addAction} disabled={s.busy || note.trim().length < 3}>Add</Btn>
                            </div>
                        </div>
                    )}
                </div>
            )}
            {inc && resolving && <ResolveModal inc={inc} onClose={() => setResolving(false)} onDone={() => { setResolving(false); x.reload(); onChanged(); }} />}
            {itemId && <ItemPanel itemId={itemId} onClose={() => setItemId(null)} />}
        </Modal>
    );
};

const ResolveModal = ({ inc, onClose, onDone }: { inc: Incident; onClose: () => void; onDone: () => void }) => {
    const { locations } = useStorage();
    const { showToast } = useToast();
    const s = useSubmit();
    const [resolution, setResolution] = useState("");
    const [itemStatus, setItemStatus] = useState<ItemStatus | "">("");
    const [locationId, setLocationId] = useState("");
    const [errors, setErrors] = useState<Record<string, string>>({});
    const shelves = locations.filter((l) => l.facilityId === inc.facilityId && isStorable(l));
    const options = RESOLUTION_ITEM_STATUSES.filter((x) => x !== "RELEASED" || inc.category === "DISPUTED_COLLECTION");
    const save = async () => {
        const e = resolutionProblems({ resolution, itemStatus });
        setErrors(e);
        if (Object.keys(e).length) return;
        if (await s.run(() => storageService.resolveIncident(inc.id, { resolution, itemStatus: itemStatus as ItemStatus, locationId: locationId || null }), showToast, "Resolved")) onDone();
    };
    return (
        <Modal title={`Resolve ${inc.ref}`} onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={s.busy}>Resolve</Btn></>}>
            <div className="space-y-3">
                <Field label="How it was resolved" error={errors.resolution ?? s.errors.resolution}><TextArea value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="What was found, who agreed, what the student was told" /></Field>
                <Field label="What happens to the item(s)" error={errors.itemStatus ?? s.errors.itemStatus}>
                    <Select value={itemStatus} onChange={(e) => setItemStatus(e.target.value as ItemStatus)}><option value="">Choose…</option>{options.map((o) => <option key={o} value={o}>{ITEM_STATUS_LABEL[o]}{o === "RELEASED" ? " (confirmed it was collected)" : ""}</option>)}</Select>
                </Field>
                {(itemStatus === "IN_STORAGE" || itemStatus === "READY_FOR_COLLECTION") && (
                    <Field label="Where it is now" error={s.errors.locationId} hint="Leave as is if it's still on its recorded shelf.">
                        {shelves.length ? <Select value={locationId} onChange={(e) => setLocationId(e.target.value)}><option value="">Recorded shelf</option>{shelves.map((l) => <option key={l.id} value={l.id}>{locationPath(l.id, locations)}</option>)}</Select>
                            : <p className="mt-1 text-xs text-[#6b7280]">Choose the facility at the top to pick a shelf.</p>}
                    </Field>
                )}
            </div>
        </Modal>
    );
};
