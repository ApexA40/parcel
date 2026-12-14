/**
 * M&M's platform administration (platform admin US-01 to US-04): the bus companies on the platform, their
 * branding on tickets and the booking site, and the fees and shares used in every settlement.
 *
 * Only SUPER_ADMIN sees this page. It is the one place that looks across companies; everything else in the hub
 * is limited to the signed-in person's own company.
 */
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, ErrorNote, Field, Input, Loading, Modal, Pill, Select, Table, useLoad, useSubmit } from "../Fleet/fleetUi";
import { ticketingService, type OperatorInput, type OperatorRow } from "../../services/ticketingService";
import type { PlatformFees } from "../../utils/ticketingRules";

export const TicketingPlatform = () => {
    const list = useLoad(() => ticketingService.listOperators(), []);
    const [editing, setEditing] = useState<OperatorRow | "new" | null>(null);
    return (
        <div className="space-y-4">
            <Card title="Bus companies" actions={<Btn small onClick={() => setEditing("new")}><Plus className="h-4 w-4" />Add bus company</Btn>}>
                {list.loading && !list.data ? <Loading /> : list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : (
                    <Table head={["Company", "Code", "Contact", "Terminals", "Buses", "Active staff", "Status", ""]}>
                        {list.data?.map((r) => (
                            <tr key={r.operator.id}>
                                <td className="px-3 py-2"><span className="mr-2 inline-block h-3 w-3 rounded-full align-middle" style={{ background: r.operator.brandColour ?? "#9ca3af" }} />{r.operator.name}</td>
                                <td className="px-3 py-2 font-mono">{r.operator.code}</td>
                                <td className="px-3 py-2">{r.operator.phone ?? "—"}{r.operator.email && <div className="text-xs text-[#6b7280]">{r.operator.email}</div>}</td>
                                <td className="px-3 py-2">{r.terminals}</td>
                                <td className="px-3 py-2">{r.buses}</td>
                                <td className="px-3 py-2">{r.staff}</td>
                                <td className="px-3 py-2"><Pill tone={r.operator.status === "ACTIVE" ? "green" : "red"}>{r.operator.status === "ACTIVE" ? "Active" : "Suspended"}</Pill></td>
                                <td className="px-3 py-2 text-right"><Btn small kind="outline" onClick={() => setEditing(r)}>Edit</Btn></td>
                            </tr>
                        ))}
                    </Table>
                )}
            </Card>
            <FeesCard />
            {editing && <OperatorDialog row={editing === "new" ? null : editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); list.reload(); }} />}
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

const FeesCard = () => {
    const fees = useLoad(() => ticketingService.getFees(), []);
    const [f, setF] = useState<PlatformFees | null>(null);
    useEffect(() => { if (fees.data) setF(fees.data); }, [fees.data]);
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    if (!f) return fees.error ? <ErrorNote message={fees.error} onRetry={fees.reload} /> : <Loading />;
    const num = (v: string) => (v === "" ? NaN : Number(v));
    const save = async () => { const r = await run(() => ticketingService.saveFees(f), showToast, "Fees saved. New settlements use them"); if (r) setF(r); };
    return (
        <Card title="Fees and shares">
            <form className="grid gap-3 p-4 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
                <Field label="M&M commission at the counter (%)" error={errors.mmCommissionPct}><Input type="number" step="0.1" value={f.terms.mmCommissionPct.COUNTER} onChange={(e) => setF({ ...f, terms: { ...f.terms, mmCommissionPct: { ...f.terms.mmCommissionPct, COUNTER: num(e.target.value) } } })} /></Field>
                <Field label="M&M commission online (%)"><Input type="number" step="0.1" value={f.terms.mmCommissionPct.ONLINE} onChange={(e) => setF({ ...f, terms: { ...f.terms, mmCommissionPct: { ...f.terms.mmCommissionPct, ONLINE: num(e.target.value) } } })} /></Field>
                <Field label="Online booking fee per seat (GHS)" hint="Paid by the passenger, kept by M&M" error={errors.onlineFeePerSeat}><Input type="number" step="0.5" value={f.onlineFeePerSeat} onChange={(e) => setF({ ...f, onlineFeePerSeat: num(e.target.value) })} /></Field>
                <Field label="Union levy per ticket (GHS)" error={errors.unionLevyPerTicket}><Input type="number" step="0.5" value={f.terms.unionLevyPerTicket} onChange={(e) => setF({ ...f, terms: { ...f.terms, unionLevyPerTicket: num(e.target.value) } })} /></Field>
                <Field label="Bus owner's share (%)" hint="Of what's left after commission and levy" error={errors.ownerSharePct}><Input type="number" step="1" value={f.terms.ownerSharePct} onChange={(e) => setF({ ...f, terms: { ...f.terms, ownerSharePct: num(e.target.value) } })} /></Field>
                <div className="flex items-end"><Btn type="submit" disabled={busy}>Save fees</Btn></div>
            </form>
        </Card>
    );
};
