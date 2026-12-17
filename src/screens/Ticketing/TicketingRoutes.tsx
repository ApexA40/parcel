/**
 * Routes, their stops, fares and departure schedules (operator admin US-03).
 */
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, Check, ErrorNote, Field, Input, Loading, Modal, Pill, Select, Table, money, useLoad, useSubmit } from "../Fleet/fleetUi";
import { ticketingService, type Result, type RouteInput, type ScheduleInput } from "../../services/ticketingService";
import {
    DAY_NAMES, fareFor, fareProblems, minutesLabel, routeEnds, routeProblems, scheduleProblems, travelPairs,
    type Fare, type Route, type Schedule, type StopKind, type Terminal, type Vehicle,
} from "../../utils/ticketingRules";

interface Data { routes: Route[]; fares: Fare[]; schedules: Schedule[]; terminals: Terminal[]; vehicles: Vehicle[] }

const loadAll = async (): Promise<Result<Data>> => {
    const [routes, schedules, terminals, vehicles] = await Promise.all([
        ticketingService.listRoutes(), ticketingService.listSchedules(), ticketingService.listTerminals(), ticketingService.listVehicles(),
    ]);
    if (!routes.success) return routes;
    if (!schedules.success) return schedules;
    if (!terminals.success) return terminals;
    if (!vehicles.success) return vehicles;
    const fares: Fare[] = [];
    for (const r of await Promise.all(routes.data.map((rt) => ticketingService.listFares(rt.id)))) {
        if (!r.success) return r;
        fares.push(...r.data);
    }
    return { success: true, data: { routes: routes.data, fares, schedules: schedules.data, terminals: terminals.data, vehicles: vehicles.data } };
};

export const TicketingRoutes = () => {
    const { data, error, loading, reload } = useLoad(loadAll, []);
    const [route, setRoute] = useState<Route | "new" | null>(null);
    const [faresFor, setFaresFor] = useState<Route | null>(null);
    const [schedule, setSchedule] = useState<Schedule | "new" | null>(null);

    if (loading && !data) return <div className="p-4 sm:p-6"><Loading /></div>;
    if (error || !data) return <div className="p-4 sm:p-6"><ErrorNote message={error ?? "Couldn't load the routes."} onRetry={reload} /></div>;
    const routeOf = (id: string) => data.routes.find((r) => r.id === id);
    const busOf = (id?: string | null) => data.vehicles.find((v) => v.id === id);

    return (
        <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
            <Card title="Routes" actions={<Btn small onClick={() => setRoute("new")}><Plus className="h-4 w-4" />Add route</Btn>}>
                <Table head={["Code", "Route", "Stops", "Journey", "Report", "Sales close", "Full fare", ""]}>
                    {data.routes.map((r) => {
                        const { from, to } = routeEnds(r);
                        const missing = Object.keys(fareProblems(r, Object.fromEntries(data.fares.filter((f) => f.routeId === r.id).map((f) => [`${f.fromStopId}>${f.toStopId}`, f.amount])))).length;
                        return (
                            <tr key={r.id}>
                                <td className="px-3 py-2 font-mono text-xs">{r.code}</td>
                                <td className="px-3 py-2">{r.name} {!r.active && <Pill>Not running</Pill>}</td>
                                <td className="px-3 py-2 text-xs text-[#4b5563]">{r.stops.map((s) => s.name).join(" → ")}</td>
                                <td className="px-3 py-2">{minutesLabel(to.minutesFromStart)}</td>
                                <td className="px-3 py-2">{minutesLabel(r.reportingMinutes)} before</td>
                                <td className="px-3 py-2">{minutesLabel(r.bookingCutoffMinutes)} before</td>
                                <td className="px-3 py-2">{money(fareFor(data.fares, r.id, from.id, to.id))} {missing > 0 && <Pill tone="red">{missing} fare{missing > 1 ? "s" : ""} missing</Pill>}</td>
                                <td className="whitespace-nowrap px-3 py-2 text-right">
                                    <Btn small kind="ghost" onClick={() => setFaresFor(r)}>Fares<span className="sr-only"> for {r.code}</span></Btn>
                                    <Btn small kind="ghost" onClick={() => setRoute(r)}>Edit<span className="sr-only"> {r.code}</span></Btn>
                                </td>
                            </tr>
                        );
                    })}
                </Table>
            </Card>

            <Card title="Departure schedules" actions={<Btn small kind="outline" onClick={() => setSchedule("new")}><Plus className="h-4 w-4" />Add schedule</Btn>}>
                <Table head={["Route", "Kind", "Time", "Days", "Usual bus", "", ""]}>
                    {[...data.schedules].sort((a, b) => a.departureTime.localeCompare(b.departureTime)).map((s) => (
                        <tr key={s.id}>
                            <td className="px-3 py-2">{routeOf(s.routeId)?.name}</td>
                            <td className="px-3 py-2">{s.kind === "SCHEDULED" ? "Fixed time" : <Pill tone="amber">Fill and go</Pill>}</td>
                            <td className="px-3 py-2 font-mono">{s.departureTime}{s.kind === "FILL_AND_GO" && <span className="font-sans text-xs text-[#6b7280]"> loading starts</span>}</td>
                            <td className="px-3 py-2">{s.days.length === 7 ? "Every day" : s.days.map((d) => DAY_NAMES[d]).join(", ")}</td>
                            <td className="px-3 py-2">{busOf(s.defaultVehicleId)?.regNumber ?? "—"}</td>
                            <td className="px-3 py-2">{!s.active && <Pill>Paused</Pill>}</td>
                            <td className="px-3 py-2 text-right"><Btn small kind="ghost" onClick={() => setSchedule(s)}>Edit<span className="sr-only"> {routeOf(s.routeId)?.code} {s.departureTime}</span></Btn></td>
                        </tr>
                    ))}
                </Table>
            </Card>

            {route && <RouteForm route={route === "new" ? null : route} terminals={data.terminals} onClose={() => setRoute(null)} onSaved={() => { setRoute(null); reload(); }} />}
            {faresFor && <FareForm route={faresFor} fares={data.fares} onClose={() => setFaresFor(null)} onSaved={() => { setFaresFor(null); reload(); }} />}
            {schedule && <ScheduleForm schedule={schedule === "new" ? null : schedule} routes={data.routes} vehicles={data.vehicles} onClose={() => setSchedule(null)} onSaved={() => { setSchedule(null); reload(); }} />}
        </div>
    );
};

