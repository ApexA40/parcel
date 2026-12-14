/**
 * Finance pages (finance officer US-01 to US-05) and the auditor's read-only view (auditor US-01 to US-03).
 *
 * Money records are never edited or deleted. A refund or a correction is a new record linked to the original,
 * so the auditor can always see what happened first and what was done about it.
 *
 * Auditors see the same pages with the buttons that change things hidden; the server refuses those calls too.
 */
import { useState, type ReactNode } from "react";
import { Download } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { useStation } from "../../contexts/StationContext";
import { Btn, Card, Empty, ErrorNote, Field, Input, Loading, Modal, Pill, Select, Stat, Table, TextArea, dayTime, localDate, money, useLoad, useSubmit } from "../Fleet/fleetUi";
import { ticketingService, type LedgerFilter, type LedgerRow, type Period, type Reconciliation, type RefundRow, type ShiftView } from "../../services/ticketingService";
import { EXCEPTION_LABEL, TX_KIND_LABEL, rolesOf, shiftDifference } from "../../utils/ticketingRules";
import { downloadCsv } from "./ticketingUi";

/** Finance and admins change money records; the auditor only reads. */
const useCanChange = () => {
    const roles = rolesOf(useStation().currentUser);
    return roles.includes("FINANCE_OFFICER") || roles.includes("ADMIN") || roles.includes("SUPER_ADMIN");
};
const methodWord = (m: string) => (m === "MOMO" ? "Mobile Money" : m === "COMPLIMENTARY" ? "Free" : m.charAt(0) + m.slice(1).toLowerCase());

/** From and to dates, both included. */
export const PeriodPicker = ({ value, onChange, children }: { value: Required<Period>; onChange: (p: Required<Period>) => void; children?: ReactNode }) => (
    <div className="flex flex-wrap items-end gap-3 p-4">
        <Field label="From"><Input type="date" value={value.from} max={value.to} onChange={(e) => onChange({ ...value, from: e.target.value })} /></Field>
        <Field label="To"><Input type="date" value={value.to} min={value.from} onChange={(e) => onChange({ ...value, to: e.target.value })} /></Field>
        {children}
    </div>
);
export const usePeriod = () => useState<Required<Period>>({ from: localDate(), to: localDate() });

// ── Reconciliation ──────────────────────────────────────────────
export const TicketingReconciliation = () => {
    const [p, setP] = usePeriod();
    const data = useLoad(() => ticketingService.reconciliation(p), [p.from, p.to]);
    const [resolving, setResolving] = useState<Reconciliation["exceptions"][number] | null>(null);
    const canChange = useCanChange();
    const open = data.data?.exceptions.filter((e) => !e.resolution) ?? [];
    return (
        <div className="space-y-4">
            <Card title="Period"><PeriodPicker value={p} onChange={setP} /></Card>
            {data.loading && !data.data ? <Loading /> : data.error ? <ErrorNote message={data.error} onRetry={data.reload} /> : data.data && (
                <>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        {(["CASH", "MOMO", "CARD"] as const).map((m) => {
                            const r = data.data!.byMethod[m];
                            return (
                                <Card key={m} title={methodWord(m)}>
                                    <dl className="grid grid-cols-2 gap-y-1 p-4 text-sm">
                                        <dt className="text-[#6b7280]">Tickets</dt><dd className="text-right">{r.tickets}</dd>
                                        <dt className="text-[#6b7280]">Sales</dt><dd className="text-right">{money(r.sales)}</dd>
                                        <dt className="text-[#6b7280]">Refunds</dt><dd className="text-right">{money(r.refunds)}</dd>
                                        <dt className="text-[#6b7280]">Charges and adjustments</dt><dd className="text-right">{money(r.other)}</dd>
                                        <dt className="font-medium">Net</dt><dd className="text-right font-medium">{money(r.net)}</dd>
                                        <dt className="text-[#6b7280]">{m === "CASH" ? "Checked by" : "Paid over by provider"}</dt><dd className="text-right">{m === "CASH" ? "Shift counts" : money(r.settled)}</dd>
                                    </dl>
                                </Card>
                            );
                        })}
                    </div>
                    <Card title={`Exceptions to check (${open.length} open)`}>
                        {data.data.exceptions.length === 0 ? <Empty>Everything matches.</Empty> : (
                            <Table head={["What", "Reference", "Amount", "Details", ""]}>
                                {data.data.exceptions.map((e) => (
                                    <tr key={e.id}>
                                        <td className="px-3 py-2"><Pill tone={e.resolution ? "gray" : e.kind === "NOT_SETTLED" ? "amber" : "red"}>{EXCEPTION_LABEL[e.kind]}</Pill></td>
                                        <td className="px-3 py-2 font-mono text-xs">{e.providerRef ?? "—"}</td>
                                        <td className="px-3 py-2">{money(e.amount)}</td>
                                        <td className="px-3 py-2">{e.message}{e.resolution && <div className="text-xs text-[#6b7280]">Dealt with by {e.resolution.by}: {e.resolution.note}</div>}</td>
                                        <td className="px-3 py-2 text-right">{!e.resolution && canChange && <Btn small kind="outline" onClick={() => setResolving(e)}>Resolve</Btn>}</td>
                                    </tr>
                                ))}
                            </Table>
                        )}
                    </Card>
                </>
            )}
            {resolving && <ResolveDialog ex={resolving} onClose={() => setResolving(null)} onDone={() => { setResolving(null); data.reload(); }} />}
        </div>
    );
};

