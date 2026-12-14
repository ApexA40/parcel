/**
 * Ticketing Hub API (docs/TICKETING_BACKEND_HANDOVER.md). One base path for everyone: /api-ticketing.
 *
 * The server works out the operator (bus company) from the login token, so no request names an operator: a
 * person can only ever see their own company's records. With `npm run dev:mock` the sample backend in
 * src/mocks/ticketingMock.ts answers instead.
 */
import axios from "axios";
import { API_ENDPOINTS } from "../config/api";
import authService from "./authService";
import type { Result } from "./fleetService";
import type {
    AuditEntry, CargoItem, FinanceException, PlatformFees, SalesChannel, SettlementLine, SettlementTerms,
    Booking, Luggage, Passenger, Payment, RefundRequest, Shift, Transaction, TripOffer,
    Trip, TripKind,
    Fare, LayoutCell, Operator, Route, RouteStop, Schedule, SeatLayout, SeatNumbering, StaffMember, Terminal, TicketingPolicy, TransportDriver, Vehicle, VehicleOwner,
} from "../utils/ticketingRules";

export type { Result };

/** Who is signed in, for which operator, and at which terminal. */
export interface TicketingMe {
    operator: Operator;
    /** The terminal this person works at, or null for people who cover every terminal (admin, finance, auditor). */
    terminal: Terminal | null;
    roles: string[];
}

/** Counts for the overview page. */
export interface TicketingSummary { terminals: number; routes: number; vehicles: number; seats: number; drivers: number }

const client = axios.create({ baseURL: API_ENDPOINTS.TICKETING, headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "true" }, timeout: 30000 });
client.interceptors.request.use((config) => {
    const token = authService.getToken();
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
});

/** Turns any failure into a plain message the screen can show. */
const failure = (e: any): Result<never> => {
    const status = e?.response?.status;
    const body = e?.response?.data;
    if (!e?.response) return { success: false, message: "Couldn't reach the server. Check your connection and try again." };
    if (status === 401) {
        authService.logout();
        return { success: false, status, message: "Your session has expired. Please log in again." };
    }
    if (status === 403) return { success: false, status, message: body?.message || "You don't have permission to do that." };
    if (status === 404) return { success: false, status, message: body?.message || "Ticketing isn't available on the server yet." };
    const fieldErrors = status === 400 && body?.data && typeof body.data === "object" ? (body.data as Record<string, string>) : undefined;
    return { success: false, status, message: body?.message || "Something went wrong.", fieldErrors };
};

async function call<T>(method: "get" | "post" | "put" | "delete", path: string, body?: unknown, params?: Record<string, unknown>): Promise<Result<T>> {
    try {
        const clean = params ? Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")) : undefined;
        const r = method === "get" || method === "delete" ? await client[method]<T>(path, { params: clean }) : await client[method]<T>(path, body, { params: clean });
        const d: any = r.data;
        // Accept both a bare record and the backend's usual { message, data } wrapper.
        return { success: true, data: (d && typeof d === "object" && !Array.isArray(d) && "data" in d && ("message" in d || "success" in d) ? d.data : d) as T };
    } catch (e) {
        return failure(e);
    }
}

