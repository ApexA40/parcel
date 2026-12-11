/** Reports: call figures from the phone provider (telephony spec 6.6), per station and per agent, with cost. */
import contactService from "../../services/contactService";
import type { CallFigures } from "../../utils/ccCalls";
import { Card, Empty, ErrorNote, Loading, Stat, Table, money, useLoad } from "../Fleet/fleetUi";
import { pct } from "../People/peopleUi";
import { secs } from "./ccUi";

const sl = (f: CallFigures) => (f.answeredWithin20sPct != null ? pct(f.answeredWithin20sPct) : "—");
const ab = (f: CallFigures) => (f.abandonedPct != null ? pct(f.abandonedPct) : "—");

export const CcReportCalls = ({ from, to, officeId }: { from: number; to: number; officeId?: string }) => {
    const r = useLoad(() => contactService.callStats({ from, to, officeId }), [from, to, officeId]);
    if (r.loading && !r.data) return <Loading />;
    if (r.error) return <ErrorNote message={r.error} onRetry={r.reload} />;
    const s = r.data!;
    return (
        <Card title="Calls through the phone system">
            <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
                <Stat label="Incoming" value={s.incoming} hint={`${s.answered} answered · ${s.missed} missed · ${s.afterHours} after hours`} />
                <Stat label="Answered within 20 s" value={sl(s)} hint="Service level" />
                <Stat label="Hung up waiting" value={ab(s)} hint={`Average wait ${secs(s.averageWaitSeconds)}`} />
                <Stat label="Outgoing answered" value={`${s.outgoingAnswered} / ${s.outgoing}`} hint={s.outgoing ? pct(s.outgoingAnswered / s.outgoing) : undefined} />
                <Stat label="Average talk" value={secs(s.averageTalkSeconds)} />
                <Stat label="Average wrap-up" value={secs(s.averageWrapUpSeconds)} />
                <Stat label="Call cost" value={money(s.costTotal)} hint={s.currency !== "GHS" ? s.currency : undefined} />
            </div>
            {!s.byStation.length ? <Empty>No calls in this period.</Empty> : (
                <Table head={["Station", "Incoming", "Answered in 20 s", "Hung up waiting", "Outgoing", "Answered", "Cost"]}>
                    {s.byStation.map((x) => (
                        <tr key={x.officeId}>
                            <td className="px-3 py-2 font-medium">{x.officeName}</td>
                            <td className="px-3 py-2">{x.incoming}</td>
                            <td className="px-3 py-2">{sl(x)}</td>
                            <td className="px-3 py-2">{ab(x)}</td>
                            <td className="px-3 py-2">{x.outgoing}</td>
                            <td className="px-3 py-2">{x.outgoingAnswered}</td>
                            <td className="px-3 py-2">{money(x.costTotal)}</td>
                        </tr>
                    ))}
                </Table>
            )}
            {s.byAgent.length > 0 && (
                <Table head={["Agent", "Incoming answered", "Outgoing", "Answered", "Average talk", "Average wrap-up", "Cost"]}>
                    {s.byAgent.map((x) => (
                        <tr key={x.agentId}>
                            <td className="px-3 py-2 font-medium">{x.name}</td>
                            <td className="px-3 py-2">{x.answered}</td>
                            <td className="px-3 py-2">{x.outgoing}</td>
                            <td className="px-3 py-2">{x.outgoingAnswered}</td>
                            <td className="px-3 py-2">{secs(x.averageTalkSeconds)}</td>
                            <td className="px-3 py-2">{secs(x.averageWrapUpSeconds)}</td>
                            <td className="px-3 py-2">{money(x.costTotal)}</td>
                        </tr>
                    ))}
                </Table>
            )}
        </Card>
    );
};
