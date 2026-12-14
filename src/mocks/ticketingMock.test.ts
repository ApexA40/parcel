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
});
