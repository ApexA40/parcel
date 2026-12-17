/**
 * Sample-data answers for the Ticketing Hub (docs/TICKETING_BACKEND_HANDOVER.md), at /api-ticketing.
 *
 * One sample bus company with three terminals, three routes, two seat plans and four buses. The operator is
 * worked out from the caller's token, the way the real server must do it, so no request can ask for another
 * company's records.
 */
import { DEMO_ACCOUNTS } from "./mockData";
import {
    DEFAULT_POLICY, TERMINAL_ROLES, cashChange, changeAllowed, expectedCash, journeyOn, luggageCharge, passengerProblems, refundFor, salesClosedReason, shiftDifference, stopTime, TICKETING_HUB_ROLES, atTime, buildLayout, departureBlockers, holdExpired, licenceState, makeTicketRef, moveSeats, seatsFor, startOfDay, driverProblems, fareProblems, layoutProblems, normGhPhone, normRegNumber, ownerProblems,
    policyProblems, boardingRefusal, BOARDING_REFUSAL_TEXT, expectedDeparture, parseTicketCode, type BoardingRefusal, rolesOf, routeProblems, scheduleProblems, staffProblems, terminalProblems, travelPairs, vehicleProblems,
    type FieldRule, type Fare, type Operator, type Route, type RouteStop, type Schedule, type SeatLayout, type StaffMember, type Terminal, type TicketingPolicy,
    DEFAULT_FEES, cargoSpaceLeft, type CargoItem, feeProblems, operatorProblems, policySummary, type PlatformFees, reconcile, settlementLines, settlementTerms, type AuditEntry, type ProviderSettlement, type SettlementLine, type SettlementTerms,
    type TransportDriver, type Vehicle, type VehicleOwner, type Booking, type Trip, type Payment, type Transaction, type RefundRequest, type Luggage, type Shift, type TripOffer, type Passenger,
} from "../utils/ticketingRules";

type Handler = (ctx: { params: URLSearchParams; body: any; match: RegExpMatchArray; config?: any }) => unknown;
type On = (method: string, pattern: RegExp, handler: Handler) => void;

const fail = (status: number, message: string, data?: Record<string, string>): never => { throw { status, message, data }; };
const fields = (e: Record<string, string>) => { if (Object.keys(e).length) fail(400, "Check the highlighted fields", e); };
/** One field's problem, as an expression: `x ?? field("seat", "…")`. */
const field = (k: string, message: string): never => fail(400, "Check the highlighted fields", { [k]: message });

const DAY = 86_400_000;
const OP = "op-sample";

const operator: Operator = { id: OP, name: "Sample Express", code: "SEX", status: "ACTIVE", phone: "0302000000", email: "info@sample-express.example", brandColour: "#0F766E" };
/** A second bus company with nothing set up yet: the platform administrator's list has more than one tenant. */
const coastal: Operator = { id: "op-coastal", name: "Coastal Line", code: "CLN", status: "ACTIVE", phone: "0312000099", email: null, brandColour: "#1D4ED8" };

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

const schedules: Schedule[] = [
    { id: "sch-1", operatorId: OP, routeId: "route-acc-ksi", kind: "SCHEDULED", departureTime: "06:00", days: [0, 1, 2, 3, 4, 5, 6], defaultVehicleId: "bus-1", active: true },
    { id: "sch-2", operatorId: OP, routeId: "route-acc-ksi", kind: "SCHEDULED", departureTime: "14:00", days: [1, 2, 3, 4, 5], defaultVehicleId: "bus-2", active: true },
    { id: "sch-3", operatorId: OP, routeId: "route-acc-tdi", kind: "SCHEDULED", departureTime: "08:30", days: [0, 1, 2, 3, 4, 5, 6], defaultVehicleId: "bus-2", active: true },
    { id: "sch-4", operatorId: OP, routeId: "route-acc-tdi", kind: "FILL_AND_GO", departureTime: "05:30", days: [1, 2, 3, 4, 5, 6], defaultVehicleId: "bus-3", active: true },
];

/** The company's staff in the Ticketing Hub: the sample logins (0200000010 to 0200000015), plus a few more. */
const staff: StaffMember[] = [
    ...Object.entries(DEMO_ACCOUNTS).filter(([, a]) => TERMINAL_ROLES.includes(a.role) || ["FINANCE_OFFICER", "AUDITOR"].includes(a.role)).map(([phone, a], i) => ({
        id: `staff-${i + 1}`, operatorId: OP, name: a.name, phone, email: a.email, roles: [a.role, ...(a.roles ?? [])],
        terminalId: TERMINAL_ROLES.includes(a.role) ? "term-acc" : null, active: true,
    })),
    { id: "staff-20", operatorId: OP, name: "Grace Asamoah", phone: "0244000031", email: null, roles: ["TICKET_OFFICER"], terminalId: "term-ksi", active: true },
    { id: "staff-21", operatorId: OP, name: "Daniel Kumi", phone: "0244000032", email: null, roles: ["STATION_MASTER"], terminalId: "term-ksi", active: true },
    { id: "staff-22", operatorId: OP, name: "Mercy Otoo", phone: "0244000033", email: null, roles: ["BOARDING_OFFICER"], terminalId: "term-tdi", active: false },
];

/** Every bus company's records, kept apart the way the real server must keep tenants apart (platform US-04). */
const makeState = (op: Operator, d: { terminals: Terminal[]; routes: Route[]; fares: Fare[]; layouts: SeatLayout[]; owners: VehicleOwner[]; vehicles: Vehicle[]; drivers: TransportDriver[]; schedules: Schedule[]; staff: StaffMember[] }) => ({
    operator: op, ...d, policy: structuredClone(DEFAULT_POLICY) as TicketingPolicy,
    trips: [] as Trip[], bookings: [] as Booking[],
    payments: [] as Payment[], transactions: [] as Transaction[], refunds: [] as RefundRequest[], luggage: [] as Luggage[], shifts: [] as Shift[],
    // Finance and audit (phase 7)
    feed: [] as ProviderSettlement[],
    /** M&M's commission and booking fee for this company, set by the M&M platform administrator. The levy and owner share are in the policy. */
    fees: structuredClone(DEFAULT_FEES) as PlatformFees,
    audit: [] as AuditEntry[],
    /** How finance dealt with each reconciliation exception, by the exception's id. */
    resolved: {} as Record<string, { by: string; at: number; note: string; refundId?: string | null }>,
    statements: [] as SettlementStatement[],
});
type TenantState = ReturnType<typeof makeState>;
const EMPTY = () => ({ terminals: [], routes: [], fares: [], layouts: [], owners: [], vehicles: [], drivers: [], schedules: [], staff: [] });

/**
 * A second bus company, Coastal Line, with one route that shares its stop names with Sample Express, so a
 * passenger searching Accra to Kumasi can compare two companies (passenger US-02). Nobody on the sample logins
 * works for it, so staff screens never show its records.
 */
const CLN = coastal.id;
const coastalCoach = buildLayout({ rows: 9, left: 2, right: 2, backRow: 5 });
const coastalData = {
    terminals: [
        { id: "cln-term-kan", operatorId: CLN, name: "Coastal Line, Kaneshie", code: "KAN", town: "Accra", region: "Greater Accra", phone: "0312000099", active: true },
        { id: "cln-term-kej", operatorId: CLN, name: "Coastal Line, Kejetia", code: "KEJ", town: "Kumasi", region: "Ashanti", phone: "0312000098", active: true },
    ] as Terminal[],
    routes: [{
        id: "cln-route-acc-ksi", operatorId: CLN, code: "KAN-KEJ", name: "Accra to Kumasi", distanceKm: 250, reportingMinutes: 45, bookingCutoffMinutes: 20, active: true,
        stops: [s("acc", "Accra (Kaneshie)", 0, "BOARDING", "cln-term-kan"), s("ksi", "Kumasi (Asafo)", 285, "DROPPING", "cln-term-kej")],
    }] as Route[],
    fares: [{ routeId: "cln-route-acc-ksi", fromStopId: "acc", toStopId: "ksi", amount: 135 }] as Fare[],
    layouts: [{ id: "cln-layout-41", operatorId: CLN, name: "Coach 2+2 (41)", numbering: "NUMBERED", ...coastalCoach }] as SeatLayout[],
    owners: [{ id: "cln-owner-1", operatorId: CLN, name: "Coastal Line (company-owned)", phone: "0312000099" }] as VehicleOwner[],
    vehicles: [{ id: "cln-bus-1", operatorId: CLN, regNumber: "CR 4410-24", make: "Higer", model: "KLQ6129", layoutId: "cln-layout-41", ownerId: "cln-owner-1", cargoCapacityKg: 600, status: "ACTIVE" }] as Vehicle[],
    drivers: [{ id: "cln-driver-1", operatorId: CLN, name: "Ebo Quansah", phone: "0244000071", licenceNo: "DL-F-5510", licenceExpiry: Date.now() + 300 * DAY }] as TransportDriver[],
    schedules: [
        { id: "cln-sch-1", operatorId: CLN, routeId: "cln-route-acc-ksi", kind: "SCHEDULED", departureTime: "07:00", days: [0, 1, 2, 3, 4, 5, 6], defaultVehicleId: "cln-bus-1", active: true },
        { id: "cln-sch-2", operatorId: CLN, routeId: "cln-route-acc-ksi", kind: "SCHEDULED", departureTime: "16:00", days: [0, 1, 2, 3, 4, 5, 6], defaultVehicleId: "cln-bus-1", active: true },
    ] as Schedule[],
    staff: [] as StaffMember[],
};

const tenants: Record<string, TenantState> = {
    [OP]: makeState(operator, { terminals, routes, fares, layouts, owners, vehicles, drivers, schedules, staff }),
    [CLN]: makeState(coastal, coastalData),
};
tenants[CLN].fees = { mmCommissionPct: { COUNTER: 2.5, ONLINE: 4 }, onlineFeePerSeat: 2.5 };
tenants[CLN].policy.refundTiers = [{ minHoursBefore: 12, refundPercent: 80 }];
/** Shared by every tenant: the platform's list of companies, and the SMS the sample backend "sent". */
const shared = { operators: [operator, coastal] as Operator[], sms: [] as { to: string; text: string; at: number }[] };
type State = TenantState & typeof shared;
/** Whose records `S` reads and writes: the caller's company. Every request starts with Sample Express's, because every sample login works there. */
let current = OP;
const useTenant = (id: string) => { current = tenants[id] ? id : OP; };
const addTenant = (op: Operator) => { tenants[op.id] = makeState(op, EMPTY()); };

/** Exposed so tests can look inside: the current company's records, plus the shared ones. */
export const ticketingState = new Proxy({} as State, {
    get: (_, k: string) => (k in shared ? (shared as any)[k] : (tenants[current] as any)[k]),
    set: (_, k: string, v) => { if (k in shared) (shared as any)[k] = v; else (tenants[current] as any)[k] = v; return true; },
});

/** A saved settlement statement. Never changed once saved; a correction is a new statement. */
export interface SettlementStatement { id: string; number: string; from: number; to: number; createdAt: number; createdBy: string; gross: number; lines: SettlementLine[]; terms: SettlementTerms }

/** Which terminal each sample person works at. People not listed cover every terminal. */
const TERMINAL_OF_ROLE: Record<string, string> = { STATION_MASTER: "term-acc", TICKET_OFFICER: "term-acc", BOARDING_OFFICER: "term-acc", TRANSPORT_DRIVER: "term-acc" };

/**
 * The QR code on a ticket: the reference, the trip and a signature. The sample signature is a simple hash; the
 * real server must sign with a secret key (HMAC) so nobody can print a valid ticket themselves.
 */
