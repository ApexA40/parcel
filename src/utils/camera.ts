/**
 * Opening the phone's back camera for scanning so the picture is sharp.
 *
 * With only `facingMode`, browsers start at 640×480 and some phones pick the ultra-wide lens, which can't
 * focus up close: QR labels come out blurred and never read. Ask for HD, prefer the main back lens and
 * switch on continuous autofocus where the phone allows it.
 */

/**
 * The main back lens on Android ("camera2 0, facing back"): a back camera that isn't ultra-wide, telephoto or macro.
 * Returns null on iPhone and anything else: Safari's own back camera already switches lenses (including macro for
 * close labels), and forcing one lens there can leave the picture black or out of focus.
 */
export const pickMainBackCamera = (devices: { deviceId: string; label: string; kind: string }[]): string | null => {
    const cams = devices.filter((d) => d.kind === "videoinput" && d.deviceId);
    const back = cams.filter((d) => /facing back/i.test(d.label));
    if (!back.length) return null;
    const plain = back.filter((d) => !/ultra|tele|macro|depth|infrared|ir camera/i.test(d.label));
    const pool = plain.length ? plain : back;
    // Android names lenses "camera2 0, facing back", "camera2 2, facing back": the lowest number is the main one.
    const num = (l: string) => Number(/camera2?\s*(\d+)/i.exec(l)?.[1] ?? 99);
    return [...pool].sort((a, b) => num(a.label) - num(b.label))[0].deviceId;
};

const HD = { width: { ideal: 1920 }, height: { ideal: 1080 } };

/** Continuous autofocus (and a little zoom for close labels) where the camera supports it. Never throws. */
const sharpen = async (track: MediaStreamTrack) => {
    try {
        const caps: any = (track as any).getCapabilities?.() ?? {};
        const advanced: any[] = [];
        if (Array.isArray(caps.focusMode) && caps.focusMode.includes("continuous")) advanced.push({ focusMode: "continuous" });
        if (advanced.length) await track.applyConstraints({ advanced } as any);
    } catch { /* not supported: keep the defaults */ }
};

/** Opens the back camera with nothing extra: the fallback when the HD picture stays black. */
export const openPlainBackCamera = () =>
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });

/** True once the video is showing real frames. */
export const waitForPicture = (v: HTMLVideoElement, ms = 3000) => new Promise<boolean>((resolve) => {
    const t0 = Date.now();
    const check = () => {
        if (v.videoWidth > 0 && v.readyState >= 2) return resolve(true);
        if (Date.now() - t0 > ms) return resolve(false);
        setTimeout(check, 100);
    };
    check();
});

/** Starts the back camera for scanning. Throws the browser's error (e.g. NotAllowedError) if it can't. */
export const openBackCamera = async (): Promise<MediaStream> => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't use the camera.");
    let stream: MediaStream | null = null;
    let lastError: unknown = null;
    for (const video of [{ facingMode: { ideal: "environment" }, ...HD }, { facingMode: "environment" }, true] as MediaTrackConstraints[] | true[]) {
        try { stream = await navigator.mediaDevices.getUserMedia({ video, audio: false } as MediaStreamConstraints); break; }
        catch (e: any) { lastError = e; if (e?.name === "NotAllowedError" || e?.name === "SecurityError") throw e; }
    }
    if (!stream) throw lastError ?? new Error("The camera didn't start.");
    // Labels are only readable after permission is given, so choose the lens now and switch if needed.
    try {
        const main = pickMainBackCamera(await navigator.mediaDevices.enumerateDevices());
        const current = stream.getVideoTracks()[0]?.getSettings?.().deviceId;
        if (main && current && main !== current) {
            const better = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: main }, ...HD }, audio: false });
            stream.getTracks().forEach((t) => t.stop());
            stream = better;
        }
    } catch { /* keep the first camera */ }
    const track = stream.getVideoTracks()[0];
    if (track) await sharpen(track);
    return stream;
};

/** Whether the camera has a light that can be switched on. */
export const hasTorch = (stream: MediaStream | null) => {
    try { return !!((stream?.getVideoTracks()[0] as any)?.getCapabilities?.() ?? {}).torch; } catch { return false; }
};
export const setTorch = async (stream: MediaStream | null, on: boolean) => {
    try { await stream?.getVideoTracks()[0]?.applyConstraints({ advanced: [{ torch: on }] } as any); return true; } catch { return false; }
};
