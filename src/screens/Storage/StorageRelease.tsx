/**
 * Collection (SRS 4.3, FR-014…FR-017, BR-05…BR-09): find the booking, choose the items, check who is collecting
 * (code to the student's phone, photo ID, a valid authorisation for a representative), compare every item with its
 * intake photo, condition and seal, settle fees, get the collector's acknowledgement, then release.
 * Anything that doesn't match becomes an exception, or needs a supervisor's approval with a reason.
 */
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2, KeyRound, ShieldAlert, ShieldCheck, UserPlus } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import storageService, { type Booking, type BookingDetail, type Override, type Receipt } from "../../services/storageService";
import {
    CONDITION_LABEL, DAMAGE_LABEL, DAY_MS, authorisationProblems, authorisationState, itemReleaseBlocks, overrideReasonProblem, releaseProblems,
    type Authorisation, type Payment, type ReleaseItemCheck,
} from "../../utils/storageRules";
import { Btn, Card, Check, Empty, ErrorNote, Field, Input, Loading, Modal, Select, TextArea, dayTime, fromDateInput, money, toDateInput, useLoad, useSubmit } from "../Fleet/fleetUi";
import { useStorage } from "./StorageHub";
import { OpenException } from "./StorageItemPanel";
import { BookingStatusPill, ItemStatusPill, Kv, PhotoStrip, ScanBox } from "./storageUi";

const ID_TYPES = ["Student ID", "Ghana Card", "Passport", "Driver's licence", "Voter ID"];

export const StorageRelease = () => {
    const { facilityId } = useStorage();
    const [params, setParams] = useSearchParams();
    const bookingId = params.get("booking");
    const [found, setFound] = useState<Booking[] | null>(null);
    const [err, setErr] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const choose = (id: string | null) => { const n = new URLSearchParams(params); if (id) n.set("booking", id); else n.delete("booking"); setParams(n); setFound(null); };

    const look = async (q: string) => {
        setBusy(true);
        setErr(null);
        const r = await storageService.lookup(q, facilityId || undefined);
        setBusy(false);
        if (!r.success) { setErr(r.message); return; }
        const open = r.data.bookings.filter((b) => b.status === "ACTIVE" || b.status === "PART_RELEASED");
        if (open.length === 1) choose(open[0].id);
        else setFound(r.data.bookings);
    };

    if (bookingId) return <ReleaseBooking key={bookingId} bookingId={bookingId} onBack={() => choose(null)} />;
    return (
        <div className="space-y-4">
            <Card title="Who is collecting?">
                <div className="space-y-2 p-4">
                    <ScanBox onCode={look} busy={busy} autoFocus placeholder="Booking ref, student's phone, student ID, or scan an item label" />
                    <p className="text-xs text-[#6b7280]">The student shows their receipt or one of their item labels. Representatives must be authorised by the student first.</p>
                </div>
            </Card>
            {err && <ErrorNote message={err} />}
            {found && (
                <Card>
                    {!found.length ? <Empty>No bookings match.</Empty> : (
                        <ul className="divide-y">
                            {found.map((b) => (
                                <li key={b.id}><button onClick={() => choose(b.id)} className="flex w-full flex-wrap items-center gap-2 px-4 py-3 text-left hover:bg-gray-50">
                                    <span className="font-mono text-xs">{b.ref}</span><span className="font-medium">{b.customer.fullName}</span>
                                    <span className="text-xs text-[#6b7280]">{b.heldCount} item(s) held</span><span className="ml-auto"><BookingStatusPill s={b.status} /></span>
                                </button></li>
                            ))}
                        </ul>
                    )}
                </Card>
            )}
        </div>
    );
};