export const ticketingService = {
    me: () => call<TicketingMe>("get", "/me"),
    summary: () => call<TicketingSummary>("get", "/summary"),

    // Set-up records (read here; editing arrives in phase 2)
    listTerminals: () => call<Terminal[]>("get", "/terminals"),
    listRoutes: () => call<Route[]>("get", "/routes"),
    listFares: (routeId: string) => call<Fare[]>("get", "/fares", undefined, { routeId }),
    listLayouts: () => call<SeatLayout[]>("get", "/seat-layouts"),
    listVehicles: () => call<Vehicle[]>("get", "/vehicles"),
    listOwners: () => call<VehicleOwner[]>("get", "/vehicle-owners"),
    listDrivers: () => call<TransportDriver[]>("get", "/drivers"),
    listSchedules: () => call<Schedule[]>("get", "/schedules"),
    getPolicy: () => call<TicketingPolicy>("get", "/policy"),

    // Set-up changes: operator administrator only (phase 2). `id` null creates, otherwise edits.
    saveTerminal: (id: string | null, t: TerminalInput) => call<Terminal>(id ? "put" : "post", id ? `/terminals/${id}` : "/terminals", t),
    saveOwner: (id: string | null, o: { name: string; phone: string }) => call<VehicleOwner>(id ? "put" : "post", id ? `/vehicle-owners/${id}` : "/vehicle-owners", o),
    saveVehicle: (id: string | null, v: VehicleInput) => call<Vehicle>(id ? "put" : "post", id ? `/vehicles/${id}` : "/vehicles", v),
    saveDriver: (id: string | null, d: DriverInput) => call<TransportDriver>(id ? "put" : "post", id ? `/drivers/${id}` : "/drivers", d),
    saveRoute: (id: string | null, r: RouteInput) => call<Route>(id ? "put" : "post", id ? `/routes/${id}` : "/routes", r),
    /** All fares of a route at once. Keys are "fromStopId>toStopId". */
    saveFares: (routeId: string, amounts: Record<string, number>) => call<Fare[]>("put", "/fares", { amounts }, { routeId }),
    saveSchedule: (id: string | null, s: ScheduleInput) => call<Schedule>(id ? "put" : "post", id ? `/schedules/${id}` : "/schedules", s),
    saveLayout: (id: string | null, l: { name: string; numbering: SeatNumbering; rows: LayoutCell[][] }) => call<SeatLayout>(id ? "put" : "post", id ? `/seat-layouts/${id}` : "/seat-layouts", l),
    savePolicy: (p: TicketingPolicy) => call<TicketingPolicy>("put", "/policy", p),

    listStaff: () => call<StaffMember[]>("get", "/staff"),
    saveStaff: (id: string | null, m: StaffInput) => call<StaffMember>(id ? "put" : "post", id ? `/staff/${id}` : "/staff", m),
    setStaffActive: (id: string, active: boolean, reason?: string) => call<StaffMember>("post", `/staff/${id}/active`, { active, reason }),
    resetStaffAccess: (id: string) => call<{ message: string }>("post", `/staff/${id}/reset-access`),

    // Trips (phase 3: the station master)
    listTrips: (p: { date?: string; terminalId?: string } = {}) => call<TripRow[]>("get", "/trips", undefined, p),
    getTrip: (id: string) => call<TripView>("get", `/trips/${id}`),
    generateTrips: (date: string) => call<{ created: number }>("post", "/trips/generate", { date }),
    createTrip: (t: { routeId: string; kind: TripKind; departureAt: number }) => call<TripView>("post", "/trips", t),
    assignTrip: (id: string, a: { vehicleId?: string; driverId?: string; reason?: string }) => call<TripView>("post", `/trips/${id}/assign`, a),
    setSales: (id: string, s: { open?: boolean; onlineSeats?: number }) => call<TripView>("post", `/trips/${id}/sales`, s),
    delayTrip: (id: string, minutes: number, reason: string) => call<TripView & { notified: number }>("post", `/trips/${id}/delay`, { minutes, reason }),
    cancelTrip: (id: string, reason: string) => call<TripView & { affected: number }>("post", `/trips/${id}/cancel`, { reason }),
    blockSeat: (id: string, label: string, blocked: boolean) => call<TripView>("post", `/trips/${id}/block-seat`, { label, blocked }),
    moveBooking: (bookingId: string, to: { tripId?: string; seatLabel: string }) => call<TripView>("post", `/bookings/${bookingId}/move`, to),
    startBoarding: (id: string) => call<TripView>("post", `/trips/${id}/boarding`),
    departTrip: (id: string) => call<TripView>("post", `/trips/${id}/depart`),
    arriveTrip: (id: string, note?: string) => call<TripView>("post", `/trips/${id}/arrive`, { note }),
    queueTrip: (id: string, position: number) => call<TripView>("post", `/trips/${id}/queue`, { position }),

    // Counter sales (phase 4: the ticketing officer)
    /** Every stop name passengers can travel between, for the From and To boxes. */
    listStops: () => call<string[]>("get", "/stops"),
    search: (q: { from: string; to: string; date: string }) => call<TripOffer[]>("get", "/search", undefined, q),
    /**
     * Holds seats for 10 minutes while the passenger pays. Numbered buses send the seat labels; sit-anywhere
     * buses send a count and the server picks the seats.
     */
    hold: (h: { tripId: string; fromStopId: string; toStopId: string; seats?: string[]; count?: number }) => call<HoldResult>("post", "/holds", h),
    releaseHold: (bookingIds: string[]) => call<{ released: number }>("post", "/holds/release", { bookingIds }),
    /** Pays for held seats. The server works out the amount from its own fares: the browser never sends a price. */
    pay: (p: PayInput) => call<PayResult>("post", "/payments", p),
    /** Asks the server to check a pending Mobile Money payment. Calling it again never issues a second ticket. */
    checkPayment: (id: string) => call<{ payment: Payment; bookings: Booking[] }>("get", `/payments/${id}`),
    listApprovals: () => call<ApprovalRow[]>("get", "/approvals"),
    decideApproval: (paymentId: string, approve: boolean, note?: string) => call<{ payment: Payment }>("post", `/approvals/${paymentId}`, { approve, note }),

    // Finding and changing a booking
    findBookings: (q: string) => call<BookingView[]>("get", "/bookings", undefined, { q }),
    getBooking: (id: string) => call<BookingView>("get", `/bookings/${id}`),
    /** Counts a print. The first print is the ticket; later ones are reprints, never a second sale. */
    printTicket: (id: string) => call<BookingView>("post", `/bookings/${id}/print`),
    smsTicket: (id: string) => call<{ message: string }>("post", `/bookings/${id}/sms`),
    changeSeat: (id: string, seatLabel: string) => call<BookingView>("post", `/bookings/${id}/seat`, { seatLabel }),
    reschedule: (id: string, r: { tripId: string; seatLabel?: string; method?: "CASH" | "MOMO" }) => call<BookingView>("post", `/bookings/${id}/reschedule`, r),
    cancelBooking: (id: string, reason: string) => call<BookingView & { refund: RefundRequest | null }>("post", `/bookings/${id}/cancel`, { reason }),
    addLuggage: (id: string, l: { weightKg: number; description: string; method?: "CASH" | "MOMO" }) => call<Luggage>("post", `/bookings/${id}/luggage`, l),

    // Cashier shift (phase 5)
    currentShift: () => call<ShiftView | null>("get", "/shifts/current"),
    openShift: (openingFloat: number) => call<ShiftView>("post", "/shifts/open", { openingFloat }),
    closeShift: (c: { countedCash: number; handedTo: string; note?: string }) => call<ShiftView>("post", "/shifts/close", c),

    // Boarding (phase 6: the boarding officer)
    boardingTrips: () => call<BoardingTripRow[]>("get", "/boarding/trips"),
    boardingTrip: (id: string) => call<BoardingView>("get", `/boarding/trips/${id}`),
    /** `code` is what the scanner read (the QR payload) or the reference the officer typed. */
    board: (tripId: string, code: string) => call<BoardingView & { booking: Booking; luggage: Luggage[] }>("post", `/trips/${tripId}/board`, { code }),
    unboard: (tripId: string, bookingId: string, reason: string) => call<BoardingView>("post", `/trips/${tripId}/unboard`, { bookingId, reason }),
    findLuggage: (q: string) => call<LuggageRow[]>("get", "/luggage", undefined, { q }),
    collectLuggage: (id: string, ticket: string) => call<LuggageRow>("post", `/luggage/${id}/collect`, { ticket }),

    // The driver (phase 6): read-only, plus reports to the station master
    driverTrips: () => call<DriverTripRow[]>("get", "/driver/trips"),
    driverTrip: (id: string) => call<DriverView>("get", `/driver/trips/${id}`),
    driverReport: (id: string, r: { kind: "DELAY" | "ARRIVED"; minutes?: number; note?: string }) => call<DriverView>("post", `/driver/trips/${id}/report`, r),

    // Finance and audit (phase 7). Auditors can call every "get"; only finance and admins change anything.
    ledger: (f: LedgerFilter) => call<{ rows: LedgerRow[]; totals: LedgerTotals }>("get", "/finance/transactions", undefined, f),
    reconciliation: (f: Period) => call<Reconciliation>("get", "/finance/reconciliation", undefined, f),
    resolveException: (r: { id: string; note: string; refund?: boolean; paymentId?: string | null }) => call<Resolution>("post", "/finance/exceptions/resolve", r),
    listRefunds: (status?: RefundRequest["status"]) => call<RefundRow[]>("get", "/refunds", undefined, { status }),
    decideRefund: (id: string, approve: boolean, note?: string) => call<RefundRequest>("post", `/refunds/${id}`, { approve, note }),
    closedShifts: (status?: "CLOSED" | "REVIEWED") => call<ShiftView[]>("get", "/finance/shifts", undefined, { status }),
    reviewShift: (id: string, note: string) => call<ShiftView>("post", `/finance/shifts/${id}/review`, { note }),
    adjust: (a: { transactionId: string; amount: number; reason: string }) => call<Transaction>("post", "/finance/adjustments", a),
    settlement: (f: Period) => call<SettlementPreview>("get", "/finance/settlement", undefined, f),
    statements: () => call<SettlementStatement[]>("get", "/finance/statements"),
    saveStatement: (f: Period) => call<SettlementStatement>("post", "/finance/statements", f),
    activityLog: (f: Period & { q?: string }) => call<AuditEntry[]>("get", "/audit/log", undefined, f),

    // Platform administration (phase 8: M&M's SUPER_ADMIN)
    listOperators: (p?: Period) => call<OperatorRow[]>("get", "/platform/operators", undefined, p),
    performance: (p: Period) => call<{ rows: TerminalPerformance[]; from: number; to: number }>("get", "/performance", undefined, p),
    operatorActivity: (id: string) => call<AuditEntry[]>("get", `/platform/operators/${id}/activity`),
    saveOperator: (id: string | null, o: OperatorInput) => call<OperatorRow>(id ? "put" : "post", id ? `/platform/operators/${id}` : "/platform/operators", o),
    /** The caller's own company's fees; the platform administrator can name another company. */
    getFees: (operatorId?: string) => call<PlatformFees>("get", "/platform/fees", undefined, operatorId ? { operatorId } : undefined),
    saveFees: (f: PlatformFees, operatorId?: string) => call<PlatformFees>("put", "/platform/fees", f, operatorId ? { operatorId } : undefined),

    // Bus cargo for the Parcel Hub (phase 8). Parcel staff use these from the Parcel Hub.
    cargoTrips: () => call<CargoTrip[]>("get", "/pms/trips"),
    addCargo: (tripId: string, c: { ref: string; description: string; weightKg: number; toStopId: string }) => call<CargoTrip>("post", `/pms/trips/${tripId}/cargo`, c),
    removeCargo: (tripId: string, ref: string) => call<CargoTrip>("delete", `/pms/trips/${tripId}/cargo/${encodeURIComponent(ref)}`),
    handOverCargo: (tripId: string, ref: string, receivedBy: string) => call<CargoTrip>("post", `/pms/trips/${tripId}/cargo/${encodeURIComponent(ref)}/handover`, { receivedBy }),
};

