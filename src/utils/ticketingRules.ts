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
/** Where each person starts. Someone with two jobs starts at the busier one (a ticket officer at the overview). */
export const ticketingHome = (roles: string[]) =>
    roles.includes("STATION_MASTER") ? "/ticketing/trips"
        : roles.includes("TRANSPORT_DRIVER") ? "/ticketing/my-trips"
            : roles.includes("BOARDING_OFFICER") && !roles.includes("TICKET_OFFICER") ? "/ticketing/boarding"
                : roles.includes("FINANCE_OFFICER") ? "/ticketing/reconciliation"
                : roles.includes("AUDITOR") ? "/ticketing/audit-log"
                : "/ticketing/overview";

/**
 * The Ticketing Hub needs the backend in docs/TICKETING_BACKEND_HANDOVER.md. Until it's live, it stays hidden on
 * the real site; set VITE_TICKETING=true to show it. Sample-data mode (npm run dev:mock) always shows it.
 */
export const TICKETING_LIVE = import.meta.env.VITE_TICKETING === "true" || import.meta.env.VITE_USE_MOCK_API === "true";

// ── Records ─────────────────────────────────────────────────────
export type OperatorStatus = "ACTIVE" | "SUSPENDED";
export interface Operator {
    id: string; name: string; code: string; status: OperatorStatus; phone?: string | null;
    email?: string | null;
    /** The company's colour on its tickets and its page on the public booking site, as #RRGGBB. */
    brandColour?: string | null;
}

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

// ── Set-up records (phase 2: the operator administrator) ─────────
const req = (v: unknown) => typeof v === "string" ? !!v.trim() : v !== null && v !== undefined;

/** Ghana numbers as stored: 10 digits starting with 0. Accepts +233 and spaces. */
export const normGhPhone = (s: string) => {
    const d = (s ?? "").replace(/\D/g, "").replace(/^233/, "0");
    return /^0\d{9}$/.test(d) ? d : null;
};

export const terminalProblems = (t: Partial<Terminal>): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!req(t.name)) e.name = "Enter the terminal's name.";
    if (!/^[A-Z]{2,4}$/.test((t.code ?? "").trim().toUpperCase())) e.code = "Use a short code of 2 to 4 letters, such as ACC.";
    if (!req(t.town)) e.town = "Enter the town.";
    if (!req(t.region)) e.region = "Enter the region.";
    if (t.phone && !normGhPhone(t.phone)) e.phone = "Enter a 10-digit phone number.";
    return e;
};

export const ownerProblems = (o: Partial<VehicleOwner>): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!req(o.name)) e.name = "Enter the owner's name.";
    if (!normGhPhone(o.phone ?? "")) e.phone = "Enter a 10-digit phone number.";
    return e;
};

/** Ghana number plates, e.g. GR 2451-24 or GT 123-20. */
export const normRegNumber = (s: string) => {
    const m = /^([A-Z]{1,3})\s*-?\s*(\d{1,4})\s*-\s*(\d{2})$/.exec((s ?? "").trim().toUpperCase());
    return m ? `${m[1]} ${m[2]}-${m[3]}` : null;
};

export const vehicleProblems = (v: Partial<Vehicle>): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!normRegNumber(v.regNumber ?? "")) e.regNumber = "Enter the number plate like GR 2451-24.";
    if (!req(v.make)) e.make = "Enter the make.";
    if (!req(v.model)) e.model = "Enter the model.";
    if (!req(v.layoutId)) e.layoutId = "Pick a seat plan.";
    if (!(Number(v.cargoCapacityKg) >= 0)) e.cargoCapacityKg = "Cargo space can't be negative.";
    return e;
};

export const driverProblems = (d: Partial<TransportDriver>, now = Date.now()): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!req(d.name)) e.name = "Enter the driver's name.";
    if (!normGhPhone(d.phone ?? "")) e.phone = "Enter a 10-digit phone number.";
    if (!req(d.licenceNo)) e.licenceNo = "Enter the licence number.";
    if (!d.licenceExpiry) e.licenceExpiry = "Enter when the licence expires.";
    else if (d.licenceExpiry < now) e.licenceExpiry = "This licence has expired. A driver needs a valid licence.";
    return e;
};

/** Licence state for lists: expired, expiring within 30 days, or fine. */
export const licenceState = (expiry: number, now = Date.now()): "EXPIRED" | "EXPIRING" | "VALID" =>
    expiry < now ? "EXPIRED" : expiry - now < 30 * 86_400_000 ? "EXPIRING" : "VALID";

// Fares
/** Every pair of stops a passenger can travel between: board at the first, get off at a later one. */
export const travelPairs = (r: Pick<Route, "stops">) => {
    const out: { from: RouteStop; to: RouteStop }[] = [];
    r.stops.forEach((from, i) => {
        if (from.kind === "DROPPING") return;
        r.stops.slice(i + 1).forEach((to) => { if (to.kind !== "BOARDING") out.push({ from, to }); });
    });
    return out;
};

/** Fares must cover every pair, each more than 0. Keys are "from>to" stop ids. */
export const fareProblems = (r: Pick<Route, "stops">, amounts: Record<string, number | string | null | undefined>): Record<string, string> => {
    const e: Record<string, string> = {};
    for (const { from, to } of travelPairs(r)) {
        const v = Number(amounts[`${from.id}>${to.id}`]);
        if (!(v > 0)) e[`${from.id}>${to.id}`] = `Enter a fare from ${from.name} to ${to.name}.`;
    }
    return e;
};

