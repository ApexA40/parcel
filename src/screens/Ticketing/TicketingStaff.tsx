/**
 * Staff, their roles and terminals, and their access (operator admin US-01, US-02).
 * One person may hold several roles, except where that would let them check their own work.
 */
import { useState } from "react";
import { Plus } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, Check, ErrorNote, Field, Input, Loading, Modal, Pill, Select, Table, TextArea, useLoad, useSubmit } from "../Fleet/fleetUi";
import { ticketingService, type Result, type StaffInput } from "../../services/ticketingService";
import { TERMINAL_ROLES, TICKETING_ROLES, TICKETING_ROLE_LABEL, roleConflict, staffProblems, type StaffMember, type Terminal } from "../../utils/ticketingRules";

const loadAll = async (): Promise<Result<{ staff: StaffMember[]; terminals: Terminal[] }>> => {
    const [s, t] = await Promise.all([ticketingService.listStaff(), ticketingService.listTerminals()]);
    if (!s.success) return s;
    if (!t.success) return t;
    return { success: true, data: { staff: s.data, terminals: t.data } };
};

export const TicketingStaff = () => {
    const { data, error, loading, reload } = useLoad(loadAll, []);
    const [editing, setEditing] = useState<StaffMember | "new" | null>(null);
    const [switching, setSwitching] = useState<StaffMember | null>(null);
    const { showToast } = useToast();
    const { run } = useSubmit();

    if (loading && !data) return <div className="p-4 sm:p-6"><Loading /></div>;
    if (error || !data) return <div className="p-4 sm:p-6"><ErrorNote message={error ?? "Couldn't load the staff."} onRetry={reload} /></div>;
    const terminalOf = (id: string | null) => data.terminals.find((t) => t.id === id)?.name ?? "All terminals";

    const reset = async (m: StaffMember) => {
        const r = await run(() => ticketingService.resetStaffAccess(m.id), showToast);
        if (r) showToast(r.message, "success");
    };
    const switchOn = async (m: StaffMember) => { if (await run(() => ticketingService.setStaffActive(m.id, true), showToast, `${m.name} can sign in again`)) reload(); };

    return (
        <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
            <Card title="Ticketing staff" actions={<Btn small onClick={() => setEditing("new")}><Plus className="h-4 w-4" />Add staff</Btn>}>
                <Table head={["Name", "Phone", "Roles", "Terminal", "Account", ""]}>
                    {data.staff.map((m) => (
                        <tr key={m.id} className={m.active ? "" : "text-[#9ca3af]"}>
                            <td className="px-3 py-2">{m.name}</td>
                            <td className="px-3 py-2">{m.phone}</td>
                            <td className="px-3 py-2"><div className="flex flex-wrap gap-1">{m.roles.map((r) => <Pill key={r} tone="blue">{TICKETING_ROLE_LABEL[r] ?? r}</Pill>)}</div></td>
                            <td className="px-3 py-2">{terminalOf(m.terminalId)}</td>
                            <td className="px-3 py-2">{m.active ? <Pill tone="green">Active</Pill> : <Pill>Switched off</Pill>}</td>
                            <td className="whitespace-nowrap px-3 py-2 text-right">
                                <Btn small kind="ghost" onClick={() => setEditing(m)}>Edit<span className="sr-only"> {m.name}</span></Btn>
                                {m.active ? <>
                                    <Btn small kind="ghost" onClick={() => reset(m)}>Reset access<span className="sr-only"> for {m.name}</span></Btn>
                                    <Btn small kind="ghost" onClick={() => setSwitching(m)}>Switch off<span className="sr-only"> {m.name}</span></Btn>
                                </> : <Btn small kind="ghost" onClick={() => switchOn(m)}>Switch on<span className="sr-only"> {m.name}</span></Btn>}
                            </td>
                        </tr>
                    ))}
                </Table>
            </Card>
            {editing && <StaffForm member={editing === "new" ? null : editing} terminals={data.terminals} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
            {switching && <SwitchOff member={switching} onClose={() => setSwitching(null)} onDone={() => { setSwitching(null); reload(); }} />}
        </div>
    );
};

const StaffForm = ({ member, terminals, onClose, onSaved }: { member: StaffMember | null; terminals: Terminal[]; onClose: () => void; onSaved: () => void }) => {
    const [f, setF] = useState<StaffInput>(member
        ? { name: member.name, phone: member.phone, email: member.email ?? "", roles: member.roles, terminalId: member.terminalId }
        : { name: "", phone: "", email: "", roles: [], terminalId: null });
    const { busy, errors, setErrors, run } = useSubmit();
    const { showToast } = useToast();
    const toggle = (r: string) => setF((x) => ({ ...x, roles: x.roles.includes(r) ? x.roles.filter((y) => y !== r) : [...x.roles, r] }));
    const needsTerminal = f.roles.some((r) => TERMINAL_ROLES.includes(r));
    const conflict = roleConflict(f.roles);
    const submit = async () => {
        const e = staffProblems(f);
        if (Object.keys(e).length) return setErrors(e);
        if (await run(() => ticketingService.saveStaff(member?.id ?? null, { ...f, terminalId: needsTerminal ? f.terminalId : null }), showToast, "Staff saved")) onSaved();
    };
    return (
        <Modal title={member ? `Edit ${member.name}` : "Add staff"} subtitle="They sign in with this phone number." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy}>Save</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name" error={errors.name} className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
                <Field label="Phone" error={errors.phone}><Input value={f.phone} inputMode="tel" onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
                <Field label="Email (optional)" error={errors.email}><Input type="email" value={f.email ?? ""} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
                <fieldset className="sm:col-span-2">
                    <legend className="text-sm font-medium text-neutral-800">Roles</legend>
                    <div className="mt-1 grid gap-2 sm:grid-cols-2">
                        {TICKETING_ROLES.map((r) => <Check key={r} checked={f.roles.includes(r)} onChange={() => toggle(r)}>{TICKETING_ROLE_LABEL[r]}</Check>)}
                    </div>
                    {(errors.roles || conflict) && <p className="mt-1 text-xs text-red-600" role="alert">{conflict ?? errors.roles}</p>}
                </fieldset>
                {needsTerminal && (
                    <Field label="Terminal" error={errors.terminalId} className="sm:col-span-2">
                        <Select value={f.terminalId ?? ""} onChange={(e) => setF({ ...f, terminalId: e.target.value || null })}>
                            <option value="">Pick a terminal</option>
                            {terminals.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </Select>
                    </Field>
                )}
            </div>
        </Modal>
    );
};

/** Switching an account off needs a reason, which goes in the activity log. */
const SwitchOff = ({ member, onClose, onDone }: { member: StaffMember; onClose: () => void; onDone: () => void }) => {
    const [reason, setReason] = useState("");
    const { busy, errors, setErrors, run } = useSubmit();
    const { showToast } = useToast();
    const submit = async () => {
        if (!reason.trim()) return setErrors({ reason: "Say why the account is being switched off." });
        if (await run(() => ticketingService.setStaffActive(member.id, false, reason), showToast, `${member.name} can no longer sign in`)) onDone();
    };
    return (
        <Modal title={`Switch off ${member.name}?`} subtitle="They can't sign in until you switch the account on again. Their past sales stay." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn kind="danger" onClick={submit} disabled={busy}>Switch off</Btn></>}>
            <Field label="Reason" error={errors.reason}><TextArea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </Modal>
    );
};
