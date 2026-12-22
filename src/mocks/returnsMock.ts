/**
 * Sample backend for return to sender (docs/RETURNS_BACKEND_HANDOVER.md). It enforces the rules the real
 * server must: the screens hide what isn't allowed, but only the server can refuse it.
 */
import { validatePhoneNumber } from "../utils/dataHelpers";
import { buildCounterPayment, type CounterPayment } from "../utils/counterPickup";
import {
    FEE_PROBLEM, isReturnToSender, isValidFee, readyText, returnCharges, returnActions, sendProblems, startBlocker, startProblems,
    type ParcelReturn, type ReturnAction, type ReturnCandidate, type ReturnSettings,
} from "../utils/returnRules";

type Handler = (ctx: { params: URLSearchParams; body: any; match: RegExpMatchArray; config: any }) => unknown;
type On = (method: string, pattern: RegExp, handler: Handler) => void;

interface Ctx {
    parcels: any[];
    offices: { id: string; name: string }[];
    homeOfficeId: string;
    /** Why the rider brought this parcel back, from its assignment. */
    failReason: (parcelId: string) => string | undefined;
    /** Adds a fee to the station's counter takings, so the day's cash-up expects that money. */
    recordTaking: (r: ParcelReturn, by: { name: string; phone: string }, payment: CounterPayment) => void;
}

const HOUR = 3600e3;
const fail = (status: number, message: string, data?: unknown): never => { throw { status, message, data }; };

/** The role comes from the token, never from the request body, which anyone could change. */
const isManager = (config: any) =>
    /^Bearer mock-token-manager$/i.test(String(config?.headers?.Authorization ?? config?.headers?.get?.("Authorization") ?? ""));

/** Any step that would send the parcel to the recipient is refused while it is going back. */
export const refuseIfReturning = (parcels: any[]) => {
    const p = parcels.find(isReturnToSender);
    if (p) fail(409, `${p.parcelId} is going back to the sender. Cancel the return first.`);
};

