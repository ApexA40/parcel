/**
 * Calls through a phone provider (docs/CONTACT_CENTRE_TELEPHONY_SPEC.md): the Call record, its states and the
 * rules the app shows. Shared by the screens, the sample backend and the tests, like ccRules.ts.
 */
import type { DispositionCode, TaskKind } from "./ccRules";

export type CallDirection = "OUTBOUND" | "INBOUND";
export type CallStatus =
    | "INITIATED" | "RINGING" | "IN_PROGRESS" | "COMPLETED" | "NO_ANSWER" | "BUSY" | "FAILED" | "CANCELLED"
    | "QUEUED" | "OFFERED" | "MISSED" | "AFTER_HOURS";
export type AgentMode = "BROWSER" | "PHONE";

export interface CallOffer { agentId: string; at: number; result: "ANSWERED" | "DECLINED" | "TIMED_OUT" | "CANCELLED" | null }

export interface Call {
    id: string;
    provider: string;
    providerCallId?: string | null;
    direction: CallDirection;
    status: CallStatus;
    officeId: string;
    officeName?: string;
    lineId?: string | null;
    fromNumber?: string | null;
    toNumber?: string | null;
    customerPhone: string;
    agentId?: string | null;
    agentName?: string | null;
    agentMode?: AgentMode | null;
    taskId?: string | null;
    /** The kind of work the call is about, so the app can rebuild the call panel after a refresh. */
    taskKind?: TaskKind | null;
    ticketId?: string | null;
    ticketRef?: string | null;
    parcelId?: string | null;
    customerName?: string | null;
    /** Incoming calls: the menu choice ("Parcel", "Complaint", …) or "Called after hours". */
    reason?: string | null;
    createdAt: number;
    queuedAt?: number | null;
    ringingAt?: number | null;
    answeredAt?: number | null;
    endedAt?: number | null;
    waitSeconds?: number | null;
    talkSeconds?: number | null;
    holdSeconds?: number | null;
    wrapUpSeconds?: number | null;
    /** True while the customer hears hold music. */
    onHold?: boolean;
    hangupBy?: "AGENT" | "CUSTOMER" | "SYSTEM" | null;
    /** The provider's reason, kept as sent. */
    endReason?: string | null;
    offers?: CallOffer[];
    /** Incoming offers: when this agent's offer runs out. */
    offeredTo?: string | null;
    offerExpiresAt?: number | null;
    recordingConsent?: boolean | null;
    /** Storage keys, never provider links. Present means there is something to play. */
    recordingKey?: string | null;
    voicemailKey?: string | null;
    cost?: number | null;
    currency?: string | null;
    interactionId?: string | null;
    updatedAt: number;
}

export interface AgentDevice { mode: AgentMode; phone?: string | null }

/** Settings added by the telephony spec (section 8.2). They sit in CcSettings. */
export interface TelephonySettings {
    telephonyEnabled: boolean;
    provider?: string | null;
    ringTimeoutSeconds: number;
    offerSeconds: number;
    maxWaitSeconds: number;
    wrapUpSeconds: number;
    inboundAnyStation: boolean;
    menuEnabled: boolean;
    recordingEnabled: boolean;
    recordingRetentionDays: number;
    allowInternational: boolean;
    dailySpendCap?: number | null;
}
export const TELEPHONY_DEFAULTS: TelephonySettings = {
    telephonyEnabled: false, provider: null, ringTimeoutSeconds: 30, offerSeconds: 20, maxWaitSeconds: 180, wrapUpSeconds: 120,
    inboundAnyStation: false, menuEnabled: false, recordingEnabled: false, recordingRetentionDays: 90, allowInternational: false, dailySpendCap: null,
};
/** The telephony settings, with defaults for a server that doesn't send them yet. */
export const telephonyOf = (s: Partial<TelephonySettings> | null | undefined): TelephonySettings => ({ ...TELEPHONY_DEFAULTS, ...(s ?? {}) });

export const LIVE_STATUSES: CallStatus[] = ["INITIATED", "RINGING", "IN_PROGRESS", "QUEUED", "OFFERED"];
export const isLive = (c: Pick<Call, "status"> | null | undefined) => !!c && LIVE_STATUSES.includes(c.status);
export const isEnded = (c: Pick<Call, "status"> | null | undefined) => !!c && !LIVE_STATUSES.includes(c.status);

/** A call only moves forward: OUTBOUND INITIATED → RINGING → IN_PROGRESS → ended; INBOUND QUEUED → OFFERED → IN_PROGRESS → ended. */
const STAGE: Record<CallStatus, number> = {
    INITIATED: 0, QUEUED: 0, RINGING: 1, OFFERED: 1, IN_PROGRESS: 2,
    COMPLETED: 3, NO_ANSWER: 3, BUSY: 3, FAILED: 3, CANCELLED: 3, MISSED: 3, AFTER_HOURS: 3,
};
export const canMove = (from: CallStatus, to: CallStatus) => STAGE[to] > STAGE[from] || (from === "OFFERED" && to === "QUEUED");

/** Events can arrive twice or out of order: keep the newest copy of a call. */
export const newerCall = <C extends Pick<Call, "id" | "updatedAt">>(held: C | null | undefined, incoming: C): C =>
    !held || held.id !== incoming.id || incoming.updatedAt >= held.updatedAt ? incoming : held;

const SWITCHED_OFF = /switch|unreachable|unavailable|not reachable|power/i;
const WRONG_NUMBER = /invalid|wrong|not (in service|exist|assigned)|unallocated/i;

