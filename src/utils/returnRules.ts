/**
 * Return parcels. There are two kinds:
 *
 * 1. Back at the station: a rider went out but didn't meet the recipient. The parcel's `returned` flag records
 *    it, and the parcel can still be delivered. This existed before.
 * 2. Back to the sender: the delivery is over and the parcel travels to the person who sent it. That is a journey
 *    with its own steps, so it has its own record (ParcelReturn) instead of another flag on the parcel.
 *
 * The sender pays the return fee a manager sets, which is 0 unless they change it. They never pay the inbound fee
 * or storage: the company absorbs those (decided 22 Dec 2026).
 *
 * The rules live here, away from the screens, so the page, the sample backend and the tests share one copy.
 * Backend contract: docs/RETURNS_BACKEND_HANDOVER.md.
 */
import type { ChargeLine } from "./counterPickup";
import { isPickupRequest } from "./riderStops";

/** Off until the server has the endpoints; always on with sample data. */
export const RETURNS_LIVE = import.meta.env?.VITE_RETURNS === "true" || import.meta.env?.VITE_USE_MOCK_API === "true";

export type ReturnStatus = "WAITING_TO_LEAVE" | "ON_THE_WAY" | "READY_FOR_SENDER" | "HANDED_OVER" | "CANCELLED";
export const RETURN_STATUS_LABEL: Record<ReturnStatus, string> = {
    WAITING_TO_LEAVE: "Waiting to leave",
    ON_THE_WAY: "On the way back",
    READY_FOR_SENDER: "Ready for the sender",
    HANDED_OVER: "Returned to sender",
    CANCELLED: "Return cancelled",
};

/** How the parcel gets back to the sender. */
export type ReturnRoute = "STATION" | "DRIVER" | "COLLECT_HERE";
export const RETURN_ROUTES: { value: ReturnRoute; label: string; hint: string }[] = [
    { value: "STATION", label: "Send to another station", hint: "The sender collects it from the station you choose." },
    { value: "DRIVER", label: "Driver takes it to the sender", hint: "For places where we have no station." },
    { value: "COLLECT_HERE", label: "Sender collects it here", hint: "It stays on your shelf until they come." },
];

export const RETURN_REASONS = [
    "Recipient refused the parcel",
    "Recipient can't be reached",
    "Recipient never collected it",
    "Wrong recipient or address",
    "Sender asked for it back",
    "Other",
] as const;

/** Amounts as the sender reads them, e.g. "GHS 20.00". */
const ghs = (n: number) => `GHS ${n.toFixed(2)}`;

export const isValidFee = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
/** What someone typed as a fee, or NaN. Number("") is 0, so an empty box needs its own check. */
export const parseFee = (typed: string) => (typed.trim() ? Math.round(Number(typed) * 100) / 100 : NaN);

/**
 * The text the sender gets when the parcel is ready to collect. It only says that the delivery failed: the reason
 * staff chose, and their note, stay inside the company. Null when there is nothing to collect: on the DRIVER route
 * the parcel is brought to them.
 */
export const readyText = (r: Pick<ParcelReturn, "route" | "reason" | "parcelId" | "senderName" | "fromOfficeName" | "toOfficeName" | "returnFee">): string | null => {
    if (r.route === "DRIVER") return null;
    const station = r.route === "STATION" ? r.toOfficeName : r.fromOfficeName;
    // A sender who asked for it back knows that no delivery failed.
    const why = r.reason === "Sender asked for it back" ? "as you asked" : "because the delivery failed";
    return `Hello ${r.senderName.trim()}, your parcel ${r.parcelId} has come back ${why}. Collect it at ${station}. ${r.returnFee > 0 ? `Fee to pay: ${ghs(r.returnFee)}.` : "Nothing to pay."}`;
};

/** What the sender owes at handover: the return fee and nothing else. In the shape the counter payment uses. */
export const returnCharges = (r: Pick<ParcelReturn, "returnFee">): ChargeLine[] =>
    r.returnFee > 0 ? [{ key: "return", label: "Return fee", amount: r.returnFee }] : [];

