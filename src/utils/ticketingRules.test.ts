import { describe, expect, it } from "vitest";
import {
    passengerProblems,
    boardingRefusal, parseTicketCode, reconcile, settlementLines,
    buildLayout, canEnterTicketing, fareFor, holdExpired, holdExpiresAt, isTicketRef, layoutProblems, makeTicketRef, routeProblems, rolesOf, seatLabels, seatMove,
    type RouteStop,
} from "./ticketingRules";

const stop = (name: string, minutesFromStart: number, kind: RouteStop["kind"] = "BOTH"): RouteStop => ({ id: name, name, kind, minutesFromStart });

describe("passenger details the company asks for", () => {
    const rules = { nextOfKinPhone: "REQUIRED", idNumber: "REQUIRED", email: "REQUIRED" } as const;
    it("always needs a name and phone, and the rest only when the company says so", () => {
        expect(Object.keys(passengerProblems({ name: "Ama", phone: "0241234567" }))).toEqual([]);
        expect(Object.keys(passengerProblems({ name: "Ama", phone: "0241234567" }, rules)).sort()).toEqual(["email", "idNumber", "nextOfKinPhone"]);
        // Email is asked only of the first passenger in a booking.
        expect(Object.keys(passengerProblems({ name: "Kojo", phone: "0241234568" }, rules, false)).sort()).toEqual(["idNumber", "nextOfKinPhone"]);
    });
});

describe("roles", () => {
    it("joins the main role and the extra roles, without repeats", () => {
        expect(rolesOf({ role: "TICKET_OFFICER", roles: ["boarding_officer", "TICKET_OFFICER"] })).toEqual(["TICKET_OFFICER", "BOARDING_OFFICER"]);
        expect(rolesOf({ role: "MANAGER" })).toEqual(["MANAGER"]);
        expect(rolesOf(null)).toEqual([]);
    });
    it("lets ticketing staff and admins in, and keeps parcel-only staff out", () => {
        expect(canEnterTicketing(["STATION_MASTER"])).toBe(true);
        expect(canEnterTicketing(["ADMIN"])).toBe(true);
        expect(canEnterTicketing(["FRONTDESK", "RIDER"])).toBe(false);
        expect(canEnterTicketing(["FRONTDESK", "TICKET_OFFICER"])).toBe(true);
    });
});