const ResolveDialog = ({ ex, onClose, onDone }: { ex: Reconciliation["exceptions"][number]; onClose: () => void; onDone: () => void }) => {
    const [note, setNote] = useState("");
    // Money that bought no seat goes back to the passenger. Someone else in finance approves the refund.
    const canRefund = !!ex.paymentId && (ex.kind === "LATE_PAYMENT" || ex.kind === "DUPLICATE");
    const [refund, setRefund] = useState(canRefund);
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const save = async () => { if (await run(() => ticketingService.resolveException({ id: ex.id, note, refund, paymentId: ex.paymentId }), showToast, refund ? "Refund requested. Another finance officer approves it" : "Marked as dealt with")) onDone(); };
    return (
        <Modal title={EXCEPTION_LABEL[ex.kind]} subtitle={ex.message} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Back</Btn><Btn onClick={save} disabled={busy}>Save</Btn></>}>
            <div className="space-y-3">
                <Field label="What did you do about it?" error={errors.note}><TextArea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
                {canRefund && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} className="accent-[#ea690c]" />Ask for a refund of {money(ex.amount)} to the payer</label>}
            </div>
        </Modal>
    );
};

// ── Refunds ─────────────────────────────────────────────────────
export const TicketingRefunds = () => {
    const [status, setStatus] = useState<"PENDING" | "APPROVED" | "REJECTED">("PENDING");
    const list = useLoad(() => ticketingService.listRefunds(status), [status]);
    const [deciding, setDeciding] = useState<{ row: RefundRow; approve: boolean } | null>(null);
    const canChange = useCanChange();
    const me = useStation().currentUser?.name;
    return (
        <Card title="Refunds" actions={
            <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Show refunds">
                <option value="PENDING">Waiting for a decision</option><option value="APPROVED">Approved</option><option value="REJECTED">Refused</option>
            </Select>}>
            {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !list.data?.length ? <Empty>No refunds here.</Empty> : (
                <Table head={["Ticket", "Passenger", "Amount", "Paid by", "Reason", "Asked by", status === "PENDING" ? "" : "Decided"]}>
                    {list.data.map((r) => (
                        <tr key={r.refund.id}>
                            <td className="px-3 py-2 font-mono text-xs">{r.refund.bookingRef}</td>
                            <td className="px-3 py-2">{r.passenger}</td>
                            <td className="px-3 py-2">{money(r.refund.amount)}<div className="text-xs text-[#6b7280]">of {money(r.fare)}</div></td>
                            <td className="px-3 py-2">{methodWord(r.method)}</td>
                            <td className="px-3 py-2">{r.refund.reason}</td>
                            <td className="px-3 py-2">{r.refund.requestedBy}<div className="text-xs text-[#6b7280]">{dayTime(r.refund.requestedAt)}</div></td>
                            <td className="whitespace-nowrap px-3 py-2 text-right">
                                {r.refund.status === "PENDING" ? (canChange && (r.refund.requestedBy === me
                                    ? <span className="text-xs text-[#6b7280]">You asked for this one</span>
                                    : <><Btn small onClick={() => setDeciding({ row: r, approve: true })}>Approve</Btn>{" "}<Btn small kind="outline" onClick={() => setDeciding({ row: r, approve: false })}>Refuse</Btn></>))
                                    : <span className="text-xs">{r.refund.decidedBy}, {dayTime(r.refund.decidedAt)}{r.refund.note ? `: ${r.refund.note}` : ""}</span>}
                            </td>
                        </tr>
                    ))}
                </Table>
            )}
            {deciding && <DecideRefund {...deciding} onClose={() => setDeciding(null)} onDone={() => { setDeciding(null); list.reload(); }} />}
        </Card>
    );
};

