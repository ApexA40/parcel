import { describe, expect, it } from "vitest";
import {
    buildLayout, canEnterTicketing, fareFor, holdExpired, holdExpiresAt, isTicketRef, layoutProblems, makeTicketRef, routeProblems, rolesOf, seatLabels, seatMove,
    type RouteStop,
} from "./ticketingRules";

const stop = (name: string, minutesFromStart: number, kind: RouteStop["kind"] = "BOTH"): RouteStop => ({ id: name, name, kind, minutesFromStart });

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