// Schedules
export type TripKind = "SCHEDULED" | "FILL_AND_GO";
/** A repeating departure: the route, the time, the days, and the usual bus. Phase 3 makes trips from these. */
export interface Schedule {
    id: string;
    operatorId: string;
    routeId: string;
    kind: TripKind;
    /** "HH:MM", local time. Fill-and-go trips leave when full, so this is when loading starts. */
    departureTime: string;
    /** 0 = Sunday … 6 = Saturday. */
    days: number[];
    defaultVehicleId?: string | null;
    active: boolean;
}
export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const scheduleProblems = (s: Partial<Schedule>): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!req(s.routeId)) e.routeId = "Pick a route.";
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s.departureTime ?? "")) e.departureTime = "Enter a time like 07:30.";
    if (!s.days?.length) e.days = "Pick at least one day.";
    return e;
};

// Policies
/** Whether a passenger detail is asked for: not at all, optionally, or always. */
export type FieldRule = "OFF" | "OPTIONAL" | "REQUIRED";
export const FIELD_RULE_WORD: Record<FieldRule, string> = { OFF: "Don't ask", OPTIONAL: "Ask, optional", REQUIRED: "Required" };
/** Refund when cancelling at least `minHoursBefore` hours before departure. */
export interface RefundTier { minHoursBefore: number; refundPercent: number }
export interface TicketingPolicy {
    refundTiers: RefundTier[];
    /** Changing to another trip is allowed until this many hours before departure, for this fee. */
    rescheduleUntilHours: number;
    rescheduleFee: number;
    onlineBooking: {
        enabled: boolean;
        /** Unpaid online seats are released after this many minutes. */
        holdMinutes: number;
        maxSeatsPerBooking: number;
        /** Share of each trip's seats offered online, unless the station master changes it for a trip. */
        defaultOnlineSharePercent: number;
        allowFillAndGo: boolean;
    };
    luggage: { freeKg: number; chargePerKg: number };
    /**
     * Which passenger details the company asks for on the manifest (ticketing officer US-02). Name and phone are
     * always needed. Email is asked once per booking, of the first passenger.
     */
    passengerFields: { nextOfKinPhone: FieldRule; idNumber: FieldRule; email: FieldRule };
    /**
     * The company's own agreements, used to work out settlements (finance US-03). Set by the operator admin.
     * M&M's commission and booking fee are not here: the platform administrator sets those (PlatformFees).
     */
    shares: {
        /** The transport union's levy per ticket, in GHS. */
        unionLevyPerTicket: number;
        /** What a bus owner gets of the fare left after commission and levy, in %, when the company doesn't own the bus. */
        ownerSharePct: number;
    };
}

export const DEFAULT_POLICY: TicketingPolicy = {
    refundTiers: [{ minHoursBefore: 24, refundPercent: 100 }, { minHoursBefore: 2, refundPercent: 50 }],
    rescheduleUntilHours: 2,
    rescheduleFee: 10,
    onlineBooking: { enabled: true, holdMinutes: DEFAULT_HOLD_MINUTES, maxSeatsPerBooking: 6, defaultOnlineSharePercent: 40, allowFillAndGo: false },
    luggage: { freeKg: 20, chargePerKg: 2 },
    passengerFields: { nextOfKinPhone: "OPTIONAL", idNumber: "OFF", email: "OPTIONAL" },
    shares: { unionLevyPerTicket: 1, ownerSharePct: 70 },
};

export const policyProblems = (p: TicketingPolicy): Record<string, string> => {
    const e: Record<string, string> = {};
    const tiers = p.refundTiers;
    if (tiers.some((t) => !(t.minHoursBefore >= 0) || !(t.refundPercent >= 0 && t.refundPercent <= 100))) e.refundTiers = "Each refund needs hours of 0 or more and a percentage from 0 to 100.";
    else if (tiers.some((t, i) => i > 0 && !(t.minHoursBefore < tiers[i - 1].minHoursBefore))) e.refundTiers = "List refunds from the earliest cancellation to the latest, each with fewer hours.";
    else if (tiers.some((t, i) => i > 0 && t.refundPercent > tiers[i - 1].refundPercent)) e.refundTiers = "A later cancellation can't get a bigger refund.";
    if (!(p.rescheduleUntilHours >= 0)) e.rescheduleUntilHours = "Enter 0 or more hours.";
    if (!(p.rescheduleFee >= 0)) e.rescheduleFee = "The fee can't be negative.";
    const o = p.onlineBooking;
    if (!(o.holdMinutes >= 5 && o.holdMinutes <= 30)) e.holdMinutes = "Hold seats for 5 to 30 minutes.";
    if (!(o.maxSeatsPerBooking >= 1 && o.maxSeatsPerBooking <= 20)) e.maxSeatsPerBooking = "Allow 1 to 20 seats per booking.";
    if (!(o.defaultOnlineSharePercent >= 0 && o.defaultOnlineSharePercent <= 100)) e.defaultOnlineSharePercent = "Enter a share from 0 to 100%.";
    if (!(p.luggage.freeKg >= 0)) e.freeKg = "Free luggage can't be negative.";
    if (!(p.luggage.chargePerKg >= 0)) e.chargePerKg = "The charge can't be negative.";
    if (!(p.shares.unionLevyPerTicket >= 0 && p.shares.unionLevyPerTicket <= 20)) e.unionLevyPerTicket = "The levy must be from GHS 0 to 20.";
    if (!(p.shares.ownerSharePct >= 0 && p.shares.ownerSharePct <= 100)) e.ownerSharePct = "The owner's share must be from 0 to 100%.";
    return e;
};

