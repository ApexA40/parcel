/** The sample returns backend enforces the rules the real one must (docs/RETURNS_BACKEND_HANDOVER.md). */
import { beforeAll, describe, expect, it, vi } from "vitest";
import axios, { type AxiosInstance } from "axios";

vi.stubGlobal("window", { location: { origin: "http://localhost" } });
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

let api: AxiosInstance;
let PARCELS: any[];
let HOME: string;
let OTHER: string;
const err = async (p: Promise<unknown>) => {
    try { await p; } catch (e: any) { return { status: e.response?.status as number, message: String(e.response?.data?.message ?? ""), data: e.response?.data?.data ?? {} }; }
    throw new Error("expected the request to fail");
};
const form = (parcelId: string, over = {}) => ({ parcelId, reason: "Recipient refused the parcel", route: "STATION", toOfficeId: OTHER, senderName: "Ama Serwaa", senderPhoneNumber: "+233241234567", ...over });
const driver = { driverName: "Kwesi", driverPhoneNumber: "+233244000111", vehicleNumber: "GT 1-22" };
const free = () => PARCELS.find((p) => p.officeId === HOME && !p.delivered && !p.pickedUp && !p.parcelAssigned && !p.returned && !p.returnToSender);

beforeAll(async () => {
    const { mockAdapter } = await import("./mockAdapter");
    const data = await import("./mockData");
    const { API_ENDPOINTS } = await import("../config/api");
    PARCELS = data.PARCELS; HOME = data.HOME_OFFICE.id; OTHER = data.OFFICES[1].id;
    api = axios.create({ baseURL: API_ENDPOINTS.FRONTDESK, adapter: mockAdapter });
});

