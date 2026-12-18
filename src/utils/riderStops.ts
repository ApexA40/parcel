/**
 * Where a rider goes next for a parcel. A pickup request goes from one point to another: the rider
 * first collects from the pickup point, then delivers. Everything else goes straight to the recipient.
 */

export interface StopParcel {
    parcelId: string;
    typeofParcel?: string | null;
    pickedUp?: boolean | null;
    delivered?: boolean | null;
    receiverName?: string | null;
    receiverAddress?: string | null;
    recieverPhoneNumber?: string | null;
    receiverLatitude?: number | null;
    receiverLongitude?: number | null;
    receiverLocationName?: string | null;
    pickupAddress?: string | null;
    pickupLatitude?: number | null;
    pickupLongitude?: number | null;
    pickupLocationName?: string | null;
    pickupContactName?: string | null;
    pickupContactPhoneNumber?: string | null;
    pickupInstructions?: string | null;
}

export interface Stop {
    kind: "PICKUP" | "DELIVERY";
    /** Present when the stop has a map pin. */
    lat?: number;
    lng?: number;
    /** The person to meet there. */
    person?: string;
    phone?: string;
    /** Landmark or pin name. */
    place?: string;
    address?: string;
    instructions?: string;
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export const isPickupRequest = (p?: Pick<StopParcel, "typeofParcel"> | null) => (p?.typeofParcel ?? "").toUpperCase() === "PICKUP";

/** Assignment statuses after which the parcel is in the rider's hands. */
const IN_HAND = new Set(["PICKED_UP", "DELIVERED", "RETURNED", "COMPLETED", "CANCELLED"]);

/** True while a pickup request still has to be collected from the pickup point. */
export const needsCollection = (p?: StopParcel | null, assignmentStatus?: string | null) =>
    !!p && isPickupRequest(p) && !p.pickedUp && !p.delivered && !IN_HAND.has((assignmentStatus ?? "").toUpperCase());

export const pickupStop = (p: StopParcel): Stop => ({
    kind: "PICKUP",
    ...(num(p.pickupLatitude) && num(p.pickupLongitude) ? { lat: p.pickupLatitude, lng: p.pickupLongitude } : {}),
    person: p.pickupContactName || undefined,
    phone: p.pickupContactPhoneNumber || undefined,
    place: (num(p.pickupLatitude) && p.pickupLocationName) || p.pickupAddress || undefined,
    address: p.pickupAddress || undefined,
    instructions: p.pickupInstructions || undefined,
});

export const deliveryStop = (p: StopParcel): Stop => ({
    kind: "DELIVERY",
    ...(num(p.receiverLatitude) && num(p.receiverLongitude) ? { lat: p.receiverLatitude, lng: p.receiverLongitude } : {}),
    person: p.receiverName || undefined,
    phone: p.recieverPhoneNumber || undefined,
    place: (num(p.receiverLatitude) && p.receiverLocationName) || p.receiverAddress || undefined,
    address: p.receiverAddress || undefined,
});

/** The rider's next stop for this parcel. */
export const nextStop = (p: StopParcel, assignmentStatus?: string | null): Stop =>
    needsCollection(p, assignmentStatus) ? pickupStop(p) : deliveryStop(p);

export const stopHasPin = (s?: Stop | null): s is Stop & { lat: number; lng: number } => !!s && num(s.lat) && num(s.lng);

/** Google Maps directions to a stop: straight to the pin, else a search for the address text. */
export const stopDirectionsHref = (s?: Stop | null) => {
    if (stopHasPin(s)) return `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}&travelmode=driving`;
    return s?.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.address}, Ghana`)}` : undefined;
};

/** Route plans name a pickup stop with this prefix, so one parcel can be two stops. */
export const PICKUP_STOP_PREFIX = "pickup:";
export const pickupStopId = (parcelId: string) => `${PICKUP_STOP_PREFIX}${parcelId}`;
export const parcelOfStop = (stopId: string) => (stopId.startsWith(PICKUP_STOP_PREFIX) ? stopId.slice(PICKUP_STOP_PREFIX.length) : stopId);

/** The id this parcel's next stop has in a route plan. */
export const nextStopId = (p: StopParcel, assignmentStatus?: string | null) =>
    needsCollection(p, assignmentStatus) ? pickupStopId(p.parcelId) : p.parcelId;

/**
 * Keeps every pickup before its delivery: a delivery that comes before its own pickup is moved to
 * just after it. Other stops keep their order.
 */
export const pickupsFirst = (order: string[]): string[] => {
    const out = order.slice();
    for (const id of order) {
        if (!id.startsWith(PICKUP_STOP_PREFIX)) continue;
        const del = parcelOfStop(id);
        const di = out.indexOf(del);
        const pi = out.indexOf(id);
        if (di >= 0 && di < pi) {
            out.splice(di, 1);
            out.splice(out.indexOf(id) + 1, 0, del);
        }
    }
    return out;
};

/** True when every pickup in the order comes before its delivery. */
export const pickupsOrdered = (order: string[]) =>
    order.every((id, i) => !id.startsWith(PICKUP_STOP_PREFIX) || !order.slice(0, i).includes(parcelOfStop(id)));

/** Parcel ids in the order of their first stop. */
export const parcelOrder = (order: string[]) => {
    const seen = new Set<string>();
    return order.map(parcelOfStop).filter((id) => (seen.has(id) ? false : (seen.add(id), true)));
};
