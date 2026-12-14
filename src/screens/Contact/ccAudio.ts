/** Sounds and the microphone check for calls in the browser. */

let ctx: AudioContext | null = null;
const audio = () => {
    const C = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!C) return null;
    ctx ??= new C();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
};

const beep = (hz: number, start: number, length: number, gain = 0.15) => {
    const a = audio();
    if (!a) return;
    const o = a.createOscillator();
    const g = a.createGain();
    o.frequency.value = hz;
    g.gain.setValueAtTime(0, a.currentTime + start);
    g.gain.linearRampToValueAtTime(gain, a.currentTime + start + 0.02);
    g.gain.linearRampToValueAtTime(0, a.currentTime + start + length);
    o.connect(g).connect(a.destination);
    o.start(a.currentTime + start);
    o.stop(a.currentTime + start + length + 0.05);
};

/** "Test sound": a short chime through the speakers or headset. */
export const playTestSound = () => { beep(660, 0, 0.25); beep(880, 0.3, 0.35); };

/** A ringtone that repeats until stopped. */
export const startRinging = () => {
    const ring = () => { beep(480, 0, 0.4, 0.12); beep(620, 0, 0.4, 0.08); beep(480, 0.6, 0.4, 0.12); beep(620, 0.6, 0.4, 0.08); };
    ring();
    const t = setInterval(ring, 3000);
    return () => clearInterval(t);
};

export type MicState = "unknown" | "asking" | "allowed" | "blocked" | "missing";

/** Asks for the microphone and reports its level (0–1) until stopped. */
export const watchMicrophone = async (onLevel: (level: number) => void): Promise<{ state: MicState; stop: () => void }> => {
    if (!navigator.mediaDevices?.getUserMedia) return { state: "missing", stop: () => {} };
    let stream: MediaStream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e: any) {
        return { state: e?.name === "NotFoundError" ? "missing" : "blocked", stop: () => {} };
    }
    const a = audio();
    let raf = 0;
    if (a) {
        const src = a.createMediaStreamSource(stream);
        const an = a.createAnalyser();
        an.fftSize = 512;
        src.connect(an);
        const data = new Uint8Array(an.fftSize);
        const tick = () => {
            an.getByteTimeDomainData(data);
            let peak = 0;
            for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128);
            onLevel(Math.min(1, peak * 2));
            raf = requestAnimationFrame(tick);
        };
        tick();
    }
    return { state: "allowed", stop: () => { cancelAnimationFrame(raf); stream.getTracks().forEach((t) => t.stop()); } };
};
