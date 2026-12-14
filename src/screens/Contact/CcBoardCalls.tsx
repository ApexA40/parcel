/** Live board, calls through the phone provider (ticket C5): waiting callers, calls in progress, agents' state and mode, service level. */
import { useEffect } from "react";
import { Headphones, Smartphone } from "lucide-react";
import contactService from "../../services/contactService";
import { CALL_STATUS_LABEL, callSeconds, telephonyOf } from "../../utils/ccCalls";
import { AGENT_STATUS_LABEL, accraDayStart } from "../../utils/ccRules";
import { Card, Empty, ErrorNote, Pill, Stat, Table, money, useLoad } from "../Fleet/fleetUi";
import { pct } from "../People/peopleUi";
import { useCc } from "./CcHub";
import { secs } from "./ccUi";

export const CcBoardCalls = () => {
    const { officeId, phone, settings } = useCc();
    const live = useLoad(() => contactService.liveCalls({ officeId }), [officeId]);
    const stats = useLoad(() => contactService.callStats({ officeId, from: accraDayStart(Date.now()), to: Date.now() }), [officeId]);
    // Queue and agent events reload the live view; a slow poll catches anything missed.
    useEffect(() => { if (phone.liveTick) live.reload(); }, [phone.liveTick]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { const t = setInterval(() => { live.reload(); stats.reload(); }, 15_000); return () => clearInterval(t); }, [live.reload, stats.reload]);
    if (live.error && !live.data) return <ErrorNote message={live.error} onRetry={live.reload} />;
    const l = live.data;
    const s = stats.data;
    const now = Date.now();
    const wrap = telephonyOf(settings).wrapUpSeconds;
    const waiting = l?.queues.reduce((t, q) => t + q.waiting, 0) ?? 0;
    const longest = Math.max(0, ...(l?.queues.map((q) => q.longestWaitSeconds) ?? [0]));
    const inProgress = l?.calls.filter((c) => c.status === "IN_PROGRESS").length ?? 0;
    const longWrap = (l?.agents ?? []).filter((a) => a.status === "WRAP_UP" && now - a.since > wrap * 1000);

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
                <Stat label="Callers waiting" value={waiting} tone={waiting ? "amber" : undefined} hint={waiting ? `Longest ${secs(longest)}` : "Nobody waiting"} />
                <Stat label="Calls in progress" value={inProgress} />
                <Stat label="Answered within 20 s" value={s?.answeredWithin20sPct != null ? pct(s.answeredWithin20sPct) : "—"} hint={s ? `${s.answered} of ${s.incoming} incoming today` : undefined} />
                <Stat label="Hung up waiting" value={s?.abandonedPct != null ? pct(s.abandonedPct) : "—"} tone={s?.abandonedPct && s.abandonedPct > 0.1 ? "red" : undefined} hint={s ? `${s.missed} missed · ${s.afterHours} after hours` : undefined} />
                <Stat label="Outgoing answered" value={s ? `${s.outgoingAnswered} / ${s.outgoing}` : "—"} />
                <Stat label="Call cost today" value={s ? money(s.costTotal) : "—"} />
            </div>
            {longWrap.length > 0 && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    Long wrap-up: {longWrap.map((a) => `${a.name} (${secs(Math.round((now - a.since) / 1000))})`).join(", ")}. Outcomes over {secs(wrap)} hold up incoming calls.
                </p>
            )}
            <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
                <Card title="Calls now">
                    {!l?.calls.length ? <Empty>No calls right now.</Empty> : (
                        <Table head={["Customer", "State", "Agent", "Time"]}>
                            {l.calls.map((c) => (
                                <tr key={c.id}>
                                    <td className="px-3 py-2"><div className="font-medium">{c.customerName ?? c.customerPhone}</div><div className="text-xs text-[#6b7280]">{c.direction === "INBOUND" ? "Incoming" : "Outgoing"} · {c.officeName}</div></td>
                                    <td className="px-3 py-2"><Pill tone={c.status === "IN_PROGRESS" ? "green" : c.status === "QUEUED" ? "amber" : "blue"}>{c.onHold ? "On hold" : CALL_STATUS_LABEL[c.status]}</Pill></td>
                                    <td className="px-3 py-2 text-xs">{c.agentName ?? "—"}</td>
                                    <td className="px-3 py-2 text-xs tabular-nums">{secs(c.status === "QUEUED" || c.status === "OFFERED" ? Math.round((now - (c.queuedAt ?? c.createdAt)) / 1000) : callSeconds(c, now))}</td>
                                </tr>
                            ))}
                        </Table>
                    )}
                </Card>
                <Card title="Waiting by station">
                    {!l?.queues.length ? <Empty>No stations.</Empty> : (
                        <Table head={["Station", "Waiting", "Longest wait"]}>
                            {l.queues.map((q) => (
                                <tr key={q.officeId}>
                                    <td className="px-3 py-2">{q.officeName}</td>
                                    <td className={`px-3 py-2 ${q.waiting ? "font-semibold text-amber-700" : ""}`}>{q.waiting}</td>
                                    <td className="px-3 py-2 text-xs">{q.waiting ? secs(q.longestWaitSeconds) : "—"}</td>
                                </tr>
                            ))}
                        </Table>
                    )}
                </Card>
            </div>
            <Card title="Agents on the phones">
                {!l?.agents.length ? <Empty>No agents.</Empty> : (
                    <Table head={["Agent", "Status", "Takes calls", "On a call with"]}>
                        {l.agents.map((a) => (
                            <tr key={a.agentId}>
                                <td className="px-3 py-2 font-medium">{a.name}</td>
                                <td className="px-3 py-2"><Pill tone={a.status === "AVAILABLE" ? "green" : a.status === "ON_CALL" ? "blue" : a.status === "WRAP_UP" ? "amber" : a.status === "BREAK" ? "orange" : "gray"}>{AGENT_STATUS_LABEL[a.status]}</Pill></td>
                                <td className="px-3 py-2 text-xs">
                                    <span className="inline-flex items-center gap-1">{a.device?.mode === "PHONE" ? <><Smartphone className="h-3.5 w-3.5" />On their phone</> : <><Headphones className="h-3.5 w-3.5" />In the browser</>}</span>
                                </td>
                                <td className="px-3 py-2 text-xs">{a.currentCall ? `${a.currentCall.customerName ?? a.currentCall.customerPhone} · ${CALL_STATUS_LABEL[a.currentCall.status]}` : "—"}</td>
                            </tr>
                        ))}
                    </Table>
                )}
            </Card>
        </div>
    );
};
