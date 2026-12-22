/**
 * Returns (Parcel Hub): parcels that travel back to the sender.
 *
 * A failed delivery only brings a parcel back to the station, where it can go out again. This page is for the next
 * step, when it isn't going to the recipient at all: decide, send it, confirm it arrived, hand it to the sender.
 * Which buttons show comes from returnActions(), so a station only sees the steps it can really do.
 */
import { useEffect, useMemo, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Phone, Undo2 } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { useStation } from "../../contexts/StationContext";
import { useFrontdeskParcel } from "../../contexts/FrontdeskParcelContext";
import { useLocation as useLocations } from "../../contexts/LocationContext";
import { returnsService } from "../../services/returnsService";
import { formatPhoneNumber, normalizePhoneNumber, validatePhoneNumber } from "../../utils/dataHelpers";
import {
    RETURNS_LIVE, RETURN_EVENT_LABEL, RETURN_REASONS, RETURN_ROUTES, RETURN_STATUS_LABEL, isOpenReturn, matchesReturnSearch, readyText, returnActions, sendProblems, startProblems,
    type ParcelReturn, type ReturnAction, type ReturnCandidate, type ReturnRoute, type ReturnStatus,
} from "../../utils/returnRules";
import { Btn, Card, Empty, ErrorNote, Field, Input, Loading, Modal, Pill, Select, Table, TextArea, dayTime, useLoad, useSubmit, type Tone } from "../Fleet/fleetUi";

type Tab = "decide" | "open" | "closed";
type StartParcel = Pick<ReturnCandidate, "parcelId" | "senderName" | "senderPhoneNumber" | "receiverName"> & { why?: ReturnCandidate["why"]; detail?: string | null };

const TONE: Record<ReturnStatus, Tone> = { WAITING_TO_LEAVE: "amber", ON_THE_WAY: "blue", READY_FOR_SENDER: "green", HANDED_OVER: "gray", CANCELLED: "gray" };
const ACTION_LABEL: Record<ReturnAction, string> = { SEND: "Send it off", ARRIVE: "Confirm arrival", HAND_OVER: "Hand to sender", CANCEL: "Cancel return" };

export const Returns = () => (RETURNS_LIVE ? <ReturnsPage /> : <Navigate to="/parcel/search" replace />);

const PhoneLink = ({ phone }: { phone?: string | null }) =>
    phone ? <a href={`tel:${phone}`} className="inline-flex items-center gap-1 text-xs text-[#6b7280] hover:text-[#ea690c]"><Phone className="h-3 w-3" />{formatPhoneNumber(phone)}</a> : null;

