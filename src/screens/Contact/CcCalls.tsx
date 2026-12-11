/** Call log for supervisors (telephony spec 6.2, frontend ticket C5): every call through the provider, with filters and recordings. */
import { useState } from "react";
import { PhoneIncoming, PhoneOutgoing } from "lucide-react";
import contactService from "../../services/contactService";
import { CALL_STATUS_LABEL, type CallDirection, type CallStatus } from "../../utils/ccCalls";
import { DAY_MS, accraDate, accraDayStart, fromAccraDate } from "../../utils/ccRules";
import { Btn, Card, Empty, ErrorNote, Input, Loading, Pill, Select, Table, dayTime, money, useLoad } from "../Fleet/fleetUi";
import { useCc } from "./CcHub";
import { AudioPlayer } from "./ccPhone";
import { secs } from "./ccUi";

const STATUS_TONE: Partial<Record<CallStatus, "green" | "amber" | "red" | "blue" | "gray">> = {
    COMPLETED: "green", IN_PROGRESS: "blue", RINGING: "blue", OFFERED: "blue", QUEUED: "amber", NO_ANSWER: "amber", BUSY: "amber", MISSED: "red", FAILED: "red", AFTER_HOURS: "gray", CANCELLED: "gray",
};

export const CcCalls = () => {
    const { officeId, agents, phone: tel } = useCc();
    const [from, setFrom] = useState(accraDayStart(Date.now() - 6 * DAY_MS));
    const [to, setTo] = useState(accraDayStart(Date.now()) + DAY_MS - 1);
    const [agentId, setAgentId] = useState("");
    const [direction, setDirection] = useState<CallDirection | "">("");
    const [status, setStatus] = useState<CallStatus | "">("");
    const [phone, setPhone] = useState("");
    const list = useLoad(() => contactService.calls({ officeId, agentId: agentId || undefined, direction: direction || undefined, status: status || undefined, from, to, phone: phone.trim().length >= 10 ? phone.trim() : undefined }),
        [officeId, agentId, direction, status, from, to, phone.trim().length >= 10 ? phone.trim() : ""]);
    const [playing, setPlaying] = useState<string | null>(null);
    const rows = list.data ?? [];

    return (
        <div className="space-y-4">
            {!tel.enabled && <p className="rounded-lg bg-gray-50 px-4 py-2 text-sm text-[#6b7280]">Calls through the phone system aren't switched on yet. Calls made from agents' own phones are in Reports and in each customer's history.</p>}
            <div className="flex flex-wrap items-end gap-2">
                <Input type="date" aria-label="From" value={accraDate(from)} onChange={(e) => { const v = fromAccraDate(e.target.value); if (v) setFrom(v); }} className="!mt-0 w-auto" />
                <Input type="date" aria-label="To" value={accraDate(to)} onChange={(e) => { const v = fromAccraDate(e.target.value); if (v) setTo(v + DAY_MS - 1); }} className="!mt-0 w-auto" />
                <Select aria-label="Agent" value={agentId} onChange={(e) => setAgentId(e.target.value)} className="!mt-0 w-auto">
                    <option value="">All agents</option>
                    {agents.map((a) => <option key={a.agentId} value={a.agentId}>{a.name}</option>)}
                </Select>
                <Select aria-label="Direction" value={direction} onChange={(e) => setDirection(e.target.value as CallDirection | "")} className="!mt-0 w-auto">
                    <option value="">In and out</option><option value="INBOUND">Incoming</option><option value="OUTBOUND">Outgoing</option>
                </Select>
                <Select aria-label="Result" value={status} onChange={(e) => setStatus(e.target.value as CallStatus | "")} className="!mt-0 w-auto">
                    <option value="">Any result</option>
                    {(Object.keys(CALL_STATUS_LABEL) as CallStatus[]).map((s) => <option key={s} value={s}>{CALL_STATUS_LABEL[s]}</option>)}
                </Select>
                <Input aria-label="Customer's number" placeholder="Customer's number" value={phone} onChange={(e) => setPhone(e.target.value)} className="!mt-0 w-40" />
            </div>
            <Card title={<>Calls <span className="font-normal text-[#6b7280]">· {rows.length}{rows.length >= 200 ? "+" : ""}</span></>}>
                {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !rows.length ? <Empty>No calls match.</Empty> : (
                    <Table head={["When", "Customer", "Agent", "Result", "Wait", "Talk", "Cost", ""]}>
                        {rows.map((c) => (
                            <tr key={c.id}>
                                <td className="whitespace-nowrap px-3 py-2 text-xs text-[#6b7280]">
                                    <span className="inline-flex items-center gap-1">{c.direction === "INBOUND" ? <PhoneIncoming className="h-3.5 w-3.5" aria-label="Incoming" /> : <PhoneOutgoing className="h-3.5 w-3.5" aria-label="Outgoing" />}{dayTime(c.createdAt)}</span>
                                </td>
                                <td className="px-3 py-2"><div className="font-medium">{c.customerName ?? "Unknown"}</div><div className="text-xs text-[#6b7280]">{c.customerPhone}{c.officeName ? ` · ${c.officeName}` : ""}</div></td>
                                <td className="px-3 py-2 text-xs">{c.agentName ?? "—"}{c.agentMode === "PHONE" && <span className="text-[#6b7280]"> · phone</span>}</td>
                                <td className="px-3 py-2"><Pill tone={STATUS_TONE[c.status] ?? "gray"}>{CALL_STATUS_LABEL[c.status]}</Pill>{c.reason && <div className="mt-0.5 text-xs text-[#6b7280]">{c.reason}</div>}</td>
                                <td className="px-3 py-2 text-xs">{c.direction === "INBOUND" ? secs(c.waitSeconds) : "—"}</td>
                                <td className="px-3 py-2 text-xs">{c.answeredAt ? secs(c.talkSeconds) : "—"}</td>
                                <td className="px-3 py-2 text-xs">{c.cost != null ? money(c.cost) : "—"}</td>
                                <td className="px-3 py-2 text-right">
                                    {playing === c.id ? <AudioPlayer callId={c.id} kind={c.recordingKey ? "recording" : "voicemail"} />
                                        : c.recordingKey ? <Btn small kind="outline" onClick={() => setPlaying(c.id)}>Recording</Btn>
                                            : c.voicemailKey ? <Btn small kind="outline" onClick={() => setPlaying(c.id)}>Voicemail</Btn>
                                                : c.recordingConsent === false ? <span className="text-xs text-[#6b7280]">Customer asked not to record</span> : null}
                                </td>
                            </tr>
                        ))}
                    </Table>
                )}
            </Card>
        </div>
    );
};
