/**
 * Intake (SRS 4.1, FR-004…FR-010): the student, each item with photos, condition and seal, the terms the student
 * accepts, payment, then QR labels and the student's receipt. The draft survives a refresh, and the submit carries
 * an idempotency key so a double tap or a dropped connection never makes two bookings.
 */
import { useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check as CheckIcon, MessageSquare, MoveRight, Plus, Printer, Trash2, UserCheck } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import storageService, { type BookingDetail, type Customer } from "../../services/storageService";
import {
    CATEGORIES, CATEGORY_LABEL, CONDITION_LABEL, DAMAGE_FLAGS, DAMAGE_LABEL, DAY_MS, SIZE_LABEL, baseFeeOf, consentProblems, customerProblems, duplicateSeals, emptyItem,
    isStorable, itemProblems, locationPath, normPhone,
    type ConditionGrade, type Consent, type CustomerInput, type ItemDraft, type Payment, type Size,
} from "../../utils/storageRules";
import { Btn, Card, Check, Field, Input, Select, TextArea, fromDateInput, money, toDateInput, useSubmit } from "../Fleet/fleetUi";
import { useDraft, writeDraft } from "../Contact/ccDraft";
import { useStorage } from "./StorageHub";
import { Kv, LabelPrint, StoragePhotoInput, itemLabel, usePhotoUploadsPending } from "./storageUi";

