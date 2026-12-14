/**
 * Sample-data answers for the Ticketing Hub (docs/TICKETING_BACKEND_HANDOVER.md), at /api-ticketing.
 *
 * One sample bus company with three terminals, three routes, two seat plans and four buses. The operator is
 * worked out from the caller's token, the way the real server must do it, so no request can ask for another
 * company's records.
 */
import { DEMO_ACCOUNTS } from "./mockData";
import {
    TICKETING_HUB_ROLES, buildLayout, rolesOf,
    type Fare, type Operator, type Route, type RouteStop, type SeatLayout, type Terminal, type TransportDriver, type Vehicle, type VehicleOwner,
} from "../utils/ticketingRules";

type Handler = (ctx: { params: URLSearchParams; body: any; match: RegExpMatchArray; config?: any }) => unknown;
type On = (method: string, pattern: RegExp, handler: Handler) => void;

const fail = (status: number, message: string, data?: Record<string, string>): never => { throw { status, message, data }; };

const DAY = 86_400_000;
const OP = "op-sample";

const operator: Operator = { id: OP, name: "Sample Express", code: "SEX", status: "ACTIVE", phone: "0302000000" };

const terminals: Terminal[] = [
    { id: "term-acc", operatorId: OP, name: "Accra (Kaneshie)", code: "ACC", town: "Accra", region: "Greater Accra", phone: "0302000001", active: true },
    { id: "term-ksi", operatorId: OP, name: "Kumasi (Asafo)", code: "KSI", town: "Kumasi", region: "Ashanti", phone: "0322000002", active: true },
    { id: "term-tdi", operatorId: OP, name: "Takoradi (Market Circle)", code: "TDI", town: "Takoradi", region: "Western", phone: "0312000003", active: true },
];

const s = (id: string, name: string, minutesFromStart: number, kind: RouteStop["kind"] = "BOTH", terminalId: string | null = null): RouteStop =>
    ({ id, name, kind, minutesFromStart, terminalId });

const routes: Route[] = [
    {
        id: "route-acc-ksi", operatorId: OP, code: "ACC-KSI", name: "Accra to Kumasi", distanceKm: 250, reportingMinutes: 30, bookingCutoffMinutes: 15, active: true,
        stops: [s("acc", "Accra (Kaneshie)", 0, "BOARDING", "term-acc"), s("nkw", "Nkawkaw", 120), s("ksi", "Kumasi (Asafo)", 270, "DROPPING", "term-ksi")],
    },
    {
        id: "route-acc-tdi", operatorId: OP, code: "ACC-TDI", name: "Accra to Takoradi", distanceKm: 230, reportingMinutes: 30, bookingCutoffMinutes: 15, active: true,
        stops: [s("acc", "Accra (Kaneshie)", 0, "BOARDING", "term-acc"), s("kas", "Kasoa", 40), s("cc", "Cape Coast", 150), s("tdi", "Takoradi (Market Circle)", 240, "DROPPING", "term-tdi")],
    },
    {
        id: "route-ksi-tdi", operatorId: OP, code: "KSI-TDI", name: "Kumasi to Takoradi", distanceKm: 245, reportingMinutes: 20, bookingCutoffMinutes: 10, active: true,
        stops: [s("ksi", "Kumasi (Asafo)", 0, "BOARDING", "term-ksi"), s("tko", "Tarkwa", 200), s("tdi", "Takoradi (Market Circle)", 260, "DROPPING", "term-tdi")],
    },
];

/** Fares between every boarding and later dropping point, in GHS. */
const PRICES: Record<string, Record<string, number>> = {
    "route-acc-ksi": { "acc>nkw": 70, "acc>ksi": 150, "nkw>ksi": 85 },
    "route-acc-tdi": { "acc>kas": 25, "acc>cc": 95, "acc>tdi": 130, "kas>cc": 80, "kas>tdi": 115, "cc>tdi": 45 },
    "route-ksi-tdi": { "ksi>tko": 120, "ksi>tdi": 145, "tko>tdi": 40 },
};
const fares: Fare[] = Object.entries(PRICES).flatMap(([routeId, m]) =>
    Object.entries(m).map(([pair, amount]) => { const [fromStopId, toStopId] = pair.split(">"); return { routeId, fromStopId, toStopId, amount }; }));

const coach = buildLayout({ rows: 11, left: 2, right: 2, backRow: 5 });
const mini = buildLayout({ rows: 4, left: 2, right: 1, backRow: 3 });
const layouts: SeatLayout[] = [
    { id: "layout-coach-49", operatorId: OP, name: "Coach 2+2", numbering: "NUMBERED", ...coach },
    // Fill-and-go minibuses: passengers sit where they like, so tickets carry no seat number.
    { id: "layout-mini-15", operatorId: OP, name: "Minibus 2+1", numbering: "UNASSIGNED", ...mini },
];

const owners: VehicleOwner[] = [
    { id: "owner-1", operatorId: OP, name: "Sample Express (company-owned)", phone: "0302000000" },
    { id: "owner-2", operatorId: OP, name: "Kofi Agyeman", phone: "0244000011" },
];

