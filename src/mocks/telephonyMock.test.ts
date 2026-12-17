/** The sample phone provider follows the telephony spec, so sample mode behaves like the real thing. */
import { beforeAll, describe, expect, it, vi } from "vitest";
import axios, { type AxiosInstance } from "axios";
import type { CallEvent } from "../utils/ccCalls";

vi.stubGlobal("window", { location: { origin: "http://localhost" } });
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

let agent: AxiosInstance;
let admin: AxiosInstance;
let bus: typeof import("./telephonyMock")["sampleBus"];
let kit: typeof import("./telephonyMock")["sampleKit"];
let demo: typeof import("./telephonyMock")["sampleDemo"];
const events: CallEvent[] = [];
const err = async (p: Promise<unknown>) => {
    try { await p; } catch (e: any) { return { status: e.response?.status as number, message: String(e.response?.data?.message ?? "") }; }
    throw new Error("expected the request to fail");
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (fn: () => Promise<boolean> | boolean, ms = 6000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (await fn()) return; await wait(100); }
    throw new Error("timed out");
};

beforeAll(async () => {
    const { mockAdapter } = await import("./mockAdapter");
    const { API_ENDPOINTS } = await import("../config/api");
    const t = await import("./telephonyMock");
    bus = t.sampleBus; kit = t.sampleKit; demo = t.sampleDemo;
    bus.subscribe((e) => events.push(e));
    const client = (role: string) => axios.create({ baseURL: `${API_ENDPOINTS.CALL_CENTER}/contact`, adapter: mockAdapter, headers: { Authorization: `Bearer mock-token-${role}` } });
    agent = client("callcenter");
    admin = client("admin");
});