/** The station's setting. Each new return copies the fee, so changing it leaves open returns as they were. */
export interface ReturnSettings {
    returnFee: number;
    updatedAt?: number | null;
    updatedByName?: string | null;
}

export interface ParcelReturn {
    id: string;
    parcelId: string;
    status: ReturnStatus;
    route: ReturnRoute;
    reason: string;
    note?: string | null;
    fromOfficeId: string;
    fromOfficeName: string;
    /** Only for route STATION. */
    toOfficeId?: string | null;
    toOfficeName?: string | null;
    senderName: string;
    senderPhoneNumber: string;
    receiverName?: string | null;
    parcelDescription?: string | null;
    driverName?: string | null;
    driverPhoneNumber?: string | null;
    vehicleNumber?: string | null;
    startedAt: number;
    startedByName?: string | null;
    sentAt?: number | null;
    arrivedAt?: number | null;
    closedAt?: number | null;
    /** When the "ready to collect" text went out. Null once ready means it failed, so staff should call. */
    senderTextedAt?: number | null;
    /** What the sender pays at handover, fixed when the return starts. 0 means nothing. */
    returnFee: number;
    /** What they actually paid. Null until handover, or when there was no fee. */
    feePaid?: number | null;
    collectedByName?: string | null;
    cancelReason?: string | null;
    /** Every step so far, oldest first, with who recorded it. */
    history: ReturnEvent[];
}

export interface ReturnEvent {
    at: number;
    action: "START" | ReturnAction;
    byName?: string | null;
}
export const RETURN_EVENT_LABEL: Record<ReturnEvent["action"], string> = {
    START: "Return started", SEND: "Left the station", ARRIVE: "Arrived at the sender's station", HAND_OVER: "Handed to the sender", CANCEL: "Return cancelled",
};

/** The short version the server puts on the parcel itself. Null when there is no return, or it was cancelled. */
export interface ReturnToSender {
    returnId: string;
    status: ReturnStatus;
}

interface ReturnableParcel {
    delivered?: boolean | null;
    pickedUp?: boolean | null;
    parcelAssigned?: boolean | null;
    typeofParcel?: string | null;
    returnToSender?: ReturnToSender | null;
}

/** True from the moment a return starts, and after it ends: this parcel no longer goes to the recipient. */
export const isReturnToSender = (p?: { returnToSender?: ReturnToSender | null } | null) =>
    !!p?.returnToSender && p.returnToSender.status !== "CANCELLED";

export const returnLabel = (p: { returnToSender?: ReturnToSender | null }) =>
    p.returnToSender?.status === "HANDED_OVER" ? "Returned to sender" : "Going back to sender";

/** Why a return can't start for this parcel, or null when it can. */
export const startBlocker = (p: ReturnableParcel): string | null => {
    if (isReturnToSender(p)) return "This parcel is already going back to the sender.";
    if (p.delivered) return "This parcel was already delivered.";
    // On a pickup request, `pickedUp` means the rider collected it from the sender, not that the recipient has it.
    if (p.pickedUp && !isPickupRequest(p)) return "This parcel was already collected.";
    if (p.parcelAssigned) return "This parcel is with a rider. Take it off the rider first.";
    return null;
};

export type ReturnAction = "SEND" | "ARRIVE" | "HAND_OVER" | "CANCEL";

/**
 * What this station can do next. Only the station holding the parcel can act, so the two ends can't
 * record steps for each other.
 */
