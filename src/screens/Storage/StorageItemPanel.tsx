/** One item: photos, condition, where it is, its custody history (append-only) and what staff can do with it. */
import { useState } from "react";
import { History, MoveRight, Printer, ShieldAlert, Tag } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import storageService, { type Item } from "../../services/storageService";
import {
    CATEGORY_LABEL, CONDITION_LABEL, DAMAGE_LABEL, EVENT_LABEL, INCIDENT_CATEGORIES, INCIDENT_ITEM_STATUS, INCIDENT_LABEL, ITEM_STATUS_LABEL, MANUAL_TRANSITIONS, SIZE_LABEL,
    incidentProblems, isStorable, locationPath, statusChangeNeedsSupervisor,
    type CustodyEvent, type IncidentCategory, type ItemStatus, type PhotoRef,
} from "../../utils/storageRules";
import { Btn, ErrorNote, Field, Loading, Modal, Select, TextArea, dayTime, useLoad, useSubmit } from "../Fleet/fleetUi";
import { useStorage } from "./StorageHub";
import { ItemStatusPill, Kv, LabelPrint, PhotoStrip, StoragePhotoInput, itemLabel, photoUploadsPending } from "./storageUi";

export const ItemPanel = ({ itemId, onClose, onChanged }: { itemId: string; onClose: () => void; onChanged?: () => void }) => {
    const { can, supervisor, go, facilityName, locations } = useStorage();
    const it = useLoad(() => storageService.getItem(itemId), [itemId]);
    const [mode, setMode] = useState<null | "status" | "exception" | "photo" | "label">(null);
    const [correcting, setCorrecting] = useState<CustodyEvent | null>(null);
    const changed = () => { it.reload(); onChanged?.(); setMode(null); };
    const i = it.data;
    const path = (id?: string | null) => (id ? locationPath(id, locations) || "another location" : "—");

    return (
        <Modal wide onClose={onClose} title={i ? <span className="font-mono">{i.ref}</span> : "Item"} subtitle={i ? `${CATEGORY_LABEL[i.category]} · ${i.customerName} · ${i.bookingRef}` : undefined}
            footer={i && (
                <>
                    <Btn kind="ghost" small onClick={() => { onClose(); go("bookings", { id: i.bookingId }); }}>Open booking</Btn>
                    {can("move") && !["RELEASED", "DECLINED", "MISSING", "EXPECTED"].includes(i.status) && <Btn kind="outline" small onClick={() => { onClose(); go("move", { item: i.ref, f: i.facilityId }); }}><MoveRight className="h-4 w-4" />Move</Btn>}
                    {can("setStatus") && (MANUAL_TRANSITIONS[i.status]?.length ?? 0) > 0 && !i.openIncidentId && <Btn kind="outline" small onClick={() => setMode("status")}><Tag className="h-4 w-4" />Change status</Btn>}
                    {can("openException") && !i.openIncidentId && <Btn kind="outline" small onClick={() => setMode("exception")}><ShieldAlert className="h-4 w-4" />Report a problem</Btn>}
                    <Btn kind="outline" small onClick={() => setMode("label")}><Printer className="h-4 w-4" />Label</Btn>
                </>
            )}>
            {it.loading && !i ? <Loading /> : it.error || !i ? <ErrorNote message={it.error ?? "Not found"} onRetry={it.reload} /> : (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                        <ItemStatusPill s={i.status} />
                        {i.holdReason && <span className="text-sm text-amber-800">{i.holdReason}</span>}
                        {i.openIncidentId && <Btn kind="ghost" small onClick={() => { onClose(); go("exceptions", { id: i.openIncidentId! }); }}>Open exception</Btn>}
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                            <PhotoStrip photos={i.photos} size="h-24 w-24" />
                            {can("intake") && !["RELEASED", "DECLINED"].includes(i.status) && <Btn kind="ghost" small onClick={() => setMode("photo")} className="mt-1">Add photo</Btn>}
                        </div>
                        <div>
                            <Kv k="Description">{i.description}</Kv>
                            <Kv k="Size">{SIZE_LABEL[i.size]}</Kv>
                            <Kv k="Condition at intake">{CONDITION_LABEL[i.condition.grade]}{i.condition.padlocked ? " · padlocked" : ""}</Kv>
                            {!!i.condition.flags.length && <Kv k="Damage noted">{i.condition.flags.map((f) => DAMAGE_LABEL[f]).join(", ")}</Kv>}
                            {i.condition.notes && <Kv k="Notes">{i.condition.notes}</Kv>}
                            <Kv k="Seal / tag">{i.sealNumber ?? "—"}</Kv>
                            <Kv k="Location">{i.locationPath ?? (i.locationId ? path(i.locationId) : "Not put away")}</Kv>
                            <Kv k="Facility">{facilityName(i.facilityId)}</Kv>
                            <Kv k="Received">{i.receivedAt ? `${dayTime(i.receivedAt)} by ${i.receivedByName}` : "—"}</Kv>
                            {i.releasedAt && <Kv k="Released">{`${dayTime(i.releasedAt)} to ${i.releasedToName}`}</Kv>}
                        </div>
                    </div>
                    <div>
                        <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><History className="h-4 w-4" />Custody history</h3>
                        <ol className="space-y-2 border-l-2 border-gray-200 pl-4">
                            {(i as Item & { events: CustodyEvent[] }).events.map((e) => (
                                <li key={e.id} className="relative text-sm">
                                    <span className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ${e.type === "CORRECTION" ? "bg-amber-500" : e.type.startsWith("EXCEPTION") ? "bg-red-500" : "bg-[#ea690c]"}`} />
                                    <div className="flex flex-wrap items-baseline gap-x-2">
                                        <span className="font-medium">{EVENT_LABEL[e.type]}</span>
                                        {e.toStatus && e.fromStatus && <span className="text-xs text-[#6b7280]">{ITEM_STATUS_LABEL[e.fromStatus]} → {ITEM_STATUS_LABEL[e.toStatus]}</span>}
                                        <span className="ml-auto text-xs text-[#6b7280]">{dayTime(e.at)} · {e.byName}</span>
                                    </div>
                                    {(e.fromLocationId || e.toLocationId) && <div className="text-xs text-[#6b7280]">{e.fromLocationId ? path(e.fromLocationId) : "—"} → {e.toLocationId ? path(e.toLocationId) : "—"}</div>}
                                    {e.note && <div className="text-xs text-neutral-700">{e.note}</div>}
                                    {supervisor && e.type !== "CORRECTION" && <button className="text-[11px] text-[#ea690c] hover:underline" onClick={() => setCorrecting(e)}>Correct this</button>}
                                </li>
                            ))}
                        </ol>
                        <p className="mt-2 text-xs text-[#6b7280]">History can't be edited or deleted. Mistakes are fixed by adding a correction.</p>
                    </div>
                </div>
            )}
            {i && mode === "status" && <StatusModal item={i} onClose={() => setMode(null)} onDone={changed} />}
            {i && mode === "exception" && <OpenException items={[i]} onClose={() => setMode(null)} onDone={changed} />}
            {i && mode === "photo" && <AddPhoto item={i} onClose={() => setMode(null)} onDone={changed} />}
            {i && mode === "label" && <LabelPrint labels={[itemLabel(i, facilityName(i.facilityId))]} onClose={() => setMode(null)} onPrinted={() => storageService.labelsPrinted([i.id])} />}
            {i && correcting && <CorrectModal item={i} ev={correcting} onClose={() => setCorrecting(null)} onDone={() => { setCorrecting(null); changed(); }} />}
        </Modal>
    );
};

const StatusModal = ({ item, onClose, onDone }: { item: Item; onClose: () => void; onDone: () => void }) => {
    const { supervisor } = useStorage();
    const { showToast } = useToast();
    const s = useSubmit();
    const options = MANUAL_TRANSITIONS[item.status] ?? [];
    const [to, setTo] = useState<ItemStatus>(options[0]);
    const [reason, setReason] = useState("");
    const needsSup = statusChangeNeedsSupervisor(item.status, to) && !supervisor;
    const save = async () => {
        if (needsSup) {
            const r = await s.run(() => storageService.requestOverride({ kind: "LIFT_HOLD", bookingId: item.bookingId, itemIds: [item.id], reason }), showToast, "Sent to a supervisor for approval");
            if (r) onClose();
            return;
        }
        if (await s.run(() => storageService.setStatus(item.id, { status: to, reason }), showToast, "Status changed")) onDone();
    };
    return (
        <Modal title="Change status" subtitle={item.ref} onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={s.busy}>{needsSup ? "Ask a supervisor" : "Save"}</Btn></>}>
            <div className="space-y-3">
                <Field label="New status"><Select value={to} onChange={(e) => setTo(e.target.value as ItemStatus)}>{options.map((o) => <option key={o} value={o}>{ITEM_STATUS_LABEL[o]}</option>)}</Select></Field>
                <Field label="Reason" error={s.errors.reason} hint={needsSup ? "Lifting a hold needs a supervisor. Give at least 15 characters." : undefined}><TextArea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            </div>
        </Modal>
    );
};

const AddPhoto = ({ item, onClose, onDone }: { item: Item; onClose: () => void; onDone: () => void }) => {
    const { showToast } = useToast();
    const [photos, setPhotos] = useState<PhotoRef[]>([]);
    const s = useSubmit();
    const save = async () => {
        if (photoUploadsPending()) { showToast("Wait a moment: photos are still uploading", "error"); return; }
        for (const p of photos) if (!(await s.run(() => storageService.addItemPhoto(item.id, p.photoId), showToast))) return;
        showToast("Photos added", "success");
        onDone();
    };
    return (
        <Modal title="Add photos" subtitle={item.ref} onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={!photos.length || s.busy}>Save</Btn></>}>
            <StoragePhotoInput photos={photos} onChange={setPhotos} kinds={["DETAIL", "DAMAGE", "SEAL", "OVERALL"]} />
        </Modal>
    );
};

/** Open an exception for one or more items (SRS 4.4). Opening it puts the items on hold until a supervisor resolves it. */
export const OpenException = ({ items, bookingId, onClose, onDone, initial }: { items: Pick<Item, "id" | "ref">[]; bookingId?: string; onClose: () => void; onDone: () => void; initial?: IncidentCategory }) => {
    const { showToast } = useToast();
    const s = useSubmit();
    const [category, setCategory] = useState<IncidentCategory | "">(initial ?? "");
    const [description, setDescription] = useState("");
    const [evidence, setEvidence] = useState<PhotoRef[]>([]);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const save = async () => {
        if (photoUploadsPending()) { showToast("Wait a moment: photos are still uploading", "error"); return; }
        const e = incidentProblems({ category, description, itemIds: items.map((i) => i.id), bookingId });
        setErrors(e);
        if (Object.keys(e).length) return;
        if (await s.run(() => storageService.openIncident({ category: category as IncidentCategory, description, itemIds: items.map((i) => i.id), bookingId, evidencePhotoIds: evidence.map((p) => p.photoId) }), showToast, "Exception opened")) onDone();
    };
    const to = category ? INCIDENT_ITEM_STATUS[category] : undefined;
    return (
        <Modal title="Report a problem" subtitle={items.map((i) => i.ref).join(", ")} onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn kind="danger" onClick={save} disabled={s.busy}>Open exception</Btn></>}>
            <div className="space-y-3">
                <Field label="What happened" error={errors.category ?? s.errors.category}>
                    <Select value={category} onChange={(e) => setCategory(e.target.value as IncidentCategory)}><option value="">Choose…</option>{INCIDENT_CATEGORIES.map((c) => <option key={c} value={c}>{INCIDENT_LABEL[c]}</option>)}</Select>
                </Field>
                {to && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">The item becomes <b>{ITEM_STATUS_LABEL[to]}</b> and can't be released until a supervisor resolves this.</p>}
                <Field label="Describe it" error={errors.description ?? s.errors.description}><TextArea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What you saw, where, and who was there" /></Field>
                <Field label="Evidence photos"><StoragePhotoInput photos={evidence} onChange={setEvidence} kinds={["DAMAGE", "DETAIL", "SEAL"]} /></Field>
            </div>
        </Modal>
    );
};

const CorrectModal = ({ item, ev, onClose, onDone }: { item: Item; ev: CustodyEvent; onClose: () => void; onDone: () => void }) => {
    const { locations } = useStorage();
    const { showToast } = useToast();
    const s = useSubmit();
    const [note, setNote] = useState("");
    const [locationId, setLocationId] = useState("");
    const shelves = locations.filter(isStorable);
    const save = async () => { if (await s.run(() => storageService.correct(item.id, { eventId: ev.id, note, locationId: locationId || null }), showToast, "Correction added")) onDone(); };
    return (
        <Modal title="Add a correction" subtitle={`${EVENT_LABEL[ev.type]} · ${dayTime(ev.at)}`} onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={s.busy}>Add correction</Btn></>}>
            <div className="space-y-3">
                <p className="text-xs text-[#6b7280]">The original event stays in the history. Your correction is added after it, with your name.</p>
                <Field label="What was wrong" error={s.errors.note}><TextArea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
                {!!shelves.length && (
                    <Field label="Correct location (optional)" error={s.errors.locationId}>
                        <Select value={locationId} onChange={(e) => setLocationId(e.target.value)}><option value="">No change</option>{shelves.map((l) => <option key={l.id} value={l.id}>{locationPath(l.id, locations)}</option>)}</Select>
                    </Field>
                )}
            </div>
        </Modal>
    );
};