/** The refund for cancelling `hoursBefore` hours before departure, rounded to the pesewa. */
export const refundFor = (p: Pick<TicketingPolicy, "refundTiers">, paid: number, hoursBefore: number) => {
    const tier = p.refundTiers.find((t) => hoursBefore >= t.minHoursBefore);
    return Math.round(paid * (tier?.refundPercent ?? 0)) / 100;
};

// Staff
/** Roles that work at one terminal. The others cover the whole company. */
export const TERMINAL_ROLES = ["STATION_MASTER", "TICKET_OFFICER", "BOARDING_OFFICER", "TRANSPORT_DRIVER"];
export interface StaffMember {
    id: string;
    operatorId: string;
    name: string;
    phone: string;
    email?: string | null;
    /** Every role the person holds. The first is their main role. */
    roles: string[];
    terminalId: string | null;
    active: boolean;
}

/**
 * Roles one person must not hold together (brief: separation of duties). A ticketing officer who is also
 * finance could approve their own refunds; an auditor must stay independent of what they audit.
 */
export const roleConflict = (roles: string[]): string | null => {
    if (roles.includes("AUDITOR") && roles.length > 1) return "An auditor can't hold other roles, so their checks stay independent.";
    if (roles.includes("TICKET_OFFICER") && roles.includes("FINANCE_OFFICER")) return "A ticketing officer can't also be a finance officer, or they could approve their own refunds.";
    return null;
};

export const staffProblems = (s: Partial<StaffMember>): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!req(s.name)) e.name = "Enter the person's name.";
    if (!normGhPhone(s.phone ?? "")) e.phone = "Enter a 10-digit phone number.";
    if (s.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.email)) e.email = "Enter a valid email address.";
    const roles = s.roles ?? [];
    if (!roles.length) e.roles = "Pick at least one role.";
    else if (roles.some((r) => !TICKETING_ROLES.includes(r as TicketingRole))) e.roles = "Pick ticketing roles only.";
    else {
        const c = roleConflict(roles);
        if (c) e.roles = c;
        else if (roles.some((r) => TERMINAL_ROLES.includes(r)) && !s.terminalId) e.terminalId = "Pick the terminal this person works at.";
    }
    return e;
};

// Seat plan editing
/** Numbers the seats again 1, 2, 3… in reading order, after seats are added or removed. */
export const renumber = (rows: LayoutCell[][]): LayoutCell[][] => {
    let n = 0;
    return rows.map((row) => row.map((c) => (c.kind === "SEAT" ? { kind: "SEAT" as const, label: String(++n) } : c)));
};
/** What a cell becomes when tapped in the editor: seat → aisle → empty → seat. */
export const nextCellKind = (c: LayoutCell): LayoutCell["kind"] => (c.kind === "SEAT" ? "AISLE" : c.kind === "AISLE" ? "EMPTY" : "SEAT");

// ── Trips (phase 3: the station master) ─────────────────────────
export type TripStatus = "PLANNED" | "BOARDING" | "DEPARTED" | "ARRIVED" | "CANCELLED";
export const TRIP_STATUS_LABEL: Record<TripStatus, string> = { PLANNED: "Planned", BOARDING: "Boarding", DEPARTED: "Departed", ARRIVED: "Arrived", CANCELLED: "Cancelled" };

/** One seat on one trip. `bookingId` points at the ticket for held, sold and boarded seats. */
export interface TripSeat { label: string; state: SeatState; bookingId?: string | null; heldAt?: number | null; channel?: "COUNTER" | "ONLINE" | null }

export interface TripEvent { at: number; by: string; what: string; reason?: string | null }

export interface Trip {
    id: string;
    operatorId: string;
    routeId: string;
    scheduleId?: string | null;
    kind: TripKind;
    /** Where the trip starts. */
    terminalId: string;
    /** Planned departure. For fill-and-go, when loading starts. */
    departureAt: number;
    delayMinutes: number;
    vehicleId: string | null;
    driverId: string | null;
    status: TripStatus;
    salesOpen: boolean;
    /** How many of the seats may be sold online. */
    onlineSeats: number;
    seats: TripSeat[];
    /** Fill-and-go queue position at the terminal; 1 loads first. */
    queuePosition?: number | null;
    departedAt?: number | null;
    arrivedAt?: number | null;
    history: TripEvent[];
    /** What the driver reported from the road (driver US-02). The station master decides what to change. */
    reports?: DriverReport[];
    /** Parcels the Parcel Hub put on this bus (PMS US-02). */
    cargo?: CargoItem[];
}

/** A parcel on a bus. Arrival alone doesn't mark it received: someone confirms the handover (PMS US-04). */
export interface CargoItem {
    ref: string; description: string; weightKg: number; toStopId: string;
    addedBy: string; addedAt: number;
    handedOverAt?: number | null; handedOverBy?: string | null; receivedBy?: string | null;
}

