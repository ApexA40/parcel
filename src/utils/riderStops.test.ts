import { describe, expect, it } from "vitest";
import {
    needsCollection, nextStop, nextStopId, parcelOrder, pickupsFirst, pickupsOrdered, stopDirectionsHref, stopHasPin,
    type StopParcel,
} from "./riderStops";

const pickupJob: StopParcel = {
    parcelId: "P1", typeofParcel: "PICKUP", pickedUp: false,
    pickupLatitude: 5.65, pickupLongitude: -0.18, pickupLocationName: "Legon Mall", pickupAddress: "Legon", pickupContactName: "Kofi", pickupContactPhoneNumber: "+233241234567",
    receiverLatitude: 5.6, receiverLongitude: -0.17, receiverLocationName: "Airport", receiverName: "Ama", recieverPhoneNumber: "+233551234567",
};
const delivery: StopParcel = { parcelId: "P2", receiverLatitude: 5.58, receiverLongitude: -0.2, receiverName: "Esi" };

describe("next stop for a parcel", () => {
    it("sends the rider to the pickup point first on a pickup request", () => {
        const s = nextStop(pickupJob, "ACCEPTED");
        expect(s.kind).toBe("PICKUP");
        expect([s.lat, s.lng, s.person, s.place]).toEqual([5.65, -0.18, "Kofi", "Legon Mall"]);
        expect(stopDirectionsHref(s)).toContain("destination=5.65,-0.18");
        expect(nextStopId(pickupJob, "ASSIGNED")).toBe("pickup:P1");
    });

    it("goes to the recipient once collected", () => {
        expect(nextStop({ ...pickupJob, pickedUp: true }, "ACCEPTED").kind).toBe("DELIVERY");
        expect(nextStop(pickupJob, "PICKED_UP").kind).toBe("DELIVERY");
        expect(nextStopId(pickupJob, "PICKED_UP")).toBe("P1");
        expect(needsCollection(pickupJob, "picked_up")).toBe(false);
    });

    it("goes straight to the recipient for an ordinary delivery", () => {
        const s = nextStop(delivery, "ACCEPTED");
        expect(s.kind).toBe("DELIVERY");
        expect(needsCollection(delivery, "ASSIGNED")).toBe(false);
    });

    it("falls back to the pickup address when there's no pin", () => {
        const s = nextStop({ ...pickupJob, pickupLatitude: null, pickupLongitude: null }, "ASSIGNED");
        expect(stopHasPin(s)).toBe(false);
        expect(s.place).toBe("Legon");
        expect(stopDirectionsHref(s)).toContain("search/?api=1&query=Legon");
    });
});

describe("route order with pickup stops", () => {
    it("moves a delivery after its own pickup", () => {
        expect(pickupsFirst(["P1", "P2", "pickup:P1", "P3"])).toEqual(["P2", "pickup:P1", "P1", "P3"]);
        expect(pickupsFirst(["pickup:P1", "P2", "P1"])).toEqual(["pickup:P1", "P2", "P1"]);
    });

    it("checks the order and lists parcels by their first stop", () => {
        expect(pickupsOrdered(["pickup:P1", "P2", "P1"])).toBe(true);
        expect(pickupsOrdered(["P1", "pickup:P1"])).toBe(false);
        expect(parcelOrder(["pickup:P1", "P2", "P1", "P3"])).toEqual(["P1", "P2", "P3"]);
    });
});
