/**
 * Seat plans (operator admin US-04): numbered seating for coaches, or "sit anywhere" for fill-and-go minibuses.
 *
 * The editor works like a grid of toggles: tap a square to turn it from a seat into the aisle, then into empty
 * space, then back into a seat. Seats are numbered again after every change, front to back, left to right.
 */
import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, ErrorNote, Field, Input, Loading, Modal, Pill, Select, useLoad, useSubmit } from "../Fleet/fleetUi";
import { ticketingService, type Result } from "../../services/ticketingService";
import { buildLayout, layoutProblems, nextCellKind, renumber, type LayoutCell, type SeatLayout, type SeatNumbering, type Vehicle } from "../../utils/ticketingRules";
import { SeatPlan } from "./ticketingUi";

const loadAll = async (): Promise<Result<{ layouts: SeatLayout[]; vehicles: Vehicle[] }>> => {
    const [l, v] = await Promise.all([ticketingService.listLayouts(), ticketingService.listVehicles()]);
    if (!l.success) return l;
    if (!v.success) return v;
    return { success: true, data: { layouts: l.data, vehicles: v.data } };
};

export const TicketingSeatPlans = () => {
    const { data, error, loading, reload } = useLoad(loadAll, []);
    const [editing, setEditing] = useState<SeatLayout | "new" | null>(null);
    if (loading && !data) return <div className="p-4 sm:p-6"><Loading /></div>;
    if (error || !data) return <div className="p-4 sm:p-6"><ErrorNote message={error ?? "Couldn't load the seat plans."} onRetry={reload} /></div>;
    const usedBy = (id: string) => data.vehicles.filter((v) => v.layoutId === id).length;

    return (
        <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
            <Card title="Seat plans" actions={<Btn small onClick={() => setEditing("new")}><Plus className="h-4 w-4" />New seat plan</Btn>}>
                <div className="grid gap-6 p-4 md:grid-cols-2 xl:grid-cols-3">
                    {data.layouts.map((l) => (
                        <div key={l.id} className="space-y-2">
                            <SeatPlan layout={l} />
                            <div className="flex items-center gap-2 text-xs text-[#6b7280]">
                                Used by {usedBy(l.id)} bus{usedBy(l.id) === 1 ? "" : "es"}
                                <Btn small kind="ghost" onClick={() => setEditing(l)}>{usedBy(l.id) ? "Copy" : "Edit"}<span className="sr-only"> {l.name}</span></Btn>
                            </div>
                        </div>
                    ))}
                </div>
            </Card>
            {editing && <PlanEditor layout={editing === "new" ? null : editing} inUse={editing !== "new" && usedBy(editing.id) > 0}
                onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
        </div>
    );
};

const PlanEditor = ({ layout, inUse, onClose, onSaved }: { layout: SeatLayout | null; inUse: boolean; onClose: () => void; onSaved: () => void }) => {
    // A plan that buses already use can't change, because sold tickets name its seats: copy it instead.
    const copying = !!layout && inUse;
    const [name, setName] = useState(layout ? (copying ? `${layout.name} (copy)` : layout.name) : "");
    const [numbering, setNumbering] = useState<SeatNumbering>(layout?.numbering ?? "NUMBERED");
    const [rows, setRows] = useState<LayoutCell[][]>(layout?.rows ?? buildLayout({ rows: 10, left: 2, right: 2, backRow: 5 }).rows);
    const [quick, setQuick] = useState({ rows: 10, left: 2, right: 2, backRow: 5 });
    const { busy, errors, setErrors, run } = useSubmit();
    const { showToast } = useToast();
    const width = Math.max(...rows.map((r) => r.length), 1);
    const capacity = rows.flat().filter((c) => c.kind === "SEAT").length;

    const tap = (i: number, j: number) => setRows((rs) => renumber(rs.map((row, a) => row.map((c, b) => {
        if (a !== i || b !== j) return c;
        const k = nextCellKind(c);
        return k === "SEAT" ? { kind: "SEAT", label: "" } : { kind: k };
    }))));
    const addRow = () => setRows((rs) => renumber([...rs.slice(0, -1), Array.from({ length: width }, (_, j) => rs[0]?.[j]?.kind === "AISLE" ? { kind: "AISLE" } : { kind: "SEAT", label: "" }) as LayoutCell[], ...rs.slice(-1)]));
    const removeRow = () => setRows((rs) => (rs.length > 1 ? renumber([...rs.slice(0, -2), ...rs.slice(-1)]) : rs));

    const submit = async () => {
        const e = layoutProblems({ name, rows });
        if (Object.keys(e).length) return setErrors(e);
        if (await run(() => ticketingService.saveLayout(copying ? null : layout?.id ?? null, { name, numbering, rows }), showToast, "Seat plan saved")) onSaved();
    };

    return (
        <Modal wide title={copying ? `Copy ${layout!.name}` : layout ? `Edit ${layout.name}` : "New seat plan"}
            subtitle={copying ? "Buses already use this plan, so changes are saved as a new plan." : "Tap a square to switch it between seat, aisle and empty space."}
            onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy}>Save seat plan</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name" error={errors.name}><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Coach 2+2" /></Field>
                <Field label="Seating">
                    <Select value={numbering} onChange={(e) => setNumbering(e.target.value as SeatNumbering)}>
                        <option value="NUMBERED">Numbered seats (picked when booking)</option>
                        <option value="UNASSIGNED">Sit anywhere (tickets carry no seat)</option>
                    </Select>
                </Field>
            </div>

            <details className="mt-3 rounded-lg border border-[#eef0f2] p-3">
                <summary className="cursor-pointer text-sm font-medium text-neutral-800">Start from a standard shape</summary>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <Field label="Rows"><Input type="number" min={1} max={20} value={quick.rows} onChange={(e) => setQuick({ ...quick, rows: Number(e.target.value) })} /></Field>
                    <Field label="Seats left of aisle"><Input type="number" min={0} max={3} value={quick.left} onChange={(e) => setQuick({ ...quick, left: Number(e.target.value) })} /></Field>
                    <Field label="Seats right of aisle"><Input type="number" min={0} max={3} value={quick.right} onChange={(e) => setQuick({ ...quick, right: Number(e.target.value) })} /></Field>
                    <Field label="Back row seats"><Input type="number" min={0} max={6} value={quick.backRow} onChange={(e) => setQuick({ ...quick, backRow: Number(e.target.value) })} /></Field>
                    <div className="flex items-end"><Btn small kind="outline" onClick={() => setRows(buildLayout(quick).rows)}>Use this shape</Btn></div>
                </div>
            </details>

            <div className="mt-4 flex flex-wrap items-center gap-2">
                <Pill tone="green">{capacity} seats</Pill>
                <Btn small kind="outline" onClick={addRow}><Plus className="h-4 w-4" />Row</Btn>
                <Btn small kind="outline" onClick={removeRow}><Minus className="h-4 w-4" />Row</Btn>
            </div>
            {errors.rows && <p className="mt-2 text-xs text-red-600" role="alert">{errors.rows}</p>}
            <div className="mt-3 inline-block rounded-lg border border-[#e5e7eb] bg-gray-50 p-3">
                <div className="mb-2 text-center text-[10px] uppercase tracking-wider text-[#6b7280]">Front</div>
                {rows.map((row, i) => (
                    <div key={i} className="mb-1 flex gap-1">
                        {row.map((c, j) => (
                            <button key={j} type="button" onClick={() => tap(i, j)}
                                aria-label={c.kind === "SEAT" ? `Seat ${c.label}, row ${i + 1}` : `${c.kind === "AISLE" ? "Aisle" : "Empty"}, row ${i + 1} place ${j + 1}`}
                                className={`flex h-8 w-8 items-center justify-center rounded text-[11px] font-medium ${c.kind === "SEAT" ? "border border-emerald-400 bg-white text-emerald-800" : c.kind === "AISLE" ? "border border-dashed border-gray-300 text-gray-400" : "border border-transparent bg-gray-100"}`}>
                                {c.kind === "SEAT" ? c.label : c.kind === "AISLE" ? "·" : ""}
                            </button>
                        ))}
                    </div>
                ))}
            </div>
        </Modal>
    );
};