/** Room left for parcels on a bus, in kg. */
export const cargoSpaceLeft = (capacityKg: number, cargo: Pick<CargoItem, "weightKg">[]) => Math.round((capacityKg - cargo.reduce((a, c) => a + c.weightKg, 0)) * 10) / 10;

export interface DriverReport { at: number; by: string; kind: "DELAY" | "ARRIVED"; minutes?: number | null; note?: string | null }

export const expectedDeparture = (t: Pick<Trip, "departureAt" | "delayMinutes">) => t.departureAt + t.delayMinutes * 60_000;

export const seatCounts = (seats: Pick<TripSeat, "state">[]) => {
    const c: Record<SeatState, number> = { AVAILABLE: 0, HELD: 0, SOLD: 0, BOARDED: 0, BLOCKED: 0 };
    seats.forEach((s) => { c[s.state]++; });
    return c;
};

/** Seats for a bus's seat plan, all available. */
export const seatsFor = (layout: Pick<SeatLayout, "rows">): TripSeat[] => seatLabels(layout).map((label) => ({ label, state: "AVAILABLE" as SeatState, bookingId: null }));

/** Sales close at the route's cutoff before the (delayed) departure, or when the station master closes them. */
export const salesClosedReason = (t: Pick<Trip, "status" | "salesOpen" | "departureAt" | "delayMinutes" | "kind">, cutoffMinutes: number, now: number): string | null => {
    if (t.status === "CANCELLED") return "This trip is cancelled.";
    if (t.status === "DEPARTED" || t.status === "ARRIVED") return "This trip has left.";
    if (!t.salesOpen) return "The station master has closed sales for this trip.";
    if (t.kind === "SCHEDULED" && now > expectedDeparture(t) - cutoffMinutes * 60_000) return "Sales for this trip have closed.";
    return null;
};

/**
 * Moving a trip to another bus: which passengers lose their seat. A sold or held seat whose number doesn't
 * exist on the new bus is a conflict the station master must resolve before departure (brief: station master US-04, US-06).
 */
export const replaceConflicts = (seats: TripSeat[], newLayout: Pick<SeatLayout, "rows">) => {
    const labels = new Set(seatLabels(newLayout));
    return seats.filter((s) => (s.state === "SOLD" || s.state === "HELD" || s.state === "BOARDED") && !labels.has(s.label));
};

/** The seats a trip has after moving to a new bus: passengers keep seats that still exist; the rest become conflicts. */
export const moveSeats = (seats: TripSeat[], newLayout: Pick<SeatLayout, "rows">): { seats: TripSeat[]; conflicts: TripSeat[] } => {
    const old = new Map(seats.map((s) => [s.label, s]));
    const conflicts = replaceConflicts(seats, newLayout);
    return { seats: seatLabels(newLayout).map((label) => old.get(label) ?? { label, state: "AVAILABLE", bookingId: null }), conflicts };
};

/** Why a trip can't depart yet, if anything stops it. */
export const departureBlockers = (t: Pick<Trip, "status" | "vehicleId" | "driverId">, unresolvedConflicts: number): string[] => {
    const out: string[] = [];
    if (t.status !== "PLANNED" && t.status !== "BOARDING") out.push(`A ${TRIP_STATUS_LABEL[t.status as TripStatus].toLowerCase()} trip can't depart.`);
    if (!t.vehicleId) out.push("Assign a bus.");
    if (!t.driverId) out.push("Assign a driver.");
    if (unresolvedConflicts > 0) out.push(`${unresolvedConflicts} passenger${unresolvedConflicts > 1 ? "s have" : " has"} no seat on this bus. Move them to another seat or trip first.`);
    return out;
};

/** "HH:MM" on the day of `dayStart` (local midnight), as a time. */
export const atTime = (dayStart: number, hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    const d = new Date(dayStart);
    d.setHours(h, m, 0, 0);
    return d.getTime();
};
export const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

// ── Bookings (the passenger register; sold at the counter in phase 4) ──
export type BookingStatus = "HELD" | "CONFIRMED" | "BOARDED" | "CANCELLED" | "NO_SHOW";
export type SalesChannel = "COUNTER" | "ONLINE";
export type PaymentMethod = "CASH" | "MOMO" | "CARD" | "COMPLIMENTARY";
export interface Passenger { name: string; phone: string; nextOfKinPhone?: string | null; idNumber?: string | null; email?: string | null }

/**
 * What needs sorting out on a booking: its seat doesn't exist on the replacement bus, or the trip was cancelled.
 * The station master or ticket office resolves it by moving the passenger, or the refund goes to finance.
 */
export type BookingIssue = "NO_SEAT" | "TRIP_CANCELLED";

export interface Booking {
    id: string;
    ref: string;
    operatorId: string;
    tripId: string;
    /** Null when the passenger lost their seat to a bus change. */
    seatLabel: string | null;
    fromStopId: string;
    toStopId: string;
    passenger: Passenger;
    fare: number;
    status: BookingStatus;
    channel: SalesChannel;
    paymentMethod?: PaymentMethod | null;
    soldBy?: string | null;
    soldAt?: number | null;
    issue?: BookingIssue | null;
    /** Set when a cancelled trip's fare is owed back in full. */
    refundDue?: number | null;
    /** The payment that bought this seat. */
    paymentId?: string | null;
    /** Printed on the ticket as a QR code and checked at boarding. The server signs it, so it can't be made up. */
    qrCode?: string | null;
    /** Reprints never make a new sale; they are only counted. */
    printCount?: number;
    boardedAt?: number | null;
    boardedBy?: string | null;
}