const ReleaseBooking = ({ bookingId, onBack }: { bookingId: string; onBack: () => void }) => {
    const { me, policyOf, supervisor } = useStorage();
    const { showToast } = useToast();
    const bk = useLoad(() => storageService.getBooking(bookingId), [bookingId]);
    const b = bk.data;
    const policy = policyOf(b?.facilityId ?? "");
    const now = Date.now();

    const [selected, setSelected] = useState<string[]>([]);
    const [collector, setCollector] = useState<"OWNER" | "REPRESENTATIVE">("OWNER");
    const [authId, setAuthId] = useState("");
    const [otp, setOtp] = useState("");
    const [otpSent, setOtpSent] = useState<string | null>(null);
    const [idChecked, setIdChecked] = useState(false);
    const [idType, setIdType] = useState(ID_TYPES[0]);
    const [idLast4, setIdLast4] = useState("");
    const [checks, setChecks] = useState<Record<string, ReleaseItemCheck>>({});
    const [typedName, setTypedName] = useState("");
    const [ack, setAck] = useState(false);
    const [overrideId, setOverrideId] = useState<string | null>(null);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [modal, setModal] = useState<null | "auth" | "pay" | "override" | { exception: string }>(null);
    const [receipt, setReceipt] = useState<Receipt | null>(null);
    const s = useSubmit();

    const blocks = useMemo(() => (b ? itemReleaseBlocks(b.items, { myUserId: me.userId, policy, supervisor }) : {}), [b, me.userId, policy, supervisor]);
    const releasable = (b?.items ?? []).filter((i) => !blocks[i.id]);
    useEffect(() => { if (b) setSelected(b.items.filter((i) => !blocks[i.id]).map((i) => i.id)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [b?.id]);

    if (bk.loading && !b) return <Loading />;
    if (bk.error || !b) return <ErrorNote message={bk.error ?? "Booking not found"} onRetry={bk.reload} />;

    const auths = b.authorisations.filter((a) => authorisationState(a, now) === "VALID");
    const auth = collector === "REPRESENTATIVE" ? b.authorisations.find((a) => a.id === authId) ?? null : null;
    const collectorName = collector === "OWNER" ? b.customer.fullName : auth?.name ?? "";
    const balance = Math.max(0, b.feesDue - b.paid);
    const checkOf = (id: string): ReleaseItemCheck => checks[id] ?? { itemId: id, photoMatches: false, conditionMatches: false, sealMatches: null };
    const setCheck = (id: string, patch: Partial<ReleaseItemCheck>) => setChecks((c) => ({ ...c, [id]: { ...checkOf(id), ...patch } }));
    const sel = b.items.filter((i) => selected.includes(i.id));
    // Unticked boxes just mean "not checked yet"; a seal marked broken is a real mismatch.
    const bad = sel.filter((i) => checkOf(i.id).sealMatches === false).map((i) => i.id);

    const input = {
        itemIds: selected, collector, authorisationId: auth?.id ?? null, otp, idChecked, idType, idLast4: collector === "REPRESENTATIVE" ? idLast4 : undefined,
        checks: sel.map((i) => ({ ...checkOf(i.id), sealMatches: i.sealNumber ? checkOf(i.id).sealMatches : null })),
        acknowledgement: { typedName, acceptedAt: ack ? Date.now() : null }, overrideId, paymentSettled: balance <= 0,
    };

    const sendOtp = async () => {
        const r = await storageService.sendOtp(b.id);
        if (r.success) { setOtpSent(r.data.sentTo); showToast(`Code sent to ${r.data.sentTo}`, "success"); } else showToast(r.message, "error");
    };
    const release = async () => {
        const e = releaseProblems(input, { policy, authorisation: auth, now: Date.now(), collectorName });
        setErrors(e);
        if (Object.keys(e).length) { showToast(Object.values(e)[0], "error"); return; }
        const r = await s.run(() => storageService.release(b.id, input), showToast, "Released");
        if (r) { setReceipt(r.receipt); bk.setData(r.booking); }
    };
    const err = (k: string) => errors[k] ?? s.errors[k];

    if (receipt) {
        return (
            <Card title={<span className="flex items-center gap-2 text-emerald-700"><CheckCircle2 className="h-5 w-5" />Released to {receipt.collectorName}</span>}>
                <div className="space-y-2 p-4">
                    <Kv k="Booking">{receipt.bookingRef}</Kv>
                    <Kv k="Items">{receipt.itemRefs.join(", ")}</Kv>
                    <Kv k="Time">{dayTime(receipt.at)}</Kv>
                    <Kv k="Released by">{receipt.byName}</Kv>
                    {receipt.sentTo && <Kv k="Receipt sent to">{receipt.sentTo}</Kv>}
                    <Kv k="Booking now">{b.status === "CLOSED" ? "Closed: everything collected" : `${b.heldCount} item(s) still in storage`}</Kv>
                    <div className="flex gap-2 pt-2"><Btn onClick={onBack}>Next collection</Btn></div>
                </div>
            </Card>
        );
    }

    return (
        <div className="space-y-4">
            <Card title={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{b.ref}</span>{b.customer.fullName}<BookingStatusPill s={b.status} /></span>} actions={<Btn kind="ghost" small onClick={onBack}>Another booking</Btn>}>
                <div className="grid gap-x-6 p-4 sm:grid-cols-2">
                    <Kv k="Phone">{b.customer.phone}</Kv>
                    <Kv k="Student ID">{b.customer.studentId ?? "—"}</Kv>
                    <Kv k="Collect by">{dayTime(b.dueAt)}</Kv>
                    <Kv k="Fees / paid">{money(b.feesDue)} / {money(b.paid)}{b.lateFee ? ` (incl. ${money(b.lateFee)} late)` : ""}</Kv>
                </div>
            </Card>

            <Card title="1. Items being collected">
                <ul className="divide-y">
                    {b.items.map((i) => {
                        const blocked = blocks[i.id];
                        const on = selected.includes(i.id);
                        const c = checkOf(i.id);
                        return (
                            <li key={i.id} className={`p-4 ${blocked ? "bg-gray-50" : ""}`}>
                                <div className="flex flex-wrap items-start gap-3">
                                    <input type="checkbox" aria-label={`Collect ${i.ref}`} className="mt-1 h-5 w-5 accent-[#ea690c]" disabled={!!blocked && !overrideId} checked={on} onChange={(e) => setSelected((x) => e.target.checked ? [...x, i.id] : x.filter((y) => y !== i.id))} />
                                    <PhotoStrip photos={i.photos} size="h-20 w-20" />
                                    <div className="min-w-0 flex-1 text-sm">
                                        <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs font-semibold">{i.ref}</span><ItemStatusPill s={i.status} /></div>
                                        <div>{i.description}</div>
                                        <div className="text-xs text-[#6b7280]">At intake: {CONDITION_LABEL[i.condition.grade]}{i.condition.flags.length ? ` · ${i.condition.flags.map((f) => DAMAGE_LABEL[f]).join(", ")}` : ""}{i.condition.padlocked ? " · padlocked" : ""}{i.sealNumber ? ` · seal ${i.sealNumber}` : ""}</div>
                                        <div className="text-xs text-[#6b7280]">{i.locationPath ? `On ${i.locationPath}` : ""}</div>
                                        {blocked && <p className="mt-1 text-xs font-medium text-red-700">{blocked}</p>}
                                    </div>
                                </div>
                                {on && (
                                    <div className="ml-8 mt-3 flex flex-wrap gap-x-5 gap-y-2 rounded-lg border border-dashed p-3">
                                        <Check checked={c.photoMatches} onChange={(v) => setCheck(i.id, { photoMatches: v })}>Matches the intake photo</Check>
                                        <Check checked={c.conditionMatches} onChange={(v) => setCheck(i.id, { conditionMatches: v })}>Condition as recorded</Check>
                                        {i.sealNumber && (
                                            <span className="flex items-center gap-2 text-sm">Seal {i.sealNumber}:
                                                <Select aria-label={`Seal on ${i.ref}`} value={c.sealMatches == null ? "" : c.sealMatches ? "yes" : "no"} onChange={(e) => setCheck(i.id, { sealMatches: e.target.value === "" ? null : e.target.value === "yes" })} className="!mt-0 !w-auto !py-1">
                                                    <option value="">Check…</option><option value="yes">Intact and matches</option><option value="no">Broken or different</option>
                                                </Select>
                                            </span>
                                        )}
                                        <button onClick={() => setModal({ exception: i.id })} className="ml-auto flex items-center gap-1 text-xs text-red-600 hover:underline"><ShieldAlert className="h-3.5 w-3.5" />Doesn't match</button>
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
                {!releasable.length && !overrideId && <p className="px-4 pb-4 text-sm text-red-700">Nothing in this booking can be released right now.</p>}
                {err("itemIds") && <p className="px-4 pb-3 text-xs text-red-600">{err("itemIds")}</p>}
                {err("checks") && <p className="px-4 pb-3 text-xs text-red-600">{err("checks")}</p>}
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
                <Card title="2. Who is collecting">
                    <div className="space-y-3 p-4">
                        <div className="flex gap-2" role="radiogroup" aria-label="Collector">
                            {(["OWNER", "REPRESENTATIVE"] as const).map((k) => (
                                <button key={k} type="button" role="radio" aria-checked={collector === k} disabled={k === "REPRESENTATIVE" && !policy.allowRepresentatives} onClick={() => setCollector(k)}
                                    className={`flex-1 rounded-lg border px-3 py-2 text-sm disabled:opacity-40 ${collector === k ? "border-[#ea690c] bg-orange-50 font-medium text-[#ea690c]" : ""}`}>{k === "OWNER" ? "The student" : "Someone else"}</button>
                            ))}
                        </div>
                        {collector === "REPRESENTATIVE" && (
                            <>
                                <Field label="Authorised representative" error={err("authorisationId")}>
                                    <Select value={authId} onChange={(e) => setAuthId(e.target.value)}>
                                        <option value="">{auths.length ? "Choose…" : "No valid authorisation"}</option>
                                        {auths.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.relationship ?? "representative"} · until {dayTime(a.validUntil)}</option>)}
                                    </Select>
                                </Field>
                                {b.authorisations.filter((a) => authorisationState(a, now) !== "VALID").map((a) => <p key={a.id} className="text-xs text-[#6b7280]">{a.name}: {authorisationState(a, now).toLowerCase().replace("_", " ")}</p>)}
                                <Btn kind="ghost" small onClick={() => setModal("auth")}><UserPlus className="h-4 w-4" />Add an authorisation (student present or letter)</Btn>
                            </>
                        )}
                        {policy.otpRequired && (
                            <div>
                                <div className="flex flex-wrap items-end gap-2">
                                    <Field label="Code from the student's phone" error={err("otp")} className="flex-1"><Input inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="6 digits" /></Field>
                                    <Btn kind="outline" onClick={sendOtp}><KeyRound className="h-4 w-4" />{otpSent ? "Send again" : "Send code"}</Btn>
                                </div>
                                <p className="mt-1 text-xs text-[#6b7280]">{otpSent ? `Sent to ${otpSent}. ` : ""}The code goes to the phone registered at intake, never to a number given at the counter.{collector === "REPRESENTATIVE" ? " The student reads it to the representative or forwards it." : ""}</p>
                            </div>
                        )}
                        {policy.idCheckRequired && (
                            <div className="space-y-2 rounded-lg bg-gray-50 p-3">
                                <div className="grid gap-2 sm:grid-cols-2">
                                    <Field label="ID shown"><Select value={idType} onChange={(e) => setIdType(e.target.value)}>{ID_TYPES.map((t) => <option key={t}>{t}</option>)}</Select></Field>
                                    {collector === "REPRESENTATIVE" && <Field label="Last 4 of their ID" error={err("idLast4")}><Input value={idLast4} maxLength={4} onChange={(e) => setIdLast4(e.target.value.toUpperCase())} /></Field>}
                                </div>
                                <Check checked={idChecked} onChange={setIdChecked}>I checked the photo ID and the face matches {collectorName || "the collector"}</Check>
                                {err("idChecked") && <p className="text-xs text-red-600">{err("idChecked")}</p>}
                            </div>
                        )}
                    </div>
                </Card>

                <div className="space-y-4">
                    <Card title="3. Payment">
                        <div className="p-4">
                            <Kv k="Storage fees">{money(b.feesDue - b.lateFee)}</Kv>
                            {!!b.lateFee && <Kv k="Late fees">{money(b.lateFee)}</Kv>}
                            <Kv k="Paid">{money(b.paid)}</Kv>
                            <Kv k="Balance">{<span className={balance > 0 ? "text-red-600" : "text-emerald-700"}>{money(balance)}</span>}</Kv>
                            {balance > 0 && <Btn small kind="outline" className="mt-2" onClick={() => setModal("pay")}>Record payment</Btn>}
                            {err("payment") && <p className="mt-1 text-xs text-red-600">{err("payment")}</p>}
                        </div>
                    </Card>
                    <Card title="4. Collector confirms">
                        <div className="space-y-3 p-4">
                            <Field label={`${collectorName || "Collector"} types their full name`} error={err("typedName")}><Input value={typedName} onChange={(e) => setTypedName(e.target.value)} autoComplete="off" /></Field>
                            <Check checked={ack} onChange={setAck}>I have received the {selected.length} item(s) above in the condition shown</Check>
                            {err("acknowledgement") && <p className="text-xs text-red-600">{err("acknowledgement")}</p>}
                        </div>
                    </Card>
                </div>
            </div>

            {(Object.keys(blocks).length > 0 || bad.length > 0 || balance > 0) && (
                <OverrideBox booking={b} itemIds={selected.length ? selected : Object.keys(blocks)} overrideId={overrideId} onApproved={(id) => { setOverrideId(id); setSelected((x) => [...new Set([...x, ...Object.keys(blocks).filter((k) => !/Already released|declined/i.test(blocks[k]))])]); }} />
            )}

            <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-2 border-t bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
                <span className="text-sm text-[#6b7280]">{selected.length} item(s) to {collectorName || "—"}</span>
                <Btn className="ml-auto" onClick={release} disabled={s.busy || !selected.length}>{s.busy ? "Releasing…" : "Release"}</Btn>
            </div>

            {modal === "auth" && <AddAuthorisation booking={b} onClose={() => setModal(null)} onDone={(a) => { setModal(null); bk.reload(); setAuthId(a.id); }} />}
            {modal === "pay" && <PaymentModal booking={b} balance={balance} onClose={() => setModal(null)} onDone={() => { setModal(null); bk.reload(); }} />}
            {modal && typeof modal === "object" && <OpenException items={b.items.filter((i) => i.id === modal.exception)} bookingId={b.id} onClose={() => setModal(null)} onDone={() => { setModal(null); setSelected((x) => x.filter((y) => y !== modal.exception)); bk.reload(); }} />}
        </div>
    );
};

/** High-risk actions need a supervisor and a reason (SRS 3). A supervisor's own request is approved at once and logged. */
const OverrideBox = ({ booking, itemIds, overrideId, onApproved }: { booking: BookingDetail; itemIds: string[]; overrideId: string | null; onApproved: (id: string) => void }) => {
    const { supervisor } = useStorage();
    const { showToast } = useToast();
    const [reason, setReason] = useState("");
    const [pending, setPending] = useState<Override | null>(null);
    const s = useSubmit();
    const ask = async () => {
        const p = overrideReasonProblem(reason);
        if (p) { showToast(p, "error"); return; }
        const o = await s.run(() => storageService.requestOverride({ kind: "RELEASE", bookingId: booking.id, itemIds, reason }), showToast);
        if (!o) return;
        if (o.status === "APPROVED") { onApproved(o.id); showToast("Approved", "success"); } else { setPending(o); showToast("Sent to a supervisor", "info"); }
    };
    const check = async () => {
        const r = await storageService.listOverrides({});
        const o = r.success ? r.data.find((x) => x.id === pending?.id) : null;
        if (!o) return;
        if (o.status === "APPROVED") { onApproved(o.id); setPending(null); showToast("A supervisor approved it", "success"); }
        else if (o.status === "REJECTED") { setPending(null); showToast(`Rejected: ${o.decisionNote ?? ""}`, "error"); }
        else showToast("Still waiting for a supervisor", "info");
    };
    if (overrideId) return <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800"><ShieldCheck className="h-4 w-4" />Supervisor approval attached. It's recorded with this release.</p>;
    return (
        <Card title={<span className="flex items-center gap-2"><ShieldAlert className="h-4 w-4 text-amber-600" />Something doesn't pass?</span>}>
            <div className="space-y-2 p-4">
                <p className="text-sm text-[#6b7280]">Usually open an exception instead. If the item must go out anyway (e.g. a hold that's been cleared in person, or fees waived), a supervisor approves it with a reason. An item can never be released twice.</p>
                {pending ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm">Waiting for a supervisor to approve… <Btn small kind="outline" onClick={check}>Check</Btn></div>
                ) : (
                    <>
                        <TextArea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why this release should go ahead (at least 15 characters)" rows={2} />
                        <Btn small kind="outline" onClick={ask} disabled={s.busy}>{supervisor ? "Approve as supervisor" : "Ask a supervisor"}</Btn>
                    </>
                )}
            </div>
        </Card>
    );
};

export const AddAuthorisation = ({ booking, onClose, onDone }: { booking: BookingDetail; onClose: () => void; onDone: (a: Authorisation) => void }) => {
    const { showToast } = useToast();
    const s = useSubmit();
    const [f, setF] = useState({ name: "", phone: "", idType: "Ghana Card", idLast4: "", relationship: "", from: toDateInput(Date.now()), until: toDateInput(Date.now() + 7 * DAY_MS), source: "STAFF_WITH_OWNER" as Authorisation["source"], items: [] as string[] });
    const [errors, setErrors] = useState<Record<string, string>>({});
    const save = async () => {
        const validFrom = fromDateInput(f.from) ?? Date.now();
        const validUntil = (fromDateInput(f.until) ?? 0) + DAY_MS - 1;
        const e = authorisationProblems({ name: f.name, phone: f.phone, validFrom, validUntil, idLast4: f.idLast4 }, Date.now());
        setErrors(e);
        if (Object.keys(e).length) return;
        const a = await s.run(() => storageService.addAuthorisation(booking.id, { name: f.name, phone: f.phone, idType: f.idType, idLast4: f.idLast4, relationship: f.relationship || null, itemIds: f.items, validFrom, validUntil, source: f.source }), showToast, "Representative authorised");
        if (a) onDone(a);
    };
    const err = (k: string) => errors[k] ?? s.errors[k];
    return (
        <Modal title="Authorise a representative" subtitle={`For ${booking.customer.fullName}'s items`} onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={s.busy}>Authorise</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="How the student authorised" className="sm:col-span-2">
                    <Select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value as Authorisation["source"] })}>
                        <option value="STAFF_WITH_OWNER">Student here in person</option>
                        <option value="WRITTEN_LETTER">Signed letter, confirmed by phone with the student</option>
                    </Select>
                </Field>
                <Field label="Representative's full name" error={err("name")}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
                <Field label="Their phone" error={err("phone")}><Input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
                <Field label="ID type"><Select value={f.idType} onChange={(e) => setF({ ...f, idType: e.target.value })}>{ID_TYPES.map((t) => <option key={t}>{t}</option>)}</Select></Field>
                <Field label="Last 4 of their ID number" error={err("idLast4")}><Input value={f.idLast4} maxLength={4} onChange={(e) => setF({ ...f, idLast4: e.target.value.toUpperCase() })} /></Field>
                <Field label="Relationship"><Input value={f.relationship} onChange={(e) => setF({ ...f, relationship: e.target.value })} placeholder="Sister, friend…" /></Field>
                <div />
                <Field label="Valid from"><Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
                <Field label="Valid until" error={err("validUntil")}><Input type="date" value={f.until} onChange={(e) => setF({ ...f, until: e.target.value })} /></Field>
                <div className="sm:col-span-2">
                    <span className="text-sm font-medium">Items (none ticked = all)</span>
                    <div className="mt-1 space-y-1">{booking.items.filter((i) => i.status !== "RELEASED").map((i) => <Check key={i.id} checked={f.items.includes(i.id)} onChange={(v) => setF({ ...f, items: v ? [...f.items, i.id] : f.items.filter((x) => x !== i.id) })}><span className="font-mono text-xs">{i.ref}</span> {i.description}</Check>)}</div>
                </div>
            </div>
        </Modal>
    );
};

export const PaymentModal = ({ booking, balance, onClose, onDone }: { booking: BookingDetail; balance: number; onClose: () => void; onDone: () => void }) => {
    const { supervisor } = useStorage();
    const { showToast } = useToast();
    const s = useSubmit();
    const [f, setF] = useState({ amount: balance ? balance.toFixed(2) : "", method: "CASH" as Payment["method"], reference: "", note: "" });
    const save = async () => { if (await s.run(() => storageService.addPayment(booking.id, { amount: Number(f.amount), method: f.method, reference: f.reference || undefined, note: f.note || undefined }), showToast, "Payment recorded")) onDone(); };
    return (
        <Modal title="Record payment" subtitle={`${booking.ref} · balance ${money(balance)}`} onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={s.busy}>Save</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Amount (GHS)" error={s.errors.amount}><Input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^\d.]/g, "") })} /></Field>
                <Field label="How" error={s.errors.method}>
                    <Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value as Payment["method"] })}>
                        <option value="CASH">Cash</option><option value="MOMO">Mobile money</option><option value="CARD">Card</option>
                        {supervisor && <option value="WAIVER">Waive (supervisor)</option>}{supervisor && <option value="REFUND">Refund (supervisor)</option>}
                    </Select>
                </Field>
                <Field label="Reference" error={s.errors.reference}><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
                {(f.method === "WAIVER" || f.method === "REFUND") && <Field label="Reason" error={s.errors.note} className="sm:col-span-2"><TextArea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>}
            </div>
        </Modal>
    );
};
