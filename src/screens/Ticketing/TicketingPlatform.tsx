/**
 * M&M's platform administration (platform admin US-01 to US-04): the bus companies on the platform, their
 * branding on tickets and the booking site, each company's tickets and M&M's earnings, M&M's fees per company,
 * and each company's activity log.
 *
 * Only SUPER_ADMIN sees this page. It is the one place that looks across companies; everything else in the hub
 * is limited to the signed-in person's own company.
 */
import { useState } from "react";
import { Plus } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, ErrorNote, Field, Input, Loading, Modal, Pill, Select, Table, money, useLoad, useSubmit } from "../Fleet/fleetUi";
import { PeriodPicker, usePeriod } from "./TicketingFinance";
import { ticketingService, type OperatorInput, type OperatorRow } from "../../services/ticketingService";
import type { PlatformFees } from "../../utils/ticketingRules";

export const TicketingPlatform = () => {
    const [p, setP] = usePeriod();
    const list = useLoad(() => ticketingService.listOperators(p), [p.from, p.to]);
    const [editing, setEditing] = useState<OperatorRow | "new" | null>(null);
    const [feesOf, setFeesOf] = useState<OperatorRow | null>(null);
    const [logOf, setLogOf] = useState<OperatorRow | null>(null);
    const rows = list.data ?? [];
    const total = (k: "tickets" | "ticketMoney" | "mmEarnings") => rows.reduce((a, r) => a + r[k], 0);
    return (
        <div className="space-y-4">
            <Card title="Bus companies" actions={<Btn small onClick={() => setEditing("new")}><Plus className="h-4 w-4" />Add bus company</Btn>}>
                <PeriodPicker value={p} onChange={setP} />
                {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : (
                    <Table head={["Company", "Status", "Set-up", "Tickets", "Ticket money", "M&M earned", "M&M's fees", ""]}>
                        {rows.map((r) => (
                            <tr key={r.operator.id}>
                                <td className="px-3 py-2"><span className="mr-2 inline-block h-3 w-3 rounded-full align-middle" style={{ background: r.operator.brandColour ?? "#9ca3af" }} />{r.operator.name} <span className="font-mono text-xs text-[#6b7280]">{r.operator.code}</span>
                                    <div className="text-xs text-[#6b7280]">{r.operator.phone ?? ""}{r.operator.email ? ` · ${r.operator.email}` : ""}</div></td>
                                <td className="px-3 py-2"><Pill tone={r.operator.status === "ACTIVE" ? "green" : "red"}>{r.operator.status === "ACTIVE" ? "Active" : "Suspended"}</Pill></td>
                                <td className="px-3 py-2 text-xs">{r.terminals} terminals · {r.buses} buses · {r.staff} staff</td>
                                <td className="px-3 py-2">{r.tickets}</td>
                                <td className="px-3 py-2">{money(r.ticketMoney)}</td>
                                <td className="px-3 py-2">{money(r.mmEarnings)}</td>
                                <td className="px-3 py-2 text-xs">{r.fees.mmCommissionPct.COUNTER}% counter · {r.fees.mmCommissionPct.ONLINE}% online · {money(r.fees.onlineFeePerSeat)} a seat online</td>
                                <td className="whitespace-nowrap px-3 py-2 text-right">
                                    <Btn small kind="outline" onClick={() => setEditing(r)}>Edit</Btn>{" "}
                                    <Btn small kind="outline" onClick={() => setFeesOf(r)}>Fees</Btn>{" "}
                                    <Btn small kind="outline" onClick={() => setLogOf(r)}>Activity</Btn>
                                </td>
                            </tr>
                        ))}
                        {rows.length > 1 && <tr className="font-semibold"><td className="px-3 py-2" colSpan={3}>All companies</td><td className="px-3 py-2">{total("tickets")}</td><td className="px-3 py-2">{money(total("ticketMoney"))}</td><td className="px-3 py-2">{money(total("mmEarnings"))}</td><td colSpan={2} /></tr>}
                    </Table>
                )}
                <p className="px-4 pb-3 text-xs text-[#6b7280]">Tickets and money are paid fares in the period, less refunds. M&M earned is its commission plus online booking fees. Each company's admin sets its union levy and bus owners' share under Set-up, Policies.</p>
            </Card>
            {editing && <OperatorDialog row={editing === "new" ? null : editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); list.reload(); }} />}
            {feesOf && <FeesDialog row={feesOf} onClose={() => setFeesOf(null)} onDone={() => { setFeesOf(null); list.reload(); }} />}
            {logOf && <ActivityDialog row={logOf} onClose={() => setLogOf(null)} />}
        </div>
    );
};