/** One terminal's results in a period, for the operator administrator (operator admin US-06). */
export interface TerminalPerformance {
    terminal: { id: string; name: string; code: string };
    trips: number; departed: number; delayed: number; cancelled: number;
    seatsOffered: number; seatsSold: number; occupancyPct: number | null;
    sales: number; refunds: number; net: number; online: number;
}

/** One company on the platform page, with its tickets and what M&M earned from them in the period asked for. */
export interface OperatorRow { operator: Operator; terminals: number; buses: number; staff: number; tickets: number; ticketMoney: number; mmEarnings: number; fees: PlatformFees }
export type OperatorInput = Pick<Operator, "name" | "code" | "phone" | "email" | "brandColour" | "status">;
/** A trip as the Parcel Hub sees it: no passengers. */
export interface CargoTrip {
    tripId: string; routeCode: string; routeName: string; stops: { id: string; name: string }[];
    departureAt: number; delayMinutes: number; expectedAt: number; status: Trip["status"]; departedAt: number | null; arrivedAt: number | null;
    vehicleReg: string | null; capacityKg: number; spaceLeftKg: number; cargo: CargoItem[]; operatorName: string;
}

/** Dates as YYYY-MM-DD, both days included. */
export type Period = { from?: string; to?: string };
export type LedgerFilter = Period & { terminalId?: string; method?: string; kind?: string; channel?: string; tripId?: string };
export type LedgerRow = Transaction & { channel: SalesChannel | null; tripId: string | null; routeCode: string | null; departureAt: number | null };
export interface LedgerTotals { sales: number; refunds: number; charges: number; adjustments: number; net: number }
export interface Resolution { by: string; at: number; note: string; refundId?: string | null }
export interface Reconciliation {
    byMethod: Record<"CASH" | "MOMO" | "CARD" | "COMPLIMENTARY", { tickets: number; sales: number; refunds: number; other: number; net: number; settled: number }>;
    exceptions: (FinanceException & { resolution: Resolution | null })[];
}
export interface RefundRow { refund: RefundRequest; passenger: string; phone: string; method: string; fare: number }
export interface SettlementPreview { lines: SettlementLine[]; gross: number; terms: SettlementTerms; from: number; to: number }
export interface SettlementStatement extends Omit<SettlementPreview, "from" | "to"> { id: string; number: string; from: number; to: number; createdAt: number; createdBy: string }

