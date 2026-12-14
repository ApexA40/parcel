import { describe, expect, it } from "vitest";
import { acceptPoint, type TrackPoint } from "./riderTracking";
import { nativeNavigationUrl, webDirectionsUrl } from "./navigation";

const pt = (over: Partial<TrackPoint> = {}): TrackPoint => ({ lat: 5.6, lng: -0.18, accuracy: 10, speed: 20, heading: 90, at: 1_000_000, ...over });

describe("acceptPoint", () => {
    it("keeps a good fix", () => expect(acceptPoint(undefined, pt())).toBe(true));
    it("drops inaccurate fixes", () => expect(acceptPoint(undefined, pt({ accuracy: 150 }))).toBe(false));
    it("drops fixes less than 5 s after the last one", () => {
        expect(acceptPoint(pt(), pt({ at: 1_003_000 }))).toBe(false);
        expect(acceptPoint(pt(), pt({ at: 1_006_000 }))).toBe(true);
    });
    it("drops broken coordinates", () => expect(acceptPoint(undefined, pt({ lat: NaN }))).toBe(false));
});

describe("navigation links", () => {
    it("starts Google Maps turn-by-turn on Android", () =>
        expect(nativeNavigationUrl({ lat: 5.6223, lng: -0.1735 })).toBe("google.navigation:q=5.6223,-0.1735&mode=d"));
    it("falls back to Google Maps directions on the web", () =>
        expect(webDirectionsUrl({ lat: 5.6223, lng: -0.1735 })).toBe("https://www.google.com/maps/dir/?api=1&destination=5.6223,-0.1735&travelmode=driving"));
});