describe("sample phone provider", () => {
    it("is switched on in sample mode, with a token for the browser kit", async () => {
        expect((await agent.get("/settings")).data.telephonyEnabled).toBe(true);
        const t = (await agent.post("/telephony/token", {})).data;
        expect(t.identity).toBe("agent-agent-esi");
        expect(t.expiresAt).toBeGreaterThan(Date.now());
    });

    it("refuses calls without a reason, and agents can't dial a number of their own", async () => {
        expect((await err(agent.post("/calls/outbound", {}))).status).toBe(400);
        expect((await err(agent.post("/calls/outbound", { phone: "0241234560" }))).status).toBe(403);
    });

    it("an agent calls a claimed task: ringing, answered, hung up, outcome linked to the call", async () => {
        const item = (await agent.post("/queue/next", {}, { params: { kind: "FAILED_DELIVERY" } })).data;
        expect(item).toBeTruthy();
        const c = (await agent.post("/calls/outbound", { taskId: item.id })).data;
        expect(c.status).toBe("INITIATED");
        expect(c.toNumber).toBe(item.phone);
        expect((await err(agent.post("/calls/outbound", { taskId: item.id }))).message).toMatch(/already on a call/);
        kit.connect(c.id);
        await until(async () => ["IN_PROGRESS", "NO_ANSWER", "BUSY", "FAILED", "COMPLETED"].includes((await agent.get(`/calls/${c.id}`)).data.status));
        const now = (await agent.get(`/calls/${c.id}`)).data;
        if (now.status === "IN_PROGRESS") await agent.post(`/calls/${c.id}/hangup`, {});
        const ended = (await agent.get(`/calls/${c.id}`)).data;
        expect(["COMPLETED", "NO_ANSWER", "BUSY", "FAILED"]).toContain(ended.status);
        // The outcome is owed: no going Available, no new call.
        expect((await err(agent.post("/agents/me/status", { status: "AVAILABLE" }))).message).toMatch(/Save the outcome/);
        expect((await agent.get("/agents/me")).data.currentCall.id).toBe(c.id);
        const disposition = ended.answeredAt ? "CALLBACK_REQUESTED" : "NO_ANSWER";
        const fields = ended.answeredAt ? { callbackAt: new Date(Date.now() + 3_600_000).toISOString().slice(0, 16) } : {};
        const r = (await agent.post(`/tasks/${item.id}/attempt`, { startedAt: 1, endedAt: 2, disposition, fields, callId: c.id })).data;
        expect(r.interaction.callId).toBe(c.id);
        expect(r.interaction.startedAt).toBe(ended.answeredAt ?? ended.createdAt);
        expect(r.interaction.answered).toBe(!!ended.answeredAt);
        expect((await agent.get("/agents/me")).data.currentCall).toBeNull();
        expect((await err(agent.post("/interactions/inbound", { phone: item.phone, startedAt: 1, endedAt: 2, disposition: "ENQUIRY_ANSWERED", callId: c.id }))).message).toMatch(/already has an outcome/);
    }, 15_000);

    it("an unanswered number ends with the provider's result", async () => {
        const c = (await admin.post("/calls/outbound", { phone: "0241234567" })).data;
        kit.connect(c.id);
        await until(async () => (await admin.get(`/calls/${c.id}`)).data.status === "NO_ANSWER");
        expect(events.some((e) => e.type === "call.updated" && e.call?.id === c.id && e.call?.status === "RINGING")).toBe(true);
        await admin.post("/interactions/inbound", { phone: "0241234567", startedAt: 1, endedAt: 2, disposition: "NO_ANSWER", callId: c.id });
    }, 10_000);

    it("an incoming call is offered to the available agent and answered through the kit", async () => {
        await agent.post("/agents/me/status", { status: "AVAILABLE" });
        demo.ringMe({ phone: "0249990001", reason: "Parcel" });
        await until(() => events.some((e) => e.type === "call.incoming" && e.call?.customerPhone === "0249990001"));
        const offered = events.find((e) => e.type === "call.incoming" && e.call?.customerPhone === "0249990001")!.call!;
        expect(offered.offeredTo).toBe("agent-esi");
        expect(offered.offerExpiresAt).toBeGreaterThan(Date.now());
        kit.accept(offered.id);
        await until(async () => (await agent.get("/agents/me")).data.currentCall?.status === "IN_PROGRESS");
        expect((await agent.get("/agents/me")).data.status).toBe("ON_CALL");
        await agent.post(`/calls/${offered.id}/hangup`, {});
        const r = (await agent.post("/interactions/inbound", { phone: "0249990001", startedAt: 1, endedAt: 2, disposition: "ENQUIRY_ANSWERED", callId: offered.id })).data;
        expect(r.interaction.callId).toBe(offered.id);
        expect((await agent.get("/agents/me")).data.status).toBe("AVAILABLE");
    }, 10_000);

    it("two offers timing out put the agent on break", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        try {
            demo.ringMe({ phone: "0249990002" });
            await vi.advanceTimersByTimeAsync(21_000);
            expect((await agent.get("/agents/me")).data.missedOffersInRow).toBe(1);
            demo.ringMe({ phone: "0249990004" });
            await vi.advanceTimersByTimeAsync(21_000);
            const me = (await agent.get("/agents/me")).data;
            expect(me.status).toBe("BREAK");
            expect(me.statusNote).toBe("Missed two calls");
        } finally {
            vi.useRealTimers();
        }
    }, 15_000);

    it("a waiting caller is offered again when the agent comes back; declining needs no outcome but counts as missed", async () => {
        const from = events.length;
        await agent.post("/agents/me/status", { status: "AVAILABLE" });
        await until(() => events.slice(from).some((e) => e.type === "call.incoming" && e.call?.offeredTo === "agent-esi"));
        const c = events.slice(from).find((e) => e.type === "call.incoming")!.call!;
        expect(["0249990002", "0249990004"]).toContain(c.customerPhone);
        // Only one call rings for an agent at a time.
        expect(events.slice(from).filter((e) => e.type === "call.incoming").length).toBe(1);
        await agent.post(`/calls/${c.id}/decline`, {});
        await until(() => events.some((e) => e.type === "call.updated" && e.call?.id === c.id && e.call?.status === "QUEUED" && e.call?.offers?.some((o) => o.result === "DECLINED")));
        expect((await err(agent.get(`/calls/${c.id}`))).status).toBe(403);
        const me = (await agent.get("/agents/me")).data;
        expect(me.currentCall?.id).not.toBe(c.id);
        expect(me.missedOffersInRow).toBe(1);
        await agent.post("/agents/me/status", { status: "BREAK" });
    }, 10_000);

    it("a caller who rang while the agent was busy with an offer goes to them once they decline it", async () => {
        const from = events.length;
        await agent.post("/agents/me/status", { status: "AVAILABLE" });
        await until(() => events.slice(from).some((e) => e.type === "call.incoming" && e.call?.offeredTo === "agent-esi"));
        const first = events.slice(from).find((e) => e.type === "call.incoming")!.call!;
        demo.ringMe({ phone: "0249990005" });
        await wait(50);
        expect(events.slice(from).some((e) => e.type === "call.incoming" && e.call?.customerPhone === "0249990005")).toBe(false);
        await agent.post(`/calls/${first.id}/decline`, {});
        await until(() => events.slice(from).some((e) => e.type === "call.incoming" && e.call?.customerPhone === "0249990005" && e.call?.offeredTo === "agent-esi"));
        await agent.post("/agents/me/status", { status: "BREAK" });
    }, 10_000);

    it("after hours: a callback is queued and the caller gets an SMS", async () => {
        demo.ringMe({ phone: "0249990003", afterHours: true });
        const q = (await agent.get("/queue")).data.items;
        const cb = q.find((t: any) => t.kind === "CALLBACK" && t.phone === "0249990003");
        expect(cb?.reason).toBe("Called after hours");
    });

    it("when the provider is down, calls and tokens give 503 with a message for the agent", async () => {
        demo.providerDown = true;
        const e = await err(agent.post("/telephony/token", {}));
        expect(e.status).toBe(503);
        expect(e.message).toMatch(/Call from your phone/);
        demo.providerDown = false;
    });

    it("supervisors see live calls and figures; agents don't", async () => {
        expect((await err(agent.get("/calls/live"))).status).toBe(403);
        const live = (await admin.get("/calls/live")).data;
        expect(Array.isArray(live.agents)).toBe(true);
        const s = (await admin.get("/calls/stats", { params: { from: Date.now() - 86_400_000 * 7, to: Date.now() } })).data;
        expect(s.outgoing).toBeGreaterThan(0);
        expect(s.byStation.length).toBeGreaterThan(0);
    });

    it("recordings come back as audio; QA puts outcome mismatches first", async () => {
        const calls = (await admin.get("/calls")).data;
        const rec = calls.find((c: any) => c.recordingKey);
        expect(rec).toBeTruthy();
        const audio = (await admin.get(`/calls/${rec.id}/recording`, { responseType: "blob" })).data;
        expect(audio instanceof Blob).toBe(true);
        const none = calls.find((c: any) => !c.recordingKey && !c.voicemailKey);
        expect((await err(admin.get(`/calls/${none.id}/recording`))).status).toBe(404);
        const sample = (await admin.get("/qa/sample")).data;
        if (sample.some((i: any) => i.outcomeMismatch)) expect(sample[0].outcomeMismatch).toBe(true);
    });

    it("the agent calling back a missed caller can play their voicemail", async () => {
        const cb = (await agent.get("/queue")).data.items.find((t: any) => t.kind === "CALLBACK" && t.hasVoicemail && t.callId);
        expect(cb).toBeTruthy();
        expect((await err(agent.get(`/calls/${cb.callId}/voicemail`))).status).toBe(403);
        await agent.post(`/tasks/${cb.id}/claim`, {});
        const audio = (await agent.get(`/calls/${cb.callId}/voicemail`, { responseType: "blob" })).data;
        expect(audio instanceof Blob).toBe(true);
        await agent.post(`/tasks/${cb.id}/release`, {});
    });

    it("a missed caller is called back on the number they rang; other calls show the station's main number", async () => {
        const lines = (await admin.get("/phone-lines")).data;
        // The seeded caller who left a voicemail rang the customer-service line, not the main one.
        const cb = (await agent.get("/queue")).data.items.find((t: any) => t.kind === "CALLBACK" && t.hasVoicemail && t.callId);
        expect(cb).toBeTruthy();
        const rang = (await admin.get(`/calls/${cb.callId}`)).data;
        expect(rang.lineLabel).toBe("Customer service");
        await agent.post(`/tasks/${cb.id}/claim`, {});
        const c = (await agent.post("/calls/outbound", { taskId: cb.id })).data;
        expect(c.lineId).toBe(rang.lineId);
        expect(c.fromNumber).toBe(rang.toNumber);
        await agent.post(`/calls/${c.id}/hangup`, {});
        await agent.post(`/tasks/${cb.id}/attempt`, { startedAt: 1, endedAt: 2, disposition: "NO_ANSWER", fields: {}, callId: c.id });

        const own = (await admin.post("/calls/outbound", { phone: "0241234561" })).data;
        // No station number of its own is the main one, so the company's main number shows.
        const main = lines.find((l: any) => !l.officeId && l.isDefault);
        expect(own.fromNumber).toBe(main.number);
        expect(own.lineLabel).toBe("Main line");
        await admin.post(`/calls/${own.id}/hangup`, {});
    }, 15_000);

    it("HQ adds, edits and removes station numbers; the company keeps one main number, a station at most one", async () => {
        expect((await err(agent.get("/phone-lines"))).status).toBe(403);
        const lines = (await admin.get("/phone-lines")).data;
        const company = lines.filter((l: any) => !l.officeId);
        expect(company).toHaveLength(1);
        expect(company[0]).toMatchObject({ isDefault: true, label: "Main line" });
        const officeId = lines.find((l: any) => l.officeId).officeId;
        expect(lines.filter((l: any) => l.officeId === officeId)).toHaveLength(1);

        const bad = await admin.post("/phone-lines", { officeId, number: lines[0].number, label: "Copy", inboundEnabled: true, outboundEnabled: true }).catch((e) => e.response);
        expect(bad.status).toBe(400);
        expect(bad.data.data.number).toMatch(/already uses/);

        const added = (await admin.post("/phone-lines", { officeId, number: "024 299 0001", label: "Rider desk", inboundEnabled: true, outboundEnabled: true, isDefault: false })).data;
        expect(added.isDefault).toBe(false);
        const made = (await admin.put(`/phone-lines/${added.id}`, { ...added, isDefault: true })).data;
        expect(made.isDefault).toBe(true);
        const now = (await admin.get("/phone-lines")).data.filter((l: any) => l.officeId === officeId);
        expect(now.filter((l: any) => l.isDefault).map((l: any) => l.id)).toEqual([added.id]);

        await admin.delete(`/phone-lines/${added.id}`);
        const all = (await admin.get("/phone-lines")).data;
        const after = all.filter((l: any) => l.officeId === officeId);
        expect(after).toHaveLength(1);
        // The station has no main number of its own again; it uses the company's, which never moved.
        expect(after.filter((l: any) => l.isDefault)).toHaveLength(0);
        expect(all.filter((l: any) => !l.officeId && l.isDefault)).toHaveLength(1);
    });

    it("incoming calls take turns between a station's numbers, and say which one was rung", async () => {
        demo.ringMe({ phone: "0249990011", afterHours: true });
        demo.ringMe({ phone: "0249990012", afterHours: true });
        const rung = (await admin.get("/calls", { params: { direction: "INBOUND" } })).data
            .filter((c: any) => ["0249990011", "0249990012"].includes(c.customerPhone))
            .map((c: any) => `${c.lineLabel} ${c.toNumber}`);
        expect(rung).toHaveLength(2);
        expect(rung[0]).not.toBe(rung[1]);
        expect(rung.every((v: string) => /^(Main line|Customer service) 0/.test(v))).toBe(true);
    });
});