/** The outcome to pre-choose when the customer wasn't reached (telephony spec section 4, step 5). */
export const suggestedOutcome = (c: Pick<Call, "status" | "answeredAt" | "endReason">): DispositionCode | undefined => {
    if (c.answeredAt) return undefined;
    switch (c.status) {
        case "BUSY": return "BUSY";
        case "NO_ANSWER": case "CANCELLED": return "NO_ANSWER";
        case "FAILED":
            if (SWITCHED_OFF.test(c.endReason ?? "")) return "SWITCHED_OFF";
            if (WRONG_NUMBER.test(c.endReason ?? "")) return "WRONG_NUMBER";
            return "NO_ANSWER";
        default: return undefined;
    }
};

/** What the agent sees once the call has ended. */
export const endedLabel = (c: Pick<Call, "status" | "answeredAt" | "endReason" | "hangupBy">) => {
    if (c.status === "COMPLETED") return c.hangupBy === "AGENT" ? "You hung up" : c.hangupBy === "CUSTOMER" ? "Customer hung up" : "Call ended";
    if (c.status === "BUSY") return "Busy";
    if (c.status === "NO_ANSWER") return "No answer";
    if (c.status === "CANCELLED") return "You hung up before they answered";
    if (c.status === "MISSED") return "Missed";
    if (c.status === "AFTER_HOURS") return "Called after hours";
    const o = suggestedOutcome(c);
    return o === "SWITCHED_OFF" ? "Number switched off" : o === "WRONG_NUMBER" ? "The number couldn't be reached" : "The call didn't connect";
};

/** The state line in the call panel and the call bar. */
export const callStateLabel = (c: Pick<Call, "status" | "direction" | "onHold" | "answeredAt" | "endReason" | "hangupBy">) => {
    switch (c.status) {
        case "INITIATED": return "Connecting…";
        case "QUEUED": return "Waiting in the queue";
        case "RINGING": return "Ringing";
        case "OFFERED": return "Incoming call";
        case "IN_PROGRESS": return c.onHold ? "On hold" : "Connected";
        default: return endedLabel(c);
    }
};

/** Seconds shown on the call timer: ringing time while ringing, talk time once answered. */
export const callSeconds = (c: Pick<Call, "status" | "createdAt" | "ringingAt" | "answeredAt" | "endedAt">, now: number) => {
    if (c.answeredAt) return Math.max(0, Math.round(((c.endedAt ?? now) - c.answeredAt) / 1000));
    const from = c.ringingAt ?? c.createdAt;
    return Math.max(0, Math.round(((c.endedAt ?? now) - from) / 1000));
};

/** Ghana numbers only, as +233XXXXXXXXX or 0XXXXXXXXX. */
export const isGhanaNumber = (p: string) => /^(\+233|0)[2-5]\d{8}$/.test(p.replace(/[\s-]/g, ""));
export const isGhanaMobile = (p: string) => /^(\+233|0)[25]\d{8}$/.test(p.replace(/[\s-]/g, ""));

/** Wrap-up is long once the outcome hasn't been saved within wrapUpSeconds. */
export const wrapUpOverdue = (c: Pick<Call, "endedAt" | "interactionId"> | null | undefined, now: number, wrapUpSeconds: number) =>
    !!c?.endedAt && !c.interactionId && now - c.endedAt > wrapUpSeconds * 1000;

/** The provider says the customer was reached, but the agent chose an unreached outcome. */
export const MISMATCH_SECONDS = 20;
export const isOutcomeMismatch = (talkSeconds: number | null | undefined, reached: boolean) => !reached && (talkSeconds ?? 0) >= MISMATCH_SECONDS;

export const CALL_STATUS_LABEL: Record<CallStatus, string> = {
    INITIATED: "Connecting", RINGING: "Ringing", IN_PROGRESS: "In progress", COMPLETED: "Completed", NO_ANSWER: "No answer", BUSY: "Busy",
    FAILED: "Failed", CANCELLED: "Cancelled", QUEUED: "Waiting", OFFERED: "Ringing an agent", MISSED: "Missed", AFTER_HOURS: "After hours",
};

/** Live events (telephony spec 6.3). */
export type CallEventType = "call.incoming" | "call.offer_ended" | "call.updated" | "agent.updated" | "queue.updated";
export interface CallEvent { type: CallEventType; at: number; call?: Call; agent?: { agentId: string; status: string; since: number; note?: string | null }; queue?: { officeId: string; waiting: number; longestWaitSeconds: number } }

/** Figures for the board and reports (telephony spec 6.6). */
export interface CallFigures {
    waiting: number;
    longestWaitSeconds: number;
    incoming: number;
    answered: number;
    missed: number;
    afterHours: number;
    /** Share (0–1) of incoming calls answered within 20 seconds of joining the queue. */
    answeredWithin20sPct: number | null;
    abandonedPct: number | null;
    averageWaitSeconds: number | null;
    averageTalkSeconds: number | null;
    averageWrapUpSeconds: number | null;
    outgoing: number;
    outgoingAnswered: number;
    costTotal: number;
    currency: string;
}
export interface CallStats extends CallFigures {
    byStation: (CallFigures & { officeId: string; officeName: string })[];
    byAgent: (CallFigures & { agentId: string; name: string })[];
}

/** Sample provider: how long a number rings before it answers or gives up. */
export const SAMPLE_RING_MS = (phone: string) => 2000 + (Number(phone.slice(-1)) % 3) * 1000;
/** Sample provider: what happens when a number is called, from its last digit (so tests are repeatable). */
export const sampleResult = (phone: string): { status: CallStatus; endReason?: string } => {
    const d = phone.slice(-1);
    if (d === "7") return { status: "NO_ANSWER", endReason: "no-answer" };
    if (d === "8") return { status: "BUSY", endReason: "busy" };
    if (d === "9") return { status: "FAILED", endReason: "Subscriber switched off" };
    return { status: "IN_PROGRESS" };
};