export const BOOKING_ISSUE_LABEL: Record<BookingIssue, string> = { NO_SEAT: "No seat on the new bus", TRIP_CANCELLED: "Trip cancelled" };

// ── Counter sales (phase 4: the ticketing officer) ───────────────
/** A trip found by a passenger's journey, with the price and times at their stops. */
export interface TripOffer {
    tripId: string;
    routeId: string;
    routeName: string;
    kind: TripKind;
    fromStopId: string;
    toStopId: string;
    /** When the bus leaves the passenger's boarding stop, delay included. */
    boardingAt: number;
    reportBy: number;
    fare: number;
    seatsFree: number;
    numbering: SeatNumbering;
    vehicleReg: string | null;
}

/** When the bus reaches a stop: departure, the delay, and the stop's minutes from the start. */
export const stopTime = (t: Pick<Trip, "departureAt" | "delayMinutes">, stop: Pick<RouteStop, "minutesFromStart">) => expectedDeparture(t) + stop.minutesFromStart * 60_000;

/** The stops a journey uses on a route, if the route serves it in that direction. */
export const journeyOn = (r: Pick<Route, "stops">, fromName: string, toName: string) => {
    const norm = (s: string) => s.trim().toLowerCase();
    const i = r.stops.findIndex((s) => norm(s.name) === norm(fromName) && s.kind !== "DROPPING");
    const j = r.stops.findIndex((s, k) => k > i && norm(s.name) === norm(toName) && s.kind !== "BOARDING");
    return i >= 0 && j > i ? { from: r.stops[i], to: r.stops[j] } : null;
};

/**
 * Checks one passenger's details against the company's rules (ticketing officer US-02). `first` is the first
 * passenger of the booking, the only one asked for an email.
 */
export const passengerProblems = (
    p: Partial<Passenger>,
    rules: TicketingPolicy["passengerFields"] = DEFAULT_POLICY.passengerFields,
    first = true,
): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!req(p.name) || (p.name ?? "").trim().length < 2) e.name = "Enter the passenger's name.";
    if (!normGhPhone(p.phone ?? "")) e.phone = "Enter a 10-digit phone number for the ticket SMS.";
    if (rules.nextOfKinPhone === "REQUIRED" && !req(p.nextOfKinPhone)) e.nextOfKinPhone = "Enter a next of kin phone number.";
    else if (p.nextOfKinPhone && !normGhPhone(p.nextOfKinPhone)) e.nextOfKinPhone = "Enter a 10-digit phone number, or leave it empty.";
    if (rules.idNumber === "REQUIRED" && (p.idNumber ?? "").trim().length < 5) e.idNumber = "Enter the passenger's ID number, such as their Ghana Card number.";
    if (first && rules.email === "REQUIRED" && !req(p.email)) e.email = "Enter an email address.";
    else if (first && p.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email)) e.email = "Enter a valid email address, or leave it empty.";
    return e;
};

export type PaymentStatus = "PENDING" | "SUCCESS" | "FAILED";
/** One payment for one or more seats bought together. Mobile Money stays PENDING until the provider confirms it. */
export interface Payment {
    id: string;
    bookingIds: string[];
    amount: number;
    method: PaymentMethod;
    status: PaymentStatus;
    /** Mobile Money: the payer's number and network. */
    payerPhone?: string | null;
    network?: "MTN" | "TELECEL" | "AIRTELTIGO" | null;
    providerRef?: string | null;
    createdAt: number;
    verifiedAt?: number | null;
    /** Online booking fees included in `amount`; they go to M&M, not the bus company. */
    fees?: number;
    /** Paid after the seats' hold ran out: the money must be refunded or the passenger rebooked (brief section 11). */
    late?: boolean;
    failureReason?: string | null;
    /** Complimentary tickets wait for a station master's approval. */
    approval?: { status: "PENDING" | "APPROVED" | "REJECTED"; reason: string; requestedBy: string; decidedBy?: string | null; decidedAt?: number | null } | null;
}

export type TxKind = "FARE" | "BOOKING_FEE" | "LUGGAGE" | "CHANGE_FEE" | "REFUND" | "ADJUSTMENT";
export const TX_KIND_LABEL: Record<TxKind, string> = { FARE: "Ticket", BOOKING_FEE: "Online booking fee", LUGGAGE: "Luggage", CHANGE_FEE: "Change fee", REFUND: "Refund", ADJUSTMENT: "Adjustment" };
/**
 * The money record. Never edited or deleted: a refund or correction is a new record pointing at the old one
 * (brief: ticketing officer US-08, finance US-05).
 */
export interface Transaction {
    id: string;
    operatorId: string;
    kind: TxKind;
    bookingRef: string;
    /** Negative for money paid out. */
    amount: number;
    method: PaymentMethod;
    at: number;
    by: string;
    terminalId: string | null;
    shiftId: string | null;
    paymentId?: string | null;
    note?: string | null;
    /** A refund or adjustment points at the record it corrects; the original is never changed. */
    linkedTo?: string | null;
}

export type RefundStatus = "PENDING" | "APPROVED" | "REJECTED";
export interface RefundRequest {
    id: string;
    bookingId: string;
    bookingRef: string;
    amount: number;
    reason: string;
    requestedBy: string;
    requestedAt: number;
    status: RefundStatus;
    decidedBy?: string | null;
    decidedAt?: number | null;
    note?: string | null;
}

