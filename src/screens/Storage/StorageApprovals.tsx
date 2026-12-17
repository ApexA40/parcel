/** Supervisor approvals: high-risk actions (release override, reversal, lifting a hold, waiving fees) need a supervisor and a reason. */
import { useState } from "react";
import { useToast } from "../../components/ui/toast";
import storageService, { type Override } from "../../services/storageService";
import { OVERRIDE_LABEL } from "../../utils/storageRules";
import { Btn, Card, Empty, ErrorNote, Field, Loading, Modal, Pill, Select, TextArea, dayTime, useLoad, useSubmit } from "../Fleet/fleetUi";
import { useStorage } from "./StorageHub";

const TONE = { PENDING: "amber", APPROVED: "green", REJECTED: "red", USED: "gray" } as const;

export const StorageApprovals = () => {
    const { can, go } = useStorage();
    const [status, setStatus] = useState<Override["status"] | "">("PENDING");
    const list = useLoad(() => storageService.listOverrides({ status: status || undefined }), [status]);
    const [deciding, setDeciding] = useState<{ o: Override; approve: boolean } | null>(null);
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as any)} className="!mt-0 !w-auto">
                    <option value="PENDING">Waiting</option><option value="APPROVED">Approved, not used yet</option><option value="USED">Used</option><option value="REJECTED">Rejected</option><option value="">All</option>
                </Select>
                {!can("approveOverride") && <p className="text-xs text-[#6b7280]">You can see requests; only a supervisor can decide them.</p>}
            </div>
            <Card>
                {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !list.data?.length ? <Empty>Nothing here.</Empty> : (
                    <ul className="divide-y">
                        {list.data.map((o) => (
                            <li key={o.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                                <div className="min-w-0 flex-1 text-sm">
                                    <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{OVERRIDE_LABEL[o.kind]}</span><Pill tone={TONE[o.status]}>{o.status.toLowerCase()}</Pill>
                                        {o.bookingId && <button className="font-mono text-xs text-[#ea690c] hover:underline" onClick={() => go("bookings", { id: o.bookingId! })}>{o.bookingRef ?? "Open booking"}</button>}</div>
                                    <p className="mt-1">{o.reason}</p>
                                    <p className="text-xs text-[#6b7280]">Asked by {o.requestedByName}, {dayTime(o.requestedAt)} · {o.itemIds.length} item(s){o.decidedByName ? ` · ${o.status === "REJECTED" ? "rejected" : "approved"} by ${o.decidedByName}${o.decisionNote ? `: ${o.decisionNote}` : ""}` : ""}</p>
                                </div>
                                {o.status === "PENDING" && can("approveOverride") && (
                                    <div className="flex gap-2"><Btn small kind="outline" onClick={() => setDeciding({ o, approve: false })}>Reject</Btn><Btn small onClick={() => setDeciding({ o, approve: true })}>Approve</Btn></div>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </Card>
            {deciding && <Decide {...deciding} onClose={() => setDeciding(null)} onDone={() => { setDeciding(null); list.reload(); }} />}
        </div>
    );
};

const Decide = ({ o, approve, onClose, onDone }: { o: Override; approve: boolean; onClose: () => void; onDone: () => void }) => {
    const { showToast } = useToast();
    const s = useSubmit();
    const [note, setNote] = useState("");
    const save = async () => { if (await s.run(() => storageService.decideOverride(o.id, { approve, note }), showToast, approve ? "Approved" : "Rejected")) onDone(); };
    return (
        <Modal title={approve ? "Approve" : "Reject"} subtitle={OVERRIDE_LABEL[o.kind]} onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn kind={approve ? "primary" : "danger"} onClick={save} disabled={s.busy}>{approve ? "Approve" : "Reject"}</Btn></>}>
            <p className="mb-3 text-sm">{o.reason}</p>
            <Field label={approve ? "Note (optional)" : "Why it's rejected"} error={s.errors.note}><TextArea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <p className="mt-2 text-xs text-[#6b7280]">Your decision and name go in the audit log.</p>
        </Modal>
    );
};
