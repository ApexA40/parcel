/**
 * Ticketing Hub (bus terminal ticketing, "M&M TMS"): shared types and rules.
 *
 * Both the screens and the sample backend (src/mocks/ticketingMock.ts) use these, so the sample data obeys the
 * same rules the real server must enforce. Anything here that protects money or seats must ALSO be enforced by
 * the backend: the browser can't be trusted on its own.
 */

// ── Roles ───────────────────────────────────────────────────────
/**
 * Staff roles that belong to the Ticketing Hub. Each transport operator (bus company) is a tenant, so its ADMIN is
 * the operator administrator and SUPER_ADMIN is the M&M platform administrator.
 */
export const TICKETING_ROLES = ["STATION_MASTER", "TICKET_OFFICER", "BOARDING_OFFICER", "TRANSPORT_DRIVER", "FINANCE_OFFICER", "AUDITOR"] as const;
export type TicketingRole = (typeof TICKETING_ROLES)[number];

/** Everyone who may open the Ticketing Hub. */
export const TICKETING_HUB_ROLES: string[] = [...TICKETING_ROLES, "ADMIN", "SUPER_ADMIN"];

export const TICKETING_ROLE_LABEL: Record<string, string> = {
    STATION_MASTER: "Station master",
    TICKET_OFFICER: "Ticketing officer",
    BOARDING_OFFICER: "Boarding officer",
    TRANSPORT_DRIVER: "Driver",
    FINANCE_OFFICER: "Finance officer",
    AUDITOR: "Auditor",
    ADMIN: "Operator administrator",
    SUPER_ADMIN: "Platform administrator",
};

/**
 * All the roles a person holds. The brief says one employee may hold several roles, so the login may send a
 * `roles` list next to the main `role`. Older logins only send `role`, which still works.
 */
export const rolesOf = (user?: { role?: string | null; roles?: string[] | null } | null): string[] => {
    const all = [user?.role, ...(user?.roles ?? [])].filter(Boolean).map((r) => String(r).toUpperCase());
    return [...new Set(all)];
};

export const canEnterTicketing = (roles: string[]) => roles.some((r) => TICKETING_HUB_ROLES.includes(r));

/** The first ticketing page for someone who logs in with these roles. */
export const ticketingHome = (_roles: string[]) => "/ticketing/overview";

/**
 * The Ticketing Hub needs the backend in docs/TICKETING_BACKEND_HANDOVER.md. Until it's live, it stays hidden on
 * the real site; set VITE_TICKETING=true to show it. Sample-data mode (npm run dev:mock) always shows it.
 */
export const TICKETING_LIVE = import.meta.env.VITE_TICKETING === "true" || import.meta.env.VITE_USE_MOCK_API === "true";

// ── Records ─────────────────────────────────────────────────────
export type OperatorStatus = "ACTIVE" | "SUSPENDED";
export interface Operator { id: string; name: string; code: string; status: OperatorStatus; phone?: string | null }

export interface Terminal { id: string; operatorId: string; name: string; code: string; town: string; region: string; phone?: string | null; active: boolean }

export type StopKind = "BOARDING" | "DROPPING" | "BOTH";
/** A point on a route, in travel order. The first stop is the origin, the last the destination. */
export interface RouteStop { id: string; name: string; kind: StopKind; terminalId?: string | null; minutesFromStart: number }

export interface Route {
    id: string;
    operatorId: string;
    code: string;
    name: string;
    stops: RouteStop[];
    distanceKm: number;
    /** How long before departure passengers must report. */
    reportingMinutes: number;
    /** Sales close this many minutes before departure. */
    bookingCutoffMinutes: number;
    active: boolean;
}

/** The price from one stop to another on a route, in GHS. */
export interface Fare { routeId: string; fromStopId: string; toStopId: string; amount: number }

export type SeatNumbering = "NUMBERED" | "UNASSIGNED";
/** One cell of a seat plan: a seat with its label, an aisle, or an empty space. */
export type LayoutCell = { kind: "SEAT"; label: string } | { kind: "AISLE" } | { kind: "EMPTY" };
export interface SeatLayout { id: string; operatorId: string; name: string; numbering: SeatNumbering; rows: LayoutCell[][]; capacity: number }

