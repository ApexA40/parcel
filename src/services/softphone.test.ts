import { describe, expect, it, vi } from "vitest";

const accept = vi.fn();
vi.mock("./softphone/sample", () => ({
    createSampleAdapter: () => ({
        init: async () => {}, updateToken() {}, connect: async () => {}, accept, reject() {}, hangup() {}, mute() {}, sendDigits() {}, destroy() {},
    }),
}));

import { createSoftphone } from "./softphone";

const token = { provider: "sample", token: "t", identity: "agent-1", expiresAt: Date.now() + 3_600_000 };

describe("softphone", () => {
    it("Answer pressed while the kit is still starting waits for it instead of being lost", async () => {
        let release!: () => void;
        const slowToken = () => new Promise<any>((res) => { release = () => res({ success: true, data: token }); });
        const sp = createSoftphone(slowToken as never);
        sp.ready();
        const answered = sp.accept("call-1");
        expect(accept).not.toHaveBeenCalled();
        release();
        await answered;
        expect(accept).toHaveBeenCalledWith("call-1");
        sp.destroy();
    });

    it("Answer reports why when the kit can't start", async () => {
        const sp = createSoftphone((async () => ({ success: false, message: "Calls through the system aren't working right now.", status: 503 })) as never);
        await expect(sp.accept("call-2")).rejects.toThrow("Calls through the system aren't working right now.");
        sp.destroy();
    });
});