const DecideRefund = ({ row, approve, onClose, onDone }: { row: RefundRow; approve: boolean; onClose: () => void; onDone: () => void }) => {
    const [note, setNote] = useState("");
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const save = async () => { if (await run(() => ticketingService.decideRefund(row.refund.id, approve, note || undefined), showToast, approve ? "Refund approved. The passenger gets an SMS" : "Refund refused. The passenger gets an SMS")) onDone(); };
    return (
        <Modal title={approve ? `Approve ${money(row.refund.amount)} to ${row.passenger}?` : "Refuse this refund?"} subtitle={`Ticket ${row.refund.bookingRef}. Paid by ${methodWord(row.method)}.`} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Back</Btn><Btn kind={approve ? "primary" : "danger"} onClick={save} disabled={busy}>{approve ? "Approve refund" : "Refuse refund"}</Btn></>}>
            <Field label={approve ? "Note (optional)" : "Reason"} error={errors.note}><TextArea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </Modal>
    );
};

// ── Shift review ────────────────────────────────────────────────
export const TicketingShiftReview = () => {
    const [status, setStatus] = useState<"CLOSED" | "REVIEWED">("CLOSED");
    const list = useLoad(() => ticketingService.closedShifts(status), [status]);
    const [reviewing, setReviewing] = useState<ShiftView | null>(null);
    const canChange = useCanChange();
    return (
        <Card title="Cashier shifts" actions={
            <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Show shifts"><option value="CLOSED">Waiting for review</option><option value="REVIEWED">Reviewed</option></Select>}>
            {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !list.data?.length ? <Empty>No shifts here.</Empty> : (
                <Table head={["Officer", "Shift", "Tickets", "Expected cash", "Counted", "Difference", ""]}>
                    {list.data.map((v) => {
                        const d = shiftDifference(v.shift.expectedCash ?? 0, v.shift.countedCash ?? 0);
                        return (
                            <tr key={v.shift.id}>
                                <td className="px-3 py-2">{v.shift.officerName}</td>
                                <td className="px-3 py-2">{dayTime(v.shift.openedAt)} – {dayTime(v.shift.closedAt)}</td>
                                <td className="px-3 py-2">{v.totals.tickets}</td>
                                <td className="px-3 py-2">{money(v.shift.expectedCash)}</td>
                                <td className="px-3 py-2">{money(v.shift.countedCash)}</td>
                                <td className="px-3 py-2">{d.state === "BALANCED" ? <Pill tone="green">Balanced</Pill> : <Pill tone="red">{d.state === "OVER" ? "Over" : "Short"} {money(Math.abs(d.diff))}</Pill>}
                                    {v.shift.note && <div className="text-xs text-[#6b7280]">“{v.shift.note}”</div>}</td>
                                <td className="px-3 py-2 text-right">{v.shift.status === "CLOSED" ? canChange && <Btn small onClick={() => setReviewing(v)}>Review</Btn>
                                    : <span className="text-xs">{v.shift.review?.by}{v.shift.review?.note ? `: ${v.shift.review.note}` : ""}</span>}</td>
                            </tr>
                        );
                    })}
                </Table>
            )}
            {reviewing && <ReviewDialog view={reviewing} onClose={() => setReviewing(null)} onDone={() => { setReviewing(null); list.reload(); }} />}
        </Card>
    );
};

const ReviewDialog = ({ view, onClose, onDone }: { view: ShiftView; onClose: () => void; onDone: () => void }) => {
    const [note, setNote] = useState("");
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const save = async () => { if (await run(() => ticketingService.reviewShift(view.shift.id, note), showToast, "Shift reviewed")) onDone(); };
    return (
        <Modal title={`Review ${view.shift.officerName}'s shift`} subtitle={`Cash ${money(view.totals.cash)} · Mobile Money ${money(view.totals.momo)} · ${view.totals.tickets} tickets`} onClose={onClose} wide
            footer={<><Btn kind="outline" onClick={onClose}>Back</Btn><Btn onClick={save} disabled={busy}>Mark as reviewed</Btn></>}>
            <div className="space-y-3">
                <div className="max-h-64 overflow-auto rounded border">
                    <Table head={["Time", "What", "Ticket", "Paid by", "Amount"]}>
                        {view.transactions.map((t) => <tr key={t.id}><td className="px-3 py-1">{dayTime(t.at)}</td><td className="px-3 py-1">{TX_KIND_LABEL[t.kind]}</td><td className="px-3 py-1 font-mono text-xs">{t.bookingRef}</td><td className="px-3 py-1">{methodWord(t.method)}</td><td className="px-3 py-1 text-right">{money(t.amount)}</td></tr>)}
                    </Table>
                </div>
                <Field label="Review note" hint="Needed when the drawer didn't balance." error={errors.note}><TextArea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            </div>
        </Modal>
    );
};

// ── Settlements ─────────────────────────────────────────────────
const PARTY_WORD = { MM: "Platform commission", UNION: "Union levy", OWNER: "Bus owner", OPERATOR: "Bus company" } as const;

export const TicketingSettlements = () => {
    const [p, setP] = usePeriod();
    const preview = useLoad(() => ticketingService.settlement(p), [p.from, p.to]);
    const saved = useLoad(() => ticketingService.statements(), []);
    const canChange = useCanChange();
    const { busy, run } = useSubmit();
    const { showToast } = useToast();
    const save = async () => { const r = await run(() => ticketingService.saveStatement(p), showToast); if (r) { showToast(`Statement ${r.number} saved`, "success"); saved.reload(); } };
    const t = preview.data?.terms;
    return (
        <div className="space-y-4">
            <Card title="Who is owed what">
                <PeriodPicker value={p} onChange={setP}>{canChange && <Btn onClick={save} disabled={busy || !preview.data?.gross}>Save statement</Btn>}</PeriodPicker>
                {preview.loading && !preview.data ? <Loading /> : preview.error ? <ErrorNote message={preview.error} onRetry={preview.reload} /> : preview.data && (
                    <>
                        {t && <p className="px-4 pb-2 text-xs text-[#6b7280]">Terms: M&M {t.mmCommissionPct.COUNTER}% at the counter, {t.mmCommissionPct.ONLINE}% online · union {money(t.unionLevyPerTicket)} a ticket · bus owners {t.ownerSharePct}% of what's left. The company admin sets the levy and owner share in Policies; M&M sets its commission.</p>}
                        <Table head={["Party", "", "Tickets", "Amount"]}>
                            {preview.data.lines.map((l) => <tr key={l.party}><td className="px-3 py-2">{l.party}</td><td className="px-3 py-2 text-xs text-[#6b7280]">{PARTY_WORD[l.kind]}</td><td className="px-3 py-2">{l.tickets}</td><td className="px-3 py-2 text-right">{money(l.amount)}</td></tr>)}
                            <tr className="font-semibold"><td className="px-3 py-2">Ticket money collected</td><td /><td /><td className="px-3 py-2 text-right">{money(preview.data.gross)}</td></tr>
                        </Table>
                    </>
                )}
            </Card>
            <Card title="Saved statements">
                {!saved.data?.length ? <Empty>No statements saved yet.</Empty> : (
                    <Table head={["Number", "Period", "Saved by", "Collected", ""]}>
                        {saved.data.map((s) => (
                            <tr key={s.id}>
                                <td className="px-3 py-2 font-mono">{s.number}</td>
                                <td className="px-3 py-2">{new Date(s.from).toLocaleDateString("en-GB")} – {new Date(s.to - 1).toLocaleDateString("en-GB")}</td>
                                <td className="px-3 py-2">{s.createdBy}, {dayTime(s.createdAt)}</td>
                                <td className="px-3 py-2">{money(s.gross)}</td>
                                <td className="px-3 py-2 text-right"><Btn small kind="outline" onClick={() => downloadCsv(`${s.number}.csv`, [["Statement", s.number], ["Party", "Kind", "Tickets", "Amount"], ...s.lines.map((l) => [l.party, PARTY_WORD[l.kind], l.tickets, l.amount.toFixed(2)]), ["Total", "", "", s.gross.toFixed(2)]])}><Download className="h-4 w-4" />CSV</Btn></td>
                            </tr>
                        ))}
                    </Table>
                )}
            </Card>
        </div>
    );
};

// ── Reports and exports ─────────────────────────────────────────
export const TicketingReports = () => {
    const [p, setP] = usePeriod();
    const [f, setF] = useState<Omit<LedgerFilter, "from" | "to">>({});
    const terminals = useLoad(() => ticketingService.listTerminals(), []);
    const data = useLoad(() => ticketingService.ledger({ ...p, ...f }), [p.from, p.to, f.terminalId, f.method, f.kind, f.channel]);
    const [adjusting, setAdjusting] = useState<LedgerRow | null>(null);
    const canChange = useCanChange();
    const totals = data.data?.totals;
    const exportCsv = () => data.data && downloadCsv(`ticketing-${p.from}-to-${p.to}.csv`, [
        ["Time", "Kind", "Ticket", "Route", "Channel", "Paid by", "Terminal", "By", "Amount", "Note", "Corrects"],
        ...data.data.rows.map((t) => [new Date(t.at).toISOString(), TX_KIND_LABEL[t.kind], t.bookingRef, t.routeCode ?? "", t.channel ?? "", methodWord(t.method), terminals.data?.find((x) => x.id === t.terminalId)?.code ?? "", t.by, t.amount.toFixed(2), t.note ?? "", t.linkedTo ?? ""]),
    ]);
    const sel = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLSelectElement>) => setF({ ...f, [k]: e.target.value || undefined });
    return (
        <div className="space-y-4">
            <Card title="Filters" actions={<Btn small kind="outline" onClick={exportCsv} disabled={!data.data?.rows.length}><Download className="h-4 w-4" />Export CSV</Btn>}>
                <PeriodPicker value={p} onChange={setP}>
                    <Field label="Terminal"><Select value={f.terminalId ?? ""} onChange={sel("terminalId")}><option value="">All</option>{terminals.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
                    <Field label="Paid by"><Select value={f.method ?? ""} onChange={sel("method")}><option value="">All</option><option value="CASH">Cash</option><option value="MOMO">Mobile Money</option><option value="CARD">Card</option><option value="COMPLIMENTARY">Free</option></Select></Field>
                    <Field label="Channel"><Select value={f.channel ?? ""} onChange={sel("channel")}><option value="">All</option><option value="COUNTER">Counter</option><option value="ONLINE">Online</option></Select></Field>
                    <Field label="Kind"><Select value={f.kind ?? ""} onChange={sel("kind")}><option value="">All</option>{Object.entries(TX_KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                </PeriodPicker>
            </Card>
            {totals && (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                    <Stat label="Sales" value={money(totals.sales)} /><Stat label="Refunds" value={money(totals.refunds)} /><Stat label="Charges" value={money(totals.charges)} hint="Luggage and change fees" />
                    <Stat label="Adjustments" value={money(totals.adjustments)} /><Stat label="Net collected" value={money(totals.net)} tone="green" />
                </div>
            )}
            <Card title={`Money records${data.data ? ` (${data.data.rows.length})` : ""}`}>
                {data.loading && !data.data ? <Loading /> : data.error ? <ErrorNote message={data.error} onRetry={data.reload} /> : !data.data?.rows.length ? <Empty>No money records match.</Empty> : (
                    <Table head={["Time", "Kind", "Ticket", "Route", "Paid by", "By", "Amount", ""]}>
                        {data.data.rows.slice(0, 300).map((t) => (
                            <tr key={t.id}>
                                <td className="px-3 py-2">{dayTime(t.at)}</td>
                                <td className="px-3 py-2">{TX_KIND_LABEL[t.kind]}{t.note && <div className="text-xs text-[#6b7280]">{t.note}</div>}</td>
                                <td className="px-3 py-2 font-mono text-xs">{t.bookingRef}</td>
                                <td className="px-3 py-2">{t.routeCode ?? "—"}{t.channel === "ONLINE" && <span className="text-xs text-[#6b7280]"> · online</span>}</td>
                                <td className="px-3 py-2">{methodWord(t.method)}</td>
                                <td className="px-3 py-2">{t.by}</td>
                                <td className={`px-3 py-2 text-right ${t.amount < 0 ? "text-red-600" : ""}`}>{money(t.amount)}</td>
                                <td className="px-3 py-2 text-right">{canChange && t.kind !== "ADJUSTMENT" && <Btn small kind="ghost" onClick={() => setAdjusting(t)}>Correct</Btn>}</td>
                            </tr>
                        ))}
                    </Table>
                )}
            </Card>
            {adjusting && <AdjustDialog row={adjusting} onClose={() => setAdjusting(null)} onDone={() => { setAdjusting(null); data.reload(); }} />}
        </div>
    );
};

const AdjustDialog = ({ row, onClose, onDone }: { row: LedgerRow; onClose: () => void; onDone: () => void }) => {
    const [a, setA] = useState({ amount: "", reason: "" });
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const save = async () => { if (await run(() => ticketingService.adjust({ transactionId: row.id, amount: Number(a.amount), reason: a.reason }), showToast, "Adjustment recorded")) onDone(); };
    return (
        <Modal title="Correct this record" subtitle={`${TX_KIND_LABEL[row.kind]} ${row.bookingRef}, ${money(row.amount)}. The original stays as it is; the correction is a new linked record.`} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Back</Btn><Btn onClick={save} disabled={busy}>Record adjustment</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Correction (GHS)" hint="Negative takes money off, such as -5" error={errors.amount}><Input type="number" step="0.01" value={a.amount} onChange={(e) => setA({ ...a, amount: e.target.value })} /></Field>
                <Field label="Reason" error={errors.reason} className="sm:col-span-2"><TextArea rows={2} value={a.reason} onChange={(e) => setA({ ...a, reason: e.target.value })} /></Field>
            </div>
        </Modal>
    );
};

// ── Activity log ────────────────────────────────────────────────
export const TicketingAuditLog = () => {
    const [p, setP] = usePeriod();
    const [q, setQ] = useState("");
    const [search, setSearch] = useState("");
    const log = useLoad(() => ticketingService.activityLog({ ...p, q: search }), [p.from, p.to, search]);
    return (
        <Card title="Activity log" actions={<Btn small kind="outline" disabled={!log.data?.length} onClick={() => log.data && downloadCsv(`activity-${p.from}-to-${p.to}.csv`, [["When", "Who", "What", "On", "Why"], ...log.data.map((e) => [new Date(e.at).toISOString(), e.by, e.action, e.target, e.reason ?? ""])])}><Download className="h-4 w-4" />Export CSV</Btn>}>
            <form onSubmit={(e) => { e.preventDefault(); setSearch(q); }}>
                <PeriodPicker value={p} onChange={setP}>
                    <Field label="Search" className="min-w-[220px] flex-1"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, ticket, action or reason" /></Field>
                    <Btn type="submit">Search</Btn>
                </PeriodPicker>
            </form>
            {log.loading && !log.data ? <Loading /> : log.error ? <ErrorNote message={log.error} onRetry={log.reload} /> : !log.data?.length ? <Empty>Nothing recorded for this search.</Empty> : (
                <Table head={["When", "Who", "What", "On", "Why"]}>
                    {log.data.map((e) => (
                        <tr key={e.id}>
                            <td className="whitespace-nowrap px-3 py-2">{dayTime(e.at)}</td>
                            <td className="px-3 py-2">{e.by}</td>
                            <td className="px-3 py-2">{e.action}</td>
                            <td className="px-3 py-2 font-mono text-xs">{e.target}</td>
                            <td className="px-3 py-2">{e.reason ?? "—"}</td>
                        </tr>
                    ))}
                </Table>
            )}
        </Card>
    );
};