export type VehicleStatus = "ACTIVE" | "OUT_OF_SERVICE";
export interface Vehicle {
    id: string;
    operatorId: string;
    regNumber: string;
    make: string;
    model: string;
    layoutId: string;
    ownerId?: string | null;
    /** Cargo space the Parcel Hub may use on a trip. */
    cargoCapacityKg: number;
    status: VehicleStatus;
}
export interface VehicleOwner { id: string; operatorId: string; name: string; phone: string }
export interface TransportDriver { id: string; operatorId: string; name: string; phone: string; licenceNo: string; licenceExpiry: number }

// ── Seat plans ──────────────────────────────────────────────────
/**
 * Builds a seat plan: `rows` rows of `left` + aisle + `right` seats, plus an optional full back row with no aisle.
 * Seats are numbered 1, 2, 3… from the front, left to right, as passengers read them.
 */
export const buildLayout = (p: { rows: number; left: number; right: number; backRow?: number }): { rows: LayoutCell[][]; capacity: number } => {
    let n = 0;
    const seat = (): LayoutCell => ({ kind: "SEAT", label: String(++n) });
    const rows: LayoutCell[][] = [];
    for (let r = 0; r < p.rows; r++) {
        rows.push([
            ...Array.from({ length: p.left }, seat),
            { kind: "AISLE" },
            ...Array.from({ length: p.right }, seat),
        ]);
    }
    if (p.backRow) rows.push(Array.from({ length: p.backRow }, seat));
    return { rows, capacity: n };
};

export const seatLabels = (layout: Pick<SeatLayout, "rows">) =>
    layout.rows.flat().flatMap((c) => (c.kind === "SEAT" ? [c.label] : []));

/** Problems with a seat plan, if any. Labels must be unique, or two tickets could carry the same seat. */
export const layoutProblems = (layout: Pick<SeatLayout, "name" | "rows">): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!layout.name?.trim()) e.name = "Give the seat plan a name.";
    const labels = seatLabels(layout);
    if (!labels.length) e.rows = "Add at least one seat.";
    const dupes = labels.filter((l, i) => labels.indexOf(l) !== i);
    if (dupes.length) e.rows = `Seat ${dupes[0]} appears more than once.`;
    return e;
};

// ── Seats on a trip ─────────────────────────────────────────────
/**
 * Every seat on a trip is in one of these states. Counter and online sales share one list of seats per trip,
 * so a seat can only be sold once.
 */
export type SeatState = "AVAILABLE" | "HELD" | "SOLD" | "BOARDED" | "BLOCKED";
export type SeatAction = "HOLD" | "RELEASE" | "SELL" | "BOARD" | "CANCEL" | "BLOCK" | "UNBLOCK";

const MOVES: Record<SeatAction, Partial<Record<SeatState, SeatState>>> = {
    HOLD: { AVAILABLE: "HELD" },
    RELEASE: { HELD: "AVAILABLE" },
    // A ticket is issued only from a hold, so payment always happens while the seat is reserved.
    SELL: { HELD: "SOLD" },
    BOARD: { SOLD: "BOARDED" },
    CANCEL: { SOLD: "AVAILABLE" },
    BLOCK: { AVAILABLE: "BLOCKED" },
    UNBLOCK: { BLOCKED: "AVAILABLE" },
};

const REFUSAL: Record<SeatAction, string> = {
    HOLD: "This seat isn't available any more. Pick another seat.",
    RELEASE: "This seat isn't on hold.",
    SELL: "This seat must be held before it can be sold. The hold may have expired.",
    BOARD: "Only a sold seat can be boarded.",
    CANCEL: "Only a sold seat that hasn't boarded can be cancelled.",
    BLOCK: "Only an available seat can be blocked.",
    UNBLOCK: "This seat isn't blocked.",
};

/** The seat's next state, or the reason the action is refused. */
export const seatMove = (from: SeatState, action: SeatAction): { ok: true; to: SeatState } | { ok: false; message: string } => {
    const to = MOVES[action][from];
    return to ? { ok: true, to } : { ok: false, message: REFUSAL[action] };
};

