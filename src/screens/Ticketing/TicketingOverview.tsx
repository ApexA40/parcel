/**
 * Ticketing Hub, phase 1: what the bus company has set up (terminals, routes and fares, seat plans, buses).
 * Read-only for now; the operator administrator's editing screens arrive in phase 2.
 */
import { Card, ErrorNote, Loading, Pill, Stat, Table, label, money, statusTone, useLoad } from "../Fleet/fleetUi";
import { ticketingService, type Result, type TicketingMe, type TicketingSummary } from "../../services/ticketingService";
import {
    TICKETING_ROLE_LABEL, fareFor, minutesLabel, routeEnds,
    type Fare, type LayoutCell, type Route, type SeatLayout, type Terminal, type Vehicle,
} from "../../utils/ticketingRules";

interface Overview {
    me: TicketingMe;
    summary: TicketingSummary;
    terminals: Terminal[];
    routes: Route[];
    fares: Fare[];
    layouts: SeatLayout[];
    vehicles: Vehicle[];
}

/**
 * Loads everything the page shows at once (in parallel, like Future.wait in Dart). If any call fails, the page
 * shows that call's message. `if (!x.success) return x` narrows x to the failure case, so TypeScript knows the
 * rest of the function only sees successes.
 */
const loadAll = async (): Promise<Result<Overview>> => {
    const [me, summary, terminals, routes, layouts, vehicles] = await Promise.all([
        ticketingService.me(), ticketingService.summary(), ticketingService.listTerminals(),
        ticketingService.listRoutes(), ticketingService.listLayouts(), ticketingService.listVehicles(),
    ]);
    if (!me.success) return me;
    if (!summary.success) return summary;
    if (!terminals.success) return terminals;
    if (!routes.success) return routes;
    if (!layouts.success) return layouts;
    if (!vehicles.success) return vehicles;
    const fares: Fare[] = [];
    for (const r of await Promise.all(routes.data.map((rt) => ticketingService.listFares(rt.id)))) {
        if (!r.success) return r;
        fares.push(...r.data);
    }
    return { success: true, data: { me: me.data, summary: summary.data, terminals: terminals.data, routes: routes.data, fares, layouts: layouts.data, vehicles: vehicles.data } };
};

export const TicketingOverview = () => {
    const { data, error, loading, reload } = useLoad(loadAll, []);

    if (loading && !data) return <div className="p-4 sm:p-6"><Loading /></div>;
    if (error || !data) return <div className="p-4 sm:p-6"><ErrorNote message={error ?? "Couldn't load the Ticketing Hub."} onRetry={reload} /></div>;
    const { me, summary, terminals, routes, fares, layouts, vehicles } = data;
    const layoutOf = (id: string) => layouts.find((l) => l.id === id);

    return (
        <div className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">
            <div>
                <h1 className="text-xl font-semibold text-neutral-900">{me.operator.name}</h1>
                <p className="mt-1 text-sm text-[#6b7280]">
                    {me.terminal ? <>You work at <strong>{me.terminal.name}</strong>.</> : "You cover every terminal."}{" "}
                    Your roles: {me.roles.map((r) => TICKETING_ROLE_LABEL[r] ?? label(r)).join(", ")}.
                </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <Stat label="Terminals" value={summary.terminals} />
                <Stat label="Routes" value={summary.routes} />
                <Stat label="Buses in service" value={summary.vehicles} />
                <Stat label="Seats in service" value={summary.seats} />
                <Stat label="Drivers" value={summary.drivers} />
            </div>

            <Card title="Routes">
                <Table head={["Code", "Route", "Stops", "Journey", "Report before", "Sales close", "Full fare"]}>
                    {routes.map((r) => <RouteRow key={r.id} route={r} fares={fares} />)}
                </Table>
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Terminals">
                    <Table head={["Code", "Terminal", "Region", "Phone"]}>
                        {terminals.map((t) => (
                            <tr key={t.id}>
                                <td className="px-3 py-2 font-mono text-xs">{t.code}</td>
                                <td className="px-3 py-2">{t.name}</td>
                                <td className="px-3 py-2">{t.region}</td>
                                <td className="px-3 py-2">{t.phone ?? "—"}</td>
                            </tr>
                        ))}
                    </Table>
                </Card>
                <Card title="Buses">
                    <Table head={["Registration", "Bus", "Seat plan", "Cargo", "Status"]}>
                        {vehicles.map((v) => (
                            <tr key={v.id}>
                                <td className="px-3 py-2 font-mono text-xs">{v.regNumber}</td>
                                <td className="px-3 py-2">{v.make} {v.model}</td>
                                <td className="px-3 py-2">{layoutOf(v.layoutId)?.name ?? "—"} ({layoutOf(v.layoutId)?.capacity ?? 0} seats)</td>
                                <td className="px-3 py-2">{v.cargoCapacityKg} kg</td>
                                <td className="px-3 py-2"><Pill tone={statusTone(v.status)}>{label(v.status)}</Pill></td>
                            </tr>
                        ))}
                    </Table>
                </Card>
            </div>

            <Card title="Seat plans">
                <div className="grid gap-6 p-4 md:grid-cols-2">
                    {layouts.map((l) => <SeatPlan key={l.id} layout={l} />)}
                </div>
            </Card>
        </div>
    );
};

/** One route, with the end-to-end fare. */
const RouteRow = ({ route, fares }: { route: Route; fares: Fare[] }) => {
    const { from, to } = routeEnds(route);
    return (
        <tr>
            <td className="px-3 py-2 font-mono text-xs">{route.code}</td>
            <td className="px-3 py-2">{route.name}</td>
            <td className="px-3 py-2 text-xs text-[#4b5563]">{route.stops.map((s) => s.name).join(" → ")}</td>
            <td className="px-3 py-2">{minutesLabel(to.minutesFromStart)}</td>
            <td className="px-3 py-2">{minutesLabel(route.reportingMinutes)}</td>
            <td className="px-3 py-2">{minutesLabel(route.bookingCutoffMinutes)} before</td>
            <td className="px-3 py-2">{money(fareFor(fares, route.id, from.id, to.id))}</td>
        </tr>
    );
};

/** Draws a seat plan from the front of the bus: seats as numbered boxes, the aisle as a gap. */
const SeatPlan = ({ layout }: { layout: SeatLayout }) => (
    <figure>
        <figcaption className="mb-2 flex items-center gap-2 text-sm font-medium text-neutral-800">
            {layout.name}
            <Pill tone="gray">{layout.capacity} seats</Pill>
            <Pill tone={layout.numbering === "NUMBERED" ? "blue" : "amber"}>{layout.numbering === "NUMBERED" ? "Numbered seats" : "Sit anywhere"}</Pill>
        </figcaption>
        <div className="inline-block rounded-lg border border-[#e5e7eb] bg-gray-50 p-3" role="img" aria-label={`${layout.name}: ${layout.capacity} seats`}>
            <div className="mb-2 text-center text-[10px] uppercase tracking-wider text-[#6b7280]">Front</div>
            {layout.rows.map((row, i) => (
                <div key={i} className="mb-1 flex gap-1">
                    {row.map((c, j) => <Cell key={j} cell={c} />)}
                </div>
            ))}
        </div>
    </figure>
);

const Cell = ({ cell }: { cell: LayoutCell }) =>
    cell.kind === "SEAT"
        ? <div className="flex h-7 w-7 items-center justify-center rounded border border-emerald-300 bg-white text-[11px] font-medium text-emerald-800">{cell.label}</div>
        : <div className="h-7 w-7" />;
