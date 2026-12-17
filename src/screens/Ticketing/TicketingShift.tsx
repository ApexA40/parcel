/**
 * The cashier shift (ticketing officer US-07). An officer opens a shift with the cash already in the drawer,
 * sells, then counts the drawer and hands the cash over. The system works out what should be there; a gap of
 * more than GHS 1 needs a note, and finance reviews every closed shift.
 */
import { useState } from "react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, Empty, ErrorNote, Field, Input, Loading, Pill, Stat, Table, TextArea, dayTime, money, time, useLoad, useSubmit } from "../Fleet/fleetUi";
import { ticketingService, type ShiftView } from "../../services/ticketingService";
import { TX_KIND_LABEL, shiftDifference } from "../../utils/ticketingRules";


export const TicketingShift = () => {
    const current = useLoad(() => ticketingService.currentShift(), []);
    // The shift just closed, kept on screen as the officer's hand-over slip.
    const [closed, setClosed] = useState<ShiftView | null>(null);
    if (current.loading && !current.data) return <Loading />;
    if (current.error) return <ErrorNote message={current.error} onRetry={current.reload} />;
    if (current.data) return <OpenShift view={current.data} onChanged={current.setData} onClosed={(v) => { setClosed(v); current.setData(null); }} />;
    return (
        <div className="space-y-4">
            {closed && <ClosedSummary view={closed} />}
            <OpenForm onOpened={(v) => { setClosed(null); current.setData(v); }} />
        </div>
    );
};

const OpenForm = ({ onOpened }: { onOpened: (v: ShiftView) => void }) => {
    const [float, setFloat] = useState("0");
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const open = async () => { const r = await run(() => ticketingService.openShift(Number(float)), showToast, "Shift opened"); if (r) onOpened(r); };
    return (
        <Card title="Open your shift">
            <form className="flex flex-wrap items-end gap-3 p-4" onSubmit={(e) => { e.preventDefault(); open(); }}>
                <Field label="Cash in the drawer now (float)" hint="Count it before you start. Enter 0 if the drawer is empty." error={errors.openingFloat}>
                    <Input type="number" min={0} step="0.5" value={float} onChange={(e) => setFloat(e.target.value)} className="w-40" />
                </Field>
                <Btn type="submit" disabled={busy}>Open shift</Btn>
            </form>
        </Card>
    );
};

const OpenShift = ({ view, onChanged, onClosed }: { view: ShiftView; onChanged: (v: ShiftView) => void; onClosed: (v: ShiftView) => void }) => {
    const { shift, totals, transactions } = view;
    const [c, setC] = useState({ countedCash: "", handedTo: "", note: "" });
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const expected = view.expectedCash ?? 0;
    // Shown live as the officer types the count, so they can recount before closing.
    const diff = c.countedCash === "" ? null : shiftDifference(expected, Number(c.countedCash));
    const refresh = async () => { const r = await ticketingService.currentShift(); if (r.success && r.data) onChanged(r.data); };
    const close = async () => {
        const r = await run(() => ticketingService.closeShift({ countedCash: Number(c.countedCash), handedTo: c.handedTo, note: c.note || undefined }), showToast, "Shift closed");
        if (r) onClosed(r);
    };
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                <Stat label="Opened" value={time(shift.openedAt)} hint={dayTime(shift.openedAt)} />
                <Stat label="Float" value={money(shift.openingFloat)} />
                <Stat label="Cash taken" value={money(totals.cash)} />
                <Stat label="Mobile Money" value={money(totals.momo)} />
                <Stat label="Cash expected in drawer" value={money(expected)} tone="green" />
            </div>
            <Card title={`Takings (${totals.tickets} ticket${totals.tickets === 1 ? "" : "s"}${totals.complimentary ? `, ${totals.complimentary} free` : ""})`} actions={<Btn small kind="outline" onClick={refresh}>Refresh</Btn>}>
                {transactions.length === 0 ? <Empty>Nothing sold in this shift yet.</Empty> : (
                    <Table head={["Time", "What", "Ticket", "Paid by", "Amount"]}>
                        {[...transactions].reverse().map((t) => (
                            <tr key={t.id}>
                                <td className="px-3 py-2">{time(t.at)}</td>
                                <td className="px-3 py-2">{TX_KIND_LABEL[t.kind]}{t.note ? <span className="text-[#6b7280]"> · {t.note}</span> : null}</td>
                                <td className="px-3 py-2 font-mono text-xs">{t.bookingRef}</td>
                                <td className="px-3 py-2">{t.method === "MOMO" ? "Mobile Money" : t.method.toLowerCase()}</td>
                                <td className="px-3 py-2 text-right">{money(t.amount)}</td>
                            </tr>
                        ))}
                    </Table>
                )}
            </Card>
            <Card title="Close your shift">
                <form className="grid gap-3 p-4 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); close(); }}>
                    <Field label="Cash you counted" error={errors.countedCash}><Input type="number" min={0} step="0.5" value={c.countedCash} onChange={(e) => setC({ ...c, countedCash: e.target.value })} /></Field>
                    <Field label="Cash handed to" hint="The station master or finance officer taking the cash" error={errors.handedTo}><Input value={c.handedTo} onChange={(e) => setC({ ...c, handedTo: e.target.value })} /></Field>
                    <div className="flex items-end pb-2 text-sm" role="status">
                        {diff && (diff.state === "BALANCED" ? <Pill tone="green">Balanced</Pill> : <Pill tone={diff.needsNote ? "red" : "amber"}>{diff.state === "OVER" ? "Over" : "Short"} by {money(Math.abs(diff.diff))}</Pill>)}
                    </div>
                    {(diff?.needsNote || errors.note) && (
                        <Field label="Why is the drawer different?" error={errors.note} className="sm:col-span-3"><TextArea rows={2} value={c.note} onChange={(e) => setC({ ...c, note: e.target.value })} /></Field>
                    )}
                    <div className="sm:col-span-3"><Btn type="submit" disabled={busy}>Close shift</Btn></div>
                </form>
            </Card>
        </div>
    );
};

const ClosedSummary = ({ view }: { view: ShiftView }) => {
    const s = view.shift;
    const d = shiftDifference(s.expectedCash ?? 0, s.countedCash ?? 0);
    return (
        <Card title="Shift closed">
            <dl className="grid grid-cols-[180px_1fr] gap-y-1 p-4 text-sm">
                <dt className="text-[#6b7280]">From – to</dt><dd>{dayTime(s.openedAt)} – {time(s.closedAt)}</dd>
                <dt className="text-[#6b7280]">Tickets sold</dt><dd>{view.totals.tickets}</dd>
                <dt className="text-[#6b7280]">Expected cash</dt><dd>{money(s.expectedCash)}</dd>
                <dt className="text-[#6b7280]">Counted cash</dt><dd>{money(s.countedCash)} {d.state !== "BALANCED" && <Pill tone="red">{d.state === "OVER" ? "Over" : "Short"} {money(Math.abs(d.diff))}</Pill>}</dd>
                <dt className="text-[#6b7280]">Handed to</dt><dd>{s.handedTo}</dd>
                {s.note && <><dt className="text-[#6b7280]">Note</dt><dd>{s.note}</dd></>}
            </dl>
            <p className="px-4 pb-4 text-xs text-[#6b7280]">Finance reviews every closed shift.</p>
        </Card>
    );
};