describe("returns sample backend", () => {
    it("lists failed deliveries, and drops one once its return starts", async () => {
        const list = (await api.get("/returns/candidates")).data;
        expect(list.length).toBeGreaterThan(0);
        const id = list[0].parcelId;
        const r = (await api.post("/returns", form(id))).data;
        expect(r.status).toBe("WAITING_TO_LEAVE");
        expect((await api.get("/returns/candidates")).data.some((c: any) => c.parcelId === id)).toBe(false);
        expect((await err(api.post("/returns", form(id)))).status).toBe(409);
    });

    it("keeps a returning parcel away from riders and the recipient, until it's cancelled", async () => {
        const p = free();
        const r = (await api.post("/returns", form(p.parcelId))).data;
        expect((await err(api.post("/assign-parcels", { riderId: "rider-1", parcelIds: [p.parcelId] }))).status).toBe(409);
        expect(p.parcelAssigned).toBe(false);
        expect((await err(api.post("/parcel/picked-up", { parcelId: p.parcelId }))).status).toBe(409);
        expect((await err(api.post(`/returns/${r.id}/cancel`, {}))).data.reason).toBeTruthy();
        await api.post(`/returns/${r.id}/cancel`, { reason: "Recipient wants it" });
        expect(p.returnToSender).toBeNull();
        await api.post("/parcel/picked-up", { parcelId: p.parcelId });
        expect(p.pickedUp).toBe(true);
    });

    it("driver route: sent, then handed over, never counted as delivered", async () => {
        const p = free();
        const r = (await api.post("/returns", form(p.parcelId, { route: "DRIVER", toOfficeId: undefined }))).data;
        expect((await err(api.post(`/returns/${r.id}/hand-over`, { collectedByName: "Ama", collectedByPhone: "+233241234567" }))).status).toBe(409);
        expect((await err(api.post(`/returns/${r.id}/send`, {}))).status).toBe(400);
        await api.post(`/returns/${r.id}/send`, driver);
        expect((await err(api.post(`/returns/${r.id}/cancel`, { reason: "x" }))).status).toBe(409);
        const done = (await api.post(`/returns/${r.id}/hand-over`, { collectedByName: "Ama", collectedByPhone: "+233241234567" })).data;
        expect(done.status).toBe("HANDED_OVER");
        expect(p.returnToSender.status).toBe("HANDED_OVER");
        expect(p.delivered).toBe(false);
    });

    it("only the receiving station confirms arrival", async () => {
        const list = (await api.get("/returns")).data;
        const incoming = list.find((r: any) => r.toOfficeId === HOME && r.status === "ON_THE_WAY");
        expect((await api.post(`/returns/${incoming.id}/arrive`, {})).data.status).toBe("READY_FOR_SENDER");
        const p = free();
        const out = (await api.post("/returns", form(p.parcelId))).data;
        await api.post(`/returns/${out.id}/send`, driver);
        expect((await err(api.post(`/returns/${out.id}/arrive`, {}))).status).toBe(409);
    });

    it("answers a bad form with field errors", async () => {
        const e = await err(api.post("/returns", form(free().parcelId, { reason: "", senderPhoneNumber: "12" })));
        expect(e.status).toBe(400);
        expect(Object.keys(e.data).sort()).toEqual(["reason", "senderPhoneNumber"]);
    });

    it("deliver again: a failed delivery goes back to Package Assignments, and the rider's record stays", async () => {
        const c = (await api.get("/returns/candidates")).data.find((x: any) => x.homeDelivery);
        const before = (await api.get("/parcel-assignment", { params: { parcelId: c.parcelId } })).data.content;
        await api.post(`/returns/candidates/${c.parcelId}/deliver-again`, {});
        expect((await api.get("/returns/candidates")).data.some((x: any) => x.parcelId === c.parcelId)).toBe(false);
        expect((await api.get("/parcels/home-delivery", { params: { size: 200 } })).data.content.some((p: any) => p.parcelId === c.parcelId)).toBe(true);
        expect((await api.get("/parcel-assignment", { params: { parcelId: c.parcelId } })).data.content.map((a: any) => a.status)).toEqual(before.map((a: any) => a.status));
        expect((await err(api.post(`/returns/candidates/${c.parcelId}/deliver-again`, {}))).status).toBe(409);
    });

    it("records every step with who did it", async () => {
        const r = (await api.post("/returns", form(free().parcelId, { route: "DRIVER", toOfficeId: undefined }))).data;
        const sent = (await api.post(`/returns/${r.id}/send`, driver)).data;
        expect(sent.history.map((h: any) => h.action)).toEqual(["START", "SEND"]);
        expect(sent.history.every((h: any) => h.byName && h.at)).toBe(true);
    });

    it("texts the sender when the parcel is ready to collect, not before", async () => {
        const here = (await api.post("/returns", form(free().parcelId, { route: "COLLECT_HERE", toOfficeId: undefined }))).data;
        expect(here.senderTextedAt).toBeTruthy();
        const away = (await api.post("/returns", form(free().parcelId))).data;
        expect(away.senderTextedAt).toBeFalsy();
    });

    it("still owes the driver who brought the parcel in, once it's back with the sender", async () => {
        const { DRIVER_ASSIGNMENTS } = await import("./mockData");
        const p = PARCELS.find((x) => x.officeId === HOME && !x.delivered && !x.pickedUp && !x.parcelAssigned && !x.returnToSender && DRIVER_ASSIGNMENTS.some((d) => d.parcelId === x.parcelId));
        const line = async () => (await api.get("/driver-trips", { params: { from: 0, to: Date.now() + 864e5, size: 500 } })).data
            .flatMap((t: any) => t.lines).find((l: any) => l.parcelId === p.parcelId);
        const r = (await api.post("/returns", form(p.parcelId, { route: "COLLECT_HERE", toOfficeId: undefined }))).data;
        expect((await line()).state).not.toBe("READY");
        await api.post(`/returns/${r.id}/hand-over`, { collectedByName: "Ama", collectedByPhone: "+233241234567" });
        expect(await line()).toMatchObject({ state: "READY", readyReason: "RETURNED_TO_SENDER" });
    });

    it("never pays that driver twice for the same parcel", async () => {
        const { DRIVER_ASSIGNMENTS } = await import("./mockData");
        const lineOf = async (parcelId: string) => {
            const trips = (await api.get("/driver-trips", { params: { from: 0, to: Date.now() + 864e5, size: 500 } })).data;
            for (const t of trips) for (const l of t.lines) if (l.parcelId === parcelId) return { ...l, driverId: t.driverId };
        };
        const p = PARCELS.find((x) => x.officeId === HOME && !x.delivered && !x.pickedUp && !x.parcelAssigned && !x.returnToSender && DRIVER_ASSIGNMENTS.some((d) => d.parcelId === x.parcelId));
        const r = (await api.post("/returns", form(p.parcelId, { route: "COLLECT_HERE", toOfficeId: undefined }))).data;
        await api.post(`/returns/${r.id}/hand-over`, { collectedByName: "Ama", collectedByPhone: "+233241234567" });
        const line = await lineOf(p.parcelId);
        const pay = () => api.post("/driver-payouts", { driverId: line.driverId, lineIds: [line.id], paymentMethod: "CASH" });
        await pay();
        expect((await lineOf(p.parcelId)).state).toBe("PAID");
        expect((await err(pay())).status).toBe(409);
    });

    it("a driver already paid before the return isn't owed again after it", async () => {
        const trips = (await api.get("/driver-trips", { params: { from: 0, to: Date.now() + 864e5, size: 500 } })).data;
        const paid = trips.flatMap((t: any) => t.lines).find((l: any) => l.state === "PAID" && !PARCELS.find((x) => x.parcelId === l.parcelId)?.returnToSender);
        const p = PARCELS.find((x) => x.parcelId === paid.parcelId);
        // Paid when it was recorded as collected, then found to be still on the shelf.
        Object.assign(p, { officeId: HOME, delivered: false, pickedUp: false, parcelAssigned: false });
        const r = (await api.post("/returns", form(p.parcelId, { route: "COLLECT_HERE", toOfficeId: undefined }))).data;
        await api.post(`/returns/${r.id}/hand-over`, { collectedByName: "Ama", collectedByPhone: "+233241234567" });
        const lines = (await api.get("/driver-trips", { params: { from: 0, to: Date.now() + 864e5, size: 500 } })).data.flatMap((t: any) => t.lines).filter((l: any) => l.parcelId === p.parcelId);
        expect(lines.map((l: any) => l.state)).toEqual(["PAID"]);
    });
});