export const returnActions = (r: Pick<ParcelReturn, "status" | "route" | "fromOfficeId" | "toOfficeId">, officeId?: string | null): ReturnAction[] => {
    const sending = r.fromOfficeId === officeId;
    const receiving = r.route === "STATION" ? r.toOfficeId === officeId : sending;
    switch (r.status) {
        case "WAITING_TO_LEAVE": return sending ? ["SEND", "CANCEL"] : [];
        case "ON_THE_WAY":
            if (!receiving) return [];
            // A driver going straight to the sender has no station to arrive at.
            return r.route === "STATION" ? ["ARRIVE"] : ["HAND_OVER"];
        case "READY_FOR_SENDER":
            if (!receiving) return [];
            return r.route === "COLLECT_HERE" ? ["HAND_OVER", "CANCEL"] : ["HAND_OVER"];
        default: return [];
    }
};

export const isOpenReturn = (r: Pick<ParcelReturn, "status">) => r.status !== "HANDED_OVER" && r.status !== "CANCELLED";

export interface StartReturnInput {
    parcelId: string;
    reason: string;
    note?: string;
    route: ReturnRoute | "";
    toOfficeId?: string;
    senderName: string;
    senderPhoneNumber: string;
    /** Only a manager may send this, to charge a different fee for one parcel. Left out, the station's fee applies. */
    returnFee?: number;
}

type Problems = Record<string, string>;
export const FEE_PROBLEM = "Enter an amount, or 0 for no fee";

/** Field problems, keyed like the request, so the server can answer with the same shape. */
export const startProblems = (i: StartReturnInput, fromOfficeId: string | null | undefined, validPhone: (s: string) => boolean): Problems => {
    const e: Problems = {};
    if (!i.reason) e.reason = "Choose a reason";
    if (i.reason === "Other" && !i.note?.trim()) e.note = "Say what happened";
    if (!i.senderName?.trim()) e.senderName = "Enter the sender's name";
    if (!validPhone(i.senderPhoneNumber ?? "")) e.senderPhoneNumber = "Enter a valid phone number for the sender";
    if (!RETURN_ROUTES.some((r) => r.value === i.route)) e.route = "Choose how it goes back";
    if (i.route === "STATION" && !i.toOfficeId) e.toOfficeId = "Choose the station";
    if (i.route === "STATION" && i.toOfficeId && i.toOfficeId === fromOfficeId) e.toOfficeId = "That's this station. Choose “Sender collects it here” instead";
    if (i.returnFee !== undefined && !isValidFee(i.returnFee)) e.returnFee = FEE_PROBLEM;
    return e;
};

export interface SendInput { driverName: string; driverPhoneNumber: string; vehicleNumber: string }
export const sendProblems = (i: SendInput, validPhone: (s: string) => boolean): Problems => {
    const e: Problems = {};
    if (!i.driverName?.trim()) e.driverName = "Enter the driver's name";
    if (!validPhone(i.driverPhoneNumber ?? "")) e.driverPhoneNumber = "Enter a valid phone number";
    if (!i.vehicleNumber?.trim()) e.vehicleNumber = "Enter the vehicle number";
    return e;
};

/** A parcel that probably has to go back, and why. */
export interface ReturnCandidate {
    parcelId: string;
    senderName?: string | null;
    senderPhoneNumber?: string | null;
    receiverName?: string | null;
    recieverPhoneNumber?: string | null;
    parcelDescription?: string | null;
    shelfName?: string | null;
    /** NOT_DELIVERED: the rider brought it back. REFUSED: the recipient told the contact centre they don't want it. */
    why: "NOT_DELIVERED" | "REFUSED";
    detail?: string | null;
    since?: number | null;
    /** Booked for home delivery: "Deliver again" puts it back in Package Assignments. Otherwise it waits on the shelf. */
    homeDelivery?: boolean | null;
}

/** Finds a parcel by ID, name, or phone however the number was typed (0244…, +233 244…). */
export const matchesReturnSearch = (query: string, fields: (string | null | undefined)[]): boolean => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    if (fields.some((f) => f?.toLowerCase().includes(q))) return true;
    const digits = /^[\d+\s-]+$/.test(q) ? q.replace(/\D/g, "").replace(/^(233|0)/, "") : "";
    return digits.length >= 3 && fields.some((f) => f?.replace(/\D/g, "").includes(digits));
};
