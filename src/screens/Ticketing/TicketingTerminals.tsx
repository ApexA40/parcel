/** Terminals of the bus company (operator admin US-01). */
import { useState } from "react";
import { Plus } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, Check, ErrorNote, Field, Input, Loading, Modal, Pill, Table, useLoad, useSubmit } from "../Fleet/fleetUi";
import { ticketingService, type TerminalInput } from "../../services/ticketingService";
import { terminalProblems, type Terminal } from "../../utils/ticketingRules";

const blank: TerminalInput = { name: "", code: "", town: "", region: "", phone: "", active: true };

export const TicketingTerminals = () => {
    const { data, error, loading, reload } = useLoad(ticketingService.listTerminals, []);
    const [editing, setEditing] = useState<Terminal | "new" | null>(null);

    return (
        <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
            <Card title="Terminals" actions={<Btn small onClick={() => setEditing("new")}><Plus className="h-4 w-4" />Add terminal</Btn>}>
                {loading && !data ? <Loading /> : error ? <ErrorNote message={error} onRetry={reload} /> : (
                    <Table head={["Code", "Terminal", "Town", "Region", "Phone", "Status", ""]}>
                        {data!.map((t) => (
                            <tr key={t.id}>
                                <td className="px-3 py-2 font-mono text-xs">{t.code}</td>
                                <td className="px-3 py-2">{t.name}</td>
                                <td className="px-3 py-2">{t.town}</td>
                                <td className="px-3 py-2">{t.region}</td>
                                <td className="px-3 py-2">{t.phone ?? "—"}</td>
                                <td className="px-3 py-2">{t.active ? <Pill tone="green">Open</Pill> : <Pill>Closed</Pill>}</td>
                                <td className="px-3 py-2 text-right"><Btn small kind="ghost" onClick={() => setEditing(t)}>Edit<span className="sr-only"> {t.name}</span></Btn></td>
                            </tr>
                        ))}
                    </Table>
                )}
            </Card>
            {editing && <TerminalForm terminal={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
        </div>
    );
};

const TerminalForm = ({ terminal, onClose, onSaved }: { terminal: Terminal | null; onClose: () => void; onSaved: () => void }) => {
    const [f, setF] = useState<TerminalInput>(terminal ? { name: terminal.name, code: terminal.code, town: terminal.town, region: terminal.region, phone: terminal.phone ?? "", active: terminal.active } : blank);
    const { busy, errors, setErrors, run } = useSubmit();
    const { showToast } = useToast();
    const set = <K extends keyof TerminalInput>(k: K, v: TerminalInput[K]) => setF((x) => ({ ...x, [k]: v }));
    const submit = async () => {
        // Check in the browser first for quick feedback; the server checks again.
        const e = terminalProblems(f);
        if (Object.keys(e).length) return setErrors(e);
        if (await run(() => ticketingService.saveTerminal(terminal?.id ?? null, f), showToast, "Terminal saved")) onSaved();
    };
    return (
        <Modal title={terminal ? `Edit ${terminal.name}` : "Add a terminal"} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy}>Save terminal</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name" error={errors.name} className="sm:col-span-2"><Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Accra (Kaneshie)" /></Field>
                <Field label="Code" error={errors.code} hint="2 to 4 letters, printed on tickets"><Input value={f.code} maxLength={4} onChange={(e) => set("code", e.target.value.toUpperCase())} /></Field>
                <Field label="Phone" error={errors.phone}><Input value={f.phone ?? ""} inputMode="tel" onChange={(e) => set("phone", e.target.value)} /></Field>
                <Field label="Town" error={errors.town}><Input value={f.town} onChange={(e) => set("town", e.target.value)} /></Field>
                <Field label="Region" error={errors.region}><Input value={f.region} onChange={(e) => set("region", e.target.value)} /></Field>
                <div className="sm:col-span-2"><Check checked={f.active} onChange={(v) => set("active", v)}>Open for business</Check></div>
            </div>
        </Modal>
    );
};