export type BoardingTripRow = Trip & { routeName: string; routeCode: string; vehicleReg: string | null };
export interface BoardingView { trip: Trip; route: Route; vehicle: Vehicle | null; layout: SeatLayout | null; bookings: Booking[] }
export interface LuggageRow { luggage: Luggage; passenger: string; bookingStatus: Booking["status"]; routeName: string; tripStatus: Trip["status"]; departureAt: number }
export type DriverTripRow = Trip & { routeName: string; vehicleReg: string | null; passengers: number };
/** What a driver may see: no phone numbers, fares or payments. */
export interface DriverView {
    trip: Trip;
    route: Route;
    vehicle: Vehicle | null;
    passengers: { ref: string; name: string; seatLabel: string | null; fromStopId: string; toStopId: string; status: Booking["status"] }[];
    luggage: { tag: string; description: string; weightKg: number; bookingRef: string }[];
    /** Parcels from the Parcel Hub carried on this bus (phase 8). */
    cargo: { ref: string; description: string; weightKg: number; toStopId: string }[];
}

export interface HoldResult { bookings: Booking[]; holdExpiresAt: number; numbering: SeatNumbering; passengerFields: TicketingPolicy["passengerFields"] }
export type PayInput = {
    bookingIds: string[];
    passengers: Passenger[];
    method: "CASH" | "MOMO" | "COMPLIMENTARY";
    tendered?: number;
    payerPhone?: string;
    network?: "MTN" | "TELECEL" | "AIRTELTIGO";
    reason?: string;
};
export interface PayResult { payment: Payment; bookings: Booking[]; change: { ok: true; change: number } | { ok: false; message: string } | null }
export interface ApprovalRow { payment: Payment; bookings: Booking[]; trip: Trip; route: Route }
/** A booking with everything the counter needs to help the passenger. */
export interface BookingView {
    booking: Booking;
    trip: Trip;
    route: Route;
    vehicle: Vehicle | null;
    layout: SeatLayout | null;
    luggage: Luggage[];
    refunds: RefundRequest[];
    payment: Payment | null;
    /** What the passenger would get back if they cancelled now. */
    refundIfCancelled: number;
    change: { ok: true; fee: number } | { ok: false; message: string };
}
export interface ShiftView {
    shift: Shift;
    transactions: Transaction[];
    totals: { cash: number; momo: number; tickets: number; complimentary: number };
    expectedCash: number | null | undefined;
}

