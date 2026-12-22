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
});
