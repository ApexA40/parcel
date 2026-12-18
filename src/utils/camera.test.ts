import { describe, expect, it } from "vitest";
import { pickMainBackCamera } from "./camera";

const cam = (deviceId: string, label: string) => ({ deviceId, label, kind: "videoinput" });

describe("choosing the back lens for scanning", () => {
    it("takes the main back camera on Android, not the ultra-wide or front", () => {
        expect(pickMainBackCamera([
            cam("f", "camera2 1, facing front"),
            cam("uw", "camera2 2, facing back"),
            cam("main", "camera2 0, facing back"),
        ])).toBe("main");
    });

    it("leaves the iPhone on Safari's own back camera (no lens switching)", () => {
        expect(pickMainBackCamera([
            cam("uw", "Back Ultra Wide Camera"),
            cam("triple", "Back Triple Camera"),
            cam("main", "Back Camera"),
            cam("front", "Front Camera"),
        ])).toBeNull();
    });

    it("gives up when it can't tell which camera is at the back", () => {
        expect(pickMainBackCamera([cam("a", ""), cam("b", "")])).toBeNull();
        expect(pickMainBackCamera([{ deviceId: "m", label: "Mic", kind: "audioinput" }])).toBeNull();
    });
});