/** Holds expire on their own so abandoned bookings give seats back (brief section 11: proposed 10 minutes). */
export const DEFAULT_HOLD_MINUTES = 10;
export const holdExpiresAt = (heldAt: number, minutes = DEFAULT_HOLD_MINUTES) => heldAt + minutes * 60_000;
export const holdExpired = (heldAt: number, now: number, minutes = DEFAULT_HOLD_MINUTES) => now >= holdExpiresAt(heldAt, minutes);

// ── Routes and fares ────────────────────────────────────────────
export const routeProblems = (r: Pick<Route, "code" | "name" | "stops" | "reportingMinutes" | "bookingCutoffMinutes">): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!r.code?.trim()) e.code = "Enter a route code.";
    if (!r.name?.trim()) e.name = "Enter a route name.";
    if (r.stops.length < 2) e.stops = "A route needs at least a start and an end.";
    else {
        const first = r.stops[0], last = r.stops[r.stops.length - 1];
        if (first.kind === "DROPPING") e.stops = "Passengers must be able to board at the first stop.";
        else if (last.kind === "BOARDING") e.stops = "Passengers must be able to get off at the last stop.";
        else if (first.minutesFromStart !== 0) e.stops = "The first stop is the start, at 0 minutes.";
        else if (r.stops.some((s, i) => i > 0 && s.minutesFromStart <= r.stops[i - 1].minutesFromStart)) e.stops = "Each stop must come later than the one before it.";
        const names = r.stops.map((s) => s.name.trim().toLowerCase());
        if (!e.stops && names.some((n, i) => !n || names.indexOf(n) !== i)) e.stops = "Each stop needs its own name.";
    }
    if (!(r.reportingMinutes > 0)) e.reportingMinutes = "Reporting time must be more than 0 minutes.";
    if (!(r.bookingCutoffMinutes >= 0)) e.bookingCutoffMinutes = "Booking cutoff can't be negative.";
    return e;
};

/**
 * The fare from one stop to another, or null if none is set. For the MVP a passenger getting on or off at a
 * middle stop still holds the seat for the whole trip (brief section 11), only the price differs.
 */
export const fareFor = (fares: Fare[], routeId: string, fromStopId: string, toStopId: string) =>
    fares.find((f) => f.routeId === routeId && f.fromStopId === fromStopId && f.toStopId === toStopId)?.amount ?? null;

export const routeEnds = (r: Pick<Route, "stops">) => ({ from: r.stops[0], to: r.stops[r.stops.length - 1] });

export const minutesLabel = (m: number) => {
    const h = Math.floor(m / 60), mm = m % 60;
    return h ? (mm ? `${h} h ${mm} min` : `${h} h`) : `${mm} min`;
};

// ── Ticket references ───────────────────────────────────────────
/** No 0/O, 1/I/L or 5/S, so a reference read out over the phone or typed at the gate isn't misread. */
const REF_CHARS = "ABCDEFGHJKMNPQRTUVWXYZ2346789";

const checkChar = (body: string) => {
    // Weighted sum, so swapping two neighbouring characters changes the check character.
    const sum = [...body].reduce((s, ch, i) => s + REF_CHARS.indexOf(ch) * (i + 1), 0);
    return REF_CHARS[sum % REF_CHARS.length];
};

/** A ticket reference such as "TK-7QD4XM-R": six characters from a number, then a check character. */
export const makeTicketRef = (n: number) => {
    let v = Math.abs(Math.floor(n)), body = "";
    for (let i = 0; i < 6; i++) { body = REF_CHARS[v % REF_CHARS.length] + body; v = Math.floor(v / REF_CHARS.length); }
    return `TK-${body}-${checkChar(body)}`;
};

/** Whether a typed reference is well formed. Catches most typing mistakes before asking the server. */
export const isTicketRef = (s: string) => {
    const m = /^TK-([A-Z0-9]{6})-([A-Z0-9])$/.exec(s.trim().toUpperCase());
    return !!m && [...m[1]].every((c) => REF_CHARS.includes(c)) && checkChar(m[1]) === m[2];
};