const vehicles: Vehicle[] = [
    { id: "bus-1", operatorId: OP, regNumber: "GR 2451-24", make: "Yutong", model: "ZK6122", layoutId: "layout-coach-49", ownerId: "owner-1", cargoCapacityKg: 800, status: "ACTIVE" },
    { id: "bus-2", operatorId: OP, regNumber: "GR 7710-23", make: "Yutong", model: "ZK6122", layoutId: "layout-coach-49", ownerId: "owner-1", cargoCapacityKg: 800, status: "ACTIVE" },
    { id: "bus-3", operatorId: OP, regNumber: "AS 3302-22", make: "Toyota", model: "Hiace", layoutId: "layout-mini-15", ownerId: "owner-2", cargoCapacityKg: 150, status: "ACTIVE" },
    { id: "bus-4", operatorId: OP, regNumber: "WR 1188-21", make: "King Long", model: "XMQ6127", layoutId: "layout-coach-49", ownerId: "owner-2", cargoCapacityKg: 700, status: "OUT_OF_SERVICE" },
];

const drivers: TransportDriver[] = [
    { id: "driver-1", operatorId: OP, name: "Kwabena Ofori", phone: "0200000013", licenceNo: "DL-F-1022", licenceExpiry: Date.now() + 400 * DAY },
    { id: "driver-2", operatorId: OP, name: "Isaac Tetteh", phone: "0244000021", licenceNo: "DL-F-2290", licenceExpiry: Date.now() + 180 * DAY },
    { id: "driver-3", operatorId: OP, name: "Samuel Owusu", phone: "0244000022", licenceNo: "DL-E-0318", licenceExpiry: Date.now() + 25 * DAY },
    { id: "driver-4", operatorId: OP, name: "Joseph Annan", phone: "0244000023", licenceNo: "DL-F-0777", licenceExpiry: Date.now() + 700 * DAY },
];

/** Exposed so tests can look inside. */
export const ticketingState = { operator, terminals, routes, fares, layouts, owners, vehicles, drivers };

/** Which terminal each sample person works at. People not listed cover every terminal. */
const TERMINAL_OF_ROLE: Record<string, string> = { STATION_MASTER: "term-acc", TICKET_OFFICER: "term-acc", BOARDING_OFFICER: "term-acc", TRANSPORT_DRIVER: "term-acc" };

export const registerTicketing = (on: On) => {
    const BASE = "^/api-ticketing";
    const S = ticketingState;

    /** Who is calling, from the sample token "mock-token-<role>". The real server reads the operator from the token too. */
    const whoFrom = (config: any) => {
        const role = String(config?.headers?.Authorization ?? config?.headers?.get?.("Authorization") ?? "").replace(/^Bearer mock-token-/, "").toUpperCase();
        const main = role === "SUPERADMIN" ? "SUPER_ADMIN" : role;
        const acct = Object.values(DEMO_ACCOUNTS).find((a) => a.role.toUpperCase() === role);
        const roles = rolesOf({ role: main, roles: acct?.roles });
        if (!roles.some((r) => TICKETING_HUB_ROLES.includes(r))) fail(403, "The Ticketing Hub is for ticketing staff and administrators.");
        return { roles, terminalId: TERMINAL_OF_ROLE[main] ?? null };
    };

    on("get", new RegExp(`${BASE}/me$`), ({ config }) => {
        const who = whoFrom(config);
        return { operator: S.operator, terminal: S.terminals.find((t) => t.id === who.terminalId) ?? null, roles: who.roles };
    });
    on("get", new RegExp(`${BASE}/summary$`), ({ config }) => {
        whoFrom(config);
        const active = S.vehicles.filter((v) => v.status === "ACTIVE");
        return {
            terminals: S.terminals.filter((t) => t.active).length,
            routes: S.routes.filter((r) => r.active).length,
            vehicles: active.length,
            seats: active.reduce((n, v) => n + (S.layouts.find((l) => l.id === v.layoutId)?.capacity ?? 0), 0),
            drivers: S.drivers.length,
        };
    });
    on("get", new RegExp(`${BASE}/terminals$`), ({ config }) => { whoFrom(config); return S.terminals; });
    on("get", new RegExp(`${BASE}/routes$`), ({ config }) => { whoFrom(config); return S.routes; });
    on("get", new RegExp(`${BASE}/fares$`), ({ params, config }) => {
        whoFrom(config);
        const routeId = params.get("routeId");
        if (!routeId) fail(400, "Say which route.", { routeId: "Required" });
        if (!S.routes.some((r) => r.id === routeId)) fail(404, "That route doesn't exist.");
        return S.fares.filter((f) => f.routeId === routeId);
    });
    on("get", new RegExp(`${BASE}/seat-layouts$`), ({ config }) => { whoFrom(config); return S.layouts; });
    on("get", new RegExp(`${BASE}/vehicles$`), ({ config }) => { whoFrom(config); return S.vehicles; });
    on("get", new RegExp(`${BASE}/vehicle-owners$`), ({ config }) => { whoFrom(config); return S.owners; });
    on("get", new RegExp(`${BASE}/drivers$`), ({ config }) => { whoFrom(config); return S.drivers; });
};