export interface Luggage { id: string; bookingId: string; bookingRef: string; tag: string; weightKg: number; description: string; charge: number; collected: boolean; collectedAt?: number | null; collectedBy?: string | null }

/** Luggage charge: free up to the policy's weight, then a price per extra kg. */
export const luggageCharge = (p: Pick<TicketingPolicy, "luggage">, kg: number) => Math.round(Math.max(0, kg - p.luggage.freeKg) * p.luggage.chargePerKg * 100) / 100;

/** Can this booking move to another trip now, and for what fee? */
export const changeAllowed = (p: Pick<TicketingPolicy, "rescheduleUntilHours" | "rescheduleFee">, hoursBefore: number) =>
    hoursBefore >= p.rescheduleUntilHours ? { ok: true as const, fee: p.rescheduleFee } : { ok: false as const, message: `Changes close ${p.rescheduleUntilHours} hours before departure.` };

/** Change to give for cash, or why the amount isn't enough. */
export const cashChange = (due: number, tendered: number) => (tendered + 1e-9 >= due ? { ok: true as const, change: Math.round((tendered - due) * 100) / 100 } : { ok: false as const, message: `Short by ${(Math.round((due - tendered) * 100) / 100).toFixed(2)}.` });

// ── Cashier shifts (phase 5) ────────────────────────────────────
export type ShiftStatus = "OPEN" | "CLOSED" | "REVIEWED";
export interface Shift {
    id: string;
    operatorId: string;
    officerName: string;
    terminalId: string;
    openedAt: number;
    openingFloat: number;
    status: ShiftStatus;
    closedAt?: number | null;
    /** Cash the system expects in the drawer: float + cash taken − cash paid out. */
    expectedCash?: number | null;
    countedCash?: number | null;
    handedTo?: string | null;
    note?: string | null;
    review?: { by: string; at: number; note: string } | null;
}

export const expectedCash = (float: number, txs: Pick<Transaction, "method" | "amount">[]) =>
    Math.round((float + txs.filter((t) => t.method === "CASH").reduce((s, t) => s + t.amount, 0)) * 100) / 100;

/** Over or short. A difference of more than GHS 1 must be explained when closing. */
export const shiftDifference = (expected: number, counted: number) => {
    const diff = Math.round((counted - expected) * 100) / 100;
    return { diff, state: Math.abs(diff) < 0.005 ? "BALANCED" as const : diff > 0 ? "OVER" as const : "SHORT" as const, needsNote: Math.abs(diff) > 1 };
};

// ── Boarding (phase 6: the boarding officer) ─────────────────────
/**
 * What a scanner or the officer typed: a QR payload "TK-XXXXXX-C.<tripId>.<signature>" or a bare reference.
 * Only the server can tell whether the signature is genuine, because only it knows the secret key.
 */
export const parseTicketCode = (raw: string): { ref: string; tripId: string | null; signature: string | null } | null => {
    const parts = raw.trim().split(".");
    if (parts.length === 3 && isTicketRef(parts[0])) return { ref: parts[0].toUpperCase(), tripId: parts[1], signature: parts[2] };
    // Typed by hand: accept "TK-AB12CD-7", "tkab12cd7" or just "AB12CD7".
    const c = raw.toUpperCase().replace(/[\s-]/g, "");
    const body = c.length === 9 && c.startsWith("TK") ? c.slice(2) : c;
    if (body.length !== 7) return null;
    const ref = `TK-${body.slice(0, 6)}-${body.slice(6)}`;
    return isTicketRef(ref) ? { ref, tripId: null, signature: null } : null;
};

export type BoardingRefusal = "NOT_FOUND" | "FORGED" | "CANCELLED" | "UNPAID" | "USED" | "NO_SHOW" | "WRONG_TRIP" | "NO_SEAT" | "NOT_BOARDING";

/**
 * Why a ticket can't board this trip, or null when it can (boarding officer US-03). The order matters: a
 * cancelled ticket says "cancelled" even if it is also for another trip.
 */
export const boardingRefusal = (
    b: Pick<Booking, "status" | "tripId" | "issue"> | null,
    trip: Pick<Trip, "id" | "status">,
): BoardingRefusal | null => {
    if (!b) return "NOT_FOUND";
    if (b.status === "CANCELLED") return "CANCELLED";
    if (b.status === "HELD") return "UNPAID";
    if (b.status === "BOARDED") return "USED";
    if (b.status === "NO_SHOW") return "NO_SHOW";
    if (b.tripId !== trip.id) return "WRONG_TRIP";
    if (b.issue === "NO_SEAT") return "NO_SEAT";
    if (trip.status !== "BOARDING") return "NOT_BOARDING";
    return null;
};

export const BOARDING_REFUSAL_TEXT: Record<BoardingRefusal, string> = {
    NOT_FOUND: "No ticket has this reference. Check it, or send the passenger to the counter.",
    FORGED: "This QR code isn't genuine. Don't let the passenger board; call the station master.",
    CANCELLED: "This ticket was cancelled.",
    UNPAID: "This ticket isn't paid.",
    USED: "This ticket has already been used to board.",
    NO_SHOW: "This passenger missed their bus. The ticket is no longer valid.",
    WRONG_TRIP: "This ticket is for another trip.",
    NO_SEAT: "This passenger has no seat on this bus. Send them to the station master.",
    NOT_BOARDING: "Boarding hasn't started for this trip. Ask the station master to start boarding.",
};

