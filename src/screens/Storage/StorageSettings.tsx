/**
 * Setup (SRS 2.2, 6, 9): facilities, their location tree (zone → room → rack → shelf) with printable shelf labels,
 * and the rules each facility follows (terms, prohibited items, seals, photos, collection checks, fees, deadlines).
 */
import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { ChevronRight, Plus, Printer } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import storageService, { type Facility } from "../../services/storageService";
import {
    CHILD_KINDS, LOCATION_KIND_LABEL, OPERATING_MODEL_LABEL, SIZE_LABEL, locationProblems, policyProblems,
    type LocationKind, type OperatingModel, type Size, type StorageLocation, type StoragePolicy,
} from "../../utils/storageRules";
import { Btn, Card, Check, Empty, Field, Input, Modal, Select, TextArea, useSubmit } from "../Fleet/fleetUi";
import { useStorage } from "./StorageHub";

export const StorageSettings = () => {
    const { facilities, facilityId, facility, go } = useStorage();
    const [tab, setTab] = useState<"facility" | "locations" | "rules">("locations");
    const [adding, setAdding] = useState(false);
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                {facilities.map((f) => (
                    <button key={f.id} onClick={() => go("settings", { f: f.id })} className={`rounded-lg border px-3 py-1.5 text-sm ${f.id === facilityId ? "border-[#ea690c] bg-orange-50 font-medium text-[#ea690c]" : "bg-white"}`}>{f.name}</button>
                ))}
                <Btn kind="outline" small onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Add facility</Btn>
            </div>
            {!facility ? <Card><Empty>{facilities.length ? "Choose a facility above." : "Add your first facility to get started."}</Empty></Card> : (
                <>
                    <div className="flex gap-1" role="tablist">
                        {([["locations", "Rooms & shelves"], ["rules", "Rules & fees"], ["facility", "Details"]] as const).map(([k, l]) => (
                            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-full px-3 py-1.5 text-xs font-medium ${tab === k ? "bg-[#ea690c] text-white" : "bg-white text-gray-700 ring-1 ring-gray-200"}`}>{l}</button>
                        ))}
                    </div>
                    {tab === "facility" && <FacilityForm key={facility.id} initial={facility} />}
                    {tab === "locations" && <Locations />}
                    {tab === "rules" && <Rules key={facility.id} />}
                </>
            )}
            {adding && <Modal title="Add a facility" onClose={() => setAdding(false)}><FacilityForm onSaved={(f) => { setAdding(false); go("settings", { f: f.id }); }} /></Modal>}
        </div>
    );
};

const FacilityForm = ({ initial, onSaved }: { initial?: Facility; onSaved?: (f: Facility) => void }) => {
    const { reloadMe } = useStorage();
    const { showToast } = useToast();
    const s = useSubmit();
    const [f, setF] = useState<Omit<Facility, "id"> & { id?: string }>(initial ?? { name: "", code: "", institution: "", address: "", phone: "", openingHours: "", operatingModel: "PROVIDER", timezone: "Africa/Accra", active: true });
    const save = async () => {
        const r = await s.run(() => storageService.saveFacility({ ...f, code: f.code.toUpperCase() }), showToast, "Facility saved");
        if (r) { reloadMe(); onSaved?.(r); }
    };
    return (
        <Card>
            <div className="grid gap-3 p-4 sm:grid-cols-2">
                <Field label="Name" error={s.errors.name}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Legon Hall Storage" /></Field>
                <Field label="Short code" error={s.errors.code} hint="2–6 letters. Starts every item reference, e.g. SH-LGN01-000482-01."><Input value={f.code} maxLength={6} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
                <Field label="Institution"><Input value={f.institution ?? ""} onChange={(e) => setF({ ...f, institution: e.target.value })} /></Field>
                <Field label="Who runs it" error={s.errors.operatingModel}>
                    <Select value={f.operatingModel} onChange={(e) => setF({ ...f, operatingModel: e.target.value as OperatingModel })}>{(Object.keys(OPERATING_MODEL_LABEL) as OperatingModel[]).map((m) => <option key={m} value={m}>{OPERATING_MODEL_LABEL[m]}</option>)}</Select>
                </Field>
                <Field label="Address" className="sm:col-span-2"><Input value={f.address ?? ""} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
                <Field label="Phone shown to students"><Input value={f.phone ?? ""} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
                <Field label="Opening hours"><Input value={f.openingHours ?? ""} onChange={(e) => setF({ ...f, openingHours: e.target.value })} placeholder="Mon–Sat 8:00–17:00" /></Field>
                <div className="sm:col-span-2"><Btn onClick={save} disabled={s.busy}>Save</Btn></div>
            </div>
        </Card>
    );
};

const Locations = () => {
    const { locations, facility, reloadLocations } = useStorage();
    const [edit, setEdit] = useState<Partial<StorageLocation> | null>(null);
    const [print, setPrint] = useState<StorageLocation[] | null>(null);
    const kids = (pid: string | null) => locations.filter((l) => l.parentId === pid);
    const leaves = (id: string): StorageLocation[] => { const k = kids(id); return k.length ? k.flatMap((x) => leaves(x.id)) : [locations.find((l) => l.id === id)!]; };
    const Node = ({ l, depth }: { l: StorageLocation; depth: number }) => {
        const children = kids(l.id);
        const can = CHILD_KINDS[l.kind];
        return (
            <li>
                <div className={`flex flex-wrap items-center gap-2 py-1.5 pr-2 text-sm ${l.active ? "" : "opacity-50"}`} style={{ paddingLeft: depth * 18 + 8 }}>
                    {children.length ? <ChevronRight className="h-3.5 w-3.5 rotate-90 text-gray-400" /> : <span className="w-3.5" />}
                    <span className="text-xs text-gray-500">{LOCATION_KIND_LABEL[l.kind]}</span>
                    <span className="font-medium">{l.name}</span>
                    <span className="font-mono text-xs text-gray-500">{l.code}</span>
                    <span className="text-xs text-gray-500">{l.itemCount ?? 0}{l.capacity != null ? `/${l.capacity}` : ""} items{l.active ? "" : " · closed"}</span>
                    <span className="ml-auto flex gap-1">
                        {!!can.length && l.active && <Btn kind="ghost" small onClick={() => setEdit({ parentId: l.id, kind: can[0], facilityId: l.facilityId, name: "", code: `${l.code}-`, capacity: null })}><Plus className="h-3.5 w-3.5" />Add</Btn>}
                        <Btn kind="ghost" small onClick={() => setPrint(leaves(l.id).filter((x) => x.active))}><Printer className="h-3.5 w-3.5" /></Btn>
                        <Btn kind="ghost" small onClick={() => setEdit(l)}>Edit</Btn>
                    </span>
                </div>
                {!!children.length && <ul>{children.map((c) => <Node key={c.id} l={c} depth={depth + 1} />)}</ul>}
            </li>
        );
    };
    return (
        <Card title="Rooms & shelves" actions={<Btn small onClick={() => setEdit({ parentId: null, kind: "ZONE", facilityId: facility!.id, name: "", code: "", capacity: null })}><Plus className="h-4 w-4" />Add zone or room</Btn>}>
            {!locations.length ? <Empty>Add a zone or room, then racks and shelves inside it. Items go on shelves or floor bays.</Empty> : <ul className="divide-y">{kids(null).map((l) => <Node key={l.id} l={l} depth={0} />)}</ul>}
            {edit && <LocationModal initial={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reloadLocations(); }} />}
            {print && <ShelfLabels locations={print} onClose={() => setPrint(null)} />}
        </Card>
    );
};

const LocationModal = ({ initial, onClose, onDone }: { initial: Partial<StorageLocation>; onClose: () => void; onDone: () => void }) => {
    const { locations } = useStorage();
    const { showToast } = useToast();
    const s = useSubmit();
    const [l, setL] = useState({ name: initial.name ?? "", code: initial.code ?? "", kind: (initial.kind ?? "ZONE") as LocationKind, capacity: initial.capacity ?? null as number | null, active: initial.active ?? true });
    const [errors, setErrors] = useState<Record<string, string>>({});
    const parent = locations.find((x) => x.id === initial.parentId);
    const kinds = CHILD_KINDS[parent ? parent.kind : "FACILITY"];
    const save = async () => {
        const e = locationProblems({ ...l, parentId: initial.parentId ?? null, id: initial.id }, locations);
        setErrors(e);
        if (Object.keys(e).length) return;
        if (await s.run(() => storageService.saveLocation({ id: initial.id, facilityId: initial.facilityId!, parentId: initial.parentId ?? null, kind: l.kind, name: l.name, code: l.code.toUpperCase(), capacity: l.capacity, active: l.active }), showToast, "Saved")) onDone();
    };
    const err = (k: string) => errors[k] ?? s.errors[k];
    return (
        <Modal title={initial.id ? `Edit ${initial.name}` : parent ? `Add inside ${parent.name}` : "Add a zone or room"} onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={s.busy}>Save</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-2">
                {!initial.id && <Field label="Kind" error={err("kind")}><Select value={l.kind} onChange={(e) => setL({ ...l, kind: e.target.value as LocationKind })}>{kinds.map((k) => <option key={k} value={k}>{LOCATION_KIND_LABEL[k]}</option>)}</Select></Field>}
                <Field label="Name" error={err("name")}><Input value={l.name} onChange={(e) => setL({ ...l, name: e.target.value })} placeholder="Shelf 1" /></Field>
                <Field label="Code (printed on its label)" error={err("code")}><Input value={l.code} onChange={(e) => setL({ ...l, code: e.target.value.toUpperCase() })} /></Field>
                {(l.kind === "SHELF" || l.kind === "BAY") && <Field label="Holds up to (items)" error={err("capacity")}><Input inputMode="numeric" value={l.capacity ?? ""} onChange={(e) => setL({ ...l, capacity: e.target.value ? Number(e.target.value.replace(/\D/g, "")) : null })} placeholder="No limit" /></Field>}
                {initial.id && <div className="sm:col-span-2"><Check checked={!l.active} onChange={(v) => setL({ ...l, active: !v })}>Closed (no new items; it must be empty)</Check>{s.errors.active && <p className="text-xs text-red-600">{s.errors.active}</p>}</div>}
            </div>
        </Modal>
    );
};

const ShelfLabels = ({ locations, onClose }: { locations: StorageLocation[]; onClose: () => void }) => {
    const { facility } = useStorage();
    const print = () => {
        const html = document.getElementById("shelf-labels")?.innerHTML;
        if (!html) return;
        const iframe = document.createElement("iframe");
        iframe.style.cssText = "position:fixed;width:0;height:0;border:none;visibility:hidden;";
        document.body.appendChild(iframe);
        iframe.contentDocument!.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"/><style>@page{size:A4;margin:10mm}*{box-sizing:border-box;margin:0}body{font-family:Arial,sans-serif}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:5mm}.l{border:2px solid #000;padding:4mm;text-align:center;break-inside:avoid}.l svg{width:35mm;height:35mm}.c{font-size:16pt;font-weight:700;margin-top:2mm}.n{font-size:9pt}</style></head><body>${html}</body></html>`);
        iframe.contentDocument!.close();
        setTimeout(() => { iframe.contentWindow?.print(); setTimeout(() => iframe.remove(), 1000); }, 300);
    };
    return (
        <Modal wide title={`${locations.length} shelf label(s)`} subtitle="Stick these on the shelves. Staff scan them when putting items away." onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Close</Btn><Btn onClick={print}><Printer className="h-4 w-4" />Print</Btn></>}>
            <div id="shelf-labels"><div className="g grid grid-cols-2 gap-3 sm:grid-cols-3">
                {locations.map((l) => (
                    <div key={l.id} className="l rounded-lg border-2 border-black p-3 text-center">
                        <QRCodeSVG value={l.qrToken} size={110} className="mx-auto" />
                        <div className="c mt-1 font-mono text-base font-bold">{l.code}</div>
                        <div className="n text-xs">{facility?.name} · {l.name}</div>
                    </div>
                ))}
            </div></div>
        </Modal>
    );
};

const Rules = () => {
    const { facility, policyOf, reloadPolicies } = useStorage();
    const { showToast } = useToast();
    const s = useSubmit();
    const [p, setP] = useState<StoragePolicy>(() => structuredClone(policyOf(facility!.id)));
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [newItem, setNewItem] = useState("");
    const set = (patch: Partial<StoragePolicy>) => setP((x) => ({ ...x, ...patch }));
    const num = (v: string) => (v === "" ? NaN : Number(v));
    const save = async () => {
        const e = policyProblems(p);
        setErrors(e);
        if (Object.keys(e).length) { showToast("Check the highlighted fields", "error"); return; }
        if (await s.run(() => storageService.savePolicy(facility!.id, p), showToast, "Rules saved")) reloadPolicies();
    };
    const err = (k: string) => errors[k] ?? s.errors[k];
    return (
        <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Terms students accept">
                <div className="space-y-3 p-4">
                    <Field label="Version" error={err("termsVersion")} hint="Change it whenever you change the text, so each booking records which terms were accepted."><Input value={p.termsVersion} onChange={(e) => set({ termsVersion: e.target.value })} /></Field>
                    <Field label="Terms" error={err("termsText")}><TextArea rows={6} value={p.termsText} onChange={(e) => set({ termsText: e.target.value })} /></Field>
                    <div>
                        <span className="text-sm font-medium">Items we don't accept</span>
                        <ul className="mt-1 space-y-1">{p.prohibitedItems.map((x) => <li key={x} className="flex items-center gap-2 text-sm">{x}<button className="ml-auto text-xs text-red-600" onClick={() => set({ prohibitedItems: p.prohibitedItems.filter((y) => y !== x) })}>Remove</button></li>)}</ul>
                        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newItem.trim()) { set({ prohibitedItems: [...p.prohibitedItems, newItem.trim()] }); setNewItem(""); } }}>
                            <Input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Add an item" className="!mt-0" /><Btn type="submit" kind="outline">Add</Btn>
                        </form>
                    </div>
                </div>
            </Card>
            <div className="space-y-4">
                <Card title="Intake and collection checks">
                    <div className="space-y-2 p-4">
                        <Field label="Photos per item" error={err("minPhotos")}><Input inputMode="numeric" value={p.minPhotos} onChange={(e) => set({ minPhotos: num(e.target.value) })} /></Field>
                        <Check checked={p.sealRequired} onChange={(v) => set({ sealRequired: v })}>Every item needs a seal or tamper-tag number</Check>
                        <Check checked={p.otpRequired} onChange={(v) => set({ otpRequired: v })}>Send a code to the student's phone at collection</Check>
                        <Check checked={p.idCheckRequired} onChange={(v) => set({ idCheckRequired: v })}>Check photo ID at collection</Check>
                        <Check checked={p.allowRepresentatives} onChange={(v) => set({ allowRepresentatives: v })}>Allow representatives the student authorises</Check>
                        <Check checked={p.separateIntakeAndRelease} onChange={(v) => set({ separateIntakeAndRelease: v })}>The officer who received an item can't release it</Check>
                        <Check checked={p.maskContacts} onChange={(v) => set({ maskContacts: v })}>Hide full phone numbers and student IDs from front-line staff</Check>
                    </div>
                </Card>
                <Card title="Fees and deadlines (GHS)">
                    <div className="grid gap-3 p-4 sm:grid-cols-2">
                        <Field label="Fees" className="sm:col-span-2">
                            <Select value={p.feeMode} onChange={(e) => set({ feeMode: e.target.value as StoragePolicy["feeMode"] })}><option value="NONE">Free</option><option value="FLAT_PER_ITEM">Same price per item</option><option value="BY_SIZE">By size</option></Select>
                        </Field>
                        {p.feeMode === "FLAT_PER_ITEM" && <Field label="Per item" error={err("flatFee")}><Input inputMode="decimal" value={p.flatFee} onChange={(e) => set({ flatFee: num(e.target.value) })} /></Field>}
                        {p.feeMode === "BY_SIZE" && (Object.keys(SIZE_LABEL) as Size[]).map((z) => (
                            <Field key={z} label={SIZE_LABEL[z]} error={z === "SMALL" ? err("sizeFees") : undefined}><Input inputMode="decimal" value={p.sizeFees[z]} onChange={(e) => set({ sizeFees: { ...p.sizeFees, [z]: num(e.target.value) } })} /></Field>
                        ))}
                        <Check checked={p.payBeforeRelease} onChange={(v) => set({ payBeforeRelease: v })}>Fees must be paid before release</Check>
                        <div />
                        <Field label="Default storage period (days)" error={err("defaultStorageDays")}><Input inputMode="numeric" value={p.defaultStorageDays} onChange={(e) => set({ defaultStorageDays: num(e.target.value) })} /></Field>
                        <Field label="Late fee per item per day" error={err("lateFeePerDay")}><Input inputMode="decimal" value={p.lateFeePerDay} onChange={(e) => set({ lateFeePerDay: num(e.target.value) })} /></Field>
                        <Field label="Grace days before late fees" error={err("graceDays")}><Input inputMode="numeric" value={p.graceDays} onChange={(e) => set({ graceDays: num(e.target.value) })} /></Field>
                        <Field label="Uncollected after (days past the date)" error={err("abandonedAfterDays")}><Input inputMode="numeric" value={p.abandonedAfterDays} onChange={(e) => set({ abandonedAfterDays: num(e.target.value) })} /></Field>
                        <Check checked={p.notifyOnIntake} onChange={(v) => set({ notifyOnIntake: v })}>Text the receipt link at intake</Check>
                        <Field label="Reminder (days before the date)" error={err("reminderDaysBefore")}><Input inputMode="numeric" value={p.reminderDaysBefore} onChange={(e) => set({ reminderDaysBefore: num(e.target.value) })} /></Field>
                    </div>
                </Card>
                <Btn onClick={save} disabled={s.busy}>Save rules</Btn>
            </div>
        </div>
    );
};
