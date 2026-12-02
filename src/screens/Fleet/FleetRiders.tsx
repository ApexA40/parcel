import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import fleetService, { type Observation } from "../../services/fleetService";
import { DAY_MS, RISKY_HABITS, riderScore, type RiskyHabit } from "../../utils/fleetRules";
import { useFleet } from "./FleetHub";
import { Btn, Card, Empty, ErrorNote, Field, Loading, Modal, Pill, Select, Table, TextArea, day, label, useLoad, useSubmit } from "./fleetUi";

const ACTIONS: { key: Observation["action"]; label: string }[] = [
    { key: "COACHED", label: "Coached" }, { key: "WARNING", label: "Warning given" }, { key: "DISCIPLINE", label: "Disciplinary action" }, { key: "NOT_DISPATCHED", label: "Not dispatched until corrected" },
];
const bandTone = (b: string) => (b === "Excellent" ? "green" : b === "Good" ? "blue" : b === "Needs coaching" ? "amber" : "red") as "green" | "blue" | "amber" | "red";

export const FleetRiders = () => {
    const { officeId } = useFleet();
    const [days, setDays] = useState(30);
    const to = useMemo(() => Date.now(), [days]); // eslint-disable-line react-hooks/exhaustive-deps
    const perf = useLoad(() => fleetService.riderPerformance({ from: to - days * DAY_MS, to, officeId }), [to, days, officeId]);
    const obs = useLoad(() => fleetService.listObservations({ officeId }), [officeId]);
    const [open, setOpen] = useState<string | null>(null);
    const [adding, setAdding] = useState<string | null | "">(null);
    const rows = (perf.data ?? []).map((m) => ({ m, s: riderScore(m) })).sort((a, b) => b.s.total - a.s.total);
    const sel = rows.find((r) => r.m.riderId === open);

    return (
        <div className="space-y-4">
            <Card title="Rider scorecard (out of 100)" actions={<select value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-8 rounded-lg border border-[#d1d1d1] px-2 text-xs"><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select>}>
                <p className="border-b px-4 py-2 text-xs text-[#6b7280]">Deliveries, cash, safety, inspections, vehicle care and fuel together. A rider with a serious risky habit can't score above 60, however many parcels they deliver. Complaints and punctuality are left out until those are recorded in ParcelFlow.</p>
                {perf.loading && !perf.data ? <Loading /> : perf.error ? <ErrorNote message={perf.error} onRetry={perf.reload} /> : rows.length === 0 ? <Empty>No riders.</Empty> : (
                    <Table head={["Rider", "Score", "Deliveries", "Cash", "Safety", "Inspections", "Vehicle care", "Fuel", ""]}>
                        {rows.map(({ m, s }) => {
                            const part = (k: string) => s.parts.find((p) => p.key === k)!;
                            const cell = (k: string) => { const p = part(k); return <td className="px-3 py-2" title={p.detail}>{p.score == null ? "—" : `${p.score}/${p.max}`}</td>; };
                            return (
                                <tr key={m.riderId} className="cursor-pointer hover:bg-gray-50" onClick={() => setOpen(m.riderId)}>
                                    <td className="px-3 py-2 font-medium">{m.riderName}</td>
                                    <td className="px-3 py-2"><span className="text-base font-semibold">{s.total}</span> <Pill tone={bandTone(s.band)}>{s.band}</Pill>{s.capped && <div className="text-xs text-red-700">Capped: risky habit</div>}</td>
                                    {cell("delivery")}{cell("cash")}{cell("safety")}{cell("inspection")}{cell("care")}{cell("fuel")}
                                    <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}><Btn small kind="ghost" onClick={() => setAdding(m.riderId)}>Record</Btn></td>
                                </tr>
                            );
                        })}
                    </Table>
                )}
            </Card>

            <Card title="Risky habits & coaching log" actions={<Btn small onClick={() => setAdding("")}><Plus className="h-4 w-4" />Record observation</Btn>}>
                {obs.loading && !obs.data ? <Loading /> : (obs.data ?? []).length === 0 ? <Empty>Nothing recorded.</Empty> : (
                    <Table head={["Date", "Rider", "Habit", "What was seen", "Action", "By"]}>
                        {(obs.data ?? []).map((o) => (
                            <tr key={o.id}><td className="px-3 py-2">{day(o.at)}</td><td className="px-3 py-2">{o.riderName}</td><td className="px-3 py-2"><Pill tone={RISKY_HABITS.find((h) => h.key === o.habit)?.serious ? "red" : "amber"}>{RISKY_HABITS.find((h) => h.key === o.habit)?.label}</Pill></td><td className="max-w-sm px-3 py-2">{o.note}</td><td className="px-3 py-2">{ACTIONS.find((a) => a.key === o.action)?.label}</td><td className="px-3 py-2 text-xs">{o.byName}</td></tr>
                        ))}
                    </Table>
                )}
            </Card>

            {sel && (
                <Modal title={`${sel.m.riderName} · ${sel.s.total}/100`} subtitle={`${sel.s.band}${sel.s.capped ? " (capped at 60 for a serious risky habit)" : ""} · scored out of the ${sel.s.measuredMax} points measured, scaled to 100`} onClose={() => setOpen(null)}
                    footer={<Btn onClick={() => { setAdding(sel.m.riderId); setOpen(null); }}>Record observation</Btn>}>
                    <ul className="space-y-2 text-sm">
                        {sel.s.parts.map((p) => (
                            <li key={p.key}>
                                <div className="flex justify-between"><span className="font-medium">{p.label}</span><span>{p.score == null ? "not measured" : `${p.score} / ${p.max}`}</span></div>
                                {p.score != null && <div className="mt-1 h-1.5 rounded bg-gray-100"><div className="h-1.5 rounded bg-[#ea690c]" style={{ width: `${(p.score / p.max) * 100}%` }} /></div>}
                                <div className="text-xs text-[#6b7280]">{p.detail}</div>
                            </li>
                        ))}
                    </ul>
                    <div className="mt-4 text-sm font-medium">Observations</div>
                    {(obs.data ?? []).filter((o) => o.riderId === sel.m.riderId).map((o) => <p key={o.id} className="text-xs">{day(o.at)} · {label(o.habit)}: {o.note} ({ACTIONS.find((a) => a.key === o.action)?.label})</p>)}
                </Modal>
            )}
            {adding !== null && <AddObservation riderId={adding || undefined} onClose={() => setAdding(null)} onSaved={() => { setAdding(null); obs.reload(); perf.reload(); }} />}
        </div>
    );
};

const AddObservation = ({ riderId, onClose, onSaved }: { riderId?: string; onClose: () => void; onSaved: () => void }) => {
    const { showToast } = useToast();
    const { riders } = useFleet();
    const { busy, errors, run } = useSubmit();
    const [rid, setRid] = useState(riderId ?? "");
    const [habit, setHabit] = useState<RiskyHabit>("SPEEDING");
    const [note, setNote] = useState("");
    const [action, setAction] = useState<Observation["action"]>("COACHED");
    const h = RISKY_HABITS.find((x) => x.key === habit)!;
    const save = async () => { if (await run(() => fleetService.addObservation(rid, { habit, note, action, at: Date.now() }), showToast, "Recorded")) onSaved(); };
    return (
        <Modal title="Record a risky habit or coaching" onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={save} disabled={busy || !rid}>Save</Btn></>}>
            <div className="space-y-3">
                <Field label="Rider"><Select value={rid} onChange={(e) => setRid(e.target.value)}><option value="">Choose…</option>{riders.map((r) => <option key={r.riderId} value={r.riderId}>{r.riderName}</option>)}</Select></Field>
                <Field label="Habit" hint={`Required response: ${h.response}`}><Select value={habit} onChange={(e) => setHabit(e.target.value as RiskyHabit)}>{RISKY_HABITS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</Select></Field>
                <Field label="What was seen, when, where, and how you know" error={errors.note}><TextArea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
                <Field label="Action taken"><Select value={action} onChange={(e) => setAction(e.target.value as Observation["action"])}>{ACTIONS.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}</Select></Field>
                <p className="text-xs text-[#6b7280]">Disciplinary decisions follow the HR policy; this log is the evidence.</p>
            </div>
        </Modal>
    );
};