// ── Finance and audit (phase 7) ──────────────────────────────────
/** A line from a payment provider's settlement report: money they actually paid over to the company. */
export interface ProviderSettlement { id: string; provider: string; method: "MOMO" | "CARD"; providerRef: string; amount: number; at: number; fee: number }

export type ExceptionKind = "DUPLICATE" | "NO_TICKET" | "AMOUNT_MISMATCH" | "NOT_SETTLED" | "LATE_PAYMENT";
export interface FinanceException { id: string; kind: ExceptionKind; amount: number; providerRef?: string | null; paymentId?: string | null; message: string }

export const EXCEPTION_LABEL: Record<ExceptionKind, string> = {
    DUPLICATE: "Paid twice",
    NO_TICKET: "Money with no ticket",
    AMOUNT_MISMATCH: "Amount differs",
    NOT_SETTLED: "Not yet settled by provider",
    LATE_PAYMENT: "Paid after the hold ran out",
};

type Method = "CASH" | "MOMO" | "CARD" | "COMPLIMENTARY";
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Matches what the company recorded against what the providers paid (finance US-01). Cash has no provider, so it
 * is checked through the shift counts instead.
 */
export const reconcile = (
    payments: Pick<Payment, "id" | "method" | "status" | "amount" | "providerRef" | "late">[],
    txs: Pick<Transaction, "kind" | "method" | "amount">[],
    feed: ProviderSettlement[],
) => {
    const byMethod = {} as Record<Method, { tickets: number; sales: number; refunds: number; other: number; net: number; settled: number }>;
    for (const m of ["CASH", "MOMO", "CARD", "COMPLIMENTARY"] as Method[]) byMethod[m] = { tickets: 0, sales: 0, refunds: 0, other: 0, net: 0, settled: 0 };
    for (const t of txs) {
        const row = byMethod[t.method as Method];
        if (!row) continue;
        if (t.kind === "FARE") { row.tickets++; row.sales = r2(row.sales + t.amount); }
        else if (t.kind === "REFUND") row.refunds = r2(row.refunds + t.amount);
        else row.other = r2(row.other + t.amount);
        row.net = r2(row.net + t.amount);
    }
    for (const f of feed) byMethod[f.method].settled = r2(byMethod[f.method].settled + f.amount);

    const exceptions: FinanceException[] = [];
    const seen = new Map<string, ProviderSettlement[]>();
    feed.forEach((f) => seen.set(f.providerRef, [...(seen.get(f.providerRef) ?? []), f]));
    for (const [ref, lines] of seen) {
        const p = payments.find((x) => x.providerRef === ref);
        if (lines.length > 1) exceptions.push({ id: `DUPLICATE:${ref}`, kind: "DUPLICATE", amount: r2(lines.slice(1).reduce((a, l) => a + l.amount, 0)), providerRef: ref, paymentId: p?.id ?? null, message: `The provider paid reference ${ref} ${lines.length} times.` });
        if (!p) exceptions.push({ id: `NO_TICKET:${ref}`, kind: "NO_TICKET", amount: lines[0].amount, providerRef: ref, message: `The provider paid ${ref}, but no ticket payment has that reference.` });
        else if (Math.abs(p.amount - lines[0].amount) > 0.005) exceptions.push({ id: `AMOUNT_MISMATCH:${ref}`, kind: "AMOUNT_MISMATCH", amount: r2(lines[0].amount - p.amount), providerRef: ref, paymentId: p.id, message: `Ticket payment ${r2(p.amount).toFixed(2)}, provider paid ${r2(lines[0].amount).toFixed(2)}.` });
    }
    for (const p of payments) {
        if (p.status !== "SUCCESS") continue;
        if (p.late) exceptions.push({ id: `LATE_PAYMENT:${p.id}`, kind: "LATE_PAYMENT", amount: p.amount, providerRef: p.providerRef ?? null, paymentId: p.id, message: "The money arrived after the seats were released. Refund it or rebook the passenger." });
        if ((p.method === "MOMO" || p.method === "CARD") && p.providerRef && !seen.has(p.providerRef)) exceptions.push({ id: `NOT_SETTLED:${p.providerRef}`, kind: "NOT_SETTLED", amount: p.amount, providerRef: p.providerRef, paymentId: p.id, message: "Confirmed by the provider but not in their settlement report yet." });
    }
    return { byMethod, exceptions };
};

/**
 * The fees and shares agreed with M&M, transport unions and vehicle owners (finance US-03), put together from
 * the platform's fees and the company's policy by settlementTerms(). Each saved statement keeps a copy.
 */
export interface SettlementTerms {
    /** M&M's commission, as a % of each fare, by where it was sold. */
    mmCommissionPct: { COUNTER: number; ONLINE: number };
    /** The transport union's levy per ticket, in GHS. */
    unionLevyPerTicket: number;
    /** What a bus owner gets of the fare left after commission and levy, in %, when the company doesn't own the bus. */
    ownerSharePct: number;
}
export const DEFAULT_TERMS: SettlementTerms = { mmCommissionPct: { COUNTER: 2, ONLINE: 5 }, unionLevyPerTicket: 1, ownerSharePct: 70 };