export const registerReturns = (on: On, ctx: Ctx) => {
    const returns: ParcelReturn[] = [];
    const settings: ReturnSettings = { returnFee: 0 };
    const office = (id?: string | null) => ctx.offices.find((o) => o.id === id);
    const parcelOf = (id: string) => ctx.parcels.find((p) => p.parcelId === id);
    /** Keeps the short version on the parcel in step with the full record. */
    const sync = (r: ParcelReturn) => {
        const p = parcelOf(r.parcelId);
        if (p) Object.assign(p, { returnToSender: r.status === "CANCELLED" ? null : { returnId: r.id, status: r.status }, updatedAt: Date.now() });
        return r;
    };
    /** The real server sends readyText(r) by SMS here. A failed text must not undo the step. */
    const textSender = (r: ParcelReturn, at = Date.now()) => { if (r.status === "READY_FOR_SENDER" && readyText(r)) r.senderTextedAt = at; return r; };
    const log = (r: ParcelReturn, action: ReturnAction, at = Date.now()) => { r.history.push({ at, action, byName: "Akosua Boateng" }); return r; };
    let n = 0;
    const create = (p: any, over: Partial<ParcelReturn>): ParcelReturn => {
        const r: ParcelReturn = {
            id: `RT${1001 + n++}`, parcelId: p.parcelId, status: "WAITING_TO_LEAVE", route: "STATION", reason: "Recipient can't be reached",
            fromOfficeId: p.officeId, fromOfficeName: office(p.officeId)?.name ?? "",
            senderName: p.senderName, senderPhoneNumber: p.senderPhoneNumber, receiverName: p.receiverName, parcelDescription: p.parcelDescription,
            startedAt: Date.now(), startedByName: "Akosua Boateng", returnFee: 0, history: [], ...over,
        };
        r.history = [{ at: r.startedAt, action: "START", byName: r.startedByName }];
        returns.unshift(r);
        return sync(r);
    };

    // Two returns to start with, both coming to this station from other branches: one on the road, one arrived.
    const home = office(ctx.homeOfficeId)!;
    ctx.parcels.filter((p) => p.officeId !== ctx.homeOfficeId && !startBlocker(p)).slice(0, 2).forEach((p, i) => {
        const startedAt = Date.now() - (30 - i * 4) * HOUR;
        const r = create(p, {
            status: i === 0 ? "ON_THE_WAY" : "READY_FOR_SENDER", reason: i === 0 ? "Recipient refused the parcel" : "Recipient never collected it",
            toOfficeId: home.id, toOfficeName: home.name, driverName: "Kwesi Appiah", driverPhoneNumber: "+233244000111", vehicleNumber: "GT 4821-22",
            startedAt, sentAt: startedAt + 2 * HOUR, arrivedAt: i === 0 ? null : startedAt + 9 * HOUR,
        });
        log(r, "SEND", r.sentAt!);
        if (r.arrivedAt) textSender(log(r, "ARRIVE", r.arrivedAt), r.arrivedAt);
    });

    /** Finds the return and checks this station may take the step now. */
    const step = (id: string, action: ReturnAction) => {
        const r = returns.find((x) => x.id === id) ?? fail(404, "That return doesn't exist.");
        if (!returnActions(r as ParcelReturn, ctx.homeOfficeId).includes(action)) fail(409, "This return has moved on. Refresh to see where it is.");
        return r as ParcelReturn;
    };

    on("get", /^\/api-frontdesk\/returns\/candidates$/, (): ReturnCandidate[] =>
        ctx.parcels
            .filter((p) => p.officeId === ctx.homeOfficeId && (p.returned || p.refusedReason) && !startBlocker(p))
            .map((p) => ({
                parcelId: p.parcelId, senderName: p.senderName, senderPhoneNumber: p.senderPhoneNumber, receiverName: p.receiverName, recieverPhoneNumber: p.recieverPhoneNumber,
                parcelDescription: p.parcelDescription, shelfName: p.shelfName,
                why: p.refusedReason ? "REFUSED" as const : "NOT_DELIVERED" as const,
                detail: p.refusedReason ?? ctx.failReason(p.parcelId) ?? null, since: p.updatedAt, homeDelivery: !!p.homeDelivery,
            }))
            .sort((a, b) => (a.since ?? 0) - (b.since ?? 0)));

    on("post", /^\/api-frontdesk\/returns\/candidates\/([^/]+)\/deliver-again$/, ({ match }) => {
        const p = parcelOf(match[1]);
        if (!p || p.officeId !== ctx.homeOfficeId) return fail(404, "No parcel with that ID at this station.");
        const blocked = startBlocker(p);
        if (blocked) fail(409, blocked);
        if (!p.returned && !p.refusedReason) fail(409, "This parcel is already waiting to go out.");
        // Only the parcel's own flag is cleared. The rider's failed assignment stays, so their record doesn't change.
        Object.assign(p, { returned: false, refusedReason: null, updatedAt: Date.now() });
        return { message: "Ready to go out again" };
    });

    on("get", /^\/api-frontdesk\/returns\/settings$/, () => settings);
    on("put", /^\/api-frontdesk\/returns\/settings$/, ({ body, config }) => {
        if (!isManager(config)) fail(403, "Only a manager can change the return fee.");
        if (!isValidFee(body?.returnFee)) fail(400, "Check the highlighted fields", { returnFee: FEE_PROBLEM });
        return Object.assign(settings, { returnFee: body.returnFee, updatedAt: Date.now(), updatedByName: "Kofi Mensah" });
    });

    on("get", /^\/api-frontdesk\/returns$/, () => returns.filter((r) => r.fromOfficeId === ctx.homeOfficeId || r.toOfficeId === ctx.homeOfficeId));

    on("post", /^\/api-frontdesk\/returns$/, ({ body, config }) => {
        const p = parcelOf(body?.parcelId);
        if (!p || p.officeId !== ctx.homeOfficeId) return fail(404, "No parcel with that ID at this station.");
        const blocked = startBlocker(p);
        if (blocked) fail(409, blocked);
        if (body.returnFee !== undefined && !isManager(config)) fail(403, "Only a manager can change the return fee.");
        const problems = startProblems(body, ctx.homeOfficeId, validatePhoneNumber);
        if (body.route === "STATION" && body.toOfficeId && !office(body.toOfficeId)) problems.toOfficeId = "Choose the station";
        if (Object.keys(problems).length) fail(400, "Check the highlighted fields", problems);
        Object.assign(p, { senderName: body.senderName.trim(), senderPhoneNumber: body.senderPhoneNumber });
        const here = body.route === "COLLECT_HERE";
        return textSender(create(p, {
            route: body.route, reason: body.reason, note: body.note?.trim() || null,
            returnFee: body.returnFee ?? settings.returnFee,
            toOfficeId: body.route === "STATION" ? body.toOfficeId : null, toOfficeName: body.route === "STATION" ? office(body.toOfficeId)!.name : null,
            // Nothing has to travel when the sender comes here, so it's ready straight away.
            status: here ? "READY_FOR_SENDER" : "WAITING_TO_LEAVE",
        }));
    });

    on("post", /^\/api-frontdesk\/returns\/([^/]+)\/send$/, ({ match, body }) => {
        const r = step(match[1], "SEND");
        const problems = sendProblems(body ?? {}, validatePhoneNumber);
        if (Object.keys(problems).length) fail(400, "Check the highlighted fields", problems);
        const { driverName, driverPhoneNumber, vehicleNumber } = body;
        return sync(log(Object.assign(r, { driverName, driverPhoneNumber, vehicleNumber, status: "ON_THE_WAY", sentAt: Date.now() }), "SEND"));
    });

    on("post", /^\/api-frontdesk\/returns\/([^/]+)\/arrive$/, ({ match }) =>
        sync(textSender(log(Object.assign(step(match[1], "ARRIVE"), { status: "READY_FOR_SENDER", arrivedAt: Date.now() }), "ARRIVE"))));

    on("post", /^\/api-frontdesk\/returns\/([^/]+)\/hand-over$/, ({ match, body }) => {
        const r = step(match[1], "HAND_OVER");
        if (!body?.collectedByName?.trim()) fail(400, "Check the highlighted fields", { collectedByName: "Enter who took the parcel" });
        if (!validatePhoneNumber(body.collectedByPhone ?? "")) fail(400, "Check the highlighted fields", { collectedByPhone: "Enter a valid phone number" });
        const by = { name: body.collectedByName.trim(), phone: body.collectedByPhone };
        const charges = returnCharges(r);
        let feePaid: number | null = null;
        if (charges.length) {
            // The amount due comes from the record, so a changed request can't lower it.
            if (!isValidFee(body.amountPaid)) fail(400, "Enter the amount received");
            const { payment, problem } = buildCounterPayment(charges, {
                received: String(body.amountPaid), method: body.paymentMethod ?? "", momoReference: body.momoReference ?? "", reason: body.varianceReason ?? "", note: body.varianceNote ?? "",
            });
            if (!payment) return fail(400, problem);
            feePaid = payment.amountPaid;
            ctx.recordTaking(r, by, payment);
        }
        return sync(log(Object.assign(r, { status: "HANDED_OVER", closedAt: Date.now(), collectedByName: by.name, feePaid }), "HAND_OVER"));
    });

    on("post", /^\/api-frontdesk\/returns\/([^/]+)\/cancel$/, ({ match, body }) => {
        const r = step(match[1], "CANCEL");
        if (!body?.reason?.trim()) fail(400, "Check the highlighted fields", { reason: "Say why it's no longer going back" });
        return sync(log(Object.assign(r, { status: "CANCELLED", closedAt: Date.now(), cancelReason: body.reason.trim() }), "CANCEL"));
    });
};