describe("the return fee", () => {
    const as = (role: string) => ({ headers: { Authorization: `Bearer mock-token-${role}` } });
    const here = { route: "COLLECT_HERE", toOfficeId: undefined };
    const who = { collectedByName: "Ama", collectedByPhone: "+233241234567" };

    it("is 0 until a manager changes it, and front desk can't", async () => {
        expect((await api.get("/returns/settings")).data.returnFee).toBe(0);
        expect((await err(api.put("/returns/settings", { returnFee: 20 }, as("frontdesk")))).status).toBe(403);
        expect((await err(api.put("/returns/settings", { returnFee: -5 }, as("manager")))).data.returnFee).toBeTruthy();
        expect((await err(api.post("/returns", form(free().parcelId, { ...here, returnFee: 0 }), as("frontdesk")))).status).toBe(403);
        expect((await api.get("/returns/settings")).data.returnFee).toBe(0);
    });

    it("applies to new returns only, and a manager can change it for one parcel", async () => {
        const before = (await api.post("/returns", form(free().parcelId, here))).data;
        await api.put("/returns/settings", { returnFee: 20 }, as("manager"));
        const after = (await api.post("/returns", form(free().parcelId, here), as("frontdesk"))).data;
        const special = (await api.post("/returns", form(free().parcelId, { ...here, returnFee: 5 }), as("manager"))).data;
        expect([before.returnFee, after.returnFee, special.returnFee]).toEqual([0, 20, 5]);
        const list = (await api.get("/returns")).data;
        expect(list.find((r: any) => r.id === before.id).returnFee).toBe(0);
        await api.put("/returns/settings", { returnFee: 0 }, as("manager"));
    });

    it("is collected at handover and lands in the counter takings", async () => {
        const p = free();
        const r = (await api.post("/returns", form(p.parcelId, { ...here, returnFee: 20 }), as("manager"))).data;
        expect((await err(api.post(`/returns/${r.id}/hand-over`, who))).status).toBe(400);
        // Paying less needs a reason, even when the request claims that less was due.
        expect((await err(api.post(`/returns/${r.id}/hand-over`, { ...who, amountDue: 5, amountPaid: 5, paymentMethod: "CASH" }))).status).toBe(400);
        const done = (await api.post(`/returns/${r.id}/hand-over`, { ...who, amountPaid: 20, paymentMethod: "CASH" })).data;
        expect(done).toMatchObject({ status: "HANDED_OVER", feePaid: 20 });
        const rows = (await api.get("/counter-collections")).data.filter((c: any) => c.parcelId === p.parcelId);
        expect(rows).toMatchObject([{ amountDue: 20, amountPaid: 20, varianceAmount: 0, paymentMethod: "CASH" }]);
    });

    it("adds nothing to the takings when there is no fee", async () => {
        const p = free();
        const r = (await api.post("/returns", form(p.parcelId, here))).data;
        await api.post(`/returns/${r.id}/hand-over`, who);
        expect((await api.get("/counter-collections")).data.some((c: any) => c.parcelId === p.parcelId)).toBe(false);
    });
});