/** A trip in a list, with how many passengers still need sorting out. */
export type TripRow = Trip & { conflicts: number };
/** Everything the trip page shows. */
export interface TripView {
    trip: Trip;
    route: Route;
    vehicle: Vehicle | null;
    driver: TransportDriver | null;
    layout: SeatLayout | null;
    /** The passenger register (manifest). */
    bookings: Booking[];
    /** Passengers who need a new seat or trip, or a refund. */
    conflicts: Booking[];
    /** Why the trip can't depart yet; empty when it can. */
    blockers: string[];
}

export type TerminalInput = Pick<Terminal, "name" | "code" | "town" | "region" | "phone" | "active">;
export type VehicleInput = Pick<Vehicle, "regNumber" | "make" | "model" | "layoutId" | "ownerId" | "cargoCapacityKg" | "status">;
export type DriverInput = Pick<TransportDriver, "name" | "phone" | "licenceNo" | "licenceExpiry">;
export type RouteInput = Pick<Route, "code" | "name" | "distanceKm" | "reportingMinutes" | "bookingCutoffMinutes" | "active"> & { stops: (Omit<RouteStop, "id"> & { id?: string })[] };
export type ScheduleInput = Pick<Schedule, "routeId" | "kind" | "departureTime" | "days" | "defaultVehicleId" | "active">;
export type StaffInput = Pick<StaffMember, "name" | "phone" | "email" | "roles" | "terminalId">;
