/**
 * Sample phone provider for the contact centre (docs/CONTACT_CENTRE_TELEPHONY_SPEC.md), so the whole call flow
 * works in `npm run dev:mock` and in tests. It plays the parts of our backend and of the provider:
 *
 * - outgoing calls go INITIATED → RINGING at once, then after 2–4 s IN_PROGRESS or NO_ANSWER / BUSY / FAILED,
 *   chosen from the customer number's last digit (sampleResult), so tests are repeatable;
 * - numbers ending in 6 answer, then hang up after 6 s ("Customer hung up");
 * - incoming calls come from the demo control ("Ring me"), are offered to an available agent for offerSeconds,
 *   and wait in a queue when nobody is free;
 * - each station has two numbers: a main line (030…) and a customer-service line (055…). Incoming calls take turns
 *   between a station's numbers; outgoing calls use pickOutboundLine;
 * - events go to the app through `sampleBus` instead of a WebSocket.
 */
import {
    canMove, inboundLinesFor, isEnded, isGhanaNumber, isGhanaMobile, isLive, isOutcomeMismatch, lineProblems, pickOutboundLine, sampleResult, SAMPLE_RING_MS, TELEPHONY_DEFAULTS,
    type AgentDevice, type Call, type CallEvent, type CallFigures, type CallStatus, type PhoneLine,
} from "../utils/ccCalls";
import { DAY_MS, HOUR_MS, MIN_MS, normPhone, withinCallingHours, type AgentStatus, type CcSettings, type CcTask, type Interaction, type TaskKind, type Ticket } from "../utils/ccRules";

// ── Events to the app (stands in for the WebSocket) ───────────────
type Listener = (e: CallEvent) => void;
const listeners = new Set<Listener>();
export const sampleBus = {
    subscribe(fn: Listener) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    emit(e: CallEvent) {
        // Deliver after the current request returns, as a real server push would.
        const copy = JSON.parse(JSON.stringify(e)) as CallEvent;
        setTimeout(() => listeners.forEach((fn) => fn(copy)), 0);
    },
};

/** What the provider's browser calling kit would do. Used by the sample softphone adapter. */
export const sampleKit = {
    connect: (_callId: string) => {},
    accept: (_callId: string) => {},
    reject: (_callId: string) => {},
    hangup: (_callId: string) => {},
};

/** Demo controls, shown only in sample mode. */
export const sampleDemo = {
    providerDown: false,
    ringMe: (_o: { phone: string; afterHours?: boolean; reason?: string }) => {},
};

type Who = { id: string; name: string; isAgent: boolean; isSupervisor: boolean; isAdmin: boolean; officeScope: string | null };
type Agent = { agentId: string; name: string; officeId: string; status: AgentStatus; since: number; currentTaskId?: string | null };

export interface TelephonyDeps {
    S: { settings: CcSettings; tasks: CcTask[]; tickets: Ticket[]; interactions: Interaction[]; agents: Agent[] };
    on: (method: string, pattern: RegExp, handler: (c: { params: URLSearchParams; body: any; match: RegExpMatchArray; config?: any }) => unknown) => void;
    BASE: string;
    whoFrom: (config: any) => Who;
    fail: (status: number, message: string, data?: Record<string, string>) => never;
    ctx: { parcels: any[]; offices: { id: string; name: string }[]; homeOfficeId: string };
    officeName: (oid?: string) => string;
    addTask: (t: any) => CcTask;
    sendSms: (phone: string, templateId: string, vars: Record<string, any>, who: { id: string; name: string }, link?: Partial<Interaction>) => unknown;
    id: (prefix: string) => string;
    now: number;
}

const COST_PER_MIN = 1.6; // GHS, sample only

/** A short beep as a WAV file, standing in for recordings and voicemail. */
const toneWav = (seconds = 2, hz = 440): Blob => {
    const rate = 8000;
    const n = Math.floor(rate * seconds);
    const buf = new ArrayBuffer(44 + n * 2);
    const v = new DataView(buf);
    const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin((2 * Math.PI * hz * i) / rate) * 6000 * Math.min(1, (n - i) / 800), true);
    return new Blob([buf], { type: "audio/wav" });
};