type Step = 0 | 1 | 2;
interface Draft {
    step: Step;
    customerId: string | null;
    customer: CustomerInput;
    items: ItemDraft[];
    dueAt: number;
    consent: Consent;
    pay: { amount: string; method: Payment["method"]; reference: string };
    notes: string;
    key: string;
}
const newKey = () => `in-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const StorageIntake = () => {
    const { facility, policyOf, locations, me, go } = useStorage();
    const policy = policyOf(facility!.id);
    const fresh = (): Draft => ({
        step: 0, customerId: null, customer: { fullName: "", phone: "", email: "", studentId: "", institution: facility!.institution ?? "", hostelOrRoom: "" },
        items: [emptyItem(newKey())], dueAt: Date.now() + policy.defaultStorageDays * DAY_MS,
        consent: { termsVersion: policy.termsVersion, acceptedAt: null, method: "SIGNED_ON_SCREEN", prohibitedDeclared: false, typedName: "" },
        pay: { amount: "", method: "CASH", reference: "" }, notes: "", key: newKey(),
    });
    const draftKey = `storage-intake:${me.userId}:${facility!.id}`;
    const [d, setD] = useDraft<Draft>(draftKey, fresh());
    const [done, setDone] = useState<BookingDetail | null>(null);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [returning, setReturning] = useState<Customer | null>(null);
    const { showToast } = useToast();
    const s = useSubmit();
    const shelves = useMemo(() => locations.filter(isStorable), [locations]);
    const fee = baseFeeOf(d.items, policy);

    const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
    const setCust = (patch: Partial<CustomerInput>) => setD((x) => ({ ...x, customer: { ...x.customer, ...patch }, ...(patch.phone !== undefined ? { customerId: null } : {}) }));
    const setItem = (key: string, patch: Partial<ItemDraft>) => setD((x) => ({ ...x, items: x.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) }));

    const checkStep = (step: Step) => {
        const e: Record<string, string> = {};
        if (step >= 0) Object.entries(customerProblems(d.customer)).forEach(([k, v]) => { e[`customer.${k}`] = v; });
        if (step >= 1) {
            d.items.forEach((it, idx) => Object.entries(itemProblems(it, policy)).forEach(([k, v]) => { e[`items.${idx}.${k}`] = v; }));
            const dup = duplicateSeals(d.items);
            if (dup.length) e.items = `Seal ${dup[0]} is on more than one item.`;
        }
        if (step >= 2) {
            Object.entries(consentProblems(d.consent, d.customer.fullName)).forEach(([k, v]) => { e[`consent.${k}`] = v; });
            if (!(d.dueAt > Date.now())) e.dueAt = "Choose a collection date in the future.";
            if (d.pay.method === "MOMO" && Number(d.pay.amount) > 0 && !d.pay.reference.trim()) e["pay.reference"] = "Enter the MoMo transaction ID.";
        }
        setErrors(e);
        return !Object.keys(e).length;
    };
    const uploading = usePhotoUploadsPending();
    const waitForPhotos = () => { if (!uploading) return false; showToast("Wait a moment: photos are still uploading", "error"); return true; };
    const next = () => { if (d.step === 1 && waitForPhotos()) return; if (checkStep(d.step)) set({ step: (d.step + 1) as Step }); else showToast("Check the highlighted fields", "error"); };

    const lookupReturning = async () => {
        if (!normPhone(d.customer.phone)) return;
        const r = await storageService.findCustomers(d.customer.phone);
        setReturning(r.success && r.data.length ? r.data[0] : null);
    };

    const submit = async () => {
        if (waitForPhotos()) return;
        if (!checkStep(2)) { showToast("Check the highlighted fields", "error"); return; }
        const amount = Number(d.pay.amount);
        const b = await s.run(() => storageService.createBooking({
            facilityId: facility!.id, customerId: d.customerId, customer: d.customer, dueAt: d.dueAt, notes: d.notes || undefined, idempotencyKey: d.key,
            consent: d.consent,
            items: d.items.map((i) => ({
                category: i.category as any, description: i.description.trim(), size: i.size as Size, colour: i.colour || undefined, brand: i.brand || undefined,
                sealNumber: i.sealNumber?.trim() || undefined, condition: i.condition, photoIds: i.photos.map((p) => p.photoId), locationId: i.locationId || null,
            })),
            payment: amount > 0 ? { amount, method: d.pay.method, reference: d.pay.reference || undefined } : null,
        }), showToast, "Booking saved");
        if (b) { setDone(b); writeDraft(draftKey, undefined); }
    };
    const err = (k: string) => errors[k] ?? s.errors[k];

    if (done) return <IntakeDone booking={done} onAnother={() => { setDone(null); setD(fresh()); setReturning(null); }} onMove={() => go("move", { booking: done.id })} />;

    const steps = ["Student", "Items", "Terms & payment"];
    return (
        <div className="space-y-4">
            <ol className="flex gap-2 text-xs">
                {steps.map((t, k) => (
                    <li key={t} className={`flex flex-1 items-center gap-2 rounded-lg border px-3 py-2 ${k === d.step ? "border-[#ea690c] bg-orange-50 font-semibold text-[#ea690c]" : k < d.step ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "bg-white text-gray-500"}`}>
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[11px] ring-1 ring-current">{k < d.step ? <CheckIcon className="h-3 w-3" /> : k + 1}</span>{t}
                    </li>
                ))}
            </ol>

            {d.step === 0 && (
                <Card title="The student">
                    <div className="grid gap-3 p-4 sm:grid-cols-2">
                        <Field label="Phone number" error={err("customer.phone")} hint="Collection codes are sent to this number.">
                            <Input inputMode="tel" value={d.customer.phone} onChange={(e) => setCust({ phone: e.target.value })} onBlur={lookupReturning} placeholder="024 123 4567" />
                        </Field>
                        <Field label="Full name" error={err("customer.fullName")}><Input value={d.customer.fullName} onChange={(e) => setCust({ fullName: e.target.value })} autoComplete="off" /></Field>
                        {returning && d.customerId !== returning.id && (
                            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-800 sm:col-span-2">
                                <UserCheck className="h-4 w-4" />Returning student: <b>{returning.fullName}</b>{returning.studentId ? ` · ID ${returning.studentId}` : ""}
                                <Btn small kind="outline" className="ml-auto" onClick={() => set({ customerId: returning.id, customer: { ...d.customer, fullName: returning.fullName, studentId: returning.studentId?.includes("•") ? d.customer.studentId : returning.studentId ?? "", hostelOrRoom: returning.hostelOrRoom ?? d.customer.hostelOrRoom } })}>Use</Btn>
                            </div>
                        )}
                        <Field label="Student ID" hint="Optional, but it speeds up collection."><Input value={d.customer.studentId} onChange={(e) => setCust({ studentId: e.target.value })} /></Field>
                        <Field label="Email (optional)" error={err("customer.email")}><Input type="email" value={d.customer.email} onChange={(e) => setCust({ email: e.target.value })} /></Field>
                        <Field label="Institution"><Input value={d.customer.institution} onChange={(e) => setCust({ institution: e.target.value })} /></Field>
                        <Field label="Hall / hostel and room"><Input value={d.customer.hostelOrRoom} onChange={(e) => setCust({ hostelOrRoom: e.target.value })} /></Field>
                    </div>
                </Card>
            )}

            {d.step === 1 && (
                <div className="space-y-3">
                    {err("items") && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err("items")}</p>}
                    {d.items.map((it, idx) => (
                        <Card key={it.key} title={`Item ${idx + 1}`} actions={d.items.length > 1 && <Btn kind="ghost" small onClick={() => set({ items: d.items.filter((x) => x.key !== it.key) })}><Trash2 className="h-4 w-4" />Remove</Btn>}>
                            <div className="grid gap-3 p-4 sm:grid-cols-2">
                                <Field label="Photos" className="sm:col-span-2" error={err(`items.${idx}.photos`)} hint={`At least one photo of the whole item${policy.minPhotos > 1 ? `; ${policy.minPhotos} in total` : ""}. Add close-ups of any damage and the seal.`}>
                                    <StoragePhotoInput photos={it.photos} onChange={(photos) => setItem(it.key, { photos })} />
                                </Field>
                                <Field label="What is it" error={err(`items.${idx}.category`)}>
                                    <Select value={it.category} onChange={(e) => setItem(it.key, { category: e.target.value as any })}><option value="">Choose…</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</Select>
                                </Field>
                                <Field label="Size" error={err(`items.${idx}.size`)}>
                                    <Select value={it.size} onChange={(e) => setItem(it.key, { size: e.target.value as Size })}><option value="">Choose…</option>{(Object.keys(SIZE_LABEL) as Size[]).map((z) => <option key={z} value={z}>{SIZE_LABEL[z]}{policy.feeMode === "BY_SIZE" ? ` · ${money(policy.sizeFees[z])}` : ""}</option>)}</Select>
                                </Field>
                                <Field label="Description" className="sm:col-span-2" error={err(`items.${idx}.description`)}><Input value={it.description} onChange={(e) => setItem(it.key, { description: e.target.value })} placeholder="Black hard suitcase, red ribbon on the handle" /></Field>
                                <Field label="Colour"><Input value={it.colour} onChange={(e) => setItem(it.key, { colour: e.target.value })} /></Field>
                                <Field label="Brand / marks"><Input value={it.brand} onChange={(e) => setItem(it.key, { brand: e.target.value })} /></Field>
                                <Field label={policy.sealRequired ? "Seal / tamper tag number" : "Seal / tamper tag number (optional)"} error={err(`items.${idx}.sealNumber`)}>
                                    <Input value={it.sealNumber} onChange={(e) => setItem(it.key, { sealNumber: e.target.value.toUpperCase() })} autoCapitalize="characters" />
                                </Field>
                                <Field label="Condition" error={err(`items.${idx}.condition`)}>
                                    <Select value={it.condition.grade} onChange={(e) => setItem(it.key, { condition: { ...it.condition, grade: e.target.value as ConditionGrade } })}>{(Object.keys(CONDITION_LABEL) as ConditionGrade[]).map((g) => <option key={g} value={g}>{CONDITION_LABEL[g]}</option>)}</Select>
                                </Field>
                                <div className="sm:col-span-2">
                                    <span className="text-sm font-medium text-neutral-800">Damage or wear you can see</span>
                                    <div className="mt-1 flex flex-wrap gap-1.5">
                                        {DAMAGE_FLAGS.map((f) => {
                                            const on = it.condition.flags.includes(f);
                                            return <button key={f} type="button" aria-pressed={on} onClick={() => setItem(it.key, { condition: { ...it.condition, flags: on ? it.condition.flags.filter((x) => x !== f) : [...it.condition.flags, f] } })}
                                                className={`rounded-full border px-2.5 py-1 text-xs ${on ? "border-red-300 bg-red-50 text-red-700" : "border-gray-200 text-gray-700 hover:bg-gray-50"}`}>{DAMAGE_LABEL[f]}</button>;
                                        })}
                                    </div>
                                    <div className="mt-2"><Check checked={it.condition.padlocked} onChange={(v) => setItem(it.key, { condition: { ...it.condition, padlocked: v } })}>Padlocked or zip-tied</Check></div>
                                </div>
                                <Field label="Condition notes" className="sm:col-span-2"><Input value={it.condition.notes} onChange={(e) => setItem(it.key, { condition: { ...it.condition, notes: e.target.value } })} /></Field>
                                {!!shelves.length && (
                                    <Field label="Put it on (optional)" className="sm:col-span-2" error={err(`items.${idx}.locationId`)} hint="Or leave it and a storekeeper scans it onto a shelf later.">
                                        <Select value={it.locationId ?? ""} onChange={(e) => setItem(it.key, { locationId: e.target.value || null })}>
                                            <option value="">Later</option>
                                            {shelves.map((l) => <option key={l.id} value={l.id} disabled={l.capacity != null && (l.itemCount ?? 0) >= l.capacity}>{locationPath(l.id, locations)}{l.capacity != null ? ` (${l.itemCount ?? 0}/${l.capacity})` : ""}</option>)}
                                        </Select>
                                    </Field>
                                )}
                            </div>
                        </Card>
                    ))}
                    <Btn kind="outline" onClick={() => set({ items: [...d.items, emptyItem(newKey())] })}><Plus className="h-4 w-4" />Add another item</Btn>
                </div>
            )}

            {d.step === 2 && (
                <div className="grid gap-4 lg:grid-cols-2">
                    <Card title={`Storage terms (${policy.termsVersion})`}>
                        <div className="space-y-3 p-4 text-sm">
                            <p className="whitespace-pre-line text-neutral-700">{policy.termsText}</p>
                            <div className="rounded-lg bg-red-50 p-3">
                                <p className="font-medium text-red-800">We can't store:</p>
                                <ul className="mt-1 list-inside list-disc text-red-800">{policy.prohibitedItems.map((p) => <li key={p}>{p}</li>)}</ul>
                            </div>
                            <Check checked={d.consent.prohibitedDeclared} onChange={(v) => set({ consent: { ...d.consent, prohibitedDeclared: v } })}>The student confirms none of these items are inside</Check>
                            {err("consent.prohibitedDeclared") && <p className="text-xs text-red-600">{err("consent.prohibitedDeclared")}</p>}
                            <Check checked={!!d.consent.acceptedAt} onChange={(v) => set({ consent: { ...d.consent, acceptedAt: v ? Date.now() : null, termsVersion: policy.termsVersion } })}>The student has read and accepts the terms</Check>
                            {err("consent.acceptedAt") && <p className="text-xs text-red-600">{err("consent.acceptedAt")}</p>}
                            <Field label="Student types their full name to sign" error={err("consent.typedName")}><Input value={d.consent.typedName} onChange={(e) => set({ consent: { ...d.consent, typedName: e.target.value } })} placeholder={d.customer.fullName} autoComplete="off" /></Field>
                            {err("consent.termsVersion") && <p className="text-xs text-red-600">{err("consent.termsVersion")}</p>}
                        </div>
                    </Card>
                    <div className="space-y-4">
                        <Card title="Collection date and fees">
                            <div className="space-y-3 p-4">
                                <Field label="Collect by" error={err("dueAt")} hint={`Late fees of ${money(policy.lateFeePerDay)} per item per day start ${policy.graceDays} days after this.`}>
                                    <Input type="date" value={toDateInput(d.dueAt)} min={toDateInput(Date.now() + DAY_MS)} onChange={(e) => set({ dueAt: (fromDateInput(e.target.value) ?? d.dueAt) + 17 * 3600e3 })} />
                                </Field>
                                <Kv k={`${d.items.length} item${d.items.length === 1 ? "" : "s"}`}>{money(fee)}</Kv>
                                <div className="grid gap-3 sm:grid-cols-3">
                                    <Field label="Paid now (GHS)"><Input inputMode="decimal" value={d.pay.amount} onChange={(e) => set({ pay: { ...d.pay, amount: e.target.value.replace(/[^\d.]/g, "") } })} placeholder={fee.toFixed(2)} /></Field>
                                    <Field label="How"><Select value={d.pay.method} onChange={(e) => set({ pay: { ...d.pay, method: e.target.value as Payment["method"] } })}><option value="CASH">Cash</option><option value="MOMO">Mobile money</option><option value="CARD">Card</option></Select></Field>
                                    <Field label="Reference" error={err("pay.reference")}><Input value={d.pay.reference} onChange={(e) => set({ pay: { ...d.pay, reference: e.target.value } })} /></Field>
                                </div>
                                {policy.payBeforeRelease && <p className="text-xs text-[#6b7280]">Anything unpaid must be paid before the items are released.</p>}
                                <Field label="Notes (staff only)"><TextArea value={d.notes} onChange={(e) => set({ notes: e.target.value })} rows={2} /></Field>
                            </div>
                        </Card>
                        <Card title="Summary">
                            <div className="p-4">
                                <Kv k="Student">{d.customer.fullName}</Kv>
                                <Kv k="Phone">{d.customer.phone}</Kv>
                                {d.items.map((i, k) => <Kv key={i.key} k={`Item ${k + 1}`}>{i.category ? CATEGORY_LABEL[i.category] : "—"} · {i.description}</Kv>)}
                            </div>
                        </Card>
                    </div>
                </div>
            )}

            <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap gap-2 border-t bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
                {d.step > 0 && <Btn kind="outline" onClick={() => set({ step: (d.step - 1) as Step })}>Back</Btn>}
                <Btn kind="ghost" onClick={() => { if (window.confirm("Clear this intake and start again?")) { setD(fresh()); setErrors({}); setReturning(null); } }}>Start again</Btn>
                <span className="ml-auto" />
                {d.step < 2 ? <Btn onClick={next}>{d.step === 1 && uploading ? `Uploading ${uploading} photo${uploading > 1 ? "s" : ""}…` : "Next"}</Btn> : <Btn onClick={submit} disabled={s.busy}>{s.busy ? "Saving…" : "Save booking"}</Btn>}
            </div>
        </div>
    );
};

const IntakeDone = ({ booking, onAnother, onMove }: { booking: BookingDetail; onAnother: () => void; onMove: () => void }) => {
    const { facilityName, can } = useStorage();
    const { showToast } = useToast();
    const [labels, setLabels] = useState(false);
    const link = `${window.location.origin}/s/${booking.receiptToken}`;
    const unplaced = booking.items.filter((i) => !i.locationId).length;
    return (
        <div className="grid gap-4 lg:grid-cols-2">
            <Card title={<span className="flex items-center gap-2 text-emerald-700"><CheckIcon className="h-4 w-4" />Booking {booking.ref} saved</span>}>
                <div className="space-y-3 p-4">
                    <ul className="divide-y rounded-lg border text-sm">
                        {booking.items.map((i) => <li key={i.id} className="flex items-center gap-2 px-3 py-2"><span className="font-mono text-xs">{i.ref}</span><span className="truncate">{i.description}</span><span className="ml-auto text-xs text-[#6b7280]">{i.locationPath ?? "Not put away"}</span></li>)}
                    </ul>
                    <Kv k="Fees">{money(booking.feesDue)}</Kv>
                    <Kv k="Paid">{money(booking.paid)}</Kv>
                    <div className="flex flex-wrap gap-2 pt-1">
                        <Btn onClick={() => setLabels(true)}><Printer className="h-4 w-4" />Print {booking.items.length} label{booking.items.length === 1 ? "" : "s"}</Btn>
                        {can("move") && unplaced > 0 && <Btn kind="outline" onClick={onMove}><MoveRight className="h-4 w-4" />Put away {unplaced}</Btn>}
                        <Btn kind="outline" onClick={onAnother}><Plus className="h-4 w-4" />Next student</Btn>
                    </div>
                </div>
            </Card>
            <Card title="The student's receipt">
                <div className="flex flex-col items-center gap-3 p-4 text-center">
                    <QRCodeSVG value={link} size={160} />
                    <p className="text-sm text-[#6b7280]">The student scans this to keep their receipt: items, photos, collection date and what to bring.</p>
                    <Btn kind="outline" onClick={async () => { const r = await storageService.resendReceipt(booking.id); showToast(r.success ? `Receipt sent to ${r.data.sentTo}` : r.message, r.success ? "success" : "error"); }}><MessageSquare className="h-4 w-4" />Send by SMS</Btn>
                    <a href={link} target="_blank" rel="noreferrer" className="text-xs text-[#ea690c] hover:underline">Open the receipt page</a>
                </div>
            </Card>
            {labels && <LabelPrint labels={booking.items.map((i) => itemLabel(i, facilityName(booking.facilityId), booking.items.length))} onClose={() => setLabels(false)} onPrinted={() => storageService.labelsPrinted(booking.items.map((i) => i.id))} />}
        </div>
    );
};
