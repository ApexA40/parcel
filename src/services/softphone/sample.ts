/** The sample provider's "calling kit": no audio, it just tells the sample phone provider what the agent did. */
import type { SoftphoneAdapter, SoftphoneEvent } from "../softphone";

export const createSampleAdapter = (): SoftphoneAdapter => {
    let emit: (e: SoftphoneEvent) => void = () => {};
    let current: string | null = null;
    const kit = async () => {
        if (import.meta.env.VITE_USE_MOCK_API !== "true") throw new Error("The sample calling kit only works with sample data.");
        return (await import("../../mocks/telephonyMock")).sampleKit;
    };
    return {
        async init(_t, e) { emit = e; await kit(); },
        updateToken() {},
        async connect(callId) { current = callId; (await kit()).connect(callId); emit({ type: "connected", callId }); },
        accept(callId) { current = callId; kit().then((k) => k.accept(callId)); emit({ type: "connected", callId }); },
        reject(callId) { kit().then((k) => k.reject(callId)); },
        hangup() { const id = current; current = null; if (id) kit().then((k) => k.hangup(id)); emit({ type: "disconnected", callId: id ?? undefined }); },
        mute() {},
        hold() {}, // the sample provider holds on the server
        sendDigits() {},
        destroy() { current = null; },
    };
};