export const createTelephony = (d: TelephonyDeps) => {
    const { S, on, BASE, whoFrom, fail, ctx, officeName, id } = d;
    // Sample mode: calls through the system are on.
    // Any station, so the one sample agent gets every incoming call.
    S.settings = { ...TELEPHONY_DEFAULTS, ...S.settings, telephonyEnabled: true, provider: "sample", inboundAnyStation: true };
    const tel = () => ({ ...TELEPHONY_DEFAULTS, ...S.settings });

    const calls: Call[] = [];
    const devices = new Map<string, AgentDevice>();
    const current = new Map<string, string>(); // agentId → callId (live, or ended without an outcome)
    const missedInRow = new Map<string, number>();
    const notes = new Map<string, string | null>();
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const holdFrom = new Map<string, number>();
    const callbackSmsDay = new Map<string, string>();

    const deviceOf = (agentId: string): AgentDevice => devices.get(agentId) ?? { mode: "BROWSER", phone: null };
    const agent = (agentId?: string | null) => S.agents.find((a) => a.agentId === agentId);
    // The company's main number serves every station; each station also has a customer service number of its own.
    // Incoming calls take turns between the numbers a caller's station answers on.
    const lines: PhoneLine[] = [
        { id: "line-main", officeId: null, number: "030 220 4400", label: "Main line", provider: "sample", inboundEnabled: true, outboundEnabled: true, isDefault: true },
        ...ctx.offices.map((o, i): PhoneLine => ({
            id: `line-${o.id}-care`, officeId: o.id, number: `055 2${String(i + 1).padStart(2, "0")} 4401`, label: "Customer service",
            provider: "sample", inboundEnabled: true, outboundEnabled: true, isDefault: false,
        })),
    ];
    const lineView = (l: PhoneLine): PhoneLine => ({ ...l, officeName: l.officeId ? officeName(l.officeId) : "Whole company" });
    let ringTurn = 0;
    const stamp = (c: Call) => { c.updatedAt = Math.max(Date.now(), c.updatedAt + 1); };
    const emit = (type: CallEvent["type"], c: Call) => sampleBus.emit({ type, at: Date.now(), call: c });
    const timer = (key: string, ms: number, fn: () => void) => { clearTimeout(timers.get(key)); timers.set(key, setTimeout(() => { timers.delete(key); fn(); }, ms)); };

    const setAgentStatus = (agentId: string, status: AgentStatus, note: string | null = null) => {
        const a = agent(agentId);
        if (!a) return;
        if (a.status !== status) a.since = Date.now();
        a.status = status;
        notes.set(agentId, note);
        sampleBus.emit({ type: "agent.updated", at: Date.now(), agent: { agentId, status, since: a.since, note } });
        if (status === "AVAILABLE") setTimeout(routeWaiting, 0);
    };

    /** Moves a call forward (never back) and tells the app. */
    const update = (c: Call, patch: Partial<Call>) => {
        if (patch.status && patch.status !== c.status && !canMove(c.status, patch.status)) return false;
        Object.assign(c, patch);
        stamp(c);
        emit("call.updated", c);
        return true;
    };

    const end = (c: Call, status: CallStatus, extra: Partial<Call> = {}) => {
        if (!isLive(c)) return;
        const now = Date.now();
        if (c.onHold) { c.holdSeconds = (c.holdSeconds ?? 0) + Math.round((now - (holdFrom.get(c.id) ?? now)) / 1000); c.onHold = false; }
        const talk = c.answeredAt ? Math.round((now - c.answeredAt) / 1000) : 0;
        const legs = c.agentMode === "PHONE" ? 2 : 1;
        update(c, {
            status, endedAt: now, talkSeconds: talk, cost: Math.round(Math.ceil(talk / 60) * COST_PER_MIN * legs * 100) / 100, currency: "GHS",
            waitSeconds: c.queuedAt ? Math.round(((c.answeredAt ?? now) - c.queuedAt) / 1000) : c.waitSeconds ?? null, ...extra,
        });
        clearTimeout(timers.get(c.id));
        // The agent wraps up; nobody is owed an outcome for a call that never reached an agent.
        if (c.agentId && current.get(c.agentId) === c.id) setAgentStatus(c.agentId, "WRAP_UP");
        sampleBus.emit({ type: "queue.updated", at: now, queue: queueOf(c.officeId) });
    };

    // ── Outgoing ──────────────────────────────────────────────────
    const dial = (c: Call) => {
        if (c.status !== "INITIATED") return;
        update(c, { status: "RINGING", ringingAt: Date.now() });
        const ring = Math.min(SAMPLE_RING_MS(c.customerPhone), tel().ringTimeoutSeconds * 1000);
        timer(c.id, ring, () => {
            if (c.status !== "RINGING") return;
            const r = sampleResult(c.customerPhone);
            if (r.status === "IN_PROGRESS") {
                update(c, { status: "IN_PROGRESS", answeredAt: Date.now() });
                if (c.customerPhone.endsWith("6")) timer(c.id, 6000, () => end(c, "COMPLETED", { hangupBy: "CUSTOMER", endReason: "completed" }));
            } else end(c, r.status, { endReason: r.endReason ?? null, hangupBy: null });
        });
    };

    const liveOf = (agentId: string) => calls.find((c) => c.agentId === agentId && isLive(c) && c.status !== "OFFERED");
    const dueOf = (agentId: string) => {
        const c = calls.find((x) => x.id === current.get(agentId));
        return c && isEnded(c) && !c.interactionId ? c : undefined;
    };

    on("post", new RegExp(`${BASE}/telephony/token$`), ({ config }) => {
        const who = whoFrom(config);
        if (sampleDemo.providerDown) fail(503, "Calls through the system aren't working right now. Call from your phone and record the outcome.");
        if (!tel().telephonyEnabled) fail(409, "Calls through the system aren't switched on.");
        return { provider: "sample", token: `sample-${who.id}-${Date.now()}`, identity: `agent-${who.id}`, expiresAt: Date.now() + HOUR_MS };
    });

    on("post", new RegExp(`${BASE}/calls/outbound$`), ({ body, config }) => {
        const who = whoFrom(config);
        if (sampleDemo.providerDown) fail(503, "Calls through the system aren't working right now. Call from your phone and record the outcome.");
        if (!tel().telephonyEnabled) fail(409, "Calls through the system aren't switched on.");
        if (liveOf(who.id)) fail(409, "You're already on a call.");
        if (dueOf(who.id)) fail(409, "Save the outcome of your last call first.");
        let phone: string;
        let task: CcTask | undefined;
        let ticket: Ticket | undefined;
        if (body?.taskId) {
            task = S.tasks.find((t) => t.id === body.taskId) ?? fail(404, "That work item no longer exists.");
            if (task.status !== "OPEN") fail(409, "This one has already been finished.");
            if (task.claimedById !== who.id) fail(409, task.claimedById ? `${task.claimedByName} is working on this.` : "Take this item from the queue first.");
            phone = body.useAltPhone ? task.altPhone ?? fail(400, "There's no alternative number for this customer.") : task.phone;
        } else if (body?.ticketId) {
            ticket = S.tickets.find((t) => t.id === body.ticketId) ?? fail(404, "Ticket not found");
            if (who.officeScope && ticket.officeId !== who.officeScope) fail(403, "That ticket belongs to another station.");
            phone = ticket.phone;
        } else if (body?.phone) {
            if (!who.isSupervisor) fail(403, "Agents call through the queue and complaints, so every call has a reason.");
            phone = normPhone(body.phone);
        } else return fail(400, "Say which task or complaint the call is about.");
        const hours = S.settings.callingHours;
        if (!withinCallingHours(Date.now(), hours)) fail(409, `Outside calling hours (${hours.start}–${hours.end}). Call back when the customer asked, inside those hours.`);
        if (!isGhanaNumber(phone) && !tel().allowInternational) fail(400, "Only Ghana numbers can be called.");
        const cap = tel().dailySpendCap;
        const spent = calls.filter((c) => c.createdAt >= Date.now() - (Date.now() % DAY_MS)).reduce((s, c) => s + (c.cost ?? 0), 0);
        if (cap && spent >= cap) fail(409, "Today's call budget is used up. Ask an admin.");
        const officeId = task?.officeId ?? ticket?.officeId ?? (who.officeScope ?? ctx.homeOfficeId);
        // Call back on the number the customer called, else the station's own main number, else the company's.
        const calledOn = task?.callId ? calls.find((x) => x.id === task!.callId)?.lineId
            : ticket ? calls.find((x) => x.direction === "INBOUND" && x.ticketId === ticket!.id)?.lineId : null;
        const line = pickOutboundLine(lines, officeId, calledOn) ?? fail(409, "There's no number for outgoing calls. Ask HQ to add the company's main number.");
        const dev = deviceOf(who.id);
        const now = Date.now();
        const c: Call = {
            id: id("call"), provider: "sample", providerCallId: id("CA"), direction: "OUTBOUND", status: "INITIATED", officeId, officeName: officeName(officeId),
            lineId: line.id, lineLabel: line.label, fromNumber: line.number, toNumber: phone, customerPhone: phone, agentId: who.id, agentName: who.name, agentMode: dev.mode,
            taskId: task?.id ?? null, taskKind: (task?.kind as TaskKind) ?? (ticket ? "TICKET" : null), ticketId: task?.ticketId ?? ticket?.id ?? null, ticketRef: ticket?.ref ?? null,
            parcelId: task?.parcelId ?? ticket?.parcelId ?? body.parcelId ?? null, customerName: task?.customerName ?? ticket?.customerName ?? null,
            createdAt: now, updatedAt: now, recordingConsent: tel().recordingEnabled ? true : null, holdSeconds: 0, offers: [],
        };
        calls.unshift(c);
        current.set(who.id, c.id);
        const a = agent(who.id);
        if (a) { a.status = "ON_CALL"; a.since = now; a.currentTaskId = task?.id ?? null; }
        // Phone mode: the provider rings the agent's phone first, then the customer.
        if (dev.mode === "PHONE") timer(c.id, 1000, () => dial(c));
        return c;
    });

    const mine = (cid: string, who: Who) => {
        const c = calls.find((x) => x.id === cid) ?? fail(404, "That call doesn't exist.");
        if (c.agentId !== who.id && c.offeredTo !== who.id && !who.isSupervisor) fail(403, "That isn't your call.");
        if (who.officeScope && c.officeId !== who.officeScope) fail(403, "That call belongs to another station.");
        return c;
    };

    on("post", new RegExp(`${BASE}/calls/([^/]+)/hangup$`), ({ match, config }) => {
        const c = mine(match[1], whoFrom(config));
        if (c.status === "OFFERED") return declineOffer(c, "DECLINED");
        if (c.status === "IN_PROGRESS") end(c, "COMPLETED", { hangupBy: "AGENT", endReason: "completed" });
        else if (isLive(c)) end(c, "CANCELLED", { hangupBy: "AGENT", endReason: "canceled" });
        return c;
    });
    on("post", new RegExp(`${BASE}/calls/([^/]+)/hold$`), ({ match, body, config }) => {
        const c = mine(match[1], whoFrom(config));
        if (c.status !== "IN_PROGRESS") fail(409, "You can only hold a connected call.");
        const want = !!body?.on;
        if (want === !!c.onHold) return c;
        if (want) holdFrom.set(c.id, Date.now());
        else c.holdSeconds = (c.holdSeconds ?? 0) + Math.round((Date.now() - (holdFrom.get(c.id) ?? Date.now())) / 1000);
        update(c, { onHold: want });
        return c;
    });
    on("post", new RegExp(`${BASE}/calls/([^/]+)/recording$`), ({ match, body, config }) => {
        const c = mine(match[1], whoFrom(config));
        if (body?.action !== "STOP") fail(400, "Only STOP is supported.");
        update(c, { recordingConsent: false, recordingKey: null });
        return c;
    });
    on("post", new RegExp(`${BASE}/calls/([^/]+)/digits$`), ({ match, body, config }) => {
        const c = mine(match[1], whoFrom(config));
        if (c.agentMode !== "PHONE") fail(409, "In the browser, the keypad sends digits itself.");
        if (!/^[0-9*#]{1,20}$/.test(String(body?.digits ?? ""))) fail(400, "Digits are 0–9, * and #.");
        return c;
    });
    on("post", new RegExp(`${BASE}/calls/([^/]+)/decline$`), ({ match, config }) => {
        const who = whoFrom(config);
        const c = mine(match[1], who);
        if (c.status !== "OFFERED" || c.offeredTo !== who.id) fail(409, "That call isn't ringing for you any more.");
        return declineOffer(c, "DECLINED");
    });

    // ── Incoming ──────────────────────────────────────────────────
    const queueOf = (officeId: string) => {
        const waiting = calls.filter((c) => c.officeId === officeId && (c.status === "QUEUED" || c.status === "OFFERED"));
        return { officeId, waiting: waiting.length, longestWaitSeconds: waiting.length ? Math.round((Date.now() - Math.min(...waiting.map((c) => c.queuedAt ?? c.createdAt))) / 1000) : 0 };
    };

    /** `again`: an agent who just came back may take a call they were offered before. */
    const offer = (c: Call, again = false) => {
        const tried = again ? new Set<string>() : new Set((c.offers ?? []).map((o) => o.agentId));
        const ringing = (agentId: string) => calls.some((x) => x.status === "OFFERED" && x.offeredTo === agentId);
        const free = S.agents.filter((a) => a.status === "AVAILABLE" && !liveOf(a.agentId) && !dueOf(a.agentId) && !ringing(a.agentId) && (tel().inboundAnyStation || a.officeId === c.officeId) && !tried.has(a.agentId));
        const owner = c.ticketId ? S.tickets.find((t) => t.id === c.ticketId)?.assignedToId : null;
        const pick = free.find((a) => a.agentId === owner) ?? [...free].sort((a, b) => a.since - b.since)[0];
        if (!pick) {
            if (c.status !== "QUEUED") update(c, { status: "QUEUED", offeredTo: null, offerExpiresAt: null });
            sampleBus.emit({ type: "queue.updated", at: Date.now(), queue: queueOf(c.officeId) });
            return;
        }
        const secs = tel().offerSeconds;
        c.offers = [...(c.offers ?? []), { agentId: pick.agentId, at: Date.now(), result: null }];
        update(c, { status: "OFFERED", offeredTo: pick.agentId, offerExpiresAt: Date.now() + secs * 1000 });
        emit("call.incoming", c);
        const dev = deviceOf(pick.agentId);
        // Phone mode: in sample data the agent "answers their phone" after 2 seconds.
        if (dev.mode === "PHONE") timer(c.id, 2000, () => answer(c, pick.agentId));
        else timer(c.id, secs * 1000, () => declineOffer(c, "TIMED_OUT"));
    };

    const declineOffer = (c: Call, result: "DECLINED" | "TIMED_OUT") => {
        if (c.status !== "OFFERED" || !c.offeredTo) return c;
        const agentId = c.offeredTo;
        const o = c.offers?.find((x) => x.agentId === agentId && !x.result);
        if (o) o.result = result;
        clearTimeout(timers.get(c.id));
        emit("call.offer_ended", c);
        // Declined or not answered both count (telephony spec, section 5).
        const n = (missedInRow.get(agentId) ?? 0) + 1;
        missedInRow.set(agentId, n);
        if (n >= 2) { missedInRow.set(agentId, 0); setAgentStatus(agentId, "BREAK", "Missed two calls"); }
        update(c, { status: "QUEUED", offeredTo: null, offerExpiresAt: null });
        offer(c);
        // The agent is free again (unless now on break): other callers who waited meanwhile may go to them.
        calls.filter((x) => x.status === "QUEUED" && x.id !== c.id).sort((a, b) => (a.queuedAt ?? 0) - (b.queuedAt ?? 0)).forEach((x) => offer(x));
        return c;
    };

    const answer = (c: Call, agentId: string) => {
        if (c.status !== "OFFERED" || c.offeredTo !== agentId) return;
        const a = agent(agentId)!;
        const o = c.offers?.find((x) => x.agentId === agentId && !x.result);
        if (o) o.result = "ANSWERED";
        clearTimeout(timers.get(c.id));
        missedInRow.set(agentId, 0);
        current.set(agentId, c.id);
        update(c, { status: "IN_PROGRESS", answeredAt: Date.now(), agentId, agentName: a.name, agentMode: deviceOf(agentId).mode, offeredTo: null, offerExpiresAt: null,
            waitSeconds: Math.round((Date.now() - (c.queuedAt ?? c.createdAt)) / 1000) });
        setAgentStatus(agentId, "ON_CALL");
        sampleBus.emit({ type: "queue.updated", at: Date.now(), queue: queueOf(c.officeId) });
    };

    /** A free agent takes the call that has waited longest. */
    const routeWaiting = () => {
        const waiting = calls.filter((c) => c.status === "QUEUED").sort((a, b) => (a.queuedAt ?? 0) - (b.queuedAt ?? 0));
        for (const c of waiting) offer(c, true);
    };

    const callbackFor = (c: Call, reason: string, voicemail: boolean) => {
        const today = new Date().toISOString().slice(0, 10);
        const open = S.tasks.find((t) => t.kind === "CALLBACK" && t.status === "OPEN" && t.phone === c.customerPhone && t.reason.startsWith("Missed") === reason.startsWith("Missed"));
        if (open) Object.assign(open, { dueAt: Date.now(), callId: c.id, hasVoicemail: voicemail || open.hasVoicemail, reason });
        else d.addTask({ kind: "CALLBACK", parcelId: c.parcelId, ticketId: c.ticketId, customerName: c.customerName ?? "Unknown caller", phone: c.customerPhone, officeId: c.officeId, reason, dueAt: Date.now(), callId: c.id, hasVoicemail: voicemail });
        if (callbackSmsDay.get(c.customerPhone) !== today) {
            callbackSmsDay.set(c.customerPhone, today);
            d.sendSms(c.customerPhone, "tpl-missed-inbound", { customerName: c.customerName?.split(" ")[0] ?? "", stationPhone: c.toNumber }, { id: "system", name: "ParcelFlow" }, { parcelId: c.parcelId, officeId: c.officeId });
        }
    };

    sampleDemo.ringMe = ({ phone, afterHours, reason }) => {
        const p = normPhone(phone);
        const parcels = ctx.parcels.filter((x) => normPhone(x.recieverPhoneNumber) === p || normPhone(x.senderPhoneNumber ?? "") === p);
        const latest = parcels.find((x) => !x.delivered) ?? parcels[0];
        const ticket = S.tickets.find((t) => t.phone === p && !["RESOLVED", "CLOSED"].includes(t.status));
        // The station comes from the caller: their open complaint, else their latest parcel (telephony spec 5, step 1).
        const home = ticket?.officeId ?? latest?.officeId ?? ctx.homeOfficeId;
        const choices = inboundLinesFor(lines, home);
        const line = choices.length ? choices[ringTurn++ % choices.length] : null;
        if (!line) return; // no number takes calls: the provider would refuse it
        const officeId = line.officeId ?? home;
        const now = Date.now();
        const c: Call = {
            id: id("call"), provider: "sample", providerCallId: id("CA"), direction: "INBOUND", status: "QUEUED", officeId, officeName: officeName(officeId),
            lineId: line.id, lineLabel: line.label, fromNumber: p, toNumber: line.number, customerPhone: p, customerName: latest?.receiverName ?? ticket?.customerName ?? null,
            parcelId: latest?.parcelId ?? null, ticketId: ticket?.id ?? null, ticketRef: ticket?.ref ?? null, reason: reason ?? null,
            createdAt: now, queuedAt: now, updatedAt: now, offers: [], holdSeconds: 0, recordingConsent: tel().recordingEnabled ? true : null,
        };
        calls.unshift(c);
        if (afterHours) {
            end(c, "AFTER_HOURS", { endReason: "closed" });
            callbackFor(c, "Called after hours", false);
            return;
        }
        offer(c);
        // Nobody took it in time: a callback, with a voicemail in sample mode.
        timer(`wait-${c.id}`, tel().maxWaitSeconds * 1000, () => {
            if (c.status !== "QUEUED") return;
            end(c, "MISSED", { endReason: "max-wait", voicemailKey: `vm-${c.id}` });
            callbackFor(c, "Missed incoming call", true);
        });
    };

    sampleKit.connect = (cid) => { const c = calls.find((x) => x.id === cid); if (c) dial(c); };
    sampleKit.accept = (cid) => { const c = calls.find((x) => x.id === cid); if (c?.offeredTo) answer(c, c.offeredTo); };
    sampleKit.reject = () => {};
    sampleKit.hangup = (cid) => { const c = calls.find((x) => x.id === cid); if (c && isLive(c) && c.status !== "OFFERED") end(c, c.answeredAt ? "COMPLETED" : "CANCELLED", { hangupBy: "AGENT" }); };

    // ── The agent ─────────────────────────────────────────────────
    on("get", new RegExp(`${BASE}/agents/me$`), ({ config }) => {
        const who = whoFrom(config);
        const a = agent(who.id);
        // The call they're on or owe an outcome for; otherwise one ringing for them (so polling alone can show it).
        const c = calls.find((x) => x.id === current.get(who.id) && !x.interactionId)
            ?? calls.find((x) => x.status === "OFFERED" && x.offeredTo === who.id) ?? null;
        return {
            agentId: who.id, name: who.name, officeId: a?.officeId ?? ctx.homeOfficeId, status: a?.status ?? "AVAILABLE", since: a?.since ?? d.now,
            currentTaskId: a?.currentTaskId ?? null, currentCustomer: c?.customerName ?? null, today: { calls: 0, reached: 0, handled: 0, avgHandleSec: null },
            device: deviceOf(who.id), currentCall: c, missedOffersInRow: missedInRow.get(who.id) ?? 0, statusNote: notes.get(who.id) ?? null,
        };
    });
    on("put", new RegExp(`${BASE}/agents/me/device$`), ({ body, config }) => {
        const who = whoFrom(config);
        if (!["BROWSER", "PHONE"].includes(body?.mode)) fail(400, "Check the highlighted fields", { mode: "Choose the browser or your phone" });
        if (body.mode === "PHONE" && !isGhanaMobile(String(body.phone ?? ""))) fail(400, "Check the highlighted fields", { phone: "Enter a Ghana mobile number, e.g. 024 000 0000" });
        devices.set(who.id, { mode: body.mode, phone: body.mode === "PHONE" ? normPhone(body.phone) : null });
        return { device: deviceOf(who.id) };
    });

    // ── Call records ──────────────────────────────────────────────
    const scoped = (who: Who, params?: URLSearchParams) => calls.filter((c) =>
        (!who.isAgent || c.agentId === who.id) && (!who.officeScope || c.officeId === who.officeScope) && (!params?.get("officeId") || c.officeId === params.get("officeId")));
    on("get", new RegExp(`${BASE}/calls$`), ({ params, config }) => {
        const who = whoFrom(config);
        const from = Number(params.get("from") || 0);
        const to = Number(params.get("to") || Date.now() + DAY_MS);
        const phone = params.get("phone") ? normPhone(params.get("phone")!) : null;
        return scoped(who, params).filter((c) => c.createdAt >= from && c.createdAt <= to
            && (!params.get("agentId") || c.agentId === params.get("agentId")) && (!params.get("direction") || c.direction === params.get("direction"))
            && (!params.get("status") || c.status === params.get("status")) && (!phone || c.customerPhone === phone)).slice(0, 200);
    });
    on("get", new RegExp(`${BASE}/calls/live$`), ({ params, config }) => {
        const who = whoFrom(config);
        if (!who.isSupervisor) fail(403, "The live view is for supervisors.");
        const inScope = (oid: string) => (!who.officeScope || oid === who.officeScope) && (!params.get("officeId") || oid === params.get("officeId"));
        const offices = ctx.offices.filter((o) => inScope(o.id));
        return {
            at: Date.now(),
            calls: calls.filter((c) => isLive(c) && inScope(c.officeId)),
            agents: S.agents.filter((a) => inScope(a.officeId)).map((a) => ({ agentId: a.agentId, name: a.name, officeId: a.officeId, status: a.status, since: a.since, device: deviceOf(a.agentId),
                currentCall: calls.find((c) => c.id === current.get(a.agentId) && !c.interactionId) ?? null, today: { calls: 0, reached: 0, handled: 0, avgHandleSec: null } })),
            queues: offices.map((o) => ({ ...queueOf(o.id), officeName: o.name })).filter((q) => q.waiting > 0 || offices.length <= 3),
        };
    });
    const figures = (list: Call[]): CallFigures => {
        const inc = list.filter((c) => c.direction === "INBOUND");
        const answered = inc.filter((c) => c.answeredAt);
        const out = list.filter((c) => c.direction === "OUTBOUND");
        const avg = (xs: (number | null | undefined)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null; };
        const waiting = list.filter((c) => c.status === "QUEUED" || c.status === "OFFERED");
        return {
            waiting: waiting.length, longestWaitSeconds: waiting.length ? Math.round((Date.now() - Math.min(...waiting.map((c) => c.queuedAt ?? c.createdAt))) / 1000) : 0,
            incoming: inc.length, answered: answered.length, missed: inc.filter((c) => c.status === "MISSED").length, afterHours: inc.filter((c) => c.status === "AFTER_HOURS").length,
            answeredWithin20sPct: inc.length ? answered.filter((c) => (c.waitSeconds ?? 0) <= 20).length / inc.length : null,
            abandonedPct: inc.length ? inc.filter((c) => c.status === "MISSED").length / inc.length : null,
            averageWaitSeconds: avg(inc.map((c) => c.waitSeconds)), averageTalkSeconds: avg(list.filter((c) => c.answeredAt).map((c) => c.talkSeconds)),
            averageWrapUpSeconds: avg(list.map((c) => c.wrapUpSeconds)),
            outgoing: out.length, outgoingAnswered: out.filter((c) => c.answeredAt).length,
            costTotal: Math.round(list.reduce((s, c) => s + (c.cost ?? 0), 0) * 100) / 100, currency: "GHS",
        };
    };
    on("get", new RegExp(`${BASE}/calls/stats$`), ({ params, config }) => {
        const who = whoFrom(config);
        if (!who.isSupervisor) fail(403, "Call figures are for supervisors.");
        const from = Number(params.get("from") || Date.now() - (Date.now() % DAY_MS));
        const to = Number(params.get("to") || Date.now());
        const list = scoped(who, params).filter((c) => c.createdAt >= from && c.createdAt <= to);
        const officeIds = [...new Set(list.map((c) => c.officeId))];
        const agentIds = [...new Set(list.map((c) => c.agentId).filter((x): x is string => !!x))];
        return {
            ...figures(list),
            byStation: officeIds.map((oid) => ({ officeId: oid, officeName: officeName(oid), ...figures(list.filter((c) => c.officeId === oid)) })),
            byAgent: agentIds.map((aid) => ({ agentId: aid, name: list.find((c) => c.agentId === aid)?.agentName ?? aid, ...figures(list.filter((c) => c.agentId === aid)) })),
        };
    });
    on("get", new RegExp(`${BASE}/calls/([^/]+)/(recording|voicemail)$`), ({ match, config }) => {
        const who = whoFrom(config);
        // A missed call has no agent: its voicemail is for whoever holds the callback task.
        const forMe = match[2] === "voicemail" && S.tasks.some((t) => t.callId === match[1] && t.claimedById === who.id);
        const c = forMe ? calls.find((x) => x.id === match[1]) ?? fail(404, "That call doesn't exist.") : mine(match[1], who);
        const key = match[2] === "voicemail" ? c.voicemailKey : c.recordingKey;
        if (!key) fail(404, match[2] === "voicemail" ? "There's no voicemail for this call." : "There's no recording for this call.");
        return toneWav(match[2] === "voicemail" ? 3 : 2, match[2] === "voicemail" ? 520 : 440);
    });
    on("get", new RegExp(`${BASE}/calls/([^/]+)$`), ({ match, config }) => mine(match[1], whoFrom(config)));
    // Phone numbers: HQ only. The company has one main number, and each station at most one of its own; choosing another moves it.
    const hq = (config: any) => { if (!whoFrom(config).isAdmin) fail(403, "Only HQ manages phone numbers."); };
    const checkLine = (l: PhoneLine) => {
        if (l.officeId && !ctx.offices.some((o) => o.id === l.officeId)) fail(400, "Choose the station.", { officeId: "Choose the station." });
        const e = lineProblems(l, lines);
        const first = Object.values(e)[0];
        if (first) fail(400, first, e as Record<string, string>);
    };
    const settleMain = (l: PhoneLine) => {
        const mine = lines.filter((x) => x.officeId === l.officeId);
        if (l.isDefault) mine.forEach((x) => { if (x.id !== l.id) x.isDefault = false; });
        // Only the company group must always have a main number; a station without one uses the company's.
        else if (!l.officeId && !mine.some((x) => x.isDefault)) {
            // Prefer another number, so unticking "main" on one line moves it rather than bouncing back.
            const next = mine.find((x) => x.id !== l.id && x.outboundEnabled) ?? mine.find((x) => x.outboundEnabled);
            if (next) next.isDefault = true;
        }
    };
    const lineBody = (b: any): Omit<PhoneLine, "id"> => ({
        officeId: b?.officeId ? String(b.officeId) : null, number: String(b?.number ?? "").trim(), label: String(b?.label ?? "").trim(), provider: "sample",
        inboundEnabled: !!b?.inboundEnabled, outboundEnabled: !!b?.outboundEnabled, isDefault: !!b?.isDefault,
    });
    on("get", new RegExp(`${BASE}/phone-lines$`), ({ config }) => {
        hq(config);
        return lines.map(lineView);
    });
    on("post", new RegExp(`${BASE}/phone-lines$`), ({ body, config }) => {
        hq(config);
        const l: PhoneLine = { id: id("line"), ...lineBody(body) };
        if (!l.officeId && !lines.some((x) => !x.officeId && x.isDefault) && l.outboundEnabled) l.isDefault = true;
        checkLine(l);
        lines.push(l);
        settleMain(l);
        return lineView(l);
    });
    on("put", new RegExp(`${BASE}/phone-lines/([^/]+)$`), ({ match, body, config }) => {
        hq(config);
        const l = lines.find((x) => x.id === match[1]) ?? fail(404, "That number no longer exists.");
        const next: PhoneLine = { ...l, ...lineBody(body), id: l.id };
        checkLine(next);
        if (next.officeId !== l.officeId && calls.some((c) => c.lineId === l.id && isLive(c))) fail(409, "A call is on this number. Move it when the call ends.");
        Object.assign(l, next);
        settleMain(l);
        lines.filter((x) => x.officeId !== l.officeId).forEach((x) => settleMain(x));
        return lineView(l);
    });
    on("delete", new RegExp(`${BASE}/phone-lines/([^/]+)$`), ({ match, config }) => {
        hq(config);
        const i = lines.findIndex((x) => x.id === match[1]);
        if (i < 0) fail(404, "That number no longer exists.");
        const l = lines[i];
        if (calls.some((c) => c.lineId === l.id && isLive(c))) fail(409, "A call is on this number. Remove it when the call ends.");
        lines.splice(i, 1);
        if (l.isDefault && !l.officeId) { const next = lines.find((x) => !x.officeId && x.outboundEnabled); if (next) next.isDefault = true; }
        return { ok: true };
    });

    // ── Hooks for the contact-centre endpoints ────────────────────
    return {
        /** Before saving an outcome with a callId: check it and use the call's own times. */
        outcomeTimes(who: Who, callId: string | null | undefined): { startedAt: number; endedAt: number } | null {
            if (!callId) return null;
            const c = calls.find((x) => x.id === callId) ?? fail(404, "That call doesn't exist.");
            if (c.agentId !== who.id) fail(409, "That call isn't yours.");
            if (isLive(c)) fail(409, "End the call before saving the outcome.");
            if (c.interactionId) fail(409, "This call already has an outcome.");
            return { startedAt: c.answeredAt ?? c.createdAt, endedAt: c.endedAt ?? Date.now() };
        },
        /** After saving: link the interaction and the call, and free the agent. */
        linkOutcome(callId: string | null | undefined, ix: Interaction) {
            if (!callId) return;
            const c = calls.find((x) => x.id === callId);
            if (!c) return;
            Object.assign(ix, {
                callId, answered: !!c.answeredAt, talkSeconds: c.talkSeconds ?? 0, recordingAvailable: !!c.recordingKey,
                recordingConsent: c.recordingConsent ?? null, outcomeMismatch: isOutcomeMismatch(c.talkSeconds, !!ix.reached),
            });
            c.interactionId = ix.id;
            c.wrapUpSeconds = c.endedAt ? Math.round((Date.now() - c.endedAt) / 1000) : null;
            stamp(c);
            emit("call.updated", c);
            if (c.agentId && current.get(c.agentId) === c.id) { current.delete(c.agentId); setAgentStatus(c.agentId, "AVAILABLE"); }
        },
        /** Status changes: an outcome must be saved before going Available; Available takes waiting calls. */
        beforeStatus(who: Who, status: AgentStatus) {
            if (status === "AVAILABLE" && (liveOf(who.id) || dueOf(who.id))) fail(409, liveOf(who.id) ? "You're on a call." : "Save the outcome of your last call first.");
        },
        afterStatus(who: Who, status: AgentStatus) {
            notes.set(who.id, null);
            if (status === "AVAILABLE") { missedInRow.set(who.id, 0); setTimeout(routeWaiting, 0); }
        },
        /** Sample history: calls behind the seeded interactions, a recording, an outcome mismatch and a voicemail. */
        seed() {
            /** The number a past call used: outgoing as an outgoing call would now, incoming on any the station answers on. */
            const numbers = (officeId: string, direction: Call["direction"], customer: string, k: number): Partial<Call> => {
                const mine = inboundLinesFor(lines, officeId);
                const l = direction === "OUTBOUND" ? pickOutboundLine(lines, officeId) : mine[k % mine.length];
                if (!l) return {};
                return { lineId: l.id, lineLabel: l.label, ...(direction === "OUTBOUND" ? { fromNumber: l.number, toNumber: customer } : { fromNumber: customer, toNumber: l.number }) };
            };
            const ix = S.interactions.filter((i) => i.channel === "CALL" && i.endedAt).slice(0, 40);
            ix.forEach((i, k) => {
                const talk = i.reached ? Math.round(((i.endedAt ?? i.startedAt) - i.startedAt) / 1000) : 0;
                const c: Call = {
                    id: id("call"), provider: "sample", direction: i.direction, status: i.reached ? "COMPLETED" : k % 3 ? "NO_ANSWER" : "BUSY", officeId: i.officeId ?? ctx.homeOfficeId,
                    officeName: officeName(i.officeId), customerPhone: i.phone, customerName: i.customerName ?? null, agentId: i.agentId, agentName: i.agentName, agentMode: "BROWSER",
                    taskId: i.taskId ?? null, taskKind: (i.taskKind && i.taskKind !== "INBOUND" ? i.taskKind : null) as TaskKind | null, ticketId: i.ticketId ?? null, parcelId: i.parcelId ?? null,
                    createdAt: i.startedAt - 8000, ringingAt: i.startedAt - 7000, answeredAt: i.reached ? i.startedAt : null, endedAt: i.endedAt ?? i.startedAt, talkSeconds: talk,
                    waitSeconds: i.direction === "INBOUND" ? 6 + (k % 5) * 7 : null, wrapUpSeconds: 20 + (k % 4) * 15, hangupBy: i.reached ? (k % 2 ? "CUSTOMER" : "AGENT") : null,
                    cost: Math.round(Math.ceil(talk / 60) * COST_PER_MIN * 100) / 100, currency: "GHS", interactionId: i.id, updatedAt: i.endedAt ?? i.startedAt,
                    recordingConsent: k < 4 ? k !== 2 : null, recordingKey: k < 4 && k !== 2 && i.reached ? `rec-${i.id}` : null, holdSeconds: 0,
                    ...numbers(i.officeId ?? ctx.homeOfficeId, i.direction, i.phone, k),
                };
                calls.push(c);
                Object.assign(i, { callId: c.id, answered: i.reached, talkSeconds: talk, recordingAvailable: !!c.recordingKey, recordingConsent: c.recordingConsent });
            });
            // One unreached outcome on a call the provider says lasted 45 s.
            const odd = S.interactions.find((i) => i.callId && !i.reached && i.agentId === "agent-esi" && i.startedAt > Date.now() - 5 * DAY_MS)
                ?? S.interactions.find((i) => i.callId && !i.reached && i.agentId !== "system");
            if (odd) {
                const c = calls.find((x) => x.id === odd.callId)!;
                Object.assign(c, { status: "COMPLETED", answeredAt: c.createdAt + 6000, talkSeconds: 45, hangupBy: "AGENT" });
                Object.assign(odd, { answered: true, talkSeconds: 45, outcomeMismatch: true, endedAt: odd.startedAt + 45_000 });
            }
            // A caller who gave up waiting this morning and left a voicemail.
            const p = ctx.parcels.find((x) => !x.delivered && x.recieverPhoneNumber);
            if (p) {
                const at = Date.now() - 50 * MIN_MS;
                const c: Call = {
                    id: id("call"), provider: "sample", direction: "INBOUND", status: "MISSED", officeId: p.officeId ?? ctx.homeOfficeId, officeName: officeName(p.officeId),
                    customerPhone: normPhone(p.recieverPhoneNumber), customerName: p.receiverName, parcelId: p.parcelId, createdAt: at, queuedAt: at, endedAt: at + 190_000,
                    waitSeconds: 190, endReason: "max-wait", voicemailKey: "vm-seed", updatedAt: at + 190_000, offers: [], reason: "Parcel",
                    ...numbers(p.officeId ?? ctx.homeOfficeId, "INBOUND", normPhone(p.recieverPhoneNumber), 1), // the customer-service line
                };
                calls.push(c);
                d.addTask({ kind: "CALLBACK", parcelId: p.parcelId, customerName: p.receiverName, phone: c.customerPhone, officeId: c.officeId, reason: "Missed incoming call", dueAt: at + 190_000, callId: c.id, hasVoicemail: true, createdAt: at + 190_000 });
            }
            calls.sort((a, b) => b.createdAt - a.createdAt);
        },
    };
};

export type Telephony = ReturnType<typeof createTelephony>;
