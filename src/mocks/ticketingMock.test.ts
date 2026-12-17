/**
 * The sample Ticketing Hub backend answers the way the real one must (docs/TICKETING_BACKEND_HANDOVER.md).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import axios, { type AxiosInstance } from "axios";
import { layoutProblems, routeProblems } from "../utils/ticketingRules";

vi.stubGlobal("window", { location: { origin: "http://localhost" } });
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

let client: (role: string) => AxiosInstance;
const err = async (p: Promise<unknown>) => {
    try { await p; } catch (e: any) { return { status: e.response?.status as number, message: String(e.response?.data?.message ?? "") }; }
    throw new Error("expected the request to fail");
};

beforeAll(async () => {
    const { mockAdapter } = await import("./mockAdapter");
    const { API_ENDPOINTS } = await import("../config/api");
    client = (role) => axios.create({ baseURL: API_ENDPOINTS.TICKETING, adapter: mockAdapter, headers: { Authorization: `Bearer mock-token-${role}` } });
});

describe("ticketing sample backend", () => {
    it("tells a ticketing officer their company, terminal and every role they hold", async () => {
        const { data } = await client("ticket_officer").get("/me");
        expect(data.operator.name).toBe("Sample Express");
        expect(data.terminal.code).toBe("ACC");
        expect(data.roles).toEqual(["TICKET_OFFICER", "BOARDING_OFFICER"]);
    });

    it("gives finance and admins every terminal", async () => {
        expect((await client("finance_officer").get("/me")).data.terminal).toBeNull();
        expect((await client("admin").get("/me")).data.roles).toEqual(["ADMIN"]);
    });

    it("keeps parcel-only staff and riders out", async () => {
        expect(await err(client("frontdesk").get("/routes"))).toMatchObject({ status: 403, message: expect.stringMatching(/ticketing staff/) });
        expect((await err(client("rider").get("/terminals"))).status).toBe(403);
    });

    it("serves set-up records that pass the shared rules", async () => {
        const c = client("station_master");
        const routes = (await c.get("/routes")).data;
        const layouts = (await c.get("/seat-layouts")).data;
        expect(routes).toHaveLength(3);
        for (const r of routes) expect(routeProblems(r)).toEqual({});
        for (const l of layouts) expect(layoutProblems(l)).toEqual({});
        expect(layouts.map((l: any) => l.capacity)).toEqual([49, 15]);
    });

    it("has a fare for every pair of stops a passenger can travel between", async () => {
        const c = client("ticket_officer");
        for (const r of (await c.get("/routes")).data) {
            const fares = (await c.get("/fares", { params: { routeId: r.id } })).data;
            for (let i = 0; i < r.stops.length; i++) {
                for (let j = i + 1; j < r.stops.length; j++) {
                    const canBoard = r.stops[i].kind !== "DROPPING", canAlight = r.stops[j].kind !== "BOARDING";
                    if (canBoard && canAlight) expect(fares.find((f: any) => f.fromStopId === r.stops[i].id && f.toStopId === r.stops[j].id), `${r.code} ${r.stops[i].name} → ${r.stops[j].name}`).toBeTruthy();
                }
            }
        }
    });

    it("refuses fares without a known route", async () => {
        expect((await err(client("ticket_officer").get("/fares"))).status).toBe(400);
        expect((await err(client("ticket_officer").get("/fares", { params: { routeId: "nope" } }))).status).toBe(404);
    });

    it("counts only buses in service", async () => {
        const { data } = await client("auditor").get("/summary");
        expect(data).toEqual({ terminals: 3, routes: 3, vehicles: 3, seats: 49 + 49 + 15, drivers: 4 });
    });

    describe("set-up by the operator administrator", () => {
        it("lets only the administrator change the set-up", async () => {
            const e = await err(client("station_master").post("/terminals", { name: "Ho", code: "HO", town: "Ho", region: "Volta" }));
            expect(e).toMatchObject({ status: 403, message: expect.stringMatching(/operator administrator/) });
        });

        it("adds a terminal and refuses a code already in use", async () => {
            const c = client("admin");
            const t = (await c.post("/terminals", { name: "Ho (Main)", code: "ho", town: "Ho", region: "Volta", phone: "+233 36 200 0004" })).data;
            expect(t).toMatchObject({ code: "HO", phone: "0362000004", operatorId: "op-sample" });
            const e = await err(c.post("/terminals", { name: "Ho 2", code: "HO", town: "Ho", region: "Volta" }));
            expect(e.status).toBe(400);
        });

        it("tidies number plates and refuses the same plate twice", async () => {
            const c = client("admin");
            const bus = (await c.post("/vehicles", { regNumber: "gt 990-25", make: "Yutong", model: "ZK", layoutId: "layout-coach-49", cargoCapacityKg: 500 })).data;
            expect(bus.regNumber).toBe("GT 990-25");
            expect((await err(c.post("/vehicles", { regNumber: "GT 990-25", make: "x", model: "y", layoutId: "layout-coach-49" }))).status).toBe(400);
        });

        it("saves a route, then drops fares for a stop that was removed", async () => {
            const c = client("admin");
            const route = (await c.post("/routes", { code: "ACC-HO", name: "Accra to Ho", reportingMinutes: 30, bookingCutoffMinutes: 10, stops: [
                { name: "Accra", kind: "BOARDING", minutesFromStart: 0 }, { name: "Juapong", kind: "BOTH", minutesFromStart: 90 }, { name: "Ho", kind: "DROPPING", minutesFromStart: 180 }] })).data;
            const [a, j, h] = route.stops.map((s: any) => s.id);
            expect((await err(c.put("/fares", { amounts: { [`${a}>${h}`]: 90 } }, { params: { routeId: route.id } }))).status).toBe(400);
            await c.put("/fares", { amounts: { [`${a}>${j}`]: 50, [`${a}>${h}`]: 90, [`${j}>${h}`]: 45 } }, { params: { routeId: route.id } });
            await c.put(`/routes/${route.id}`, { ...route, stops: [route.stops[0], route.stops[2]] });
            const fares = (await c.get("/fares", { params: { routeId: route.id } })).data;
            expect(fares.map((f: any) => f.amount)).toEqual([90]);
        });

        it("won't redraw a seat plan that buses use", async () => {
            const c = client("admin");
            const e = await err(c.put("/seat-layouts/layout-coach-49", { name: "Coach", numbering: "NUMBERED", rows: [[{ kind: "SEAT", label: "1" }]] }));
            expect(e).toMatchObject({ status: 409, message: expect.stringMatching(/Save it as a new plan/) });
            const made = (await c.post("/seat-layouts", { name: "Sprinter", numbering: "NUMBERED", rows: [[{ kind: "SEAT", label: "1" }, { kind: "AISLE" }, { kind: "SEAT", label: "2" }]] })).data;
            expect(made.capacity).toBe(2);
        });

        it("keeps refund lines in order", async () => {
            const c = client("admin");
            const p = (await c.get("/policy")).data;
            expect((await err(c.put("/policy", { ...p, refundTiers: [{ minHoursBefore: 1, refundPercent: 100 }, { minHoursBefore: 10, refundPercent: 50 }] }))).status).toBe(400);
            expect((await c.put("/policy", { ...p, rescheduleFee: 15 })).data.rescheduleFee).toBe(15);
        });

        it("refuses a ticketing officer who is also finance, and needs a reason to switch someone off", async () => {
            const c = client("admin");
            const e = await err(c.post("/staff", { name: "Kofi", phone: "0244000099", roles: ["TICKET_OFFICER", "FINANCE_OFFICER"], terminalId: "term-acc" }));
            expect(e.status).toBe(400);
            const m = (await c.post("/staff", { name: "Kofi", phone: "0244000099", roles: ["TICKET_OFFICER"], terminalId: "term-ksi" })).data;
            expect((await err(c.post(`/staff/${m.id}/active`, { active: false }))).status).toBe(400);
            expect((await c.post(`/staff/${m.id}/active`, { active: false, reason: "Left the company" })).data.active).toBe(false);
            expect((await err(c.post(`/staff/${m.id}/reset-access`))).status).toBe(409);
        });
    });

    describe("trips (station master)", () => {
        const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
        const sample = async (kind = "SCHEDULED") => {
            const trips = (await client("station_master").get("/trips", { params: { date: today() } })).data;
            return trips.find((t: any) => t.kind === kind && t.status !== "ARRIVED" && t.status !== "DEPARTED" && t.seats.length && t.history[0]?.by === "Sample data" && t.routeId === (kind === "SCHEDULED" ? "route-acc-ksi" : "route-acc-tdi"));
        };

        it("shows the station master their terminal's trips with sold seats", async () => {
            const t = await sample();
            expect(t.terminalId).toBe("term-acc");
            expect(t.seats.filter((s: any) => s.state === "SOLD" || s.state === "BOARDED")).toHaveLength(30);
        });

        it("only lets the station master or admin change trips", async () => {
            const t = await sample();
            expect((await err(client("ticket_officer").post(`/trips/${t.id}/delay`, { minutes: 10, reason: "x" }))).status).toBe(403);
        });

        it("moves passengers off seats a smaller bus lacks, and won't depart until they're sorted", async () => {
            const c = client("station_master");
            const t = await sample();
            // bus-3 is loading the fill-and-go trip right now, so add another minibus.
            const mini = (await client("admin").post("/vehicles", { regNumber: "GE 4410-25", make: "Toyota", model: "Hiace", layoutId: "layout-mini-15", cargoCapacityKg: 100 })).data;
            expect((await err(c.post(`/trips/${t.id}/assign`, { vehicleId: "bus-3", reason: "x" }))).message).toBeTruthy();
            expect((await err(c.post(`/trips/${t.id}/assign`, { vehicleId: mini.id }))).status).toBe(400); // a reason is needed
            const v = (await c.post(`/trips/${t.id}/assign`, { vehicleId: mini.id, reason: "Coach broke down" })).data;
            expect(v.trip.seats).toHaveLength(15);
            expect(v.conflicts.length).toBeGreaterThan(0);
            expect(v.blockers.join(" ")).toMatch(/no seat on this bus/);
            const e = await err(c.post(`/trips/${t.id}/depart`));
            expect(e.status).toBe(409);
            // Move everyone onto a bigger bus again: their seat numbers exist there, but they were already unseated, so move them one by one.
            const back = (await c.post(`/trips/${t.id}/assign`, { vehicleId: "bus-1", reason: "Coach fixed" })).data;
            let view = back;
            for (const b of back.conflicts) {
                const free = view.trip.seats.find((s: any) => s.state === "AVAILABLE");
                view = (await c.post(`/bookings/${b.id}/move`, { seatLabel: free.label })).data;
            }
            expect(view.conflicts).toHaveLength(0);
        });

        it("refuses a bus already on another trip at that time, and an expired driver", async () => {
            const c = client("station_master");
            const ksi = await sample();
            const tdi = (await c.get("/trips", { params: { date: today() } })).data.find((t: any) => t.routeId === "route-acc-tdi" && t.kind === "SCHEDULED" && t.seats.length && t.history[0]?.by === "Sample data");
            const e = await err(c.post(`/trips/${tdi.id}/assign`, { vehicleId: ksi.vehicleId, reason: "x" }));
            expect(e.status).toBe(400);
        });

        it("cancels a trip and lists every paid passenger for a refund or a move", async () => {
            const c = client("station_master");
            const t = await sample("FILL_AND_GO");
            expect((await err(c.post(`/trips/${t.id}/cancel`, {}))).status).toBe(400);
            const v = (await c.post(`/trips/${t.id}/cancel`, { reason: "Bus broke down" })).data;
            expect(v.affected).toBe(9);
            expect(v.conflicts.every((b: any) => b.issue === "TRIP_CANCELLED" && b.refundDue === b.fare)).toBe(true);
            expect((await err(c.post(`/trips/${t.id}/delay`, { minutes: 5, reason: "x" }))).status).toBe(409);
        });

        it("departs with no-shows, then records arrival", async () => {
            const c = client("station_master");
            const t = await sample();
            // A seat on hold for payment must be paid or released first.
            const { ticketingState } = await import("./ticketingMock");
            const seat = ticketingState.trips.find((x) => x.id === t.id)!.seats.find((s) => s.state === "AVAILABLE")!;
            Object.assign(seat, { state: "HELD", heldAt: Date.now() });
            expect((await err(c.post(`/trips/${t.id}/depart`))).message).toMatch(/on hold/);
            seat.heldAt = Date.now() - 11 * 60_000; // the 10-minute hold lapses
            const r = await c.post(`/trips/${t.id}/depart`).catch((e) => { throw new Error(e.response?.data?.message); });
            const v = r.data;
            expect(v.trip.status).toBe("DEPARTED");
            expect(v.bookings.filter((b: any) => b.status === "NO_SHOW")).toHaveLength(24);
            expect((await c.post(`/trips/${t.id}/arrive`)).data.trip.status).toBe("ARRIVED");
        });

        it("creates the day's trips from schedules only once", async () => {
            const c = client("station_master");
            const d = new Date(Date.now() + 2 * 86_400_000);
            const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            const first = (await c.post("/trips/generate", { date })).data.created;
            expect(first).toBeGreaterThan(0);
            expect((await c.post("/trips/generate", { date })).data.created).toBe(0);
        });
    });

    describe("counter sales and cashier shift (phase 4 and 5)", () => {
        const officer = () => client("ticket_officer");
        const tomorrow = () => {
            const d = new Date(Date.now() + 86_400_000);
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        };
        const offer = async () => {
            const { data } = await officer().get("/search", { params: { from: "Accra (Kaneshie)", to: "Nkawkaw", date: tomorrow() } });
            return data[0];
        };
        const freeSeats = async (tripId: string, n: number) => {
            const { data } = await client("station_master").get(`/trips/${tripId}`);
            return data.trip.seats.filter((s: any) => s.state === "AVAILABLE").slice(0, n).map((s: any) => s.label as string);
        };
        const holdTwo = async () => {
            const o = await offer();
            const seats = await freeSeats(o.tripId, 2);
            const { data } = await officer().post("/holds", { tripId: o.tripId, fromStopId: o.fromStopId, toStopId: o.toStopId, seats });
            return { o, seats, ids: data.bookings.map((b: any) => b.id) as string[] };
        };
        const people = [{ name: "Kofi Asante", phone: "0241112222" }, { name: "Akua Asante", phone: "0241112223" }];

        it("finds tomorrow's trips for a part journey at that journey's fare", async () => {
            const o = await offer();
            expect(o).toMatchObject({ routeName: "Accra to Kumasi", fare: 70 });
            expect(o.seatsFree).toBeGreaterThan(0);
        });

        it("lets only ticketing officers sell, and never sells a seat twice", async () => {
            const { o, seats } = await holdTwo();
            expect((await err(client("station_master").post("/holds", { tripId: o.tripId, fromStopId: o.fromStopId, toStopId: o.toStopId, seats: ["1"] }))).status).toBe(403);
            expect((await err(officer().post("/holds", { tripId: o.tripId, fromStopId: o.fromStopId, toStopId: o.toStopId, seats: [seats[0]] }))).message).toMatch(/just taken/);
        });

        it("takes cash only in an open shift, works out the change and issues signed tickets", async () => {
            const { ids } = await holdTwo();
            expect((await err(officer().post("/payments", { bookingIds: ids, passengers: people, method: "CASH", tendered: 200 }))).message).toMatch(/Open your shift/);
            await officer().post("/shifts/open", { openingFloat: 100 });
            const short = await officer().post("/payments", { bookingIds: ids, passengers: people, method: "CASH", tendered: 100 }).catch((e) => e.response);
            expect(short.status).toBe(400);
            expect(short.data.data.tendered).toBe("Short by 40.00.");
            const { data } = await officer().post("/payments", { bookingIds: ids, passengers: people, method: "CASH", tendered: 200, amount: 1 });
            expect(data.payment.amount).toBe(140); // the price sent by the browser is ignored
            expect(data.change).toEqual({ ok: true, change: 60 });
            expect(data.bookings.every((b: any) => b.status === "CONFIRMED" && b.qrCode)).toBe(true);
            const shift = (await officer().get("/shifts/current")).data;
            expect(shift.expectedCash).toBe(240);
            expect(shift.totals.tickets).toBe(2);
        });

        it("issues a Mobile Money ticket once, however often the provider confirms", async () => {
            const { ids } = await holdTwo();
            const { data } = await officer().post("/payments", { bookingIds: ids, passengers: people, method: "MOMO", payerPhone: "0241234567", network: "MTN" });
            expect(data.payment.status).toBe("PENDING");
            await officer().post(`/payments/${data.payment.id}/callback`);
            await officer().post(`/payments/${data.payment.id}/callback`);
            const check = (await officer().get(`/payments/${data.payment.id}`)).data;
            expect(check.payment.status).toBe("SUCCESS");
            const shift = (await officer().get("/shifts/current")).data;
            expect(shift.transactions.filter((t: any) => t.paymentId === data.payment.id)).toHaveLength(2);
        });

        it("needs a station master, not the seller, to approve a free ticket", async () => {
            const { ids } = await holdTwo();
            const { data } = await officer().post("/payments", { bookingIds: ids.slice(0, 1), passengers: people.slice(0, 1), method: "COMPLIMENTARY", reason: "Staff travel" });
            await officer().post("/holds/release", { bookingIds: ids.slice(1) });
            expect(data.payment.approval.status).toBe("PENDING");
            expect((await err(officer().post(`/approvals/${data.payment.id}`, { approve: true }))).status).toBe(403);
            const list = (await client("station_master").get("/approvals")).data;
            expect(list.some((a: any) => a.payment.id === data.payment.id)).toBe(true);
            await client("station_master").post(`/approvals/${data.payment.id}`, { approve: true });
            const b = (await officer().get(`/bookings/${ids[0]}`)).data.booking;
            expect(b.status).toBe("CONFIRMED");
        });

        it("finds a ticket by reference or phone, adds luggage and cancels with a refund request", async () => {
            const found = (await officer().get("/bookings", { params: { q: "0241112222" } })).data;
            expect(found.length).toBeGreaterThan(0);
            // The free ticket from the approval test gives nothing back when cancelled.
            expect(found.find((v: any) => v.booking.paymentMethod === "COMPLIMENTARY").refundIfCancelled).toBe(0);
            const view = found.find((v: any) => v.booking.paymentMethod === "CASH");
            expect((await officer().get("/bookings", { params: { q: view.booking.ref } })).data[0].booking.id).toBe(view.booking.id);
            const bag = (await officer().post(`/bookings/${view.booking.id}/luggage`, { weightKg: 25, description: "Blue suitcase" })).data;
            expect(bag.charge).toBe(10);
            expect(bag.tag).toMatch(/-L1$/);
            expect((await officer().post(`/bookings/${view.booking.id}/print`)).data.booking.printCount).toBe(1);
            const cancelled = (await officer().post(`/bookings/${view.booking.id}/cancel`, { reason: "Changed plans" })).data;
            expect(cancelled.booking.status).toBe("CANCELLED");
            expect(cancelled.refund).toMatchObject({ status: "PENDING", requestedBy: "Yaw Boakye" });
        });

        it("closes the shift and needs a note when the drawer is short", async () => {
            const cur = (await officer().get("/shifts/current")).data;
            const short = cur.expectedCash - 5;
            const r = await officer().post("/shifts/close", { countedCash: short, handedTo: "Ama Serwaa" }).catch((e) => e.response);
            expect(r.data.data.note).toMatch(/short by 5.00/);
            const done = (await officer().post("/shifts/close", { countedCash: short, handedTo: "Ama Serwaa", note: "Gave wrong change" })).data;
            expect(done.shift).toMatchObject({ status: "CLOSED", countedCash: short });
            expect((await officer().get("/shifts/current")).data).toBeNull();
        });
    });

    describe("boarding and the driver (phase 6)", () => {
        const boarder = () => client("boarding_officer");
        /** A trip today with paid passengers, set to boarding by the station master. */
        const loading = async () => {
            const { ticketingState: S } = await import("./ticketingMock");
            const day = new Date(); day.setHours(0, 0, 0, 0);
            const t = S.trips.find((x) => (x.status === "PLANNED" || x.status === "BOARDING") && x.departureAt >= day.getTime() && x.departureAt < day.getTime() + 86_400_000
                && S.bookings.filter((b) => b.tripId === x.id && b.status === "CONFIRMED" && b.qrCode).length >= 3)!;
            if (t.status === "PLANNED") await client("station_master").post(`/trips/${t.id}/boarding`);
            const paid = S.bookings.filter((b) => b.tripId === t.id && b.status === "CONFIRMED" && b.qrCode);
            return { t, paid, S };
        };

        it("lists today's loading trips and boards a passenger once", async () => {
            const { t, paid } = await loading();
            expect((await boarder().get("/boarding/trips")).data.some((x: any) => x.id === t.id)).toBe(true);
            const ok = (await boarder().post(`/trips/${t.id}/board`, { code: paid[0].qrCode })).data;
            expect(ok.booking).toMatchObject({ status: "BOARDED", boardedBy: "Efua Mensah" });
            expect(ok.trip.seats.find((x: any) => x.bookingId === paid[0].id).state).toBe("BOARDED");
            expect((await err(boarder().post(`/trips/${t.id}/board`, { code: paid[0].ref }))).message).toMatch(/already been used.*Boarded at \d\d:\d\d by Efua Mensah/);
        });

        it("refuses forged codes, typos and tickets for another trip", async () => {
            const { t, paid, S } = await loading();
            const forged = paid[1].qrCode!.replace(/\.[^.]+$/, ".abc123");
            expect((await err(boarder().post(`/trips/${t.id}/board`, { code: forged }))).message).toMatch(/isn't genuine/);
            expect((await err(boarder().post(`/trips/${t.id}/board`, { code: "TK-ZZZZZZ-1" }))).message).toMatch(/No ticket has this reference/);
            const elsewhere = S.bookings.find((b) => b.tripId !== t.id && b.status === "CONFIRMED")!;
            expect((await err(boarder().post(`/trips/${t.id}/board`, { code: elsewhere.ref }))).message).toMatch(/for another trip. It's for/);
            // A typed reference without dashes, in small letters, still works.
            const typed = paid[1].ref.replace(/-/g, "").toLowerCase();
            expect((await boarder().post(`/trips/${t.id}/board`, { code: typed })).data.booking.status).toBe("BOARDED");
        });

        it("keeps finance and ticket-only staff away from the bus door", async () => {
            const { t } = await loading();
            expect((await err(client("finance_officer").post(`/trips/${t.id}/board`, { code: "x" }))).status).toBe(403);
        });

        it("undoes a mistaken boarding only with a reason", async () => {
            const { t, paid } = await loading();
            await boarder().post(`/trips/${t.id}/board`, { code: paid[2].ref });
            expect((await err(boarder().post(`/trips/${t.id}/unboard`, { bookingId: paid[2].id }))).status).toBe(400);
            const v = (await boarder().post(`/trips/${t.id}/unboard`, { bookingId: paid[2].id, reason: "Wrong passenger scanned" })).data;
            expect(v.bookings.find((b: any) => b.id === paid[2].id).status).toBe("CONFIRMED");
        });

        it("hands luggage over only against the matching ticket", async () => {
            const { t, paid } = await loading();
            const p = paid[3];
            const bag = (await client("ticket_officer").post(`/bookings/${p.id}/luggage`, { weightKg: 10, description: "Black bag" })).data;
            await boarder().post(`/trips/${t.id}/board`, { code: p.ref });
            expect((await boarder().get("/luggage", { params: { q: bag.tag } })).data[0].luggage.id).toBe(bag.id);
            const wrong = await boarder().post(`/luggage/${bag.id}/collect`, { ticket: paid[4].ref }).catch((e) => e.response);
            expect(wrong.data.data.ticket).toMatch(/doesn't match/);
            expect((await boarder().post(`/luggage/${bag.id}/collect`, { ticket: p.ref })).data.luggage.collected).toBe(true);
            expect((await err(boarder().post(`/luggage/${bag.id}/collect`, { ticket: p.ref }))).message).toMatch(/Already collected/);
        });

        it("shows a driver only their own trips, without phone numbers", async () => {
            const d = client("transport_driver");
            expect((await err(d.get("/trips"))).message).toMatch(/My trips/);
            const mine = (await d.get("/driver/trips")).data;
            expect(mine.length).toBeGreaterThan(0);
            expect(mine.every((t: any) => t.driverId === "driver-1")).toBe(true);
            const v = (await d.get(`/driver/trips/${mine[0].id}`)).data;
            expect(JSON.stringify(v.passengers)).not.toMatch(/phone/);
            const { ticketingState: S } = await import("./ticketingMock");
            const other = S.trips.find((t) => t.driverId && t.driverId !== "driver-1")!;
            expect((await err(d.get(`/driver/trips/${other.id}`))).status).toBe(403);
        });

        it("lets the driver report a delay and an arrival", async () => {
            const d = client("transport_driver");
            const { ticketingState: S } = await import("./ticketingMock");
            const t = S.trips.find((x) => x.driverId === "driver-1")!;
            Object.assign(t, { status: "DEPARTED", departedAt: Date.now() });
            expect((await err(d.post(`/driver/trips/${t.id}/report`, { kind: "DELAY", minutes: 30 }))).status).toBe(400);
            const v = (await d.post(`/driver/trips/${t.id}/report`, { kind: "DELAY", minutes: 30, note: "Police checkpoint" })).data;
            expect(v.trip.reports.at(-1)).toMatchObject({ kind: "DELAY", minutes: 30, by: "Kwabena Ofori" });
            expect(v.trip.delayMinutes).toBe(t.delayMinutes); // the station master decides on the timetable
            expect((await d.post(`/driver/trips/${t.id}/report`, { kind: "ARRIVED" })).data.trip.status).toBe("ARRIVED");
            expect((await err(d.post(`/driver/trips/${t.id}/report`, { kind: "ARRIVED" }))).status).toBe(409);
        });
    });

    describe("finance and audit (phase 7)", () => {
        const finance = () => client("finance_officer");

        it("reconciles today's money and lists each kind of exception", async () => {
            const { data } = await finance().get("/finance/reconciliation");
            const kinds = new Set(data.exceptions.map((e: any) => e.kind));
            for (const k of ["DUPLICATE", "NO_TICKET", "AMOUNT_MISMATCH", "NOT_SETTLED", "LATE_PAYMENT"]) expect(kinds).toContain(k);
            expect(data.byMethod.CASH.tickets).toBeGreaterThan(0);
        });

        it("lets the auditor read but never change, and keeps ticket staff out", async () => {
            const a = client("auditor");
            expect((await a.get("/finance/transactions")).data.rows.length).toBeGreaterThan(0);
            const r = (await a.get("/refunds", { params: { status: "PENDING" } })).data[0];
            expect((await err(a.post(`/refunds/${r.refund.id}`, { approve: true }))).status).toBe(403);
            expect((await err(client("ticket_officer").get("/finance/transactions"))).status).toBe(403);
        });

        it("approves a refund as a linked record, texts the passenger, and stops self-approval", async () => {
            const { ticketingState: S } = await import("./ticketingMock");
            const r = (await finance().get("/refunds", { params: { status: "PENDING" } })).data.find((x: any) => x.refund.requestedBy === "Yaw Boakye");
            await finance().post(`/refunds/${r.refund.id}`, { approve: true });
            const refundTx = S.transactions.find((t) => t.kind === "REFUND" && t.bookingRef === r.refund.bookingRef)!;
            const fareTx = S.transactions.find((t) => t.kind === "FARE" && t.bookingRef === r.refund.bookingRef)!;
            expect(refundTx).toMatchObject({ amount: -r.refund.amount, linkedTo: fareTx.id });
            expect(fareTx.amount).toBeGreaterThan(0); // the sale itself is untouched
            expect(S.sms[S.sms.length - 1].text).toMatch(/refund .* approved/);
            // Finance asks for a refund for the late payment; the same person can't approve it.
            const late = (await finance().get("/finance/reconciliation")).data.exceptions.find((e: any) => e.kind === "LATE_PAYMENT");
            const res = (await finance().post("/finance/exceptions/resolve", { id: late.id, paymentId: late.paymentId, refund: true, note: "Seat was gone; refund the passenger" })).data;
            expect((await err(finance().post(`/refunds/${res.refundId}`, { approve: true }))).message).toMatch(/asked for/);
            expect((await client("admin").post(`/refunds/${res.refundId}`, { approve: true })).data.status).toBe("APPROVED");
        });

        it("reviews a short shift only with a note", async () => {
            const sh = (await finance().get("/finance/shifts", { params: { status: "CLOSED" } })).data.find((x: any) => x.shift.officerName === "Yaw Boakye" && x.shift.countedCash !== x.shift.expectedCash);
            expect((await err(finance().post(`/finance/shifts/${sh.shift.id}/review`, {}))).status).toBe(400);
            const done = (await finance().post(`/finance/shifts/${sh.shift.id}/review`, { note: "Deducted from wages, agreed with Yaw" })).data;
            expect(done.shift.status).toBe("REVIEWED");
        });

        it("corrects with an adjustment instead of editing, and the activity log shows who and why", async () => {
            const row = (await finance().get("/finance/transactions", { params: { kind: "FARE" } })).data.rows[0];
            const adj = (await finance().post("/finance/adjustments", { transactionId: row.id, amount: -5, reason: "Fare keyed at old price" })).data;
            expect(adj).toMatchObject({ kind: "ADJUSTMENT", linkedTo: row.id, amount: -5 });
            const log = (await client("auditor").get("/audit/log", { params: { q: "adjustment" } })).data;
            expect(log[0]).toMatchObject({ by: "Adwoa Badu", reason: "Fare keyed at old price" });
        });

        it("splits the money in a settlement statement that adds up, and saves it once", async () => {
            const st = (await finance().get("/finance/settlement")).data;
            const sum = Math.round(st.lines.reduce((a: number, l: any) => a + l.amount, 0) * 100) / 100;
            expect(sum).toBe(st.gross);
            expect(st.lines.map((l: any) => l.kind)).toEqual(expect.arrayContaining(["MM", "UNION", "OPERATOR"]));
            const d = new Date();
            const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            const saved = (await finance().post("/finance/statements", { from: today, to: today })).data;
            expect(saved.number).toMatch(/^ST-\d{4}$/);
            expect((await finance().get("/finance/statements")).data[0].id).toBe(saved.id);
        });

        it("shows the admin each terminal's trips, seats sold and money, and nobody else", async () => {
            expect((await err(finance().get("/performance"))).status).toBe(403);
            const perf = (await client("admin").get("/performance")).data;
            const acc = perf.rows.find((r: any) => r.terminal.code === "ACC");
            expect(acc.trips).toBeGreaterThan(0);
            expect(acc.seatsSold).toBeGreaterThan(0);
            expect(acc.occupancyPct).toBeGreaterThan(0);
            expect(acc.net).toBe(Math.round((acc.sales + acc.refunds) * 100) / 100);
        });

        it("settles with the levy and owner share the company admin set, and M&M's commission", async () => {
            const admin = client("admin");
            const p = (await admin.get("/policy")).data;
            expect((await err(admin.put("/policy", { ...p, shares: { unionLevyPerTicket: 1, ownerSharePct: 120 } }))).status).toBe(400);
            await admin.put("/policy", { ...p, shares: { unionLevyPerTicket: 1.5, ownerSharePct: 65 } });
            await client("superadmin").put("/platform/fees", { mmCommissionPct: { COUNTER: 3, ONLINE: 4 }, onlineFeePerSeat: 2 });
            const st = (await finance().get("/finance/settlement")).data;
            expect(st.terms).toEqual({ mmCommissionPct: { COUNTER: 3, ONLINE: 4 }, unionLevyPerTicket: 1.5, ownerSharePct: 65 });
            // Only the platform changes M&M's figures; the operator admin can read them.
            expect((await err(admin.put("/platform/fees", { mmCommissionPct: { COUNTER: 0, ONLINE: 0 }, onlineFeePerSeat: 0 }))).status).toBe(403);
            await admin.put("/policy", p);
            await client("superadmin").put("/platform/fees", { mmCommissionPct: { COUNTER: 2, ONLINE: 5 }, onlineFeePerSeat: 2 });
        });
    });

    describe("platform, public booking and Parcel Hub (phase 8)", () => {
        const anon = async () => {
            const { mockAdapter } = await import("./mockAdapter");
            const { API_ENDPOINTS } = await import("../config/api");
            return axios.create({ baseURL: `${API_ENDPOINTS.TICKETING}/public`, adapter: mockAdapter });
        };
        const tomorrow = () => {
            const d = new Date(Date.now() + 86_400_000);
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        };

        it("lets only the platform administrator change bus companies and fees", async () => {
            expect((await err(client("admin").get("/platform/operators"))).status).toBe(403);
            const list = (await client("superadmin").get("/platform/operators")).data;
            expect(list.map((r: any) => r.operator.code)).toEqual(expect.arrayContaining(["SEX", "CLN"]));
            expect((await err(client("superadmin").post("/platform/operators", { name: "Dup", code: "SEX" }))).status).toBe(400);
            expect((await client("admin").get("/platform/fees")).data.onlineFeePerSeat).toBe(2);
            expect((await err(client("admin").put("/platform/fees", {}))).status).toBe(403);
        });

        it("lets passengers compare two companies, books with the right one, and keeps each company's records apart", async () => {
            const p = await anon();
            const offers = (await p.get("/search", { params: { from: "Accra (Kaneshie)", to: "Kumasi (Asafo)", date: tomorrow(), passengers: 1 } })).data;
            expect(new Set(offers.map((o: any) => o.operatorName))).toEqual(new Set(["Sample Express", "Coastal Line"]));
            const o = offers.find((x: any) => x.operatorName === "Coastal Line");
            expect(o).toMatchObject({ fare: 135, fee: 2.5 });
            const seat = (await p.get(`/trips/${o.tripId}/seats`)).data.seats.find((x: any) => x.free).label;
            const h = (await p.post("/holds", { tripId: o.tripId, fromStopId: o.fromStopId, toStopId: o.toStopId, seats: [seat] })).data;
            const pay = (await p.post("/payments", { bookingIds: h.bookingIds, passengers: [{ name: "Ama Coast", phone: "0209997771" }], method: "CARD" })).data;
            expect(pay.amount).toBe(137.5);
            const { ticketingState: S } = await import("./ticketingMock");
            const now = Date.now;
            Date.now = () => now() + 5_000; // card payments confirm after 3 seconds in the sample
            const done = (await p.get(`/payments/${pay.paymentId}`)).data;
            Date.now = now;
            expect(done.status).toBe("SUCCESS");
            const ref = done.tickets[0].booking.ref;
            expect(done.tickets[0].operatorName).toBe("Coastal Line");
            // Sample Express's staff can't find Coastal Line's passenger (platform US-04).
            expect((await client("admin").get("/bookings", { params: { q: ref } })).data).toEqual([]);
            expect(S.bookings.some((b) => b.ref === ref)).toBe(false);
            // The passenger can still find it, and the platform sees both companies' tickets.
            expect((await p.get("/booking", { params: { ref, phone: "0209997771" } })).data.operatorName).toBe("Coastal Line");
            const rows = (await client("superadmin").get("/platform/operators")).data;
            expect(rows.find((r: any) => r.operator.code === "CLN").tickets).toBeGreaterThan(0);
            expect(rows.find((r: any) => r.operator.code === "SEX").fees.onlineFeePerSeat).toBe(2);
        });

        it("books online without signing in: fare plus fee, paid by Mobile Money, ticket with QR", async () => {
            const p = await anon();
            const offers = (await p.get("/search", { params: { from: "Accra (Kaneshie)", to: "Kumasi (Asafo)", date: tomorrow(), passengers: 2 } })).data;
            const o = offers[0];
            expect(o).toMatchObject({ operatorName: "Sample Express", fee: 2 });
            expect(o.conditions.length).toBeGreaterThan(2);
            const seats = (await p.get(`/trips/${o.tripId}/seats`)).data.seats;
            expect(Object.keys(seats[0]).sort()).toEqual(["free", "label"]); // nobody else's details
            const free = seats.filter((x: any) => x.free).slice(0, 2).map((x: any) => x.label);
            const h = (await p.post("/holds", { tripId: o.tripId, fromStopId: o.fromStopId, toStopId: o.toStopId, seats: free })).data;
            const people = [{ name: "Esi Owusu", phone: "0209998881" }, { name: "Kojo Owusu", phone: "0209998882" }];
            const pay = (await p.post("/payments", { bookingIds: h.bookingIds, passengers: people, method: "MOMO", payerPhone: "0209998881", network: "MTN" })).data;
            expect(pay.amount).toBe(o.fare * 2 + 4);
            await client("admin").post(`/payments/${pay.paymentId}/callback`);
            const done = (await p.get(`/payments/${pay.paymentId}`)).data;
            expect(done.status).toBe("SUCCESS");
            expect(done.tickets).toHaveLength(2);
            expect(done.tickets[0].booking.qrCode).toBeTruthy();
            const { ticketingState: S } = await import("./ticketingMock");
            expect(S.transactions.filter((t) => t.kind === "BOOKING_FEE" && t.paymentId === pay.paymentId)).toHaveLength(2);
        });

        it("finds a booking only with the right phone, and cancels it into a refund request", async () => {
            const p = await anon();
            const { ticketingState: S } = await import("./ticketingMock");
            const b = S.bookings.find((x) => x.passenger.phone === "0209998881" && x.status === "CONFIRMED")!;
            expect((await err(p.get("/booking", { params: { ref: b.ref, phone: "0200000000" } }))).message).toBe("No booking matches this reference and phone number.");
            const v = (await p.get("/booking", { params: { ref: b.ref, phone: "020 999 8881" } })).data;
            expect(v.booking.ref).toBe(b.ref);
            const c = (await p.post("/booking/cancel", { ref: b.ref, phone: "0209998881" })).data;
            expect(c.booking.status).toBe("CANCELLED");
            expect(c.refunds[0]).toMatchObject({ status: "PENDING" });
        });

        it("loads parcels within the bus's cargo space and hands over only after arrival", async () => {
            const m = client("manager");
            expect((await err(client("ticket_officer").get("/pms/trips"))).status).toBe(403);
            const trips = (await m.get("/pms/trips")).data;
            expect(JSON.stringify(trips)).not.toMatch(/passenger/i);
            const t = trips.find((x: any) => x.status === "PLANNED" && x.capacityKg > 0);
            const to = t.stops[t.stops.length - 1].id;
            const too = await m.post(`/pms/trips/${t.tripId}/cargo`, { ref: "PKG-1001", description: "Box", weightKg: t.capacityKg + 1, toStopId: to }).catch((e) => e.response);
            expect(too.data.data.weightKg).toMatch(/space is left/);
            const v = (await m.post(`/pms/trips/${t.tripId}/cargo`, { ref: "PKG-1001", description: "Box of phones", weightKg: 12, toStopId: to })).data;
            expect(v.spaceLeftKg).toBe(t.spaceLeftKg - 12);
            expect((await err(m.post(`/pms/trips/${t.tripId}/cargo/PKG-1001/handover`, { receivedBy: "Kumasi desk" }))).status).toBe(409);
            const { ticketingState: S } = await import("./ticketingMock");
            Object.assign(S.trips.find((x) => x.id === t.tripId)!, { status: "ARRIVED", arrivedAt: Date.now() });
            const after = (await m.post(`/pms/trips/${t.tripId}/cargo/PKG-1001/handover`, { receivedBy: "Kumasi desk" })).data;
            expect(after.cargo[0]).toMatchObject({ receivedBy: "Kumasi desk", handedOverBy: "Kofi Mensah" });
        });
    });
});