const ReturnsPage = () => {
    const { userOfficeId } = useStation();
    const { showToast } = useToast();
    const location = useLocation();
    const navigate = useNavigate();
    const candidates = useLoad(() => returnsService.candidates(), []);
    const returns = useLoad(() => returnsService.list(), []);
    const [tab, setTab] = useState<Tab>("decide");
    const [starting, setStarting] = useState<StartParcel | null>(null);
    const [acting, setActing] = useState<{ action: ReturnAction; item: ParcelReturn } | null>(null);
    const [viewing, setViewing] = useState<ParcelReturn | null>(null);
    const [search, setSearch] = useState("");
    const { busy, run } = useSubmit();
    const { invalidateCache } = useFrontdeskParcel();

    // "Return to Sender" in Parcel Search opens this page with the parcel. Clear it, so a refresh doesn't reopen the form.
    useEffect(() => {
        const p = (location.state as { startParcel?: StartParcel } | null)?.startParcel;
        if (!p) return;
        setStarting(p);
        navigate(location.pathname, { replace: true, state: null });
    }, [location.state, location.pathname, navigate]);

    const open = useMemo(() => (returns.data ?? []).filter(isOpenReturn), [returns.data]);
    const closed = useMemo(() => (returns.data ?? []).filter((r) => !isOpenReturn(r)), [returns.data]);
    const refresh = () => { candidates.reload(); returns.reload(); };
    // Parcel Search caches its list per page size, so refreshing one size would leave the others stale. Clear them all.
    const finished = (next: Tab) => { setStarting(null); setActing(null); setTab(next); refresh(); invalidateCache(); };
    const act = async (action: ReturnAction, item: ParcelReturn) => {
        // Arrival needs no details, so it is one tap. The other steps ask for something first.
        if (action !== "ARRIVE") return setActing({ action, item });
        if (await run(() => returnsService.arrive(item.id), showToast, `${item.parcelId} is ready for the sender`)) finished("open");
    };

    const deliverAgain = async (c: ReturnCandidate) => {
        const next = c.homeDelivery ? "is back in Package Assignments" : "stays here for the recipient";
        if (await run(() => returnsService.deliverAgain(c.parcelId), showToast, `${c.parcelId} ${next}`)) finished("decide");
    };

    const deciding = (candidates.data ?? []).filter((c) => matchesReturnSearch(search, [c.parcelId, c.senderName, c.senderPhoneNumber, c.receiverName, c.recieverPhoneNumber]));
    const rows = (tab === "open" ? open : closed).filter((r) => matchesReturnSearch(search, [r.parcelId, r.senderName, r.senderPhoneNumber, r.receiverName, r.driverName]));
    const nothingFound = search.trim() ? "Nothing matches your search." : null;
    const shown = tab === "decide" ? candidates : returns;
    const tabs: [Tab, string, number | undefined][] = [["decide", "To decide", candidates.data?.length], ["open", "Going back", returns.data ? open.length : undefined], ["closed", "Finished", returns.data ? closed.length : undefined]];

    return (
        <div className="mx-auto max-w-7xl space-y-4 p-4">
            <div className="flex flex-wrap items-center gap-2">
                <Undo2 className="h-5 w-5" />
                <h1 className="text-xl font-semibold">Return to sender</h1>
                <Btn small kind="outline" className="ml-auto" onClick={refresh}>Refresh</Btn>
            </div>
            <div className="flex flex-wrap gap-2">
                {tabs.map(([key, text, count]) => (
                    <button key={key} onClick={() => setTab(key)} aria-pressed={tab === key}
                        className={`rounded-full border px-3 py-1.5 text-sm ${tab === key ? "border-orange-200 bg-orange-50 font-semibold text-[#ea690c]" : "border-[#e5e7eb] bg-white text-neutral-600 hover:bg-gray-50"}`}>
                        {text}{count !== undefined ? ` (${count})` : ""}
                    </button>
                ))}
                <div className="w-full sm:ml-auto sm:w-72"><Input aria-label="Search returns" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Parcel ID, name or phone" /></div>
            </div>

            {shown.error ? <ErrorNote message={shown.error} onRetry={shown.reload} /> : shown.loading && !shown.data ? <Loading /> : tab === "decide" ? (
                <Card title="Not delivered or refused">
                    <p className="px-4 pt-3 text-xs text-[#6b7280]">These parcels are at your station. Choose Deliver again if the recipient still wants it. To return a parcel that isn't listed, use Actions, then Return to Sender, in Parcel Search.</p>
                    {!deciding.length ? <Empty>{nothingFound ?? "No parcels are waiting for a decision."}</Empty> : (
                        <Table head={["Parcel", "What happened", "Recipient", "Sender", ""]}>
                            {deciding.map((c) => (
                                <tr key={c.parcelId}>
                                    <td className="px-3 py-2"><span className="font-mono text-xs font-semibold">{c.parcelId}</span><div className="text-xs text-[#6b7280]">{c.parcelDescription}{c.shelfName ? ` · shelf ${c.shelfName}` : ""}</div></td>
                                    <td className="px-3 py-2"><Pill tone={c.why === "REFUSED" ? "red" : "amber"}>{c.why === "REFUSED" ? "Refused" : "Not delivered"}</Pill>{c.detail && <div className="mt-0.5 text-xs text-[#6b7280]">{c.detail}</div>}</td>
                                    <td className="px-3 py-2">{c.receiverName}<div><PhoneLink phone={c.recieverPhoneNumber} /></div></td>
                                    <td className="px-3 py-2">{c.senderName || "Not recorded"}<div><PhoneLink phone={c.senderPhoneNumber} /></div></td>
                                    <td className="whitespace-nowrap px-3 py-2 text-right">
                                        <div className="flex justify-end gap-2">
                                            <Btn small kind="outline" disabled={busy} onClick={() => deliverAgain(c)}>{c.homeDelivery ? "Deliver again" : "Keep for recipient"}</Btn>
                                            <Btn small disabled={busy} onClick={() => setStarting(c)}>Return to sender</Btn>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </Table>
                    )}
                </Card>
            ) : (
                <Card title={tab === "open" ? "Going back to the sender" : "Finished returns"}>
                    {!rows.length ? <Empty>{nothingFound ?? (tab === "open" ? "No parcels are going back right now." : "No finished returns yet.")}</Empty> : (
                        <Table head={["Parcel", "Sender", "Journey", "Status", ""]}>
                            {rows.map((r) => (
                                <tr key={r.id}>
                                    <td className="px-3 py-2"><span className="font-mono text-xs font-semibold">{r.parcelId}</span><div className="text-xs text-[#6b7280]">{r.reason}{r.note ? `: ${r.note}` : ""}</div></td>
                                    <td className="px-3 py-2">{r.senderName}<div><PhoneLink phone={r.senderPhoneNumber} /></div></td>
                                    <td className="px-3 py-2">
                                        {r.route === "STATION" ? `${r.fromOfficeName} to ${r.toOfficeName}` : r.route === "DRIVER" ? `${r.fromOfficeName} to the sender, by driver` : `Sender collects at ${r.fromOfficeName}`}
                                        {r.driverName && <div className="text-xs text-[#6b7280]">{r.driverName} · {r.vehicleNumber} <PhoneLink phone={r.driverPhoneNumber} /></div>}
                                    </td>
                                    <td className="px-3 py-2">
                                        <Pill tone={TONE[r.status]}>{RETURN_STATUS_LABEL[r.status]}</Pill>
                                        <div className="mt-0.5 text-xs text-[#6b7280]">{dayTime(r.closedAt ?? r.arrivedAt ?? r.sentAt ?? r.startedAt)}{r.collectedByName ? ` · taken by ${r.collectedByName}` : ""}{r.cancelReason ? ` · ${r.cancelReason}` : ""}</div>
                                        {r.status === "READY_FOR_SENDER" && <div className={`text-xs ${r.senderTextedAt ? "text-[#6b7280]" : "font-semibold text-red-600"}`}>{r.senderTextedAt ? `Sender texted ${dayTime(r.senderTextedAt)}` : "Text not sent: call the sender"}</div>}
                                    </td>
                                    <td className="whitespace-nowrap px-3 py-2 text-right">
                                        <div className="flex justify-end gap-2">
                                            <Btn small kind="outline" onClick={() => setViewing(r)}>History</Btn>
                                            {returnActions(r, userOfficeId).map((a) => <Btn key={a} small kind={a === "CANCEL" ? "ghost" : "primary"} disabled={busy} onClick={() => act(a, r)}>{ACTION_LABEL[a]}</Btn>)}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </Table>
                    )}
                </Card>
            )}

            {starting && <StartDialog key={starting.parcelId} parcel={starting} officeId={userOfficeId} onClose={() => setStarting(null)} onDone={() => finished("open")} />}
            {viewing && (
                <Modal title={`${viewing.parcelId}: history`} subtitle={`${viewing.reason}${viewing.note ? `: ${viewing.note}` : ""}`} onClose={() => setViewing(null)} footer={<Btn kind="outline" onClick={() => setViewing(null)}>Close</Btn>}>
                    <ol className="space-y-3">
                        {viewing.history.map((h) => (
                            <li key={`${h.action}-${h.at}`} className="border-l-2 border-orange-200 pl-3 text-sm">
                                <span className="font-medium">{RETURN_EVENT_LABEL[h.action]}</span>
                                <span className="block text-xs text-[#6b7280]">{dayTime(h.at)}{h.byName ? ` · ${h.byName}` : ""}</span>
                            </li>
                        ))}
                    </ol>
                </Modal>
            )}
            {acting?.action === "SEND" && <SendDialog item={acting.item} onClose={() => setActing(null)} onDone={() => finished("open")} />}
            {acting?.action === "HAND_OVER" && <HandOverDialog item={acting.item} onClose={() => setActing(null)} onDone={() => finished("closed")} />}
            {acting?.action === "CANCEL" && <CancelDialog item={acting.item} onClose={() => setActing(null)} onDone={() => finished("decide")} />}
        </div>
    );
};

const StartDialog = ({ parcel, officeId, onClose, onDone }: { parcel: StartParcel; officeId?: string | null; onClose: () => void; onDone: () => void }) => {
    const { stations } = useLocations();
    const { showToast } = useToast();
    const { busy, errors, setErrors, run } = useSubmit();
    const [f, setF] = useState({
        reason: parcel.why === "REFUSED" ? "Recipient refused the parcel" : "", note: "", route: "" as ReturnRoute | "", toOfficeId: "",
        senderName: parcel.senderName ?? "", senderPhoneNumber: parcel.senderPhoneNumber ?? "",
    });
    const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
    const save = async () => {
        const problems = startProblems({ parcelId: parcel.parcelId, ...f }, officeId, validatePhoneNumber);
        setErrors(problems);
        if (Object.keys(problems).length) return;
        const input = { parcelId: parcel.parcelId, ...f, toOfficeId: f.route === "STATION" ? f.toOfficeId : undefined, senderPhoneNumber: normalizePhoneNumber(f.senderPhoneNumber) };
        if (await run(() => returnsService.start(input), showToast, `${parcel.parcelId} is going back to the sender`)) onDone();
    };
    // What the sender will read, once there is enough to write it.
    const from = stations.find((s) => s.id === officeId)?.name ?? "this station";
    const to = stations.find((s) => s.id === f.toOfficeId)?.name;
    const text = f.route && f.reason && f.senderName.trim() && (f.reason !== "Other" || f.note.trim()) && (f.route !== "STATION" || to)
        ? readyText({ route: f.route, reason: f.reason, note: f.note, parcelId: parcel.parcelId, senderName: f.senderName, fromOfficeName: from, toOfficeName: to }) : null;
    return (
        <Modal title="Return to sender" subtitle={`${parcel.parcelId} · was for ${parcel.receiverName || "an unnamed recipient"}`} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy}>{busy ? "Saving…" : "Start return"}</Btn></>}>
            <div className="space-y-3">
                {parcel.detail && <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm">Recorded: {parcel.detail}</p>}
                <Field label="Why is it going back?" error={errors.reason}>
                    <Select value={f.reason} onChange={(e) => set({ reason: e.target.value })}><option value="">Choose a reason…</option>{RETURN_REASONS.map((r) => <option key={r}>{r}</option>)}</Select>
                </Field>
                <Field label={f.reason === "Other" ? "What happened?" : "Note (optional)"} hint={f.reason === "Other" ? "The sender will read this in their text." : "For staff only."} error={errors.note}><TextArea rows={2} value={f.note} onChange={(e) => set({ note: e.target.value })} /></Field>
                <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Sender's name" error={errors.senderName}><Input value={f.senderName} onChange={(e) => set({ senderName: e.target.value })} /></Field>
                    <Field label="Sender's phone" error={errors.senderPhoneNumber}><Input value={f.senderPhoneNumber} onChange={(e) => set({ senderPhoneNumber: e.target.value })} /></Field>
                </div>
                <fieldset>
                    <legend className="text-sm font-medium text-neutral-800">How does it go back?</legend>
                    <div className="mt-1 space-y-2">
                        {RETURN_ROUTES.map((r) => (
                            <label key={r.value} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm ${f.route === r.value ? "border-[#ea690c] bg-orange-50" : "border-[#d1d1d1]"}`}>
                                <input type="radio" name="route" checked={f.route === r.value} onChange={() => set({ route: r.value })} className="mt-0.5 accent-[#ea690c]" />
                                <span>{r.label}<span className="block text-xs text-[#6b7280]">{r.hint}</span></span>
                            </label>
                        ))}
                    </div>
                    {errors.route && <p className="mt-1 text-xs text-red-600">{errors.route}</p>}
                </fieldset>
                {f.route === "STATION" && (
                    <Field label="Which station?" error={errors.toOfficeId}>
                        <Select value={f.toOfficeId} onChange={(e) => set({ toOfficeId: e.target.value })}><option value="">Choose a station…</option>{stations.filter((s) => s.id !== officeId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
                    </Field>
                )}
                {text && <div className="rounded-lg bg-gray-50 px-3 py-2 text-sm"><span className="block text-xs text-[#6b7280]">Text to the sender when it's ready to collect</span>{text}</div>}
                <p className="text-xs text-[#6b7280]">The sender pays nothing. Until you cancel the return, this parcel can't go out with a rider or be collected by the recipient.</p>
            </div>
        </Modal>
    );
};

const SendDialog = ({ item, onClose, onDone }: { item: ParcelReturn; onClose: () => void; onDone: () => void }) => {
    const { showToast } = useToast();
    const { busy, errors, setErrors, run } = useSubmit();
    const [f, setF] = useState({ driverName: "", driverPhoneNumber: "", vehicleNumber: "" });
    const save = async () => {
        const problems = sendProblems(f, validatePhoneNumber);
        setErrors(problems);
        if (Object.keys(problems).length) return;
        if (await run(() => returnsService.send(item.id, { ...f, driverPhoneNumber: normalizePhoneNumber(f.driverPhoneNumber) }), showToast, `${item.parcelId} is on the way back`)) onDone();
    };
    return (
        <Modal title="Send it off" subtitle={`${item.parcelId} · to ${item.route === "STATION" ? item.toOfficeName : item.senderName}`} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy}>Confirm it left</Btn></>}>
            <div className="space-y-3">
                <Field label="Driver's name" error={errors.driverName}><Input value={f.driverName} onChange={(e) => setF({ ...f, driverName: e.target.value })} autoFocus /></Field>
                <Field label="Driver's phone" error={errors.driverPhoneNumber}><Input value={f.driverPhoneNumber} onChange={(e) => setF({ ...f, driverPhoneNumber: e.target.value })} /></Field>
                <Field label="Vehicle number" error={errors.vehicleNumber}><Input value={f.vehicleNumber} onChange={(e) => setF({ ...f, vehicleNumber: e.target.value })} /></Field>
            </div>
        </Modal>
    );
};

const HandOverDialog = ({ item, onClose, onDone }: { item: ParcelReturn; onClose: () => void; onDone: () => void }) => {
    const { showToast } = useToast();
    const { busy, errors, run } = useSubmit();
    const [name, setName] = useState(item.senderName);
    const [phone, setPhone] = useState(item.senderPhoneNumber);
    const save = async () => {
        if (await run(() => returnsService.handOver(item.id, { collectedByName: name, collectedByPhone: normalizePhoneNumber(phone) }), showToast, `${item.parcelId} returned to the sender`)) onDone();
    };
    return (
        <Modal title="Hand to sender" subtitle={`${item.parcelId} · nothing to pay`} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy}>Confirm handover</Btn></>}>
            <div className="space-y-3">
                <p className="text-sm text-[#6b7280]">{item.route === "DRIVER" ? "Call the sender first and confirm the driver gave them the parcel." : "Change the name if someone else is taking it for the sender."}</p>
                <Field label="Who took it?" error={errors.collectedByName}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
                <Field label="Their phone" error={errors.collectedByPhone}><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
            </div>
        </Modal>
    );
};

const CancelDialog = ({ item, onClose, onDone }: { item: ParcelReturn; onClose: () => void; onDone: () => void }) => {
    const { showToast } = useToast();
    const { busy, errors, run } = useSubmit();
    const [reason, setReason] = useState("");
    const save = async () => { if (await run(() => returnsService.cancel(item.id, reason), showToast, `${item.parcelId} is no longer going back`)) onDone(); };
    return (
        <Modal title="Cancel this return?" subtitle="The parcel stays at your station and can go to the recipient again." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Keep the return</Btn><Btn kind="danger" onClick={save} disabled={busy}>Cancel return</Btn></>}>
            <Field label="Why?" error={errors.reason}><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The recipient called and wants it" autoFocus /></Field>
        </Modal>
    );
};
