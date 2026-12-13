/**
 * Live call events for the contact centre (telephony spec 6.3).
 *
 * Main channel: a WebSocket at /ws/contact. Browsers can't send an Authorization header on a WebSocket, so
 * the first frame we send is { type: "auth", token }. Every frame from the server is one event:
 * { type, at, call?, agent?, queue? }.
 *
 * Fallback: when the socket can't connect (some office networks block it), poll GET /agents/me every 3 s
 * and turn what it says into the same events. That alone is enough for an agent to work.
 *
 * In sample mode the events come from the sample phone provider.
 */
import type { Call, CallEvent } from "../utils/ccCalls";
import type { AgentMe, Result } from "./contactService";

export type EventsMode = "socket" | "polling" | "sample" | "off";

export interface CallEventsOptions {
    /** ws(s)://…/ws/contact */
    url: string;
    token: () => string | null;
    poll: () => Promise<Result<AgentMe>>;
    onEvent: (e: CallEvent) => void;
    /** The latest GET /agents/me, from polling or when the socket (re)connects. */
    onSnapshot?: (me: AgentMe) => void;
    onMode?: (m: EventsMode) => void;
    pollMs?: number;
    /** For tests. */
    WebSocketImpl?: typeof WebSocket;
    sample?: boolean;
}

/** The WebSocket address for an API base like https://host/shortly. */
export const wsUrl = (apiBase: string) => `${apiBase.replace(/^http/, "ws").replace(/\/+$/, "")}/ws/contact`;

/** Turns a polled GET /agents/me into events, comparing with what the last poll said. */
export const diffSnapshot = (prev: AgentMe | null, next: AgentMe, now: number): CallEvent[] => {
    const out: CallEvent[] = [];
    const before = prev?.currentCall ?? null;
    const after = next.currentCall;
    if (after && after.status === "OFFERED" && (!before || before.id !== after.id || before.status !== "OFFERED")) out.push({ type: "call.incoming", at: now, call: after });
    if (before && before.status === "OFFERED" && (!after || after.id !== before.id || after.status !== "OFFERED") && !(after && after.id === before.id && after.status === "IN_PROGRESS"))
        out.push({ type: "call.offer_ended", at: now, call: before });
    if (after && after.status !== "OFFERED" && (!before || before.id !== after.id || before.updatedAt !== after.updatedAt)) out.push({ type: "call.updated", at: now, call: after });
    if (!prev || prev.status !== next.status || prev.since !== next.since)
        out.push({ type: "agent.updated", at: now, agent: { agentId: next.agentId, status: next.status, since: next.since, note: next.statusNote ?? null } });
    return out;
};

export const connectCallEvents = (o: CallEventsOptions) => {
    let closed = false;
    let ws: WebSocket | null = null;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let last: AgentMe | null = null;
    let failures = 0;
    let unsubscribe: (() => void) | null = null;
    const setMode = (m: EventsMode) => o.onMode?.(m);

    const pollOnce = async () => {
        const r = await o.poll();
        if (closed || !r.success) return;
        diffSnapshot(last, r.data, Date.now()).forEach(o.onEvent);
        last = r.data;
        o.onSnapshot?.(r.data);
    };
    const startPolling = () => {
        if (closed || pollTimer) return;
        setMode("polling");
        const loop = async () => {
            await pollOnce();
            if (!closed) pollTimer = setTimeout(loop, o.pollMs ?? 3000);
        };
        loop();
        // Keep trying the socket now and then; it takes over when it connects.
        retryTimer = setTimeout(openSocket, 60_000);
    };
    const stopPolling = () => {
        if (pollTimer) clearTimeout(pollTimer);
        if (retryTimer) clearTimeout(retryTimer);
        pollTimer = retryTimer = null;
    };

    function openSocket() {
        if (closed) return;
        const Impl = o.WebSocketImpl ?? (typeof WebSocket !== "undefined" ? WebSocket : undefined);
        if (!Impl) { startPolling(); return; }
        let opened = false;
        try { ws = new Impl(o.url); } catch { startPolling(); return; }
        // A socket that doesn't open within 5 s is treated as blocked.
        const giveUp = setTimeout(() => { if (!opened) { ws?.close(); } }, 5000);
        ws.onopen = () => {
            opened = true;
            clearTimeout(giveUp);
            failures = 0;
            ws!.send(JSON.stringify({ type: "auth", token: o.token() }));
            stopPolling();
            setMode("socket");
            pollOnce(); // catch up on anything missed while disconnected
        };
        ws.onmessage = (m) => {
            try {
                const e = JSON.parse(typeof m.data === "string" ? m.data : "") as CallEvent;
                if (e && typeof e.type === "string") o.onEvent(e);
            } catch { /* not an event */ }
        };
        ws.onclose = () => {
            clearTimeout(giveUp);
            ws = null;
            if (closed) return;
            failures += 1;
            // Dropped after working: reconnect soon. Never connected: fall back to polling.
            if (opened && failures < 3) setTimeout(openSocket, 1000 * failures);
            else startPolling();
        };
        ws.onerror = () => { /* onclose follows */ };
    }

    // The sample bus only exists in sample builds; production builds drop this branch.
    if (o.sample && import.meta.env.VITE_USE_MOCK_API === "true") {
        setMode("sample");
        import("../mocks/telephonyMock").then(({ sampleBus }) => {
            if (closed) return;
            unsubscribe = sampleBus.subscribe(o.onEvent);
        });
        pollOnce();
    } else openSocket();

    return {
        close() {
            closed = true;
            stopPolling();
            unsubscribe?.();
            if (ws) { ws.onclose = null; ws.close(); }
            setMode("off");
        },
        /** Ask the server for the current state now (after a save, for instance). */
        refresh: pollOnce,
    };
};

/** Keep the newest copy of a call when events arrive twice or out of order. */
export const applyCallEvent = (held: Call | null, e: CallEvent): Call | null => {
    if (!e.call) return held;
    if (held && held.id === e.call.id && e.call.updatedAt < held.updatedAt) return held;
    return e.call;
};