export const signQr = (b: Pick<Booking, "ref" | "tripId">) => {
    const body = `${b.ref}.${b.tripId}`;
    let h = 2166136261;
    for (const ch of `${body}.sample-secret`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
    return `${body}.${h.toString(36)}`;
};

export const registerTicketing = (rawOn: On) => {
    // Each request starts in Sample Express's records; the public site switches to the company it's about.
    const on: On = (method, pattern, handler) => rawOn(method, pattern, (ctx) => { current = OP; return handler(ctx); });
    const BASE = "^/api-ticketing";
    const S = ticketingState;

    /** Who is calling, from the sample token "mock-token-<role>". The real server reads the operator from the token too. */
    const whoFrom = (config: any) => {
        const role = String(config?.headers?.Authorization ?? config?.headers?.get?.("Authorization") ?? "").replace(/^Bearer mock-token-/, "").toUpperCase();
        const main = role === "SUPERADMIN" ? "SUPER_ADMIN" : role;
        const acct = Object.values(DEMO_ACCOUNTS).find((a) => a.role.toUpperCase() === role);
        const roles = rolesOf({ role: main, roles: acct?.roles });
        if (!roles.some((r) => TICKETING_HUB_ROLES.includes(r))) fail(403, "The Ticketing Hub is for ticketing staff and administrators.");
        const acctName = acct?.name ?? (main === "ADMIN" ? "Abena Owusu" : main);
        return { roles, terminalId: TERMINAL_OF_ROLE[main] ?? null, isAdmin: roles.includes("ADMIN") || roles.includes("SUPER_ADMIN"), name: acctName, main };
    };
    /** Only the operator administrator changes the set-up (brief: operator admin US-01 to US-05). */
    const adminFrom = (config: any) => {
        const who = whoFrom(config);
        if (!who.isAdmin) fail(403, "Only the operator administrator can change the set-up.");
        return who;
    };
    let seq = 100;
    const newId = (p: string) => `${p}-${++seq}`;
    /** Records a sensitive action for the activity log (auditor US-02). */
    const audit = (by: string, action: string, target: string, reason?: string | null, terminalId?: string | null) =>
        S.audit.push({ id: newId("au"), at: Date.now(), by, action, target, reason: reason ?? null, terminalId: terminalId ?? null });
    const find = <T extends { id: string }>(list: T[], id: string, what: string) => list.find((x) => x.id === id) ?? fail(404, `That ${what} doesn't exist.`);
    const trim = (v: unknown) => (typeof v === "string" ? v.trim() : v);
    const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, trim(v)])) as T;
    /** Fills in an id when creating, or updates the record in place when editing. */
    const save = <T extends { id: string }>(list: T[], id: string | null, prefix: string, rec: Omit<T, "id">): T => {
        if (id) { const cur = find(list, id, prefix); Object.assign(cur, rec); return cur; }
        const made = { ...rec, id: newId(prefix) } as T;
        list.push(made);
        return made;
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

    // ── Phase 2: set-up by the operator administrator ──────────────
    const saveTerminal = (id: string | null, body: any, config: any) => {
        adminFrom(config);
        const t = clean({ name: body?.name, code: String(body?.code ?? "").toUpperCase(), town: body?.town, region: body?.region, phone: body?.phone || null, active: body?.active ?? true });
        fields(terminalProblems(t));
        if (S.terminals.some((x) => x.code === t.code && x.id !== id)) fields({ code: "Another terminal already uses this code." });
        return save(S.terminals, id, "term", { ...t, operatorId: S.operator.id, phone: t.phone ? normGhPhone(t.phone) : null });
    };
    on("post", new RegExp(`${BASE}/terminals$`), ({ body, config }) => saveTerminal(null, body, config));
    on("put", new RegExp(`${BASE}/terminals/([^/]+)$`), ({ match, body, config }) => saveTerminal(match[1], body, config));

    const saveOwner = (id: string | null, body: any, config: any) => {
        adminFrom(config);
        const o = clean({ name: body?.name, phone: body?.phone });
        fields(ownerProblems(o));
        return save(S.owners, id, "owner", { ...o, phone: normGhPhone(o.phone)!, operatorId: S.operator.id });
    };
    on("post", new RegExp(`${BASE}/vehicle-owners$`), ({ body, config }) => saveOwner(null, body, config));
    on("put", new RegExp(`${BASE}/vehicle-owners/([^/]+)$`), ({ match, body, config }) => saveOwner(match[1], body, config));

    const saveVehicle = (id: string | null, body: any, config: any) => {
        adminFrom(config);
        const v = clean({ regNumber: body?.regNumber, make: body?.make, model: body?.model, layoutId: body?.layoutId, ownerId: body?.ownerId || null, cargoCapacityKg: Number(body?.cargoCapacityKg ?? 0), status: body?.status === "OUT_OF_SERVICE" ? "OUT_OF_SERVICE" as const : "ACTIVE" as const });
        fields(vehicleProblems(v));
        const reg = normRegNumber(v.regNumber)!;
        if (S.vehicles.some((x) => x.regNumber === reg && x.id !== id)) fields({ regNumber: "Another bus already has this number plate." });
        if (!S.layouts.some((l) => l.id === v.layoutId)) fields({ layoutId: "That seat plan doesn't exist." });
        if (v.ownerId && !S.owners.some((o) => o.id === v.ownerId)) fields({ ownerId: "That owner doesn't exist." });
        return save(S.vehicles, id, "bus", { ...v, regNumber: reg, operatorId: S.operator.id });
    };
    on("post", new RegExp(`${BASE}/vehicles$`), ({ body, config }) => saveVehicle(null, body, config));
    on("put", new RegExp(`${BASE}/vehicles/([^/]+)$`), ({ match, body, config }) => saveVehicle(match[1], body, config));

    const saveDriver = (id: string | null, body: any, config: any) => {
        adminFrom(config);
        const d = clean({ name: body?.name, phone: body?.phone, licenceNo: String(body?.licenceNo ?? "").toUpperCase(), licenceExpiry: Number(body?.licenceExpiry) || 0 });
        fields(driverProblems(d));
        const phone = normGhPhone(d.phone)!;
        if (S.drivers.some((x) => x.phone === phone && x.id !== id)) fields({ phone: "Another driver already has this phone number." });
        return save(S.drivers, id, "driver", { ...d, phone, operatorId: S.operator.id });
    };
    on("post", new RegExp(`${BASE}/drivers$`), ({ body, config }) => saveDriver(null, body, config));
    on("put", new RegExp(`${BASE}/drivers/([^/]+)$`), ({ match, body, config }) => saveDriver(match[1], body, config));

    const saveRoute = (id: string | null, body: any, config: any) => {
        adminFrom(config);
        const stops: RouteStop[] = (Array.isArray(body?.stops) ? body.stops : []).map((st: any) => ({
            id: st?.id || newId("stop"), name: String(st?.name ?? "").trim(), kind: ["BOARDING", "DROPPING", "BOTH"].includes(st?.kind) ? st.kind : "BOTH",
            terminalId: st?.terminalId || null, minutesFromStart: Number(st?.minutesFromStart),
        }));
        const r = { code: String(body?.code ?? "").trim().toUpperCase(), name: String(body?.name ?? "").trim(), stops, distanceKm: Number(body?.distanceKm) || 0,
            reportingMinutes: Number(body?.reportingMinutes), bookingCutoffMinutes: Number(body?.bookingCutoffMinutes), active: body?.active ?? true };
        fields(routeProblems(r));
        if (S.routes.some((x) => x.code === r.code && x.id !== id)) fields({ code: "Another route already uses this code." });
        if (stops.some((st) => st.terminalId && !S.terminals.some((t) => t.id === st.terminalId))) fields({ stops: "A stop points at a terminal that doesn't exist." });
        const saved = save(S.routes, id, "route", { ...r, operatorId: S.operator.id });
        // Fares for stops that are gone, or pairs no longer travelled, are dropped.
        const pairs = new Set(travelPairs(saved).map((p) => `${p.from.id}>${p.to.id}`));
        for (let i = S.fares.length - 1; i >= 0; i--) if (S.fares[i].routeId === saved.id && !pairs.has(`${S.fares[i].fromStopId}>${S.fares[i].toStopId}`)) S.fares.splice(i, 1);
        return saved;
    };
    on("post", new RegExp(`${BASE}/routes$`), ({ body, config }) => saveRoute(null, body, config));
    on("put", new RegExp(`${BASE}/routes/([^/]+)$`), ({ match, body, config }) => saveRoute(match[1], body, config));

    /** Replaces every fare on a route at once, so prices never end up half-updated. Already issued tickets keep their price. */
    on("put", new RegExp(`${BASE}/fares$`), ({ params, body, config }) => {
        adminFrom(config);
        const route = find(S.routes, params.get("routeId") ?? "", "route");
        const amounts = (body?.amounts ?? {}) as Record<string, number>;
        fields(fareProblems(route, amounts));
        audit(whoFrom(config).name, "Changed fares", route.code);
        for (let i = S.fares.length - 1; i >= 0; i--) if (S.fares[i].routeId === route.id) S.fares.splice(i, 1);
        for (const { from, to } of travelPairs(route)) S.fares.push({ routeId: route.id, fromStopId: from.id, toStopId: to.id, amount: Math.round(Number(amounts[`${from.id}>${to.id}`]) * 100) / 100 });
        return S.fares.filter((f) => f.routeId === route.id);
    });

    on("get", new RegExp(`${BASE}/schedules$`), ({ config }) => { whoFrom(config); return S.schedules; });
    const saveSchedule = (id: string | null, body: any, config: any) => {
        adminFrom(config);
        const sc = { routeId: body?.routeId, kind: body?.kind === "FILL_AND_GO" ? "FILL_AND_GO" as const : "SCHEDULED" as const, departureTime: String(body?.departureTime ?? ""),
            days: [...new Set<number>((body?.days ?? []).map(Number).filter((d: number) => d >= 0 && d <= 6))].sort(), defaultVehicleId: body?.defaultVehicleId || null, active: body?.active ?? true };
        fields(scheduleProblems(sc));
        if (!S.routes.some((r) => r.id === sc.routeId)) fields({ routeId: "That route doesn't exist." });
        if (sc.defaultVehicleId && !S.vehicles.some((v) => v.id === sc.defaultVehicleId)) fields({ defaultVehicleId: "That bus doesn't exist." });
        return save(S.schedules, id, "sch", { ...sc, operatorId: S.operator.id });
    };
    on("post", new RegExp(`${BASE}/schedules$`), ({ body, config }) => saveSchedule(null, body, config));
    on("put", new RegExp(`${BASE}/schedules/([^/]+)$`), ({ match, body, config }) => saveSchedule(match[1], body, config));

    const saveLayout = (id: string | null, body: any, config: any) => {
        adminFrom(config);
        const rows = (Array.isArray(body?.rows) ? body.rows : []).map((row: any[]) => (Array.isArray(row) ? row : []).map((c: any) =>
            c?.kind === "SEAT" ? { kind: "SEAT" as const, label: String(c.label ?? "").trim() } : c?.kind === "AISLE" ? { kind: "AISLE" as const } : { kind: "EMPTY" as const }));
        const l = { name: String(body?.name ?? "").trim(), numbering: body?.numbering === "UNASSIGNED" ? "UNASSIGNED" as const : "NUMBERED" as const, rows };
        fields(layoutProblems(l));
        if (rows.some((row: any[]) => row.some((c: any) => c.kind === "SEAT" && !c.label))) fields({ rows: "Every seat needs a number." });
        // Tickets name seats by their label, so a plan buses already use can't be redrawn: save a new plan instead.
        if (id) {
            const used = S.vehicles.filter((v) => v.layoutId === id).length;
            if (used) fail(409, `${used === 1 ? "A bus uses" : `${used} buses use`} this seat plan, so it can't be changed. Save it as a new plan instead.`);
        }
        const capacity = rows.flat().filter((c: any) => c.kind === "SEAT").length;
        return save(S.layouts, id, "layout", { ...l, capacity, operatorId: S.operator.id });
    };
    on("post", new RegExp(`${BASE}/seat-layouts$`), ({ body, config }) => saveLayout(null, body, config));
    on("put", new RegExp(`${BASE}/seat-layouts/([^/]+)$`), ({ match, body, config }) => saveLayout(match[1], body, config));

    on("get", new RegExp(`${BASE}/policy$`), ({ config }) => { whoFrom(config); return S.policy; });
    on("put", new RegExp(`${BASE}/policy$`), ({ body, config }) => {
        adminFrom(config);
        const p = body as TicketingPolicy;
        if (!p?.refundTiers || !p?.onlineBooking || !p?.luggage || !p?.shares || !p?.passengerFields) fail(400, "Send the whole policy.");
        const rule = (v: unknown): FieldRule => (v === "REQUIRED" || v === "OPTIONAL" ? v : "OFF");
        const next: TicketingPolicy = {
            refundTiers: p.refundTiers.map((t) => ({ minHoursBefore: Number(t.minHoursBefore), refundPercent: Number(t.refundPercent) })),
            rescheduleUntilHours: Number(p.rescheduleUntilHours), rescheduleFee: Number(p.rescheduleFee),
            onlineBooking: { enabled: !!p.onlineBooking.enabled, holdMinutes: Number(p.onlineBooking.holdMinutes), maxSeatsPerBooking: Number(p.onlineBooking.maxSeatsPerBooking),
                defaultOnlineSharePercent: Number(p.onlineBooking.defaultOnlineSharePercent), allowFillAndGo: !!p.onlineBooking.allowFillAndGo },
            luggage: { freeKg: Number(p.luggage.freeKg), chargePerKg: Number(p.luggage.chargePerKg) },
            shares: { unionLevyPerTicket: Number(p.shares.unionLevyPerTicket), ownerSharePct: Number(p.shares.ownerSharePct) },
            passengerFields: { nextOfKinPhone: rule(p.passengerFields.nextOfKinPhone), idNumber: rule(p.passengerFields.idNumber), email: rule(p.passengerFields.email) },
        };
        fields(policyProblems(next));
        S.policy = next;
        audit(adminFrom(config).name, "Changed the ticketing policy", "Policy");
        return S.policy;
    });

    // Staff, roles and access (operator admin US-01, US-02)
    on("get", new RegExp(`${BASE}/staff$`), ({ config }) => { adminFrom(config); return S.staff; });
    const saveStaff = (id: string | null, body: any, config: any) => {
        adminFrom(config);
        const m = clean({ name: body?.name, phone: body?.phone, email: body?.email || null, roles: [...new Set<string>((body?.roles ?? []).map((r: string) => String(r).toUpperCase()))], terminalId: body?.terminalId || null });
        fields(staffProblems(m));
        const phone = normGhPhone(m.phone)!;
        if (S.staff.some((x) => x.phone === phone && x.id !== id)) fields({ phone: "Someone else already signs in with this phone number." });
        if (m.terminalId && !S.terminals.some((t) => t.id === m.terminalId)) fields({ terminalId: "That terminal doesn't exist." });
        const terminalId = m.roles.some((r) => TERMINAL_ROLES.includes(r)) ? m.terminalId : null;
        const active = id ? find(S.staff, id, "staff member").active : true;
        return save(S.staff, id, "staff", { ...m, phone, terminalId, active, operatorId: S.operator.id });
    };
    on("post", new RegExp(`${BASE}/staff$`), ({ body, config }) => saveStaff(null, body, config));
    on("put", new RegExp(`${BASE}/staff/([^/]+)$`), ({ match, body, config }) => saveStaff(match[1], body, config));
    on("post", new RegExp(`${BASE}/staff/([^/]+)/active$`), ({ match, body, config }) => {
        adminFrom(config);
        const m = find(S.staff, match[1], "staff member");
        if (typeof body?.active !== "boolean") fail(400, "Say whether the account is active.");
        if (!body.active && !String(body?.reason ?? "").trim()) fields({ reason: "Say why the account is being switched off." });
        m.active = body.active;
        audit(whoFrom(config).name, body.active ? "Switched an account on" : "Switched an account off", m.name, body?.reason);
        return m;
    });
    on("post", new RegExp(`${BASE}/staff/([^/]+)/reset-access$`), ({ match, config }) => {
        adminFrom(config);
        const m = find(S.staff, match[1], "staff member");
        if (!m.active) fail(409, "Switch the account on before resetting its access.");
        audit(whoFrom(config).name, "Reset sign-in access", m.name);
        return { message: `A new sign-in code was sent by SMS to ${m.phone.slice(0, 3)}••••${m.phone.slice(-3)}.` };
    });

    // ── Phase 3: trips, loading and the seat board (station master) ──
    const routeOf = (id: string) => S.routes.find((r) => r.id === id)!;
    const layoutOfBus = (vehicleId: string | null) => S.layouts.find((l) => l.id === S.vehicles.find((v) => v.id === vehicleId)?.layoutId);
    const journeyMs = (t: Trip) => (routeOf(t.routeId)?.stops[routeOf(t.routeId).stops.length - 1]?.minutesFromStart ?? 240) * 60_000;
    const log = (t: Trip, by: string, what: string, reason?: string | null) => t.history.push({ at: Date.now(), by, what, reason: reason ?? null });
    let refSeq = 70_000;
    const NAMES = ["Akua Mensah", "Kwesi Appiah", "Abena Ofori", "Yaw Asare", "Esi Quaye", "Kojo Frimpong", "Ama Darko", "Kofi Owusu", "Adjoa Boateng", "Kwame Nkansah", "Afua Sarpong", "Fiifi Annan"];

    /** Station masters, ticketing and boarding staff see their own terminal's trips; the others see every terminal. */
    const tripScope = (who: ReturnType<typeof whoFrom>) => (t: Trip) => !who.terminalId || t.terminalId === who.terminalId;
    const tripFor = (id: string, who: ReturnType<typeof whoFrom>) => {
        const t = find(S.trips, id, "trip");
        if (!tripScope(who)(t)) fail(403, "This trip belongs to another terminal.");
        return t;
    };
    /** Changing a trip: the station master of its terminal, or the administrator. */
    const masterFrom = (config: any) => {
        const who = whoFrom(config);
        if (!who.isAdmin && !who.roles.includes("STATION_MASTER")) fail(403, "Only the station master can change trips.");
        return who;
    };
    /** Holds lapse on their own; this runs before anything reads seats. */
    const expireHolds = (t: Trip, now = Date.now()) => {
        for (const seat of t.seats) {
            if (seat.state === "HELD" && seat.heldAt && holdExpired(seat.heldAt, now, S.policy.onlineBooking.holdMinutes)) {
                const b = S.bookings.find((x) => x.id === seat.bookingId);
                // A complimentary ticket waiting for the station master keeps its seat until decided.
                if (b?.paymentId && S.payments.find((p) => p.id === b.paymentId)?.approval?.status === "PENDING") continue;
                if (b) b.status = "CANCELLED";
                Object.assign(seat, { state: "AVAILABLE", bookingId: null, heldAt: null, channel: null });
            }
        }
    };
    const conflictsOf = (t: Trip) => S.bookings.filter((b) => b.tripId === t.id && b.issue && b.status !== "CANCELLED");

    const makeTrip = (p: { routeId: string; scheduleId?: string | null; kind: Trip["kind"]; departureAt: number; vehicleId: string | null; driverId?: string | null }, by: string): Trip => {
        const route = routeOf(p.routeId);
        const layout = layoutOfBus(p.vehicleId);
        const seats = layout ? seatsFor(layout) : [];
        const t: Trip = {
            id: newId("trip"), operatorId: S.operator.id, routeId: p.routeId, scheduleId: p.scheduleId ?? null, kind: p.kind, terminalId: route.stops[0].terminalId ?? "term-acc",
            departureAt: p.departureAt, delayMinutes: 0, vehicleId: p.vehicleId, driverId: p.driverId ?? null, status: "PLANNED", salesOpen: true,
            onlineSeats: Math.floor(seats.length * S.policy.onlineBooking.defaultOnlineSharePercent / 100), seats, queuePosition: null, history: [],
        };
        log(t, by, "Trip created");
        S.trips.push(t);
        return t;
    };

    /** Sample passengers so the seat board and manifest have something to show. */
    const seed = (t: Trip, sold: number, boarded: number, held: number) => {
        const route = routeOf(t.routeId);
        const from = route.stops[0], to = route.stops[route.stops.length - 1];
        const fare = S.fares.find((f) => f.routeId === route.id && f.fromStopId === from.id && f.toStopId === to.id)?.amount ?? 100;
        t.seats.slice(0, sold + held).forEach((seat, i) => {
            const isHeld = i >= sold;
            const b: Booking = {
                id: newId("bk"), ref: makeTicketRef(++refSeq), operatorId: S.operator.id, tripId: t.id, seatLabel: seat.label, fromStopId: from.id, toStopId: to.id,
                passenger: { name: NAMES[i % NAMES.length], phone: `024${String(5000000 + refSeq).slice(-7)}`, nextOfKinPhone: "0244000000" }, fare,
                status: isHeld ? "HELD" : i < boarded ? "BOARDED" : "CONFIRMED", channel: i % 3 === 0 ? "ONLINE" : "COUNTER",
                paymentMethod: isHeld ? null : i % 3 === 0 ? (i % 2 ? "MOMO" : "CARD") : i % 2 ? "MOMO" : "CASH", soldBy: i % 3 === 0 ? null : "Yaw Boakye", soldAt: Date.now() - (i + 1) * 600_000, printCount: isHeld ? 0 : 1,
            };
            if (!isHeld) b.qrCode = signQr(b);
            S.bookings.push(b);
            Object.assign(seat, { state: isHeld ? "HELD" : i < boarded ? "BOARDED" : "SOLD", bookingId: b.id, heldAt: isHeld ? Date.now() : null, channel: b.channel });
        });
    };

    const generate = (dayStart: number, terminalId: string | null, by: string) => {
        const weekday = new Date(dayStart).getDay();
        const made: Trip[] = [];
        for (const sc of S.schedules) {
            if (!sc.active || !sc.days.includes(weekday)) continue;
            const route = routeOf(sc.routeId);
            if (!route?.active || (terminalId && route.stops[0].terminalId !== terminalId)) continue;
            const departureAt = atTime(dayStart, sc.departureTime);
            if (S.trips.some((t) => t.scheduleId === sc.id && t.departureAt === departureAt)) continue;
            const bus = S.vehicles.find((v) => v.id === sc.defaultVehicleId && v.status === "ACTIVE") ?? null;
            const busy = bus && S.trips.some((t) => t.vehicleId === bus.id && t.status !== "CANCELLED" && Math.abs(t.departureAt - departureAt) < journeyMs(t));
            made.push(makeTrip({ routeId: sc.routeId, scheduleId: sc.id, kind: sc.kind, departureAt, vehicleId: busy ? null : bus?.id ?? null }, by));
        }
        // Fill-and-go buses load in the order they were queued.
        made.filter((t) => t.kind === "FILL_AND_GO").forEach((t, i) => { t.queuePosition = i + 1; });
        return made;
    };

    // Today's trips exist from the start, with passengers, so every screen has something to show.
    // Schedule trips earlier today have already run; three extra trips leave soon, so the demo works at any hour.
    {
        const now = Date.now();
        const today = startOfDay(now);
        for (const t of generate(today, null, "Sample data")) {
            if (t.departureAt > now) continue;
            const arrived = t.departureAt + journeyMs(t) < now;
            Object.assign(t, { status: arrived ? "ARRIVED" : "DEPARTED", salesOpen: false, driverId: t.driverId ?? "driver-3", departedAt: t.departureAt, arrivedAt: arrived ? t.departureAt + journeyMs(t) : null });
            t.vehicleId = null; t.seats = [];
            log(t, "Sample data", arrived ? "Arrived" : "Departed");
        }
        const minute = 60_000;
        const soon = (m: number) => Math.ceil((now + m * minute) / (5 * minute)) * 5 * minute;
        const t1 = makeTrip({ routeId: "route-acc-ksi", kind: "SCHEDULED", departureAt: soon(40), vehicleId: "bus-1", driverId: "driver-1" }, "Sample data");
        t1.status = "BOARDING";
        seed(t1, 30, 6, 2);
        // A parcel the Parcel Hub has already loaded, so the cargo manifest has something to show.
        t1.cargo = [{ ref: "MM-PCL-20417", description: "Carton of phone accessories", weightKg: 14, toStopId: "ksi", addedBy: "Parcel front desk", addedAt: now - 30 * minute }];
        const t3 = makeTrip({ routeId: "route-acc-tdi", kind: "SCHEDULED", departureAt: soon(120), vehicleId: "bus-2", driverId: "driver-2" }, "Sample data");
        seed(t3, 12, 0, 1);
        const t4 = makeTrip({ routeId: "route-acc-tdi", kind: "FILL_AND_GO", departureAt: soon(5), vehicleId: "bus-3", driverId: "driver-4" }, "Sample data");
        t4.queuePosition = 1;
        t4.onlineSeats = 0;
        seed(t4, 9, 0, 0);
        generate(today + 86_400_000, null, "Sample data");
    }
    // Coastal Line's trips, today and tomorrow, so the public site has two companies to compare.
    {
        useTenant(CLN);
        const now = Date.now();
        const today = startOfDay(now);
        for (const t of generate(today, null, "Sample data")) {
            if (t.departureAt > now) { seed(t, 14, 0, 0); continue; }
            Object.assign(t, { status: "ARRIVED", salesOpen: false, driverId: "cln-driver-1", departedAt: t.departureAt, arrivedAt: t.departureAt + journeyMs(t) });
        }
        for (const t of generate(today + 86_400_000, null, "Sample data")) seed(t, 6, 0, 0);
        // Their ticket money, so the platform page has figures for both companies.
        for (const b of S.bookings.filter((x) => x.status === "CONFIRMED" && x.soldAt)) {
            if (b.soldBy) b.soldBy = "Ekow Mensah"; // Coastal Line's own cashier, not Sample Express's
            S.transactions.push({ id: newId("tx"), operatorId: CLN, kind: "FARE", bookingRef: b.ref, amount: b.fare, method: b.paymentMethod ?? "CASH", at: b.soldAt!, by: b.soldBy ?? "Online", terminalId: "cln-term-kan", shiftId: null, paymentId: null });
        }
        useTenant(OP);
    }

    const tripView = (t: Trip) => {
        expireHolds(t);
        const route = routeOf(t.routeId);
        return {
            trip: t, route, vehicle: S.vehicles.find((v) => v.id === t.vehicleId) ?? null, driver: S.drivers.find((d) => d.id === t.driverId) ?? null,
            layout: layoutOfBus(t.vehicleId) ?? null,
            bookings: S.bookings.filter((b) => b.tripId === t.id && b.status !== "CANCELLED" || (b.tripId === t.id && b.issue)),
            conflicts: conflictsOf(t),
            blockers: departureBlockers(t, conflictsOf(t).filter((b) => b.issue === "NO_SEAT").length),
        };
    };

    /** Drivers see only their own trips, without passengers' phone numbers or payments (driver US-03). */
    const staffFrom = (config: any) => {
        const who = whoFrom(config);
        if (who.roles.every((r) => r === "TRANSPORT_DRIVER")) fail(403, "Drivers see their own trips under My trips.");
        return who;
    };
    on("get", new RegExp(`${BASE}/trips$`), ({ params, config }) => {
        const who = staffFrom(config);
        const date = params.get("date");
        const day = date ? new Date(`${date}T00:00:00`).getTime() : startOfDay(Date.now());
        const terminalId = params.get("terminalId");
        return S.trips
            .filter((t) => t.departureAt >= day && t.departureAt < day + 86_400_000 && tripScope(who)(t) && (!terminalId || t.terminalId === terminalId))
            .map((t) => { expireHolds(t); return { ...t, conflicts: conflictsOf(t).length }; })
            .sort((a, b) => a.departureAt - b.departureAt);
    });
    on("get", new RegExp(`${BASE}/trips/([^/]+)$`), ({ match, config }) => tripView(tripFor(match[1], staffFrom(config))));

    on("post", new RegExp(`${BASE}/trips/generate$`), ({ body, config }) => {
        const who = masterFrom(config);
        const date = String(body?.date ?? "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fields({ date: "Pick a date." });
        const day = new Date(`${date}T00:00:00`).getTime();
        if (day < startOfDay(Date.now())) fields({ date: "Trips can't be made for a past day." });
        return { created: generate(day, who.terminalId, who.name).length };
    });

    on("post", new RegExp(`${BASE}/trips$`), ({ body, config }) => {
        const who = masterFrom(config);
        const route = S.routes.find((r) => r.id === body?.routeId && r.active) ?? field("routeId", "Pick a running route.");
        if (who.terminalId && route.stops[0].terminalId !== who.terminalId) fields({ routeId: "This route doesn't start at your terminal." });
        const departureAt = Number(body?.departureAt);
        if (!(departureAt > Date.now())) fields({ departureAt: "Pick a time in the future." });
        const t = makeTrip({ routeId: route.id, kind: body?.kind === "FILL_AND_GO" ? "FILL_AND_GO" : "SCHEDULED", departureAt, vehicleId: null }, who.name);
        if (t.kind === "FILL_AND_GO") t.queuePosition = Math.max(0, ...S.trips.filter((x) => x.kind === "FILL_AND_GO" && x.terminalId === t.terminalId && x.queuePosition).map((x) => x.queuePosition!)) + 1;
        return tripView(t);
    });

    const assertOpen = (t: Trip) => { if (t.status === "DEPARTED" || t.status === "ARRIVED" || t.status === "CANCELLED") fail(409, `This trip is ${t.status.toLowerCase()} and can't be changed.`); };

    /** Assigns or replaces the bus and driver. A new bus keeps passengers on seats that still exist; the rest must be moved. */
    on("post", new RegExp(`${BASE}/trips/([^/]+)/assign$`), ({ match, body, config }) => {
        const who = masterFrom(config);
        const t = tripFor(match[1], who);
        assertOpen(t);
        if (body?.vehicleId !== undefined && body.vehicleId !== t.vehicleId) {
            const bus = S.vehicles.find((v) => v.id === body.vehicleId) ?? field("vehicleId", "Pick a bus.");
            if (bus.status !== "ACTIVE") fields({ vehicleId: "This bus is out of service." });
            const clash = S.trips.find((x) => x.id !== t.id && x.vehicleId === bus.id && x.status !== "CANCELLED" && x.status !== "ARRIVED" && Math.abs(x.departureAt - t.departureAt) < journeyMs(x));
            if (clash) fields({ vehicleId: `${bus.regNumber} is on the ${new Date(clash.departureAt).toTimeString().slice(0, 5)} ${routeOf(clash.routeId).code} trip at that time.` });
            const sold = t.seats.filter((x) => x.state !== "AVAILABLE" && x.state !== "BLOCKED").length;
            if (t.vehicleId && sold && !String(body?.reason ?? "").trim()) fields({ reason: "Say why the bus is being replaced. Passengers are already booked." });
            const { seats, conflicts } = moveSeats(t.seats, layoutOfBus(bus.id)!);
            for (const c of conflicts) {
                const b = S.bookings.find((x) => x.id === c.bookingId);
                if (!b) continue;
                // An unpaid hold on a seat that no longer exists just lapses; paid passengers must be moved.
                if (b.status === "HELD") b.status = "CANCELLED";
                else { b.seatLabel = null; b.issue = "NO_SEAT"; }
            }
            const prev = S.vehicles.find((v) => v.id === t.vehicleId)?.regNumber;
            t.seats = seats;
            t.vehicleId = bus.id;
            t.onlineSeats = Math.min(t.onlineSeats || Math.floor(seats.length * S.policy.onlineBooking.defaultOnlineSharePercent / 100), seats.length);
            log(t, who.name, prev ? `Bus changed from ${prev} to ${bus.regNumber}${conflicts.length ? `; ${conflicts.length} passenger(s) need a new seat` : ""}` : `Bus ${bus.regNumber} assigned`, body?.reason);
        }
        if (body?.driverId !== undefined && body.driverId !== t.driverId) {
            const d = S.drivers.find((x) => x.id === body.driverId) ?? field("driverId", "Pick a driver.");
            if (licenceState(d.licenceExpiry) === "EXPIRED") fields({ driverId: `${d.name}'s licence has expired.` });
            const clash = S.trips.find((x) => x.id !== t.id && x.driverId === d.id && x.status !== "CANCELLED" && x.status !== "ARRIVED" && Math.abs(x.departureAt - t.departureAt) < journeyMs(x));
            if (clash) fields({ driverId: `${d.name} is driving the ${new Date(clash.departureAt).toTimeString().slice(0, 5)} ${routeOf(clash.routeId).code} trip at that time.` });
            t.driverId = d.id;
            log(t, who.name, `Driver ${d.name} assigned`);
        }
        return tripView(t);
    });

    on("post", new RegExp(`${BASE}/trips/([^/]+)/sales$`), ({ match, body, config }) => {
        const who = masterFrom(config);
        const t = tripFor(match[1], who);
        assertOpen(t);
        if (typeof body?.open === "boolean" && body.open !== t.salesOpen) { t.salesOpen = body.open; log(t, who.name, body.open ? "Sales opened" : "Sales closed"); }
        if (body?.onlineSeats !== undefined) {
            const n = Number(body.onlineSeats);
            const soldOnline = t.seats.filter((x) => x.channel === "ONLINE" && x.state !== "AVAILABLE").length;
            if (!(n >= 0 && n <= t.seats.length)) fields({ onlineSeats: `Enter 0 to ${t.seats.length}.` });
            if (n < soldOnline) fields({ onlineSeats: `${soldOnline} seats are already sold online. You can't offer fewer.` });
            if (!S.policy.onlineBooking.enabled && n > 0) fields({ onlineSeats: "Online booking is switched off in the policies." });
            if (t.kind === "FILL_AND_GO" && !S.policy.onlineBooking.allowFillAndGo && n > 0) fields({ onlineSeats: "Fill-and-go trips can't be sold online under your policies." });
            if (n !== t.onlineSeats) { log(t, who.name, `Online seats changed from ${t.onlineSeats} to ${n}`); t.onlineSeats = n; }
        }
        return tripView(t);
    });

    on("post", new RegExp(`${BASE}/trips/([^/]+)/delay$`), ({ match, body, config }) => {
        const who = masterFrom(config);
        const t = tripFor(match[1], who);
        assertOpen(t);
        const minutes = Number(body?.minutes);
        const reason = String(body?.reason ?? "").trim();
        const e: Record<string, string> = {};
        if (!(minutes > 0 && minutes <= 24 * 60)) e.minutes = "Enter a delay from 1 minute to 24 hours.";
        if (!reason) e.reason = "Say why, for the passengers' message.";
        fields(e);
        t.delayMinutes += minutes;
        const notified = S.bookings.filter((b) => b.tripId === t.id && b.status === "CONFIRMED").length;
        log(t, who.name, `Delayed by ${minutes} min (${notified} passengers notified by SMS)`, reason);
        return { ...tripView(t), notified };
    });

    on("post", new RegExp(`${BASE}/trips/([^/]+)/cancel$`), ({ match, body, config }) => {
        const who = masterFrom(config);
        const t = tripFor(match[1], who);
        assertOpen(t);
        const reason = String(body?.reason ?? "").trim();
        if (!reason) fields({ reason: "Say why the trip is cancelled." });
        if (t.seats.some((x) => x.state === "BOARDED")) fail(409, "Passengers have boarded. Let them off and mark them as not boarded first.");
        t.status = "CANCELLED";
        t.salesOpen = false;
        // Every passenger is owed a full refund or a move to another trip; nothing is lost silently.
        let affected = 0;
        for (const b of S.bookings.filter((x) => x.tripId === t.id)) {
            if (b.status === "HELD") { b.status = "CANCELLED"; continue; }
            if (b.status === "CONFIRMED") { b.issue = "TRIP_CANCELLED"; b.refundDue = b.fare; affected++; }
        }
        log(t, who.name, `Trip cancelled; ${affected} passenger(s) to move or refund`, reason);
        return { ...tripView(t), affected };
    });

    on("post", new RegExp(`${BASE}/trips/([^/]+)/block-seat$`), ({ match, body, config }) => {
        const who = masterFrom(config);
        const t = tripFor(match[1], who);
        assertOpen(t);
        const seat = t.seats.find((x) => x.label === String(body?.label)) ?? fail(404, "That seat isn't on this bus.");
        if (body?.blocked) {
            if (seat.state !== "AVAILABLE") fail(409, "Only an empty seat can be blocked.");
            seat.state = "BLOCKED";
        } else {
            if (seat.state !== "BLOCKED") fail(409, "This seat isn't blocked.");
            seat.state = "AVAILABLE";
        }
        log(t, who.name, `Seat ${seat.label} ${body?.blocked ? "blocked" : "unblocked"}`, body?.reason);
        return tripView(t);
    });

    /** Moves a passenger to another seat, on this trip or another trip on the same route. */
    on("post", new RegExp(`${BASE}/bookings/([^/]+)/move$`), ({ match, body, config }) => {
        const who = masterFrom(config);
        const b = find(S.bookings, match[1], "booking");
        const from = tripFor(b.tripId, who);
        if (b.status !== "CONFIRMED") fail(409, "Only a paid booking that hasn't boarded can be moved.");
        const to = body?.tripId ? tripFor(body.tripId, who) : from;
        assertOpen(to);
        if (to.routeId !== from.routeId) fields({ tripId: "Move passengers to a trip on the same route." });
        expireHolds(to);
        const seat = to.seats.find((x) => x.label === String(body?.seatLabel)) ?? field("seatLabel", "Pick a seat on that bus.");
        if (seat.state !== "AVAILABLE") fields({ seatLabel: `Seat ${seat.label} isn't free.` });
        const old = from.seats.find((x) => x.bookingId === b.id);
        if (old) Object.assign(old, { state: "AVAILABLE", bookingId: null, channel: null });
        Object.assign(seat, { state: "SOLD", bookingId: b.id, channel: b.channel });
        const was = `${routeOf(from.routeId).code} ${new Date(from.departureAt).toTimeString().slice(0, 5)}${b.seatLabel ? ` seat ${b.seatLabel}` : ""}`;
        b.tripId = to.id; b.seatLabel = seat.label; b.issue = null; b.refundDue = null;
        log(from, who.name, `${b.passenger.name} (${b.ref}) moved to ${to.id === from.id ? "" : `the ${new Date(to.departureAt).toTimeString().slice(0, 5)} trip, `}seat ${seat.label}`);
        if (to !== from) log(to, who.name, `${b.passenger.name} (${b.ref}) moved here from ${was}, seat ${seat.label}`);
        return tripView(from);
    });

    on("post", new RegExp(`${BASE}/trips/([^/]+)/boarding$`), ({ match, config }) => {
        const who = masterFrom(config);
        const t = tripFor(match[1], who);
        if (t.status !== "PLANNED") fail(409, "Boarding can only start on a planned trip.");
        if (!t.vehicleId) fail(409, "Assign a bus before boarding starts.");
        t.status = "BOARDING";
        log(t, who.name, "Boarding started");
        return tripView(t);
    });

    on("post", new RegExp(`${BASE}/trips/([^/]+)/depart$`), ({ match, config }) => {
        const who = masterFrom(config);
        const t = tripFor(match[1], who);
        expireHolds(t);
        const blockers = departureBlockers(t, conflictsOf(t).filter((b) => b.issue === "NO_SEAT").length);
        if (blockers.length) fail(409, blockers.join(" "));
        if (t.seats.some((x) => x.state === "HELD")) fail(409, "Some seats are on hold for payment. Wait for them or release them first.");
        t.status = "DEPARTED";
        t.salesOpen = false;
        t.departedAt = Date.now();
        // The final manifest: paid passengers who never boarded are no-shows.
        let noShows = 0;
        for (const b of S.bookings.filter((x) => x.tripId === t.id && x.status === "CONFIRMED")) { b.status = "NO_SHOW"; noShows++; }
        log(t, who.name, `Departed with ${t.seats.filter((x) => x.state === "BOARDED").length} passengers on board; ${noShows} no-show(s)`);
        return tripView(t);
    });

    on("post", new RegExp(`${BASE}/trips/([^/]+)/arrive$`), ({ match, body, config }) => {
        const who = whoFrom(config);
        // The station master records arrival; a driver may report it for their own trip (driver US-02, phase 6).
        if (!who.isAdmin && !who.roles.includes("STATION_MASTER")) fail(403, "Only the station master can record an arrival.");
        const t = find(S.trips, match[1], "trip");
        if (t.status !== "DEPARTED") fail(409, "Only a trip on the road can arrive.");
        t.status = "ARRIVED";
        t.arrivedAt = Number(body?.at) || Date.now();
        log(t, who.name, "Arrival recorded", body?.note);
        return tripView(t);
    });

    /** Fill-and-go queue: the next bus to load is position 1. */
    on("post", new RegExp(`${BASE}/trips/([^/]+)/queue$`), ({ match, body, config }) => {
        const who = masterFrom(config);
        const t = tripFor(match[1], who);
        if (t.kind !== "FILL_AND_GO") fail(409, "Only fill-and-go trips are queued.");
        const queue = S.trips.filter((x) => x.kind === "FILL_AND_GO" && x.terminalId === t.terminalId && (x.status === "PLANNED" || x.status === "BOARDING") && x.queuePosition)
            .sort((a, b) => a.queuePosition! - b.queuePosition!).filter((x) => x.id !== t.id);
        const pos = Math.max(1, Math.min(Number(body?.position) || 1, queue.length + 1));
        queue.splice(pos - 1, 0, t);
        queue.forEach((x, i) => { x.queuePosition = i + 1; });
        log(t, who.name, `Moved to place ${pos} in the loading queue`);
        return tripView(t);
    });

    // ── Phase 4 and 5: counter sales and cashier shifts ─────────────
    const sellerFrom = (config: any) => {
        const who = whoFrom(config);
        if (!who.roles.includes("TICKET_OFFICER")) fail(403, "Only ticketing officers sell tickets.");
        return who;
    };
    const openShiftOf = (name: string) => S.shifts.find((x) => x.officerName === name && x.status === "OPEN") ?? null;
    const needShift = (name: string) => openShiftOf(name) ?? fail(409, "Open your shift before taking money.");
    const tx = (t: Omit<Transaction, "id" | "operatorId" | "at">) => { const r = { ...t, id: newId("tx"), operatorId: S.operator.id, at: Date.now() }; S.transactions.push(r); return r; };
    const sms = (to: string, text: string) => S.sms.push({ to, text, at: Date.now() });
    const ticketSms = (b: Booking) => {
        const t = find(S.trips, b.tripId, "trip");
        const route = routeOf(t.routeId);
        const from = route.stops.find((x) => x.id === b.fromStopId)!;
        const lay = layoutOfBus(t.vehicleId);
        return `${S.operator.name} ticket ${b.ref}: ${from.name} to ${route.stops.find((x) => x.id === b.toStopId)!.name}, ${new Date(stopTime(t, from)).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}${lay?.numbering === "NUMBERED" && b.seatLabel ? `, seat ${b.seatLabel}` : ""}. Report ${route.reportingMinutes} min early. GHS ${b.fare.toFixed(2)}.`;
    };
    const tripOfBooking = (b: Booking) => find(S.trips, b.tripId, "trip");
    const hoursBefore = (b: Booking, now = Date.now()) => {
        const t = tripOfBooking(b);
        const from = routeOf(t.routeId).stops.find((x) => x.id === b.fromStopId)!;
        return (stopTime(t, from) - now) / 3_600_000;
    };

    /** Issues tickets once the money is confirmed. Safe to call twice: a repeated confirmation issues nothing new. */
    const settle = (p: Payment, by: string, terminalId: string | null) => {
        if (p.status !== "SUCCESS") return;
        const bookings = p.bookingIds.map((id) => find(S.bookings, id, "booking"));
        if (bookings.every((b) => b.status === "CONFIRMED" || b.status === "BOARDED")) return;
        if (bookings.some((b) => b.status === "CANCELLED")) {
            // The hold ran out before the money arrived: no ticket, and the payment goes to the exceptions list.
            p.late = true;
            return;
        }
        const shift = by ? openShiftOf(by) : null;
        for (const b of bookings) {
            const t = tripOfBooking(b);
            const seat = t.seats.find((x) => x.bookingId === b.id)!;
            Object.assign(seat, { state: "SOLD", heldAt: null });
            Object.assign(b, { status: "CONFIRMED", paymentMethod: p.method, soldBy: b.channel === "COUNTER" ? by : null, soldAt: Date.now(), qrCode: signQr(b), printCount: 0 });
            tx({ kind: "FARE", bookingRef: b.ref, amount: p.method === "COMPLIMENTARY" ? 0 : b.fare, method: p.method, by: by || "Online", terminalId: t.terminalId ?? terminalId, shiftId: shift?.id ?? null, paymentId: p.id });
            if (p.fees) tx({ kind: "BOOKING_FEE", bookingRef: b.ref, amount: Math.round((p.fees / bookings.length) * 100) / 100, method: p.method, by: "Online", terminalId: t.terminalId, shiftId: null, paymentId: p.id });
            sms(b.passenger.phone, ticketSms(b));
        }
    };

    /** Sample Mobile Money: approves 4 seconds after the prompt, except numbers ending in 13 (declined) and 14 (never answered). */
    const pollMomo = (p: Payment, now = Date.now()) => {
        // Sample card payments: the card page "approves" 3 seconds after it opens.
        if (p.method === "CARD" && p.status === "PENDING" && now - p.createdAt >= 3000) { Object.assign(p, { status: "SUCCESS", verifiedAt: now, providerRef: `CD${now}` }); return; }
        if (p.method !== "MOMO" || p.status !== "PENDING" || now - p.createdAt < 4000) return;
        const phone = p.payerPhone ?? "";
        if (phone.endsWith("14")) return;
        Object.assign(p, phone.endsWith("13") ? { status: "FAILED", failureReason: "The payer declined the prompt or has too little money." } : { status: "SUCCESS", verifiedAt: now, providerRef: `MP${now}` });
    };

    on("get", new RegExp(`${BASE}/stops$`), ({ config }) => {
        whoFrom(config);
        return [...new Set(S.routes.filter((r) => r.active).flatMap((r) => r.stops.map((x) => x.name)))].sort();
    });

    /** Trips for a journey on a day, with seats free and the fare (ticketing officer US-01). */
    const search = (params: URLSearchParams, channel: "COUNTER" | "ONLINE"): TripOffer[] => {
        const from = params.get("from") ?? "", to = params.get("to") ?? "", date = params.get("date") ?? "";
        const e: Record<string, string> = {};
        if (!from) e.from = "Where from?";
        if (!to) e.to = "Where to?";
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) e.date = "Pick a date.";
        fields(e);
        const day = new Date(`${date}T00:00:00`).getTime();
        const now = Date.now();
        const out: TripOffer[] = [];
        for (const t of S.trips) {
            if (t.departureAt < day || t.departureAt >= day + 86_400_000 || !t.vehicleId) continue;
            const route = routeOf(t.routeId);
            const j = journeyOn(route, from, to);
            if (!j || salesClosedReason(t, route.bookingCutoffMinutes, now)) continue;
            if (channel === "ONLINE" && (t.kind === "FILL_AND_GO" && !S.policy.onlineBooking.allowFillAndGo)) continue;
            expireHolds(t, now);
            const free = t.seats.filter((x) => x.state === "AVAILABLE").length;
            const onlineLeft = t.onlineSeats - t.seats.filter((x) => x.channel === "ONLINE" && x.state !== "AVAILABLE").length;
            const fare = S.fares.find((f) => f.routeId === route.id && f.fromStopId === j.from.id && f.toStopId === j.to.id)?.amount;
            if (fare == null) continue;
            const boardingAt = stopTime(t, j.from);
            out.push({ tripId: t.id, routeId: route.id, routeName: route.name, kind: t.kind, fromStopId: j.from.id, toStopId: j.to.id, boardingAt,
                reportBy: boardingAt - route.reportingMinutes * 60_000, fare, seatsFree: channel === "ONLINE" ? Math.max(0, Math.min(free, onlineLeft)) : free,
                numbering: layoutOfBus(t.vehicleId)?.numbering ?? "NUMBERED", vehicleReg: S.vehicles.find((v) => v.id === t.vehicleId)?.regNumber ?? null });
        }
        return out.sort((a, b) => a.boardingAt - b.boardingAt);
    };
    on("get", new RegExp(`${BASE}/search$`), ({ params, config }) => { whoFrom(config); return search(params, "COUNTER"); });

    /**
     * Holds seats while the passenger pays. Counter and online share one list of seats, so two requests for the
     * same seat can't both win (brief section 11). The real server must do this in one database transaction.
     */
    const hold = (body: any, channel: "COUNTER" | "ONLINE", by: string | null) => {
        const t = find(S.trips, String(body?.tripId ?? ""), "trip");
        const route = routeOf(t.routeId);
        expireHolds(t);
        const closed = salesClosedReason(t, route.bookingCutoffMinutes, Date.now());
        if (closed) fail(409, closed);
        const from = route.stops.find((x) => x.id === body?.fromStopId), to = route.stops.find((x) => x.id === body?.toStopId);
        if (!from || !to || route.stops.indexOf(to) <= route.stops.indexOf(from) || from.kind === "DROPPING" || to.kind === "BOARDING") fail(400, "That journey isn't on this route.");
        const fare = S.fares.find((f) => f.routeId === route.id && f.fromStopId === from!.id && f.toStopId === to!.id)?.amount ?? fail(409, "No fare is set for this journey.");
        const layout = layoutOfBus(t.vehicleId) ?? fail(409, "This trip has no bus yet.");
        let labels: string[];
        if (layout.numbering === "UNASSIGNED" || !Array.isArray(body?.seats)) {
            const n = Number(body?.count ?? body?.seats?.length ?? 0);
            labels = t.seats.filter((x) => x.state === "AVAILABLE").slice(0, n).map((x) => x.label);
            if (!(n >= 1) || labels.length < n) fail(409, `Only ${labels.length} seat${labels.length === 1 ? " is" : "s are"} free on this trip.`);
        } else labels = [...new Set<string>(body.seats.map(String))];
        if (!labels.length) fail(400, "Pick at least one seat.");
        if (channel === "ONLINE" && labels.length > S.policy.onlineBooking.maxSeatsPerBooking) fail(400, `Book at most ${S.policy.onlineBooking.maxSeatsPerBooking} seats at a time.`);
        if (channel === "ONLINE") {
            const used = t.seats.filter((x) => x.channel === "ONLINE" && x.state !== "AVAILABLE").length;
            if (used + labels.length > t.onlineSeats) fail(409, "Not enough seats are left online for this trip. Try another trip or buy at the terminal.");
        }
        const seats = labels.map((l) => t.seats.find((x) => x.label === l) ?? fail(400, `Seat ${l} isn't on this bus.`));
        const taken = seats.filter((x) => x.state !== "AVAILABLE");
        if (taken.length) fail(409, `Seat ${taken.map((x) => x.label).join(", ")} ${taken.length > 1 ? "were" : "was"} just taken. Pick another seat.`);
        const now = Date.now();
        const bookings = seats.map((seat) => {
            const b: Booking = { id: newId("bk"), ref: makeTicketRef(++refSeq), operatorId: S.operator.id, tripId: t.id, seatLabel: seat.label, fromStopId: from!.id, toStopId: to!.id,
                passenger: { name: "", phone: "" }, fare, status: "HELD", channel, soldBy: by, printCount: 0 };
            S.bookings.push(b);
            Object.assign(seat, { state: "HELD", bookingId: b.id, heldAt: now, channel });
            return b;
        });
        return { bookings, holdExpiresAt: now + S.policy.onlineBooking.holdMinutes * 60_000, numbering: layout.numbering };
    };
    on("post", new RegExp(`${BASE}/holds$`), ({ body, config }) => { const who = sellerFrom(config); return { ...hold(body, "COUNTER", who.name), passengerFields: S.policy.passengerFields }; });

    const release = (ids: string[]) => {
        for (const id of ids) {
            const b = S.bookings.find((x) => x.id === id);
            if (!b || b.status !== "HELD") continue;
            const seat = tripOfBooking(b).seats.find((x) => x.bookingId === b.id);
            if (seat) Object.assign(seat, { state: "AVAILABLE", bookingId: null, heldAt: null, channel: null });
            b.status = "CANCELLED";
        }
        return { released: ids.length };
    };
    on("post", new RegExp(`${BASE}/holds/release$`), ({ body, config }) => { sellerFrom(config); return release(body?.bookingIds ?? []); });

    /** Takes payment for held seats, with each passenger's details (ticketing officer US-02, US-03). */
    const pay = (body: any, by: string, terminalId: string | null, channel: "COUNTER" | "ONLINE") => {
        const ids: string[] = body?.bookingIds ?? [];
        const bookings = ids.map((id) => find(S.bookings, id, "booking"));
        if (!bookings.length) fail(400, "Nothing to pay for.");
        bookings.forEach((b) => expireHolds(tripOfBooking(b)));
        if (bookings.some((b) => b.status !== "HELD")) fail(409, "The hold on these seats has run out. Pick the seats again.");
        const passengers: Passenger[] = body?.passengers ?? [];
        const pe: Record<string, string> = {};
        bookings.forEach((_, i) => { for (const [k, v] of Object.entries(passengerProblems(passengers[i] ?? {}, S.policy.passengerFields, i === 0))) pe[`${i}.${k}`] = v; });
        fields(pe);
        bookings.forEach((b, i) => { b.passenger = { name: passengers[i].name.trim(), phone: normGhPhone(passengers[i].phone)!, nextOfKinPhone: passengers[i].nextOfKinPhone ? normGhPhone(passengers[i].nextOfKinPhone!) : null, idNumber: passengers[i].idNumber?.trim() || null, email: passengers[i].email?.trim() || null }; });
        // The fare comes from the server's own records; a price sent by the browser is ignored (ticketing officer US-08).
        // Online, M&M's booking fee is added per seat and shown to the passenger before they pay (passenger US-04).
        const fees = channel === "ONLINE" ? Math.round(S.fees.onlineFeePerSeat * bookings.length * 100) / 100 : 0;
        const amount = bookings.reduce((s, b) => s + b.fare, 0) + fees;
        const method = String(body?.method ?? "");
        const p: Payment = { id: newId("pay"), bookingIds: ids, amount, method: method as Payment["method"], status: "PENDING", createdAt: Date.now(), ...(fees ? { fees } : {}) };
        if (method === "CASH") {
            if (channel !== "COUNTER") fail(400, "Pay online by Mobile Money or card.");
            needShift(by);
            const c = cashChange(amount, Number(body?.tendered));
            if (!c.ok) fields({ tendered: c.message });
            Object.assign(p, { status: "SUCCESS", verifiedAt: Date.now() });
        } else if (method === "MOMO") {
            if (channel === "COUNTER") needShift(by);
            const phone = normGhPhone(body?.payerPhone ?? "") ?? field("payerPhone", "Enter the Mobile Money number.");
            if (!["MTN", "TELECEL", "AIRTELTIGO"].includes(body?.network)) fields({ network: "Pick the network." });
            Object.assign(p, { payerPhone: phone, network: body.network });
        } else if (method === "CARD") {
            if (channel === "COUNTER") fail(400, "Card payments are taken online only.");
        } else if (method === "COMPLIMENTARY") {
            if (channel !== "COUNTER") fail(400, "Complimentary tickets are issued at the counter.");
            const reason = String(body?.reason ?? "").trim() || field("reason", "Say why this ticket is free.");
            p.approval = { status: "PENDING", reason, requestedBy: by };
        } else fields({ method: "Pick how the passenger pays." });
        bookings.forEach((b) => { b.paymentId = p.id; });
        S.payments.push(p);
        settle(p, by, terminalId);
        return { payment: p, bookings, change: method === "CASH" ? cashChange(amount, Number(body?.tendered)) : null };
    };
    on("post", new RegExp(`${BASE}/payments$`), ({ body, config }) => { const who = sellerFrom(config); return pay(body, who.name, who.terminalId, "COUNTER"); });

    /** Checks a payment with the provider. Repeating it never issues a second ticket (brief section 11). */
    const checkPayment = (id: string, by: string, terminalId: string | null) => {
        const p = find(S.payments, id, "payment");
        pollMomo(p);
        if (p.status === "SUCCESS") {
            p.bookingIds.forEach((bid) => { const b = find(S.bookings, bid, "booking"); expireHolds(tripOfBooking(b)); });
            settle(p, by, terminalId);
        }
        return { payment: p, bookings: p.bookingIds.map((bid) => find(S.bookings, bid, "booking")) };
    };
    on("get", new RegExp(`${BASE}/payments/([^/]+)$`), ({ match, config }) => { const who = whoFrom(config); return checkPayment(match[1], who.name, who.terminalId); });
    /** What the provider calls when money arrives. Providers often call more than once. */
    on("post", new RegExp(`${BASE}/payments/([^/]+)/callback$`), ({ match }) => {
        const p = find(S.payments, match[1], "payment");
        if (p.method === "MOMO" && p.status === "PENDING" && !(p.payerPhone ?? "").endsWith("13")) Object.assign(p, { status: "SUCCESS", verifiedAt: Date.now(), providerRef: `MP${Date.now()}` });
        const by = p.bookingIds.map((id) => S.bookings.find((b) => b.id === id)?.soldBy).find(Boolean) ?? "";
        settle(p, by, null);
        return { ok: true };
    });

    // Complimentary tickets need a station master who isn't the seller (station master US-05).
    on("get", new RegExp(`${BASE}/approvals$`), ({ config }) => {
        const who = masterFrom(config);
        return S.payments.filter((p) => p.approval?.status === "PENDING").map((p) => {
            const bookings = p.bookingIds.map((id) => find(S.bookings, id, "booking"));
            return { payment: p, bookings, trip: tripOfBooking(bookings[0]), route: routeOf(tripOfBooking(bookings[0]).routeId) };
        }).filter((x) => !who.terminalId || x.trip.terminalId === who.terminalId);
    });
    on("post", new RegExp(`${BASE}/approvals/([^/]+)$`), ({ match, body, config }) => {
        const who = masterFrom(config);
        const p = find(S.payments, match[1], "payment");
        const ap = p.approval;
        if (!ap || ap.status !== "PENDING") return fail(409, "This request has already been decided.");
        if (ap.requestedBy === who.name) fail(403, "You can't approve a ticket you asked for.");
        const approve = !!body?.approve;
        if (!approve && !String(body?.note ?? "").trim()) fields({ note: "Say why it's refused." });
        Object.assign(ap, { status: approve ? "APPROVED" : "REJECTED", decidedBy: who.name, decidedAt: Date.now() });
        if (approve) { p.status = "SUCCESS"; p.verifiedAt = Date.now(); settle(p, ap.requestedBy, null); }
        else { p.status = "FAILED"; p.failureReason = String(body.note); release(p.bookingIds); }
        return { payment: p };
    });

    /** What cancelling gives back: nothing for a free ticket, the full fare if the company cancelled, else the policy's share. */
    const refundable = (b: Booking) => (b.paymentMethod === "COMPLIMENTARY" ? 0 : b.refundDue ?? refundFor(S.policy, b.fare, hoursBefore(b)));
    // Finding and changing bookings (ticketing officer US-05)
    const bookingView = (b: Booking) => {
        const t = tripOfBooking(b);
        const route = routeOf(t.routeId);
        return {
            booking: b, trip: t, route, vehicle: S.vehicles.find((v) => v.id === t.vehicleId) ?? null, layout: layoutOfBus(t.vehicleId) ?? null,
            luggage: S.luggage.filter((l) => l.bookingId === b.id), refunds: S.refunds.filter((r) => r.bookingId === b.id),
            payment: S.payments.find((p) => p.id === b.paymentId) ?? null,
            refundIfCancelled: refundable(b),
            change: changeAllowed(S.policy, hoursBefore(b)),
        };
    };
    on("get", new RegExp(`${BASE}/bookings$`), ({ params, config }) => {
        staffFrom(config);
        const q = (params.get("q") ?? "").trim().toUpperCase();
        if (q.length < 4) fields({ q: "Enter a ticket reference or the passenger's phone number." });
        const phone = normGhPhone(q);
        return S.bookings.filter((b) => b.status !== "HELD" && (b.ref === q || b.ref.replace(/-/g, "") === q.replace(/-/g, "") || (phone && b.passenger.phone === phone)))
            .slice(-20).reverse().map(bookingView);
    });
    on("get", new RegExp(`${BASE}/bookings/([^/]+)$`), ({ match, config }) => { staffFrom(config); return bookingView(find(S.bookings, match[1], "booking")); });

    const issued = (b: Booking) => { if (b.status !== "CONFIRMED" && b.status !== "BOARDED") fail(409, "This booking has no valid ticket."); };
    on("post", new RegExp(`${BASE}/bookings/([^/]+)/print$`), ({ match, config }) => {
        sellerFrom(config);
        const b = find(S.bookings, match[1], "booking");
        issued(b);
        // A reprint is counted, never sold again.
        b.printCount = (b.printCount ?? 0) + 1;
        if (b.printCount > 1) audit(whoFrom(config).name, "Reprinted a ticket", b.ref, `Print ${b.printCount}`, tripOfBooking(b).terminalId);
        return bookingView(b);
    });
    on("post", new RegExp(`${BASE}/bookings/([^/]+)/sms$`), ({ match, config }) => {
        sellerFrom(config);
        const b = find(S.bookings, match[1], "booking");
        issued(b);
        sms(b.passenger.phone, ticketSms(b));
        return { message: `Ticket sent by SMS to ${b.passenger.phone}.` };
    });
    on("post", new RegExp(`${BASE}/bookings/([^/]+)/seat$`), ({ match, body, config }) => {
        const who = sellerFrom(config);
        const b = find(S.bookings, match[1], "booking");
        if (b.status !== "CONFIRMED") fail(409, "Only a paid ticket that hasn't boarded can change seat.");
        const t = tripOfBooking(b);
        if (t.status !== "PLANNED" && t.status !== "BOARDING") fail(409, "This trip has left.");
        expireHolds(t);
        const seat = t.seats.find((x) => x.label === String(body?.seatLabel)) ?? field("seatLabel", "Pick a seat on this bus.");
        if (seat.state !== "AVAILABLE") fields({ seatLabel: `Seat ${seat.label} isn't free.` });
        const old = t.seats.find((x) => x.bookingId === b.id);
        if (old) Object.assign(old, { state: "AVAILABLE", bookingId: null, channel: null });
        Object.assign(seat, { state: "SOLD", bookingId: b.id, channel: b.channel });
        log(t, who.name, `${b.ref} changed seat ${b.seatLabel ?? "-"} → ${seat.label}`);
        b.seatLabel = seat.label;
        b.qrCode = signQr(b);
        return bookingView(b);
    });
    /** Moves a ticket to a later trip on the same journey, for the policy's fee. */
    on("post", new RegExp(`${BASE}/bookings/([^/]+)/reschedule$`), ({ match, body, config }) => {
        const who = sellerFrom(config);
        const b = find(S.bookings, match[1], "booking");
        if (b.status !== "CONFIRMED") fail(409, "Only a paid ticket that hasn't boarded can be changed.");
        const ok = changeAllowed(S.policy, hoursBefore(b));
        if (!ok.ok && b.issue !== "TRIP_CANCELLED") fail(409, ok.message);
        const fee = b.issue === "TRIP_CANCELLED" ? 0 : S.policy.rescheduleFee; // the company's cancellation costs the passenger nothing
        const from = tripOfBooking(b);
        const to = find(S.trips, String(body?.tripId ?? ""), "trip");
        if (to.routeId !== from.routeId || to.id === from.id) fields({ tripId: "Pick another trip on the same route." });
        const closed = salesClosedReason(to, routeOf(to.routeId).bookingCutoffMinutes, Date.now());
        if (closed) fail(409, closed);
        expireHolds(to);
        const layout = layoutOfBus(to.vehicleId) ?? fail(409, "That trip has no bus yet.");
        const seat = (layout.numbering === "UNASSIGNED" || !body?.seatLabel ? to.seats.find((x) => x.state === "AVAILABLE") : to.seats.find((x) => x.label === String(body.seatLabel))) ?? fail(409, "That trip is full.");
        if (seat.state !== "AVAILABLE") fields({ seatLabel: `Seat ${seat.label} isn't free.` });
        if (fee > 0) {
            const method = body?.method === "MOMO" ? "MOMO" : "CASH";
            const shift = needShift(who.name);
            tx({ kind: "CHANGE_FEE", bookingRef: b.ref, amount: fee, method, by: who.name, terminalId: who.terminalId, shiftId: shift.id, note: "Change of trip" });
        }
        const old = from.seats.find((x) => x.bookingId === b.id);
        if (old) Object.assign(old, { state: "AVAILABLE", bookingId: null, channel: null });
        Object.assign(seat, { state: "SOLD", bookingId: b.id, channel: b.channel });
        log(from, who.name, `${b.ref} moved to the ${new Date(to.departureAt).toTimeString().slice(0, 5)} trip`);
        log(to, who.name, `${b.ref} moved here from the ${new Date(from.departureAt).toTimeString().slice(0, 5)} trip, seat ${seat.label}`);
        Object.assign(b, { tripId: to.id, seatLabel: seat.label, issue: null, refundDue: null });
        b.qrCode = signQr(b);
        sms(b.passenger.phone, ticketSms(b));
        return bookingView(b);
    });
    /** Cancels a ticket and asks finance for the refund the policy allows. The seller can't approve it (US-08). */
    on("post", new RegExp(`${BASE}/bookings/([^/]+)/cancel$`), ({ match, body, config }) => {
        const who = sellerFrom(config);
        const b = find(S.bookings, match[1], "booking");
        if (b.status !== "CONFIRMED") fail(409, "Only a paid ticket that hasn't boarded can be cancelled.");
        const reason = String(body?.reason ?? "").trim() || field("reason", "Say why the passenger is cancelling.");
        const amount = refundable(b);
        const t = tripOfBooking(b);
        const seat = t.seats.find((x) => x.bookingId === b.id);
        if (seat) Object.assign(seat, { state: "AVAILABLE", bookingId: null, channel: null });
        b.status = "CANCELLED";
        b.issue = null;
        log(t, who.name, `${b.ref} cancelled`, reason);
        let refund: RefundRequest | null = null;
        if (amount > 0) {
            refund = { id: newId("rf"), bookingId: b.id, bookingRef: b.ref, amount, reason, requestedBy: who.name, requestedAt: Date.now(), status: "PENDING" };
            S.refunds.push(refund);
        }
        return { ...bookingView(b), refund };
    });
    /** Registers luggage with a tag linked to the ticket, and its charge (ticketing officer US-06). */
    on("post", new RegExp(`${BASE}/bookings/([^/]+)/luggage$`), ({ match, body, config }) => {
        const who = sellerFrom(config);
        const b = find(S.bookings, match[1], "booking");
        issued(b);
        const kg = Number(body?.weightKg);
        const e: Record<string, string> = {};
        if (!(kg > 0 && kg <= 200)) e.weightKg = "Enter the weight, from 0.1 to 200 kg.";
        if (!String(body?.description ?? "").trim()) e.description = 'Describe the item, such as "Blue suitcase".';
        fields(e);
        const charge = luggageCharge(S.policy, kg);
        if (charge > 0) {
            const shift = needShift(who.name);
            tx({ kind: "LUGGAGE", bookingRef: b.ref, amount: charge, method: body?.method === "MOMO" ? "MOMO" : "CASH", by: who.name, terminalId: who.terminalId, shiftId: shift.id, note: `${kg} kg` });
        }
        const n = S.luggage.filter((l) => l.bookingId === b.id).length + 1;
        const l: Luggage = { id: newId("lg"), bookingId: b.id, bookingRef: b.ref, tag: `${b.ref.slice(3, 9)}-L${n}`, weightKg: kg, description: String(body.description).trim(), charge, collected: false };
        S.luggage.push(l);
        return l;
    });

    // Cashier shifts (ticketing officer US-07)
    const shiftSummary = (sh: Shift) => {
        const txs = S.transactions.filter((t) => t.shiftId === sh.id);
        const sum = (f: (t: Transaction) => boolean) => Math.round(txs.filter(f).reduce((s, t) => s + t.amount, 0) * 100) / 100;
        return {
            shift: sh, transactions: txs,
            totals: { cash: sum((t) => t.method === "CASH"), momo: sum((t) => t.method === "MOMO"), tickets: txs.filter((t) => t.kind === "FARE").length, complimentary: txs.filter((t) => t.method === "COMPLIMENTARY").length },
            expectedCash: sh.status === "OPEN" ? expectedCash(sh.openingFloat, txs) : sh.expectedCash,
        };
    };
    on("get", new RegExp(`${BASE}/shifts/current$`), ({ config }) => { const who = sellerFrom(config); const sh = openShiftOf(who.name); return sh ? shiftSummary(sh) : null; });
    on("post", new RegExp(`${BASE}/shifts/open$`), ({ body, config }) => {
        const who = sellerFrom(config);
        if (openShiftOf(who.name)) fail(409, "Your shift is already open.");
        const float = Number(body?.openingFloat);
        if (!(float >= 0)) fields({ openingFloat: "Enter the cash in the drawer, or 0." });
        const sh: Shift = { id: newId("shift"), operatorId: S.operator.id, officerName: who.name, terminalId: who.terminalId ?? "term-acc", openedAt: Date.now(), openingFloat: float, status: "OPEN" };
        S.shifts.push(sh);
        return shiftSummary(sh);
    });
    on("post", new RegExp(`${BASE}/shifts/close$`), ({ body, config }) => {
        const who = sellerFrom(config);
        const sh = openShiftOf(who.name) ?? fail(409, "You have no open shift.");
        const counted = Number(body?.countedCash);
        if (!(counted >= 0)) fields({ countedCash: "Count the cash in the drawer." });
        const handedTo = String(body?.handedTo ?? "").trim() || field("handedTo", "Who takes the cash?");
        const expected = expectedCash(sh.openingFloat, S.transactions.filter((t) => t.shiftId === sh.id));
        const d = shiftDifference(expected, counted);
        if (d.needsNote && !String(body?.note ?? "").trim()) fields({ note: `The drawer is ${d.state === "OVER" ? "over" : "short"} by ${Math.abs(d.diff).toFixed(2)}. Say why.` });
        Object.assign(sh, { status: "CLOSED", closedAt: Date.now(), expectedCash: expected, countedCash: counted, handedTo, note: String(body?.note ?? "").trim() || null });
        return shiftSummary(sh);
    });

    // ── Phase 6: boarding and the driver ────────────────────────────
    /** Boarding: the boarding officer, or the station master and admin who cover for them. */
    const boarderFrom = (config: any) => {
        const who = whoFrom(config);
        if (!who.isAdmin && !who.roles.includes("BOARDING_OFFICER") && !who.roles.includes("STATION_MASTER")) fail(403, "Only boarding officers check tickets at the bus.");
        return who;
    };
    const boardingView = (t: Trip) => {
        const route = routeOf(t.routeId);
        const bookings = S.bookings.filter((b) => b.tripId === t.id && ["CONFIRMED", "BOARDED", "NO_SHOW"].includes(b.status));
        return { trip: t, route, vehicle: S.vehicles.find((v) => v.id === t.vehicleId) ?? null, layout: layoutOfBus(t.vehicleId) ?? null, bookings };
    };
    /** Today's trips at the officer's terminal that are loading or about to (boarding officer US-01). */
    on("get", new RegExp(`${BASE}/boarding/trips$`), ({ config }) => {
        const who = boarderFrom(config);
        const day = startOfDay(Date.now());
        return S.trips
            .filter((t) => tripScope(who)(t) && t.departureAt >= day && t.departureAt < day + 86_400_000 && (t.status === "PLANNED" || t.status === "BOARDING") && t.vehicleId)
            .sort((a, b) => a.departureAt - b.departureAt)
            .map((t) => ({ ...t, routeName: routeOf(t.routeId).name, routeCode: routeOf(t.routeId).code, vehicleReg: S.vehicles.find((v) => v.id === t.vehicleId)?.regNumber ?? null }));
    });
    on("get", new RegExp(`${BASE}/boarding/trips/([^/]+)$`), ({ match, config }) => boardingView(tripFor(match[1], boarderFrom(config))));

    /**
     * Checks a ticket at the bus door and records the boarding (boarding officer US-01 to US-03). A QR code must
     * carry the server's own signature; a typed reference is looked up instead.
     */
    on("post", new RegExp(`${BASE}/trips/([^/]+)/board$`), ({ match, body, config }) => {
        const who = boarderFrom(config);
        const t = tripFor(match[1], who);
        const code = parseTicketCode(String(body?.code ?? "")) ?? fail(400, BOARDING_REFUSAL_TEXT.NOT_FOUND);
        const b = S.bookings.find((x) => x.ref === code.ref) ?? null;
        const refuse = (reason: BoardingRefusal, extra = "") => fail(409, `${BOARDING_REFUSAL_TEXT[reason]}${extra}`, { reason, ref: code.ref });
        // A QR code is genuine only if the server's signature matches what it would sign today.
        if (code.signature && (!b || signQr(b) !== String(body.code).trim())) refuse("FORGED");
        const why = boardingRefusal(b, t);
        if (why === "USED") refuse(why, b!.boardedAt ? ` Boarded at ${new Date(b!.boardedAt).toTimeString().slice(0, 5)}${b!.boardedBy ? ` by ${b!.boardedBy}` : ""}.` : "");
        if (why === "WRONG_TRIP") {
            const other = tripOfBooking(b!);
            refuse(why, ` It's for ${routeOf(other.routeId).name} at ${new Date(expectedDeparture(other)).toTimeString().slice(0, 5)}.`);
        }
        if (why) refuse(why);
        const seat = t.seats.find((x) => x.bookingId === b!.id);
        if (seat) seat.state = "BOARDED";
        Object.assign(b!, { status: "BOARDED", boardedAt: Date.now(), boardedBy: who.name });
        log(t, who.name, `${b!.ref} boarded${b!.seatLabel ? ` (seat ${b!.seatLabel})` : ""}`);
        return { booking: b, luggage: S.luggage.filter((l) => l.bookingId === b!.id), ...boardingView(t) };
    });
    /** Undoes a boarding recorded by mistake, before the bus leaves. */
    on("post", new RegExp(`${BASE}/trips/([^/]+)/unboard$`), ({ match, body, config }) => {
        const who = boarderFrom(config);
        const t = tripFor(match[1], who);
        if (t.status !== "BOARDING") fail(409, "The bus has left: the manifest is final.");
        const b = find(S.bookings, String(body?.bookingId ?? ""), "booking");
        if (b.tripId !== t.id || b.status !== "BOARDED") fail(409, "This passenger isn't boarded on this trip.");
        const reason = String(body?.reason ?? "").trim() || field("reason", "Say why the passenger is getting off.");
        const seat = t.seats.find((x) => x.bookingId === b.id);
        if (seat) seat.state = "SOLD";
        Object.assign(b, { status: "CONFIRMED", boardedAt: null, boardedBy: null });
        log(t, who.name, `${b.ref} marked as not boarded`, reason);
        return boardingView(t);
    });

    /** Luggage handover: the tag and the ticket must belong together (boarding officer US-04). */
    const luggageRow = (l: Luggage) => {
        const b = find(S.bookings, l.bookingId, "booking");
        const t = tripOfBooking(b);
        return { luggage: l, passenger: b.passenger.name, bookingStatus: b.status, routeName: routeOf(t.routeId).name, tripStatus: t.status, departureAt: t.departureAt };
    };
    on("get", new RegExp(`${BASE}/luggage$`), ({ params, config }) => {
        boarderFrom(config);
        const q = (params.get("q") ?? "").trim().toUpperCase();
        if (q.length < 4) fields({ q: "Enter the luggage tag or the ticket reference." });
        const ref = parseTicketCode(q)?.ref;
        return S.luggage.filter((l) => l.tag.toUpperCase() === q || l.bookingRef === ref).map(luggageRow);
    });
    on("post", new RegExp(`${BASE}/luggage/([^/]+)/collect$`), ({ match, body, config }) => {
        const who = boarderFrom(config);
        const l = find(S.luggage, match[1], "luggage");
        if (l.collected) fail(409, `Already collected${l.collectedBy ? ` by ${l.collectedBy}'s check` : ""} at ${new Date(l.collectedAt ?? 0).toTimeString().slice(0, 5)}.`);
        const ref = parseTicketCode(String(body?.ticket ?? ""))?.ref ?? field("ticket", "Enter the passenger's ticket reference.");
        if (ref !== l.bookingRef) fields({ ticket: "This ticket doesn't match the luggage tag. Don't hand the item over." });
        const b = find(S.bookings, l.bookingId, "booking");
        if (b.status !== "BOARDED") fail(409, "This passenger didn't travel, so the luggage can't be collected here. Call the station master.");
        Object.assign(l, { collected: true, collectedAt: Date.now(), collectedBy: who.name });
        return luggageRow(l);
    });

    /** The driver: their own trips only, read-only, plus reports to the station master (driver US-01 to US-03). */
    const driverFrom = (config: any) => {
        const who = whoFrom(config);
        if (!who.roles.includes("TRANSPORT_DRIVER")) fail(403, "This page is for drivers.");
        const me = S.drivers.find((d) => d.name === who.name) ?? fail(403, "Your login isn't linked to a driver record. Ask the administrator.");
        return { ...who, driverId: me.id };
    };
    const driverTrip = (id: string, driverId: string) => {
        const t = find(S.trips, id, "trip");
        if (t.driverId !== driverId) fail(403, "This trip isn't assigned to you.");
        return t;
    };
    /** What a driver may see: names, seats and drop-off points. No phone numbers, fares or payments. */
    const driverView = (t: Trip) => {
        const route = routeOf(t.routeId);
        const passengers = S.bookings.filter((b) => b.tripId === t.id && ["CONFIRMED", "BOARDED", "NO_SHOW"].includes(b.status))
            .map((b) => ({ ref: b.ref, name: b.passenger.name, seatLabel: b.seatLabel, fromStopId: b.fromStopId, toStopId: b.toStopId, status: b.status }));
        return { trip: { ...t, seats: [] }, route, vehicle: S.vehicles.find((v) => v.id === t.vehicleId) ?? null, passengers,
            luggage: S.luggage.filter((l) => passengers.some((p) => p.ref === l.bookingRef)).map((l) => ({ tag: l.tag, description: l.description, weightKg: l.weightKg, bookingRef: l.bookingRef })),
            cargo: (t.cargo ?? []).map((c) => ({ ref: c.ref, description: c.description, weightKg: c.weightKg, toStopId: c.toStopId })) };
    };
    on("get", new RegExp(`${BASE}/driver/trips$`), ({ config }) => {
        const who = driverFrom(config);
        const from = startOfDay(Date.now()) - 86_400_000;
        return S.trips.filter((t) => t.driverId === who.driverId && t.departureAt >= from)
            .sort((a, b) => a.departureAt - b.departureAt)
            .map((t) => ({ ...t, seats: [], routeName: routeOf(t.routeId).name, vehicleReg: S.vehicles.find((v) => v.id === t.vehicleId)?.regNumber ?? null, passengers: S.bookings.filter((b) => b.tripId === t.id && (b.status === "CONFIRMED" || b.status === "BOARDED")).length }));
    });
    on("get", new RegExp(`${BASE}/driver/trips/([^/]+)$`), ({ match, config }) => driverView(driverTrip(match[1], driverFrom(config).driverId)));
    on("post", new RegExp(`${BASE}/driver/trips/([^/]+)/report$`), ({ match, body, config }) => {
        const who = driverFrom(config);
        const t = driverTrip(match[1], who.driverId);
        const note = String(body?.note ?? "").trim() || null;
        if (body?.kind === "DELAY") {
            if (t.status === "ARRIVED" || t.status === "CANCELLED") fail(409, "This trip is over.");
            const minutes = Number(body?.minutes);
            if (!(minutes >= 5 && minutes <= 720)) fields({ minutes: "Enter the delay, from 5 minutes to 12 hours." });
            if (!note) fields({ note: "Say what is causing the delay." });
            (t.reports ??= []).push({ at: Date.now(), by: who.name, kind: "DELAY", minutes, note });
            log(t, who.name, `Driver reports a delay of about ${minutes} min`, note);
        } else if (body?.kind === "ARRIVED") {
            if (t.status !== "DEPARTED") fail(409, "Only a trip on the road can arrive.");
            (t.reports ??= []).push({ at: Date.now(), by: who.name, kind: "ARRIVED", note });
            t.status = "ARRIVED";
            t.arrivedAt = Date.now();
            log(t, who.name, "Driver reported arrival", note);
        } else fields({ kind: "Pick what to report." });
        return driverView(t);
    });

    // ── Phase 7: finance and audit ──────────────────────────────────
    /** Reading money records: finance, the auditor (read-only) and the administrator. */
    const moneyReader = (config: any) => {
        const who = whoFrom(config);
        if (!who.isAdmin && !who.roles.includes("FINANCE_OFFICER") && !who.roles.includes("AUDITOR")) fail(403, "Only finance and auditors see the money records.");
        return who;
    };
    /** Changing money records: finance or the administrator. Auditors only look (auditor US-03). */
    const financeFrom = (config: any) => {
        const who = whoFrom(config);
        if (!who.isAdmin && !who.roles.includes("FINANCE_OFFICER")) fail(403, "Only finance can do this.");
        return who;
    };
    /** A date range from ?from=YYYY-MM-DD&to=YYYY-MM-DD, both days included. Defaults to today. */
    const period = (params: URLSearchParams) => {
        const day = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00`).getTime() : null);
        const from = day(params.get("from")) ?? startOfDay(Date.now());
        const to = (day(params.get("to")) ?? from) + 86_400_000;
        if (to <= from) fields({ to: "The end date must be on or after the start date." });
        if (to - from > 93 * 86_400_000) fields({ to: "Pick at most three months." });
        return { from, to };
    };
    const inPeriod = (at: number, p: { from: number; to: number }) => at >= p.from && at < p.to;
    const bookingByRef = (ref: string) => S.bookings.find((b) => b.ref === ref) ?? null;
    const channelOf = (t: Transaction) => bookingByRef(t.bookingRef)?.channel ?? "COUNTER";

    /** The money ledger with filters (finance US-04). Every row is a record that was never changed. */
    const ledger = (params: URLSearchParams) => {
        const p = period(params);
        const terminalId = params.get("terminalId"), method = params.get("method"), kind = params.get("kind"), channel = params.get("channel"), tripId = params.get("tripId");
        return S.transactions.filter((t) => inPeriod(t.at, p) && (!terminalId || t.terminalId === terminalId) && (!method || t.method === method) && (!kind || t.kind === kind)
            && (!channel || channelOf(t) === channel) && (!tripId || bookingByRef(t.bookingRef)?.tripId === tripId))
            .sort((a, b) => b.at - a.at)
            .map((t) => {
                const b = bookingByRef(t.bookingRef);
                const trip = b ? S.trips.find((x) => x.id === b.tripId) : undefined;
                return { ...t, channel: b?.channel ?? null, tripId: trip?.id ?? null, routeCode: trip ? routeOf(trip.routeId).code : null, departureAt: trip?.departureAt ?? null };
            });
    };
    on("get", new RegExp(`${BASE}/finance/transactions$`), ({ params, config }) => {
        moneyReader(config);
        const rows = ledger(params);
        const sum = (f: (t: Transaction) => boolean) => Math.round(rows.filter(f).reduce((a, t) => a + t.amount, 0) * 100) / 100;
        return { rows, totals: { sales: sum((t) => t.kind === "FARE"), refunds: sum((t) => t.kind === "REFUND"), charges: sum((t) => t.kind === "LUGGAGE" || t.kind === "CHANGE_FEE" || t.kind === "BOOKING_FEE"), adjustments: sum((t) => t.kind === "ADJUSTMENT"), net: sum(() => true) } };
    });

    /** Reconciliation for a period (finance US-01). */
    on("get", new RegExp(`${BASE}/finance/reconciliation$`), ({ params, config }) => {
        moneyReader(config);
        const p = period(params);
        const payments = S.payments.filter((x) => inPeriod(x.verifiedAt ?? x.createdAt, p));
        const r = reconcile(payments, S.transactions.filter((t) => inPeriod(t.at, p)), S.feed.filter((f) => inPeriod(f.at, p)));
        return { ...r, exceptions: r.exceptions.map((e) => ({ ...e, resolution: S.resolved[e.id] ?? null })) };
    });
    /** Deals with an exception: a note, and for money with no seat, a refund request that someone else approves. */
    on("post", new RegExp(`${BASE}/finance/exceptions/resolve$`), ({ body, config }) => {
        const who = financeFrom(config);
        const id = String(body?.id ?? "");
        if (!/^[A-Z_]+:/.test(id)) fail(400, "Pick an exception.");
        if (S.resolved[id]) fail(409, "This exception was already dealt with.");
        const note = String(body?.note ?? "").trim() || field("note", "Say what you did about it.");
        let refundId: string | null = null;
        if (body?.refund) {
            const p = S.payments.find((x) => x.id === body?.paymentId) ?? fail(409, "Only a payment we can trace can be refunded here.");
            const b = find(S.bookings, p.bookingIds[0], "booking");
            const rf: RefundRequest = { id: newId("rf"), bookingId: b.id, bookingRef: b.ref, amount: p.amount, reason: note, requestedBy: who.name, requestedAt: Date.now(), status: "PENDING" };
            S.refunds.push(rf);
            refundId = rf.id;
        }
        S.resolved[id] = { by: who.name, at: Date.now(), note, refundId };
        audit(who.name, "Resolved a reconciliation exception", id, note);
        return S.resolved[id];
    });

    // Refunds (finance US-02): approved by someone other than the person who asked.
    on("get", new RegExp(`${BASE}/refunds$`), ({ params, config }) => {
        moneyReader(config);
        const status = params.get("status");
        return S.refunds.filter((r) => !status || r.status === status).sort((a, b) => b.requestedAt - a.requestedAt).map((r) => {
            const b = find(S.bookings, r.bookingId, "booking");
            const pay = S.payments.find((x) => x.id === b.paymentId);
            return { refund: r, passenger: b.passenger.name, phone: b.passenger.phone, method: pay?.method ?? b.paymentMethod ?? "CASH", fare: b.fare };
        });
    });
    on("post", new RegExp(`${BASE}/refunds/([^/]+)$`), ({ match, body, config }) => {
        const who = financeFrom(config);
        const r = find(S.refunds, match[1], "refund");
        if (r.status !== "PENDING") fail(409, "This refund was already decided.");
        if (r.requestedBy === who.name) fail(403, "You can't approve a refund you asked for. Another finance officer must decide it.");
        const approve = !!body?.approve;
        const note = String(body?.note ?? "").trim();
        if (!approve && !note) fields({ note: "Say why the refund is refused." });
        const b = find(S.bookings, r.bookingId, "booking");
        const pay = S.payments.find((x) => x.id === b.paymentId);
        Object.assign(r, { status: approve ? "APPROVED" : "REJECTED", decidedBy: who.name, decidedAt: Date.now(), note: note || null });
        if (approve) {
            const fare = S.transactions.find((t) => t.kind === "FARE" && t.bookingRef === b.ref);
            tx({ kind: "REFUND", bookingRef: b.ref, amount: -r.amount, method: pay?.method === "COMPLIMENTARY" ? "CASH" : pay?.method ?? "CASH", by: who.name, terminalId: fare?.terminalId ?? null, shiftId: null, paymentId: pay?.id ?? null, note: r.reason, linkedTo: fare?.id ?? null });
            b.refundDue = null;
        }
        // Passengers hear the outcome (passenger US-07).
        sms(b.passenger.phone, approve ? `${S.operator.name}: your refund of GHS ${r.amount.toFixed(2)} for ticket ${b.ref} is approved and on its way.` : `${S.operator.name}: your refund for ticket ${b.ref} was not approved. ${note}`);
        audit(who.name, approve ? "Approved a refund" : "Refused a refund", b.ref, note || r.reason);
        return r;
    });

    // Shift review (finance US-02)
    on("get", new RegExp(`${BASE}/finance/shifts$`), ({ params, config }) => {
        moneyReader(config);
        const status = params.get("status");
        return S.shifts.filter((x) => x.status !== "OPEN" && (!status || x.status === status)).sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0)).map(shiftSummary);
    });
    on("post", new RegExp(`${BASE}/finance/shifts/([^/]+)/review$`), ({ match, body, config }) => {
        const who = financeFrom(config);
        const sh = find(S.shifts, match[1], "shift");
        if (sh.status === "OPEN") fail(409, "The shift is still open.");
        if (sh.status === "REVIEWED") fail(409, "This shift was already reviewed.");
        const off = Math.abs(shiftDifference(sh.expectedCash ?? 0, sh.countedCash ?? 0).diff) >= 0.005;
        const note = String(body?.note ?? "").trim();
        if (off && !note) fields({ note: "The drawer didn't balance. Say what was agreed about the difference." });
        Object.assign(sh, { status: "REVIEWED", review: { by: who.name, at: Date.now(), note } });
        audit(who.name, "Reviewed a cashier shift", `${sh.officerName}, ${new Date(sh.openedAt).toDateString()}`, note || null, sh.terminalId);
        return shiftSummary(sh);
    });

    /** A correction is a new record linked to the original; nothing is overwritten (finance US-05). */
    on("post", new RegExp(`${BASE}/finance/adjustments$`), ({ body, config }) => {
        const who = financeFrom(config);
        const orig = find(S.transactions, String(body?.transactionId ?? ""), "transaction");
        const amount = Number(body?.amount);
        const e: Record<string, string> = {};
        if (!Number.isFinite(amount) || amount === 0) e.amount = "Enter the correction, such as -5 or 10.";
        if (!String(body?.reason ?? "").trim()) e.reason = "Say why the record needs correcting.";
        fields(e);
        const t = tx({ kind: "ADJUSTMENT", bookingRef: orig.bookingRef, amount: Math.round(amount * 100) / 100, method: orig.method, by: who.name, terminalId: orig.terminalId, shiftId: null, paymentId: orig.paymentId ?? null, note: String(body.reason).trim(), linkedTo: orig.id });
        audit(who.name, "Recorded an adjustment", orig.bookingRef, t.note);
        return t;
    });

    /**
     * How each terminal did in a period (operator admin US-06): trips, departures, delays and cancellations,
     * seats sold against seats offered, and the ticket money taken there. Admins only.
     */
    on("get", new RegExp(`${BASE}/performance$`), ({ params, config }) => {
        const who = whoFrom(config);
        if (!who.isAdmin) fail(403, "Only the operator administrator sees performance across terminals.");
        const p = period(params);
        const sum = (xs: Transaction[]) => Math.round(xs.reduce((a, x) => a + x.amount, 0) * 100) / 100;
        const rows = S.terminals.map((term) => {
            const trips = S.trips.filter((t) => t.terminalId === term.id && inPeriod(t.departureAt, p));
            const running = trips.filter((t) => t.status !== "CANCELLED");
            const ids = new Set(running.map((t) => t.id));
            const sold = S.bookings.filter((b) => ids.has(b.tripId) && ["CONFIRMED", "BOARDED", "NO_SHOW"].includes(b.status)).length;
            const offered = running.reduce((n, t) => n + t.seats.length, 0);
            const txs = S.transactions.filter((x) => x.terminalId === term.id && inPeriod(x.at, p));
            const sales = sum(txs.filter((x) => x.kind === "FARE"));
            const refunds = sum(txs.filter((x) => x.kind === "REFUND"));
            return {
                terminal: { id: term.id, name: term.name, code: term.code },
                trips: trips.length, departed: trips.filter((t) => t.status === "DEPARTED" || t.status === "ARRIVED").length,
                delayed: trips.filter((t) => t.delayMinutes > 0).length, cancelled: trips.length - running.length,
                seatsOffered: offered, seatsSold: sold, occupancyPct: offered ? Math.round((sold / offered) * 100) : null,
                sales, refunds, net: Math.round((sales + refunds) * 100) / 100,
                online: sum(txs.filter((x) => x.kind === "FARE" && bookingByRef(x.bookingRef)?.channel === "ONLINE")),
            };
        });
        return { rows, from: p.from, to: p.to };
    });

    // Settlements (finance US-03)
    const statementFor = (p: { from: number; to: number }) => {
        const fares = S.transactions.filter((t) => t.kind === "FARE" && t.method !== "COMPLIMENTARY" && inPeriod(t.at, p));
        const sales = fares.map((t) => {
            const b = bookingByRef(t.bookingRef);
            const trip = b ? S.trips.find((x) => x.id === b.tripId) : undefined;
            const bus = S.vehicles.find((v) => v.id === trip?.vehicleId);
            const owner = bus?.ownerId ? S.owners.find((o) => o.id === bus.ownerId) ?? null : null;
            const refunded = S.transactions.filter((x) => x.kind === "REFUND" && x.bookingRef === t.bookingRef).reduce((a, x) => a + x.amount, 0);
            return { gross: Math.round((t.amount + refunded) * 100) / 100, channel: (b?.channel ?? "COUNTER") as "COUNTER" | "ONLINE", owner: owner ? { id: owner.id, name: owner.name } : null };
        });
        const platformFees = S.transactions.filter((t) => t.kind === "BOOKING_FEE" && inPeriod(t.at, p)).reduce((a, t) => a + t.amount, 0);
        const terms = settlementTerms(S.fees, S.policy);
        return { ...settlementLines(sales, terms, S.operator.name, platformFees), terms, from: p.from, to: p.to };
    };
    on("get", new RegExp(`${BASE}/finance/settlement$`), ({ params, config }) => { moneyReader(config); return statementFor(period(params)); });
    on("get", new RegExp(`${BASE}/finance/statements$`), ({ config }) => { moneyReader(config); return [...S.statements].reverse(); });
    on("post", new RegExp(`${BASE}/finance/statements$`), ({ body, config }) => {
        const who = financeFrom(config);
        const p = period(new URLSearchParams({ from: String(body?.from ?? ""), to: String(body?.to ?? "") }));
        if (p.to > startOfDay(Date.now()) + 86_400_000) fail(409, "A period can't end in the future.");
        const st = statementFor(p);
        if (!st.gross) fail(409, "No ticket money in this period.");
        const saved: SettlementStatement = { id: newId("st"), number: `ST-${String(S.statements.length + 1).padStart(4, "0")}`, from: p.from, to: p.to, createdAt: Date.now(), createdBy: who.name, gross: st.gross, lines: st.lines, terms: structuredClone(st.terms) };
        S.statements.push(saved);
        audit(who.name, "Saved a settlement statement", saved.number);
        return saved;
    });

    /** The activity log (auditor US-01, US-02): recorded actions plus every trip's history. */
    on("get", new RegExp(`${BASE}/audit/log$`), ({ params, config }) => {
        moneyReader(config);
        const p = period(params);
        const q = (params.get("q") ?? "").trim().toLowerCase();
        const fromTrips: AuditEntry[] = S.trips.flatMap((t) => t.history.filter((h) => h.by !== "Sample data").map((h, i) => ({
            id: `${t.id}-${i}`, at: h.at, by: h.by, action: h.what, target: `${routeOf(t.routeId).code} ${new Date(t.departureAt).toTimeString().slice(0, 5)}`, reason: h.reason ?? null, terminalId: t.terminalId,
        })));
        return [...S.audit, ...fromTrips]
            .filter((e) => inPeriod(e.at, p) && (!q || `${e.by} ${e.action} ${e.target} ${e.reason ?? ""}`.toLowerCase().includes(q)))
            .sort((a, b) => b.at - a.at).slice(0, 500);
    });

    // ── Phase 8: the M&M platform administrator ─────────────────────
    const platformFrom = (config: any) => {
        const who = whoFrom(config);
        if (!who.roles.includes("SUPER_ADMIN")) fail(403, "Only the M&M platform administrator can do this.");
        return who;
    };
    /** One company's line on the platform page (platform US-03): its set-up, and its tickets and M&M's earnings in the period. */
    const operatorRow = (o: Operator, p = period(new URLSearchParams())) => {
        if (!tenants[o.id]) addTenant(o);
        useTenant(o.id);
        const st = statementFor(p);
        const mm = st.lines.find((l) => l.kind === "MM");
        const row = {
            operator: o, terminals: S.terminals.length, buses: S.vehicles.length, staff: S.staff.filter((x) => x.active).length,
            tickets: mm?.tickets ?? 0, ticketMoney: st.gross, mmEarnings: mm?.amount ?? 0, fees: S.fees,
        };
        useTenant(OP);
        return row;
    };
    on("get", new RegExp(`${BASE}/platform/operators$`), ({ params, config }) => { platformFrom(config); const p = period(params); return S.operators.map((o) => operatorRow(o, p)); });
    /** A company's activity log, for the platform administrator (platform US-03). */
    on("get", new RegExp(`${BASE}/platform/operators/([^/]+)/activity$`), ({ match, config }) => {
        platformFrom(config);
        find(S.operators, match[1], "bus company");
        useTenant(match[1]);
        return [...S.audit].sort((a, b) => b.at - a.at).slice(0, 200);
    });
    const saveOperator = (id: string | null, body: any, config: any) => {
        const who = platformFrom(config);
        const o = { name: String(body?.name ?? "").trim(), code: String(body?.code ?? "").trim().toUpperCase(), phone: body?.phone ? normGhPhone(body.phone) ?? body.phone : null,
            email: String(body?.email ?? "").trim() || null, brandColour: String(body?.brandColour ?? "").trim() || null, status: body?.status === "SUSPENDED" ? "SUSPENDED" as const : "ACTIVE" as const };
        fields(operatorProblems(o));
        if (S.operators.some((x) => x.code === o.code && x.id !== id)) fields({ code: "Another company already uses this code." });
        let rec: Operator;
        if (id) { rec = find(S.operators, id, "bus company"); Object.assign(rec, o); }
        else { rec = { id: newId("op"), ...o }; S.operators.push(rec); addTenant(rec); }
        audit(who.name, id ? "Changed a bus company" : "Added a bus company", rec.name, o.status === "SUSPENDED" ? "Suspended" : null);
        return operatorRow(rec);
    };
    on("post", new RegExp(`${BASE}/platform/operators$`), ({ body, config }) => saveOperator(null, body, config));
    on("put", new RegExp(`${BASE}/platform/operators/([^/]+)$`), ({ match, body, config }) => saveOperator(match[1], body, config));
    /**
     * M&M's fees, agreed with each company separately (platform US-02). A company's own staff read their company's;
     * the platform administrator names the company with ?operatorId= and is the only one who can change them.
     */
    on("get", new RegExp(`${BASE}/platform/fees$`), ({ params, config }) => {
        const who = whoFrom(config);
        const id = params.get("operatorId");
        if (id && who.roles.includes("SUPER_ADMIN")) { find(S.operators, id, "bus company"); useTenant(id); }
        return S.fees;
    });
    on("put", new RegExp(`${BASE}/platform/fees$`), ({ params, body, config }) => {
        const who = platformFrom(config);
        const id = params.get("operatorId");
        if (id) { const o = find(S.operators, id, "bus company"); if (!tenants[o.id]) addTenant(o); useTenant(o.id); }
        const n = (v: unknown) => Number(v);
        const next: PlatformFees = {
            mmCommissionPct: { COUNTER: n(body?.mmCommissionPct?.COUNTER), ONLINE: n(body?.mmCommissionPct?.ONLINE) },
            onlineFeePerSeat: n(body?.onlineFeePerSeat),
        };
        fields(feeProblems(next));
        S.fees = next;
        audit(who.name, "Changed M&M's fees", `Fees for ${S.operator.name}`, body?.reason ?? null);
        return S.fees;
    });

    // ── Phase 8: the public booking site (/book). No sign-in. ────────
    /**
     * Passengers never see anyone else's details (passenger US-08): seats come back only as free or taken, and a
     * booking is found only with its reference AND the phone number it was booked with.
     */
    const PUB = `${BASE}/public`;
    const liveOperator = () => S.operator.status === "ACTIVE" && S.policy.onlineBooking.enabled;
    /** Runs `fn` in every bus company's records in turn and joins the answers (the public site searches them all). */
    const acrossCompanies = <T,>(fn: () => T[]): T[] => { const all = Object.keys(tenants).flatMap((id) => { useTenant(id); return liveOperator() ? fn() : []; }); useTenant(OP); return all; };
    /** Switches to the company whose records pass `test`, such as the one that runs a trip. Stays on Sample Express if none does, so the lookup that follows answers 404. */
    const companyWhere = (test: () => boolean) => { for (const id of Object.keys(tenants)) { useTenant(id); if (test()) return; } useTenant(OP); };
    on("get", new RegExp(`${PUB}/stops$`), () => [...new Set(acrossCompanies(() => S.routes.filter((r) => r.active).flatMap((r) => r.stops.map((x) => x.name))))].sort());
    on("get", new RegExp(`${PUB}/search$`), ({ params }) => {
        const n = Math.max(1, Number(params.get("passengers")) || 1);
        // Passengers compare companies (passenger US-02): one list, cheapest and earliest first within each departure time.
        return acrossCompanies(() => {
            if (n > S.policy.onlineBooking.maxSeatsPerBooking) return [];
            return search(params, "ONLINE").filter((o) => o.seatsFree >= n).map((o) => {
                const route = routeOf(o.routeId);
                return { ...o, operatorName: S.operator.name, brandColour: S.operator.brandColour ?? null, fee: S.fees.onlineFeePerSeat, maxSeats: S.policy.onlineBooking.maxSeatsPerBooking,
                    boardingPoint: route.stops.find((x) => x.id === o.fromStopId)!.name, dropPoint: route.stops.find((x) => x.id === o.toStopId)!.name, conditions: policySummary(S.policy) };
            });
        }).sort((a, b) => a.boardingAt - b.boardingAt || a.fare - b.fare);
    });
    on("get", new RegExp(`${PUB}/trips/([^/]+)/seats$`), ({ match }) => {
        companyWhere(() => S.trips.some((t) => t.id === match[1]));
        const t = find(S.trips, match[1], "trip");
        expireHolds(t);
        return { layout: layoutOfBus(t.vehicleId) ?? null, seats: t.seats.map((x) => ({ label: x.label, free: x.state === "AVAILABLE" })) };
    });
    on("post", new RegExp(`${PUB}/holds$`), ({ body }) => {
        companyWhere(() => S.trips.some((t) => t.id === body?.tripId));
        if (!liveOperator()) fail(409, "Online booking is closed for this company.");
        const h = hold(body, "ONLINE", null);
        return { bookingIds: h.bookings.map((b) => b.id), seats: h.bookings.map((b) => b.seatLabel), fare: h.bookings[0].fare, fee: S.fees.onlineFeePerSeat, holdExpiresAt: h.holdExpiresAt, numbering: h.numbering, passengerFields: S.policy.passengerFields };
    });
    on("post", new RegExp(`${PUB}/holds/release$`), ({ body }) => (companyWhere(() => S.bookings.some((b) => b.id === body?.bookingIds?.[0])), release((body?.bookingIds ?? []).filter((id: string) => S.bookings.find((b) => b.id === id)?.channel === "ONLINE"))));
    on("post", new RegExp(`${PUB}/payments$`), ({ body }) => {
        if (!["MOMO", "CARD"].includes(body?.method)) fields({ method: "Pay by Mobile Money or card." });
        const ids: string[] = body?.bookingIds ?? [];
        companyWhere(() => S.bookings.some((b) => b.id === ids[0]));
        if (ids.some((id) => S.bookings.find((b) => b.id === id)?.channel !== "ONLINE")) fail(403, "These seats weren't held online.");
        const r = pay(body, "", null, "ONLINE");
        return { paymentId: r.payment.id, status: r.payment.status, amount: r.payment.amount };
    });
    const publicTicket = (b: Booking) => {
        const t = tripOfBooking(b);
        const route = routeOf(t.routeId);
        return {
            booking: { ref: b.ref, status: b.status, seatLabel: b.seatLabel, fare: b.fare, fromStopId: b.fromStopId, toStopId: b.toStopId, passenger: { name: b.passenger.name, phone: b.passenger.phone }, qrCode: b.status === "CONFIRMED" || b.status === "BOARDED" ? b.qrCode ?? null : null, paymentMethod: b.paymentMethod ?? null, issue: b.issue ?? null, printCount: b.printCount ?? 0 },
            trip: { id: t.id, routeId: t.routeId, departureAt: t.departureAt, delayMinutes: t.delayMinutes, status: t.status, kind: t.kind },
            route, operatorName: S.operator.name, brandColour: S.operator.brandColour ?? null,
            vehicleReg: S.vehicles.find((v) => v.id === t.vehicleId)?.regNumber ?? null, numbering: layoutOfBus(t.vehicleId)?.numbering ?? "NUMBERED",
            refundIfCancelled: b.status === "CONFIRMED" ? refundable(b) : 0, change: changeAllowed(S.policy, hoursBefore(b)), conditions: policySummary(S.policy),
            refunds: S.refunds.filter((r) => r.bookingId === b.id).map((r) => ({ amount: r.amount, status: r.status })),
        };
    };
    on("get", new RegExp(`${PUB}/payments/([^/]+)$`), ({ match }) => {
        companyWhere(() => S.payments.some((p) => p.id === match[1]));
        const r = checkPayment(match[1], "", null);
        const ok = r.payment.status === "SUCCESS" && r.bookings.every((b) => b.status === "CONFIRMED");
        const lapsed = r.bookings.some((b) => b.status === "CANCELLED");
        return { status: r.payment.status, failureReason: r.payment.failureReason ?? (lapsed ? "Your seats were released before the payment arrived. You'll get your money back." : null), tickets: ok ? r.bookings.map(publicTicket) : [] };
    });
    /** Finds a booking by its reference and phone. Both must match; the answer never says which one was wrong. */
    const ownBooking = (ref: unknown, phone: unknown) => {
        const r = parseTicketCode(String(ref ?? ""))?.ref;
        const ph = normGhPhone(String(phone ?? ""));
        const match = (x: Booking) => x.ref === r && x.passenger.phone === ph && x.status !== "HELD";
        if (r && ph) companyWhere(() => S.bookings.some(match));
        const b = r && ph ? S.bookings.find(match) : undefined;
        return b ?? fail(404, "No booking matches this reference and phone number.");
    };
    on("get", new RegExp(`${PUB}/booking$`), ({ params }) => publicTicket(ownBooking(params.get("ref"), params.get("phone"))));
    on("post", new RegExp(`${PUB}/booking/cancel$`), ({ body }) => {
        const b = ownBooking(body?.ref, body?.phone);
        if (b.status !== "CONFIRMED") fail(409, "Only a paid ticket that hasn't been used can be cancelled.");
        const t = tripOfBooking(b);
        if (t.status !== "PLANNED" && t.status !== "BOARDING") fail(409, "This trip has left.");
        const amount = refundable(b);
        const seat = t.seats.find((x) => x.bookingId === b.id);
        if (seat) Object.assign(seat, { state: "AVAILABLE", bookingId: null, channel: null });
        b.status = "CANCELLED";
        b.issue = null;
        const reason = String(body?.reason ?? "").trim() || "Cancelled online by the passenger";
        log(t, `${b.passenger.name} (online)`, `${b.ref} cancelled`, reason);
        if (amount > 0) S.refunds.push({ id: newId("rf"), bookingId: b.id, bookingRef: b.ref, amount, reason, requestedBy: `${b.passenger.name} (online)`, requestedAt: Date.now(), status: "PENDING" });
        sms(b.passenger.phone, `${S.operator.name}: ticket ${b.ref} is cancelled.${amount > 0 ? ` A refund of GHS ${amount.toFixed(2)} is being processed.` : ""}`);
        return publicTicket(b);
    });
    /**
     * Moves a ticket to another trip on the same journey. The sample takes the change fee as an approved Mobile
     * Money payment from the booking's phone; the real server sends a prompt and waits, as for a new booking.
     */
    on("post", new RegExp(`${PUB}/booking/reschedule$`), ({ body }) => {
        const b = ownBooking(body?.ref, body?.phone);
        if (b.status !== "CONFIRMED") fail(409, "Only a paid ticket that hasn't been used can be changed.");
        const ok = changeAllowed(S.policy, hoursBefore(b));
        if (!ok.ok && b.issue !== "TRIP_CANCELLED") fail(409, ok.message);
        const fee = b.issue === "TRIP_CANCELLED" ? 0 : S.policy.rescheduleFee;
        const from = tripOfBooking(b);
        const to = find(S.trips, String(body?.tripId ?? ""), "trip");
        if (to.routeId !== from.routeId || to.id === from.id) fields({ tripId: "Pick another trip on the same route." });
        const closed = salesClosedReason(to, routeOf(to.routeId).bookingCutoffMinutes, Date.now());
        if (closed) fail(409, closed);
        expireHolds(to);
        const seat = to.seats.find((x) => x.state === "AVAILABLE") ?? fail(409, "That trip is full.");
        if (fee > 0) tx({ kind: "CHANGE_FEE", bookingRef: b.ref, amount: fee, method: "MOMO", by: "Online", terminalId: to.terminalId, shiftId: null, note: "Change of trip online" });
        const old = from.seats.find((x) => x.bookingId === b.id);
        if (old) Object.assign(old, { state: "AVAILABLE", bookingId: null, channel: null });
        Object.assign(seat, { state: "SOLD", bookingId: b.id, channel: "ONLINE" });
        log(from, `${b.passenger.name} (online)`, `${b.ref} moved to another trip`);
        log(to, `${b.passenger.name} (online)`, `${b.ref} moved here, seat ${seat.label}`);
        Object.assign(b, { tripId: to.id, seatLabel: seat.label, issue: null, refundDue: null });
        b.qrCode = signQr(b);
        sms(b.passenger.phone, ticketSms(b));
        return publicTicket(b);
    });

    // ── Phase 8: the Parcel Hub link (PMS US-01 to US-05) ───────────
    /** Parcel staff, by the same sample token. They never see passengers. */
    const pmsFrom = (config: any) => {
        const role = String(config?.headers?.Authorization ?? config?.headers?.get?.("Authorization") ?? "").replace(/^Bearer mock-token-/, "").toUpperCase();
        const main = role === "SUPERADMIN" ? "SUPER_ADMIN" : role;
        if (!["FRONTDESK", "MANAGER", "ADMIN", "SUPER_ADMIN"].includes(main)) fail(403, "Bus cargo is for Parcel Hub staff.");
        const acct = Object.values(DEMO_ACCOUNTS).find((a) => a.role.toUpperCase() === role);
        return { name: acct?.name ?? main, main };
    };
    const pmsTrip = (t: Trip) => {
        const route = routeOf(t.routeId);
        const bus = S.vehicles.find((v) => v.id === t.vehicleId);
        const cargo = t.cargo ?? [];
        return { tripId: t.id, routeCode: route.code, routeName: route.name, stops: route.stops.map((x) => ({ id: x.id, name: x.name })), departureAt: t.departureAt, delayMinutes: t.delayMinutes,
            expectedAt: expectedDeparture(t), status: t.status, departedAt: t.departedAt ?? null, arrivedAt: t.arrivedAt ?? null, vehicleReg: bus?.regNumber ?? null,
            capacityKg: bus?.cargoCapacityKg ?? 0, spaceLeftKg: cargoSpaceLeft(bus?.cargoCapacityKg ?? 0, cargo), cargo, operatorName: S.operator.name };
    };
    /** Upcoming and today's trips, with their status, so parcel staff can follow a parcel on the shared Trip ID. */
    on("get", new RegExp(`${BASE}/pms/trips$`), ({ config }) => {
        pmsFrom(config);
        const from = startOfDay(Date.now());
        return S.trips.filter((t) => t.departureAt >= from && t.departureAt < from + 2 * 86_400_000 && (t.vehicleId || t.status === "CANCELLED")).sort((a, b) => a.departureAt - b.departureAt).map(pmsTrip);
    });
    on("post", new RegExp(`${BASE}/pms/trips/([^/]+)/cargo$`), ({ match, body, config }) => {
        const who = pmsFrom(config);
        const t = find(S.trips, match[1], "trip");
        if (t.status !== "PLANNED" && t.status !== "BOARDING") fail(409, "Parcels can only be added before the bus leaves.");
        const bus = S.vehicles.find((v) => v.id === t.vehicleId) ?? fail(409, "This trip has no bus yet.");
        const c = { ref: String(body?.ref ?? "").trim().toUpperCase(), description: String(body?.description ?? "").trim(), weightKg: Number(body?.weightKg), toStopId: String(body?.toStopId ?? "") };
        const e: Record<string, string> = {};
        if (c.ref.length < 4) e.ref = "Enter the parcel's tracking number.";
        if (!c.description) e.description = "Say what the parcel is.";
        if (!(c.weightKg > 0)) e.weightKg = "Enter the weight in kg.";
        if (!routeOf(t.routeId).stops.slice(1).some((x) => x.id === c.toStopId)) e.toStopId = "Pick where the parcel comes off.";
        fields(e);
        if (S.trips.some((x) => (x.cargo ?? []).some((y) => y.ref === c.ref && !y.handedOverAt) && x.status !== "CANCELLED")) fields({ ref: "This parcel is already on a bus." });
        const left = cargoSpaceLeft(bus.cargoCapacityKg ?? 0, t.cargo ?? []);
        if (c.weightKg > left) fields({ weightKg: `Only ${left} kg of space is left on this bus.` });
        (t.cargo ??= []).push({ ...c, addedBy: who.name, addedAt: Date.now() } as CargoItem);
        log(t, who.name, `Parcel ${c.ref} loaded (${c.weightKg} kg)`);
        return pmsTrip(t);
    });
    on("delete", new RegExp(`${BASE}/pms/trips/([^/]+)/cargo/([^/]+)$`), ({ match, config }) => {
        const who = pmsFrom(config);
        const t = find(S.trips, match[1], "trip");
        if (t.status !== "PLANNED" && t.status !== "BOARDING") fail(409, "The bus has left: the cargo manifest is final.");
        const i = (t.cargo ?? []).findIndex((c) => c.ref === decodeURIComponent(match[2]));
        if (i < 0) fail(404, "That parcel isn't on this trip.");
        t.cargo!.splice(i, 1);
        log(t, who.name, `Parcel ${decodeURIComponent(match[2])} taken off`);
        return pmsTrip(t);
    });
    on("post", new RegExp(`${BASE}/pms/trips/([^/]+)/cargo/([^/]+)/handover$`), ({ match, body, config }) => {
        const who = pmsFrom(config);
        const t = find(S.trips, match[1], "trip");
        if (t.status !== "ARRIVED") fail(409, "Confirm the handover once the bus has arrived.");
        const c = (t.cargo ?? []).find((x) => x.ref === decodeURIComponent(match[2])) ?? fail(404, "That parcel isn't on this trip.");
        if (c.handedOverAt) fail(409, "This parcel was already handed over.");
        const receivedBy = String(body?.receivedBy ?? "").trim() || field("receivedBy", "Who received the parcel from the driver?");
        Object.assign(c, { handedOverAt: Date.now(), handedOverBy: who.name, receivedBy });
        log(t, who.name, `Parcel ${c.ref} handed over`, `Received by ${receivedBy}`);
        return pmsTrip(t);
    });

    // Sample money for today, so finance has something to reconcile from the start.
    {
        const now = Date.now();
        const sh: Shift = { id: newId("shift"), operatorId: S.operator.id, officerName: "Yaw Boakye", terminalId: "term-acc", openedAt: now - 6 * 3_600_000, openingFloat: 100, status: "OPEN" };
        S.shifts.push(sh);
        const paidRef = (m: string, i: number) => (m === "MOMO" ? `MP${now - i}` : m === "CARD" ? `CD${now - i}` : null);
        S.bookings.filter((b) => !b.paymentId && b.paymentMethod && b.status !== "HELD").forEach((b, i) => {
            const at = b.soldAt ?? now;
            const p: Payment = { id: newId("pay"), bookingIds: [b.id], amount: b.fare, method: b.paymentMethod!, status: "SUCCESS", createdAt: at, verifiedAt: at, providerRef: paidRef(b.paymentMethod!, i) };
            if (p.method === "MOMO") Object.assign(p, { payerPhone: b.passenger.phone, network: "MTN" });
            S.payments.push(p);
            b.paymentId = p.id;
            const t = tx({ kind: "FARE", bookingRef: b.ref, amount: b.fare, method: p.method, by: b.soldBy ?? "Online", terminalId: tripOfBooking(b).terminalId, shiftId: b.channel === "COUNTER" ? sh.id : null, paymentId: p.id });
            t.at = at;
        });
        // The providers' settlement report, with the kinds of mistakes finance must catch.
        const digital = S.payments.filter((p) => p.providerRef);
        digital.slice(0, -1).forEach((p, i) => S.feed.push({ id: newId("fd"), provider: p.method === "MOMO" ? "MTN MoMo" : "Card acquirer", method: p.method as "MOMO" | "CARD", providerRef: p.providerRef!,
            amount: i === 1 ? p.amount - 10 : p.amount, at: (p.verifiedAt ?? now) + 60_000, fee: Math.round(p.amount) / 100 }));
        if (S.feed[0]) S.feed.push({ ...S.feed[0], id: newId("fd") });
        S.feed.push({ id: newId("fd"), provider: "MTN MoMo", method: "MOMO", providerRef: `MP${now}-X`, amount: 150, at: now - 3_600_000, fee: 1.5 });
        // A payment that arrived after its hold ran out: no ticket was issued.
        const t3 = S.trips.find((t) => t.routeId === "route-acc-tdi" && t.kind === "SCHEDULED" && t.status === "PLANNED" && t.seats.length);
        if (t3) {
            const late: Booking = { id: newId("bk"), ref: makeTicketRef(++refSeq), operatorId: S.operator.id, tripId: t3.id, seatLabel: null, fromStopId: "acc", toStopId: "tdi", passenger: { name: "Nana Yeboah", phone: "0245550101" }, fare: 120, status: "CANCELLED", channel: "ONLINE", printCount: 0 };
            S.bookings.push(late);
            const p: Payment = { id: newId("pay"), bookingIds: [late.id], amount: 120, method: "MOMO", status: "SUCCESS", createdAt: now - 2 * 3_600_000, verifiedAt: now - 2 * 3_600_000 + 13 * 60_000, providerRef: `MP${now}-L`, late: true, payerPhone: "0245550101", network: "MTN" };
            S.payments.push(p);
            late.paymentId = p.id;
            S.feed.push({ id: newId("fd"), provider: "MTN MoMo", method: "MOMO", providerRef: p.providerRef!, amount: 120, at: p.verifiedAt! + 60_000, fee: 1.2 });
            // A counter ticket the passenger cancelled: the officer asked for a refund, finance decides.
            const gone = S.bookings.find((b) => b.tripId === t3.id && b.status === "CONFIRMED" && b.channel === "COUNTER");
            if (gone) {
                const seat = t3.seats.find((x) => x.bookingId === gone.id);
                if (seat) Object.assign(seat, { state: "AVAILABLE", bookingId: null, channel: null });
                gone.status = "CANCELLED";
                S.refunds.push({ id: newId("rf"), bookingId: gone.id, bookingRef: gone.ref, amount: Math.round(gone.fare * 50) / 100, reason: "Passenger can no longer travel", requestedBy: "Yaw Boakye", requestedAt: now - 30 * 60_000, status: "PENDING" });
                log(t3, "Yaw Boakye", `${gone.ref} cancelled`, "Passenger can no longer travel");
            }
        }
        const expected = expectedCash(sh.openingFloat, S.transactions.filter((t) => t.shiftId === sh.id));
        Object.assign(sh, { status: "CLOSED", closedAt: now - 10 * 60_000, expectedCash: expected, countedCash: expected - 3.5, handedTo: "Ama Serwaa", note: "Gave too much change to one passenger" });
        S.shifts.push({ id: newId("shift"), operatorId: S.operator.id, officerName: "Grace Asamoah", terminalId: "term-ksi", openedAt: now - 9 * 3_600_000, openingFloat: 50, status: "CLOSED", closedAt: now - 4 * 3_600_000, expectedCash: 50, countedCash: 50, handedTo: "Daniel Kumi", note: null });
        audit("Abena Owusu", "Changed fares", "ACC-KSI", "New fuel prices");
        audit("Abena Owusu", "Switched an account off", "Mercy Otoo", "Left the company");
    }
};