describe("seat plans", () => {
    it("numbers a 2+2 bus with a back row of 5 from the front, left to right", () => {
        const l = buildLayout({ rows: 2, left: 2, right: 2, backRow: 5 });
        expect(l.capacity).toBe(13);
        expect(seatLabels(l)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13"]);
        expect(l.rows[0][2]).toEqual({ kind: "AISLE" });
    });
    it("refuses a plan with the same seat twice", () => {
        const rows = [[{ kind: "SEAT" as const, label: "1" }, { kind: "SEAT" as const, label: "1" }]];
        expect(layoutProblems({ name: "Mini", rows }).rows).toMatch(/Seat 1 appears more than once/);
        expect(layoutProblems({ name: "", rows: [] })).toMatchObject({ name: expect.any(String), rows: expect.any(String) });
    });
});

describe("seat states", () => {
    it("sells only from a hold, so payment happens while the seat is reserved", () => {
        expect(seatMove("AVAILABLE", "HOLD")).toEqual({ ok: true, to: "HELD" });
        expect(seatMove("HELD", "SELL")).toEqual({ ok: true, to: "SOLD" });
        expect(seatMove("AVAILABLE", "SELL").ok).toBe(false);
    });
    it("never holds a seat twice", () => {
        const r = seatMove("HELD", "HOLD");
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.message).toMatch(/isn't available/);
    });
    it("boards only sold seats, and a boarded seat can't be cancelled", () => {
        expect(seatMove("SOLD", "BOARD")).toEqual({ ok: true, to: "BOARDED" });
        expect(seatMove("BOARDED", "BOARD").ok).toBe(false);
        expect(seatMove("BOARDED", "CANCEL").ok).toBe(false);
    });
    it("lets a hold expire after 10 minutes", () => {
        const heldAt = Date.parse("2026-12-14T10:00:00Z");
        expect(holdExpiresAt(heldAt)).toBe(Date.parse("2026-12-14T10:10:00Z"));
        expect(holdExpired(heldAt, Date.parse("2026-12-14T10:09:59Z"))).toBe(false);
        expect(holdExpired(heldAt, Date.parse("2026-12-14T10:10:00Z"))).toBe(true);
    });
});

describe("routes and fares", () => {
    const ok = { code: "ACC-KSI", name: "Accra to Kumasi", stops: [stop("Accra", 0), stop("Nkawkaw", 120), stop("Kumasi", 270)], reportingMinutes: 30, bookingCutoffMinutes: 15 };
    it("accepts a sensible route", () => expect(routeProblems(ok)).toEqual({}));
    it("needs stops in travel order", () => {
        expect(routeProblems({ ...ok, stops: [stop("Accra", 0), stop("Kumasi", 270), stop("Nkawkaw", 120)] }).stops).toMatch(/later than the one before/);
    });
    it("needs boarding at the start and getting off at the end", () => {
        expect(routeProblems({ ...ok, stops: [stop("Accra", 0, "DROPPING"), stop("Kumasi", 270)] }).stops).toMatch(/board at the first stop/);
        expect(routeProblems({ ...ok, stops: [stop("Accra", 0), stop("Kumasi", 270, "BOARDING")] }).stops).toMatch(/get off at the last stop/);
    });
    it("needs a reporting time and a cutoff that isn't negative", () => {
        expect(routeProblems({ ...ok, reportingMinutes: 0, bookingCutoffMinutes: -5 })).toMatchObject({ reportingMinutes: expect.any(String), bookingCutoffMinutes: expect.any(String) });
    });
    it("finds the fare between two stops, or none", () => {
        const fares = [{ routeId: "r1", fromStopId: "Accra", toStopId: "Kumasi", amount: 150 }];
        expect(fareFor(fares, "r1", "Accra", "Kumasi")).toBe(150);
        expect(fareFor(fares, "r1", "Accra", "Nkawkaw")).toBeNull();
    });
});

describe("ticket references", () => {
    it("are well formed and avoid look-alike characters", () => {
        const ref = makeTicketRef(123456);
        expect(ref).toMatch(/^TK-[A-Z0-9]{6}-[A-Z0-9]$/);
        expect(ref.slice(3)).not.toMatch(/[01OILS5]/);
        expect(isTicketRef(ref)).toBe(true);
        expect(isTicketRef(ref.toLowerCase())).toBe(true);
    });
    it("catch a mistyped character or two swapped neighbours", () => {
        const ref = makeTicketRef(987654);
        const body = ref.slice(3, 9);
        const typo = `TK-${body[0] === "A" ? "B" : "A"}${body.slice(1)}-${ref.slice(-1)}`;
        const swapped = `TK-${body[1]}${body[0]}${body.slice(2)}-${ref.slice(-1)}`;
        expect(isTicketRef(typo)).toBe(false);
        if (body[0] !== body[1]) expect(isTicketRef(swapped)).toBe(false);
    });
    it("gives different numbers different references", () => {
        expect(new Set([1, 2, 3, 4, 5].map(makeTicketRef)).size).toBe(5);
    });
});

describe("set-up records", () => {
    it("tidies Ghana phone numbers and number plates", async () => {
        const { normGhPhone, normRegNumber } = await import("./ticketingRules");
        expect(normGhPhone("+233 24 400 0011")).toBe("0244000011");
        expect(normGhPhone("24400")).toBeNull();
        expect(normRegNumber("gr2451-24")).toBe("GR 2451-24");
        expect(normRegNumber("GR 2451")).toBeNull();
    });
    it("won't take a driver whose licence has expired", async () => {
        const { driverProblems, licenceState } = await import("./ticketingRules");
        const now = Date.parse("2026-12-14T12:00:00Z");
        expect(driverProblems({ name: "Ama", phone: "0244000011", licenceNo: "DL-1", licenceExpiry: now - 1 }, now).licenceExpiry).toMatch(/expired/);
        expect(licenceState(now + 10 * 86_400_000, now)).toBe("EXPIRING");
        expect(licenceState(now + 90 * 86_400_000, now)).toBe("VALID");
    });
    it("lists every pair of stops a passenger can travel between, and needs a fare for each", async () => {
        const { travelPairs, fareProblems } = await import("./ticketingRules");
        const r = { stops: [stop("A", 0, "BOARDING"), stop("B", 60), stop("C", 120, "DROPPING")] };
        expect(travelPairs(r).map((p) => `${p.from.id}>${p.to.id}`)).toEqual(["A>B", "A>C", "B>C"]);
        expect(Object.keys(fareProblems(r, { "A>B": 10, "A>C": 0, "B>C": "" }))).toEqual(["A>C", "B>C"]);
    });
    it("checks schedules", async () => {
        const { scheduleProblems } = await import("./ticketingRules");
        expect(scheduleProblems({ routeId: "r", departureTime: "25:00", days: [] })).toMatchObject({ departureTime: expect.any(String), days: expect.any(String) });
        expect(scheduleProblems({ routeId: "r", departureTime: "07:30", days: [1] })).toEqual({});
    });
});

describe("policies", () => {
    it("refunds by how early the passenger cancels", async () => {
        const { DEFAULT_POLICY, refundFor } = await import("./ticketingRules");
        expect(refundFor(DEFAULT_POLICY, 150, 30)).toBe(150);
        expect(refundFor(DEFAULT_POLICY, 150, 5)).toBe(75);
        expect(refundFor(DEFAULT_POLICY, 150, 1)).toBe(0);
    });
    it("refuses refund lines out of order or that grow later", async () => {
        const { DEFAULT_POLICY, policyProblems } = await import("./ticketingRules");
        expect(policyProblems(DEFAULT_POLICY)).toEqual({});
        expect(policyProblems({ ...DEFAULT_POLICY, refundTiers: [{ minHoursBefore: 2, refundPercent: 50 }, { minHoursBefore: 24, refundPercent: 100 }] }).refundTiers).toMatch(/earliest/);
        expect(policyProblems({ ...DEFAULT_POLICY, refundTiers: [{ minHoursBefore: 24, refundPercent: 50 }, { minHoursBefore: 2, refundPercent: 80 }] }).refundTiers).toMatch(/bigger refund/);
        expect(policyProblems({ ...DEFAULT_POLICY, onlineBooking: { ...DEFAULT_POLICY.onlineBooking, holdMinutes: 60 } }).holdMinutes).toBeTruthy();
    });
});

describe("staff", () => {
    it("keeps duties apart", async () => {
        const { roleConflict } = await import("./ticketingRules");
        expect(roleConflict(["TICKET_OFFICER", "BOARDING_OFFICER"])).toBeNull();
        expect(roleConflict(["TICKET_OFFICER", "FINANCE_OFFICER"])).toMatch(/own refunds/);
        expect(roleConflict(["AUDITOR", "STATION_MASTER"])).toMatch(/independent/);
    });
    it("needs a terminal for terminal roles only", async () => {
        const { staffProblems } = await import("./ticketingRules");
        const base = { name: "Ama", phone: "0244000011" };
        expect(staffProblems({ ...base, roles: ["TICKET_OFFICER"], terminalId: null }).terminalId).toBeTruthy();
        expect(staffProblems({ ...base, roles: ["FINANCE_OFFICER"], terminalId: null })).toEqual({});
        expect(staffProblems({ ...base, roles: ["MANAGER"] }).roles).toMatch(/ticketing roles/);
    });
});

describe("seat plan editing", () => {
    it("numbers seats again after a change", async () => {
        const { renumber, nextCellKind } = await import("./ticketingRules");
        const rows = renumber([[{ kind: "SEAT", label: "9" }, { kind: "AISLE" }, { kind: "SEAT", label: "" }], [{ kind: "EMPTY" }, { kind: "SEAT", label: "1" }]]);
        expect(rows.flat().flatMap((c) => (c.kind === "SEAT" ? [c.label] : []))).toEqual(["1", "2", "3"]);
        expect(nextCellKind({ kind: "SEAT", label: "1" })).toBe("AISLE");
        expect(nextCellKind({ kind: "AISLE" })).toBe("EMPTY");
        expect(nextCellKind({ kind: "EMPTY" })).toBe("SEAT");
    });
});

describe("trips", () => {
    const seats = (...s: [string, string][]) => s.map(([label, state]) => ({ label, state: state as any, bookingId: state === "AVAILABLE" ? null : `b${label}` }));
    it("counts seats by state", async () => {
        const { seatCounts } = await import("./ticketingRules");
        expect(seatCounts(seats(["1", "SOLD"], ["2", "HELD"], ["3", "AVAILABLE"], ["4", "SOLD"]))).toMatchObject({ SOLD: 2, HELD: 1, AVAILABLE: 1, BOARDED: 0 });
    });
    it("keeps passengers on seats the new bus has, and lists those it doesn't", async () => {
        const { moveSeats } = await import("./ticketingRules");
        const small = buildLayout({ rows: 1, left: 2, right: 1 });
        const r = moveSeats(seats(["1", "SOLD"], ["2", "AVAILABLE"], ["4", "SOLD"], ["5", "BLOCKED"]), small);
        expect(r.seats.map((s) => `${s.label}:${s.state}`)).toEqual(["1:SOLD", "2:AVAILABLE", "3:AVAILABLE"]);
        expect(r.conflicts.map((s) => s.label)).toEqual(["4"]);
    });
    it("won't let a trip leave without a bus, a driver, or with passengers who have no seat", async () => {
        const { departureBlockers } = await import("./ticketingRules");
        expect(departureBlockers({ status: "PLANNED", vehicleId: null, driverId: null }, 2)).toHaveLength(3);
        expect(departureBlockers({ status: "BOARDING", vehicleId: "b", driverId: "d" }, 0)).toEqual([]);
        expect(departureBlockers({ status: "CANCELLED", vehicleId: "b", driverId: "d" }, 0)[0]).toMatch(/cancelled trip can't depart/);
    });
    it("closes sales at the cutoff, counting the delay", async () => {
        const { salesClosedReason } = await import("./ticketingRules");
        const dep = Date.parse("2026-12-14T10:00:00Z");
        const t = { status: "PLANNED" as const, salesOpen: true, departureAt: dep, delayMinutes: 0, kind: "SCHEDULED" as const };
        expect(salesClosedReason(t, 15, dep - 20 * 60_000)).toBeNull();
        expect(salesClosedReason(t, 15, dep - 10 * 60_000)).toMatch(/closed/);
        expect(salesClosedReason({ ...t, delayMinutes: 30 }, 15, dep - 10 * 60_000)).toBeNull();
        expect(salesClosedReason({ ...t, kind: "FILL_AND_GO" }, 15, dep + 60_000)).toBeNull();
    });
});

describe("checking a ticket at the bus", () => {
    const ref = makeTicketRef(1234);
    it("reads a QR payload, a typed reference, or just its letters", () => {
        expect(parseTicketCode(`${ref}.trip-9.sig`)).toEqual({ ref, tripId: "trip-9", signature: "sig" });
        expect(parseTicketCode(ref.toLowerCase())?.ref).toBe(ref);
        expect(parseTicketCode(ref.replace(/^TK-|-/g, ""))?.ref).toBe(ref);
        // One wrong letter breaks the check character.
        expect(parseTicketCode(ref.slice(0, -1) + (ref.endsWith("A") ? "B" : "A"))).toBeNull();
    });
    it("says why a ticket can't board, cancelled first", () => {
        const trip = { id: "t1", status: "BOARDING" as const };
        expect(boardingRefusal(null, trip)).toBe("NOT_FOUND");
        expect(boardingRefusal({ status: "CANCELLED", tripId: "t2" }, trip)).toBe("CANCELLED");
        expect(boardingRefusal({ status: "HELD", tripId: "t1" }, trip)).toBe("UNPAID");
        expect(boardingRefusal({ status: "BOARDED", tripId: "t1" }, trip)).toBe("USED");
        expect(boardingRefusal({ status: "CONFIRMED", tripId: "t2" }, trip)).toBe("WRONG_TRIP");
        expect(boardingRefusal({ status: "CONFIRMED", tripId: "t1", issue: "NO_SEAT" }, trip)).toBe("NO_SEAT");
        expect(boardingRefusal({ status: "CONFIRMED", tripId: "t1" }, { ...trip, status: "PLANNED" })).toBe("NOT_BOARDING");
        expect(boardingRefusal({ status: "CONFIRMED", tripId: "t1" }, trip)).toBeNull();
    });
});

describe("finance", () => {
    const pay = (id: string, method: "MOMO" | "CARD" | "CASH", amount: number, providerRef: string | null, extra = {}) => ({ id, method, status: "SUCCESS" as const, amount, providerRef, ...extra });
    const feed = (providerRef: string, amount: number) => ({ id: providerRef + amount, provider: "MTN", method: "MOMO" as const, providerRef, amount, at: 0, fee: 0 });

    it("finds double payments, money with no ticket, wrong amounts, missing settlements and late payments", () => {
        const { byMethod, exceptions } = reconcile(
            [pay("p1", "MOMO", 150, "A"), pay("p2", "MOMO", 70, "B"), pay("p3", "MOMO", 85, "C"), pay("p4", "MOMO", 150, "D", { late: true }), pay("p5", "CASH", 150, null)],
            [{ kind: "FARE", method: "MOMO", amount: 150 }, { kind: "REFUND", method: "MOMO", amount: -150 }, { kind: "FARE", method: "CASH", amount: 150 }],
            [feed("A", 150), feed("A", 150), feed("B", 60), feed("X", 40), feed("D", 150)],
        );
        expect(exceptions.map((e) => e.id).sort()).toEqual(["AMOUNT_MISMATCH:B", "DUPLICATE:A", "LATE_PAYMENT:p4", "NOT_SETTLED:C", "NO_TICKET:X"]);
        expect(exceptions.find((e) => e.kind === "AMOUNT_MISMATCH")!.amount).toBe(-10);
        expect(byMethod.MOMO).toMatchObject({ tickets: 1, sales: 150, refunds: -150, net: 0, settled: 550 });
        expect(byMethod.CASH.net).toBe(150);
    });

    it("splits ticket money between M&M, the union, bus owners and the company, and always adds up", () => {
        const owner = { id: "o1", name: "Kofi Transport" };
        const { lines, gross } = settlementLines([
            { gross: 100, channel: "COUNTER", owner: null },
            { gross: 100, channel: "ONLINE", owner },
            { gross: 33.33, channel: "COUNTER", owner },
            { gross: 0, channel: "COUNTER", owner: null }, // fully refunded: not counted
        ], { mmCommissionPct: { COUNTER: 2, ONLINE: 5 }, unionLevyPerTicket: 1, ownerSharePct: 70 }, "Sample Express");
        expect(gross).toBe(233.33);
        const by = Object.fromEntries(lines.map((l) => [l.party, l]));
        expect(by["M&M (platform)"]).toMatchObject({ tickets: 3, amount: 7.67 });
        expect(by["Transport union"].amount).toBe(3);
        expect(by["Kofi Transport"]).toMatchObject({ tickets: 2, amount: 87.96 }); // (94 + 31.66) × 70%
        expect(Math.round(lines.reduce((a, l) => a + l.amount, 0) * 100) / 100).toBe(233.33);
    });
});