const OperatorDialog = ({ row, onClose, onDone }: { row: OperatorRow | null; onClose: () => void; onDone: () => void }) => {
    const o = row?.operator;
    const [f, setF] = useState<OperatorInput>({ name: o?.name ?? "", code: o?.code ?? "", phone: o?.phone ?? "", email: o?.email ?? "", brandColour: o?.brandColour ?? "#0F766E", status: o?.status ?? "ACTIVE" });
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const save = async () => { if (await run(() => ticketingService.saveOperator(o?.id ?? null, f), showToast, o ? "Bus company saved" : "Bus company added")) onDone(); };
    const set = (k: keyof OperatorInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
    return (
        <Modal title={o ? `Edit ${o.name}` : "Add a bus company"} subtitle="Each bus company is a separate tenant: its staff only ever see their own records." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy}>Save</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name" error={errors.name} className="sm:col-span-2"><Input value={f.name} onChange={set("name")} /></Field>
                <Field label="Short code" hint="2 to 5 letters" error={errors.code}><Input value={f.code} onChange={set("code")} className="uppercase" /></Field>
                <Field label="Status" error={errors.status}><Select value={f.status} onChange={set("status")}><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended: no sales, no online booking</option></Select></Field>
                <Field label="Phone" error={errors.phone}><Input value={f.phone ?? ""} onChange={set("phone")} /></Field>
                <Field label="Email" error={errors.email}><Input type="email" value={f.email ?? ""} onChange={set("email")} /></Field>
                <Field label="Brand colour" hint="On tickets and the booking site" error={errors.brandColour}>
                    <div className="mt-1 flex items-center gap-2"><input type="color" aria-label="Pick brand colour" value={f.brandColour ?? "#0F766E"} onChange={set("brandColour")} className="h-10 w-12 rounded border" /><Input value={f.brandColour ?? ""} onChange={set("brandColour")} className="mt-0" /></div>
                </Field>
            </div>
        </Modal>
    );
};

/** M&M's fees are agreed with each company separately (platform US-02), so they're set per company. */
const FeesDialog = ({ row, onClose, onDone }: { row: OperatorRow; onClose: () => void; onDone: () => void }) => {
    const [f, setF] = useState<PlatformFees>(structuredClone(row.fees));
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const num = (v: string) => (v === "" ? NaN : Number(v));
    const save = async () => { if (await run(() => ticketingService.saveFees(f, row.operator.id), showToast, "Fees saved. New settlements use them")) onDone(); };
    return (
        <Modal title={`M&M's fees for ${row.operator.name}`} subtitle="Saved statements keep the fees they used; new ones use these." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy}>Save fees</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-3">
                <Field label="M&M commission at the counter (%)" error={errors.mmCommissionPct}><Input type="number" step="0.1" value={f.mmCommissionPct.COUNTER} onChange={(e) => setF({ ...f, mmCommissionPct: { ...f.mmCommissionPct, COUNTER: num(e.target.value) } })} /></Field>
                <Field label="M&M commission online (%)"><Input type="number" step="0.1" value={f.mmCommissionPct.ONLINE} onChange={(e) => setF({ ...f, mmCommissionPct: { ...f.mmCommissionPct, ONLINE: num(e.target.value) } })} /></Field>
                <Field label="Online booking fee per seat (GHS)" hint="Paid by the passenger, kept by M&M" error={errors.onlineFeePerSeat}><Input type="number" step="0.5" value={f.onlineFeePerSeat} onChange={(e) => setF({ ...f, onlineFeePerSeat: num(e.target.value) })} /></Field>
            </div>
        </Modal>
    );
};

/** A company's activity log, so the platform can follow up on who did what (platform US-03). */
const ActivityDialog = ({ row, onClose }: { row: OperatorRow; onClose: () => void }) => {
    const log = useLoad(() => ticketingService.operatorActivity(row.operator.id), [row.operator.id]);
    return (
        <Modal wide title={`Activity at ${row.operator.name}`} subtitle="The latest 200 recorded actions" onClose={onClose}>
            {log.loading && !log.data ? <Loading /> : log.error ? <ErrorNote message={log.error} onRetry={log.reload} /> : !log.data?.length ? <p className="text-sm text-[#6b7280]">Nothing recorded yet.</p> : (
                <Table head={["When", "Who", "What", "On", "Why"]}>
                    {log.data.map((e) => <tr key={e.id}><td className="whitespace-nowrap px-3 py-1">{new Date(e.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</td><td className="px-3 py-1">{e.by}</td><td className="px-3 py-1">{e.action}</td><td className="px-3 py-1">{e.target}</td><td className="px-3 py-1">{e.reason ?? ""}</td></tr>)}
                </Table>
            )}
        </Modal>
    );
};