type StopDraft = RouteInput["stops"][number];

const RouteForm = ({ route, terminals, onClose, onSaved }: { route: Route | null; terminals: Terminal[]; onClose: () => void; onSaved: () => void }) => {
    const [f, setF] = useState<RouteInput>(route
        ? { code: route.code, name: route.name, distanceKm: route.distanceKm, reportingMinutes: route.reportingMinutes, bookingCutoffMinutes: route.bookingCutoffMinutes, active: route.active, stops: route.stops.map((s) => ({ ...s })) }
        : { code: "", name: "", distanceKm: 0, reportingMinutes: 30, bookingCutoffMinutes: 15, active: true, stops: [
            { name: "", kind: "BOARDING", terminalId: null, minutesFromStart: 0 }, { name: "", kind: "DROPPING", terminalId: null, minutesFromStart: 60 }] });
    const { busy, errors, setErrors, run } = useSubmit();
    const { showToast } = useToast();
    const setStop = (i: number, patch: Partial<StopDraft>) => setF((x) => ({ ...x, stops: x.stops.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));
    const move = (i: number, d: -1 | 1) => setF((x) => {
        const stops = [...x.stops];
        [stops[i], stops[i + d]] = [stops[i + d], stops[i]];
        return { ...x, stops };
    });
    const addStop = () => setF((x) => {
        // A new stop goes in before the destination, halfway in time.
        const stops = [...x.stops];
        const last = stops[stops.length - 1], prev = stops[stops.length - 2];
        stops.splice(stops.length - 1, 0, { name: "", kind: "BOTH", terminalId: null, minutesFromStart: Math.round(((prev?.minutesFromStart ?? 0) + (last?.minutesFromStart ?? 60)) / 2) });
        return { ...x, stops };
    });
    const submit = async () => {
        const e = routeProblems({ ...f, stops: f.stops.map((s, i) => ({ ...s, id: s.id ?? `new-${i}` })) });
        if (Object.keys(e).length) return setErrors(e);
        if (await run(() => ticketingService.saveRoute(route?.id ?? null, f), showToast, "Route saved")) onSaved();
    };
    return (
        <Modal wide title={route ? `Edit ${route.code}` : "Add a route"} onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy}>Save route</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Code" error={errors.code}><Input value={f.code} placeholder="ACC-KSI" onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
                <Field label="Name" error={errors.name} className="sm:col-span-2"><Input value={f.name} placeholder="Accra to Kumasi" onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
                <Field label="Report before departure (min)" error={errors.reportingMinutes}><Input type="number" min={1} value={f.reportingMinutes} onChange={(e) => setF({ ...f, reportingMinutes: Number(e.target.value) })} /></Field>
                <Field label="Sales close before departure (min)" error={errors.bookingCutoffMinutes}><Input type="number" min={0} value={f.bookingCutoffMinutes} onChange={(e) => setF({ ...f, bookingCutoffMinutes: Number(e.target.value) })} /></Field>
                <Field label="Distance (km)"><Input type="number" min={0} value={f.distanceKm} onChange={(e) => setF({ ...f, distanceKm: Number(e.target.value) })} /></Field>
            </div>

            <h4 className="mt-5 text-sm font-semibold text-neutral-800">Stops, in travel order</h4>
            {errors.stops && <p className="mt-1 text-xs text-red-600" role="alert">{errors.stops}</p>}
            <ol className="mt-2 space-y-2">
                {f.stops.map((s, i) => (
                    <li key={i} className="grid grid-cols-12 items-end gap-2 rounded-lg border border-[#eef0f2] p-2">
                        <Field label={`Stop ${i + 1}`} className="col-span-12 sm:col-span-4"><Input value={s.name} onChange={(e) => setStop(i, { name: e.target.value })} /></Field>
                        <Field label="Passengers can" className="col-span-6 sm:col-span-3">
                            <Select value={s.kind} onChange={(e) => setStop(i, { kind: e.target.value as StopKind })}>
                                <option value="BOARDING">Get on only</option><option value="DROPPING">Get off only</option><option value="BOTH">Get on and off</option>
                            </Select>
                        </Field>
                        <Field label="Minutes from start" className="col-span-6 sm:col-span-2"><Input type="number" min={0} value={s.minutesFromStart} onChange={(e) => setStop(i, { minutesFromStart: Number(e.target.value) })} /></Field>
                        <Field label="Terminal" className="col-span-9 sm:col-span-2">
                            <Select value={s.terminalId ?? ""} onChange={(e) => setStop(i, { terminalId: e.target.value || null })}>
                                <option value="">Roadside</option>
                                {terminals.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}
                            </Select>
                        </Field>
                        <div className="col-span-3 flex justify-end gap-1 sm:col-span-1">
                            <button type="button" aria-label={`Move stop ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                            <button type="button" aria-label={`Move stop ${i + 1} down`} disabled={i === f.stops.length - 1} onClick={() => move(i, 1)} className="rounded p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                            <button type="button" aria-label={`Remove stop ${i + 1}`} disabled={f.stops.length <= 2} onClick={() => setF({ ...f, stops: f.stops.filter((_, j) => j !== i) })} className="rounded p-1 text-red-500 hover:bg-red-50 disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
                        </div>
                    </li>
                ))}
            </ol>
            <div className="mt-2 flex flex-wrap items-center gap-3">
                <Btn small kind="outline" onClick={addStop}><Plus className="h-4 w-4" />Add a stop</Btn>
                <Check checked={f.active} onChange={(v) => setF({ ...f, active: v })}>Route is running</Check>
            </div>
            {route && <p className="mt-3 text-xs text-[#6b7280]">Fares for stops you remove are dropped. Tickets already sold keep the price they were sold at.</p>}
        </Modal>
    );
};

/** One price for every pair of stops a passenger can travel between. */
const FareForm = ({ route, fares, onClose, onSaved }: { route: Route; fares: Fare[]; onClose: () => void; onSaved: () => void }) => {
    const pairs = travelPairs(route);
    const [amounts, setAmounts] = useState<Record<string, string>>(() =>
        Object.fromEntries(pairs.map(({ from, to }) => [`${from.id}>${to.id}`, String(fareFor(fares, route.id, from.id, to.id) ?? "")])));
    const { busy, errors, setErrors, run } = useSubmit();
    const { showToast } = useToast();
    const submit = async () => {
        const e = fareProblems(route, amounts);
        if (Object.keys(e).length) return setErrors(e);
        const nums = Object.fromEntries(Object.entries(amounts).map(([k, v]) => [k, Number(v)]));
        if (await run(() => ticketingService.saveFares(route.id, nums), showToast, "Fares saved")) onSaved();
    };
    return (
        <Modal title={`Fares: ${route.name}`} subtitle="In GHS, one way. New fares apply to tickets sold from now on." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy}>Save fares</Btn></>}>
            <div className="space-y-2">
                {pairs.map(({ from, to }) => {
                    const k = `${from.id}>${to.id}`;
                    return (
                        <Field key={k} label={`${from.name} → ${to.name}`} error={errors[k]}>
                            <Input type="number" min={0} step="0.5" value={amounts[k]} onChange={(e) => setAmounts({ ...amounts, [k]: e.target.value })} />
                        </Field>
                    );
                })}
            </div>
        </Modal>
    );
};

const ScheduleForm = ({ schedule, routes, vehicles, onClose, onSaved }: { schedule: Schedule | null; routes: Route[]; vehicles: Vehicle[]; onClose: () => void; onSaved: () => void }) => {
    const [f, setF] = useState<ScheduleInput>(schedule
        ? { routeId: schedule.routeId, kind: schedule.kind, departureTime: schedule.departureTime, days: schedule.days, defaultVehicleId: schedule.defaultVehicleId ?? null, active: schedule.active }
        : { routeId: "", kind: "SCHEDULED", departureTime: "07:00", days: [0, 1, 2, 3, 4, 5, 6], defaultVehicleId: null, active: true });
    const { busy, errors, setErrors, run } = useSubmit();
    const { showToast } = useToast();
    const toggleDay = (d: number) => setF((x) => ({ ...x, days: x.days.includes(d) ? x.days.filter((y) => y !== d) : [...x.days, d].sort() }));
    const submit = async () => {
        const e = scheduleProblems(f);
        if (Object.keys(e).length) return setErrors(e);
        if (await run(() => ticketingService.saveSchedule(schedule?.id ?? null, f), showToast, "Schedule saved")) onSaved();
    };
    return (
        <Modal title={schedule ? "Edit schedule" : "Add a schedule"} subtitle="Station masters create each day's trips from these." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn onClick={submit} disabled={busy}>Save schedule</Btn></>}>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Route" error={errors.routeId} className="sm:col-span-2">
                    <Select value={f.routeId} onChange={(e) => setF({ ...f, routeId: e.target.value })}>
                        <option value="">Pick a route</option>
                        {routes.map((r) => <option key={r.id} value={r.id}>{r.code}: {r.name}</option>)}
                    </Select>
                </Field>
                <Field label="Kind">
                    <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Schedule["kind"] })}>
                        <option value="SCHEDULED">Fixed departure time</option><option value="FILL_AND_GO">Fill and go (leaves when full)</option>
                    </Select>
                </Field>
                <Field label={f.kind === "SCHEDULED" ? "Departs at" : "Loading starts at"} error={errors.departureTime}>
                    <Input type="time" value={f.departureTime} onChange={(e) => setF({ ...f, departureTime: e.target.value })} />
                </Field>
                <fieldset className="sm:col-span-2">
                    <legend className="text-sm font-medium text-neutral-800">Days</legend>
                    <div className="mt-1 flex flex-wrap gap-3">{DAY_NAMES.map((n, d) => <Check key={n} checked={f.days.includes(d)} onChange={() => toggleDay(d)}>{n}</Check>)}</div>
                    {errors.days && <p className="mt-1 text-xs text-red-600">{errors.days}</p>}
                </fieldset>
                <Field label="Usual bus" error={errors.defaultVehicleId}>
                    <Select value={f.defaultVehicleId ?? ""} onChange={(e) => setF({ ...f, defaultVehicleId: e.target.value || null })}>
                        <option value="">Decide on the day</option>
                        {vehicles.filter((v) => v.status === "ACTIVE").map((v) => <option key={v.id} value={v.id}>{v.regNumber}</option>)}
                    </Select>
                </Field>
                <div className="flex items-end"><Check checked={f.active} onChange={(v) => setF({ ...f, active: v })}>Running</Check></div>
            </div>
        </Modal>
    );
};