export interface SettlementLine { party: string; kind: "MM" | "UNION" | "OWNER" | "OPERATOR"; tickets: number; amount: number }

/**
 * Who is owed what from a period's ticket money. Each sale is net of its refunds. Rounded per line to the pesewa;
 * the operator line takes any rounding remainder so the lines always add up to the money collected.
 */
export const settlementLines = (
    sales: { gross: number; channel: "COUNTER" | "ONLINE"; owner: { id: string; name: string } | null }[],
    terms: SettlementTerms,
    operatorName: string,
    /** Online booking fees: all of it is M&M's. */
    platformFees = 0,
): { lines: SettlementLine[]; gross: number } => {
    const owners = new Map<string, SettlementLine>();
    let mm = platformFees, union = 0, tickets = 0, gross = platformFees;
    for (const s of sales) {
        if (s.gross <= 0) continue;
        tickets++;
        gross += s.gross;
        const commission = s.gross * terms.mmCommissionPct[s.channel] / 100;
        const levy = Math.min(terms.unionLevyPerTicket, s.gross - commission);
        mm += commission;
        union += levy;
        if (s.owner) {
            const line = owners.get(s.owner.id) ?? { party: s.owner.name, kind: "OWNER" as const, tickets: 0, amount: 0 };
            line.tickets++;
            line.amount += (s.gross - commission - levy) * terms.ownerSharePct / 100;
            owners.set(s.owner.id, line);
        }
    }
    const lines: SettlementLine[] = [
        { party: "M&M (platform)", kind: "MM", tickets, amount: r2(mm) },
        { party: "Transport union", kind: "UNION", tickets, amount: r2(union) },
        ...[...owners.values()].map((l) => ({ ...l, amount: r2(l.amount) })),
    ];
    const rest = r2(gross - lines.reduce((a, l) => a + l.amount, 0));
    return { lines: [...lines, { party: operatorName, kind: "OPERATOR", tickets, amount: rest }], gross: r2(gross) };
};

/** One entry in the activity log (auditor US-02): who did what, when, to what, and why. */
export interface AuditEntry { id: string; at: number; by: string; action: string; target: string; reason?: string | null; terminalId?: string | null }

// ── Platform administration and the public site (phase 8) ──────
/** M&M's own charges, set by the M&M platform administrator. The operator admin sees them but can't change them. */
export interface PlatformFees {
    /** M&M's commission, as a % of each fare, by where it was sold. */
    mmCommissionPct: { COUNTER: number; ONLINE: number };
    /** Added to each online seat, paid by the passenger and kept by M&M. */
    onlineFeePerSeat: number;
}
export const DEFAULT_FEES: PlatformFees = { mmCommissionPct: { ...DEFAULT_TERMS.mmCommissionPct }, onlineFeePerSeat: 2 };

/** The terms a settlement uses: M&M's commission from the platform, the levy and owner share from the company. */
export const settlementTerms = (fees: PlatformFees, policy: Pick<TicketingPolicy, "shares">): SettlementTerms => ({
    mmCommissionPct: { ...fees.mmCommissionPct },
    unionLevyPerTicket: policy.shares.unionLevyPerTicket,
    ownerSharePct: policy.shares.ownerSharePct,
});

export const operatorProblems = (o: Partial<Operator>): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!req(o.name) || (o.name ?? "").trim().length < 3) e.name = "Enter the company's name.";
    if (!/^[A-Z]{2,5}$/.test((o.code ?? "").trim().toUpperCase())) e.code = "Use 2 to 5 letters, such as SEX.";
    if (o.phone && !normGhPhone(o.phone)) e.phone = "Enter a 10-digit phone number.";
    if (o.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(o.email)) e.email = "Enter a valid email address, or leave it empty.";
    if (o.brandColour && !/^#[0-9a-fA-F]{6}$/.test(o.brandColour)) e.brandColour = "Use a colour like #0F766E.";
    return e;
};

export const feeProblems = (f: PlatformFees): Record<string, string> => {
    const e: Record<string, string> = {};
    const pct = (n: number) => n >= 0 && n <= 30;
    if (!pct(f.mmCommissionPct.COUNTER) || !pct(f.mmCommissionPct.ONLINE)) e.mmCommissionPct = "Commission must be from 0 to 30%.";
    if (!(f.onlineFeePerSeat >= 0 && f.onlineFeePerSeat <= 50)) e.onlineFeePerSeat = "The booking fee must be from GHS 0 to 50.";
    return e;
};

/** The refund and change rules in plain words, shown to passengers before they pay (passenger US-04). */
export const policySummary = (p: Pick<TicketingPolicy, "refundTiers" | "rescheduleUntilHours" | "rescheduleFee">): string[] => {
    const tiers = [...p.refundTiers].sort((a, b) => b.minHoursBefore - a.minHoursBefore);
    const lines = tiers.map((t) => `Cancel ${t.minHoursBefore} hours or more before departure: ${t.refundPercent}% of the fare back.`);
    const last = tiers[tiers.length - 1];
    lines.push(last ? `Later than ${last.minHoursBefore} hours before departure: no refund.` : "No refunds.");
    lines.push(`Change to another trip until ${p.rescheduleUntilHours} hours before departure, for GHS ${p.rescheduleFee.toFixed(2)}.`);
    lines.push("The online booking fee isn't refunded.");
    return lines;
};
