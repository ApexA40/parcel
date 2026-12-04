/**
 * Phone GPS for riders, in the Android app only. While the rider is online and has deliveries,
 * the phone records its position (also with the screen off, behind a "Sharing your location"
 * notification) and uploads it in batches to POST /api-rider/locations.
 *
 * Points are queued on the phone first, so nothing is lost without signal or if the server is
 * down; the queue survives the app being closed. See docs/RIDER_APP.md for the endpoint.
 */
import { registerPlugin } from "@capacitor/core";
import type { BackgroundGeolocationPlugin, Location } from "@capacitor-community/background-geolocation";
import axios from "axios";
import { API_ENDPOINTS } from "../config/api";
import authService from "../services/authService";
import { isNativeApp } from "./platform";

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>("BackgroundGeolocation");

export interface TrackPoint { lat: number; lng: number; accuracy: number; speed: number | null; heading: number | null; at: number }
/** "consent": waiting for the rider to agree to location sharing (shown before Android asks). */
export type TrackingState = "off" | "on" | "denied" | "error" | "consent";

const QUEUE_KEY = "pf-track-queue";
const CONSENT_KEY = "pf-location-consent";
const MAX_QUEUE = 3000;
const FLUSH_MS = 30_000;
const BATCH = 200;
/** Ignore fixes worse than this (m): indoors or no GPS. */
const MAX_ACCURACY_M = 100;

let watcherId: string | null = null;
let starting = false;
let online = false;
let hasWork = false;
let state: TrackingState = "off";
let flushTimer: ReturnType<typeof setInterval> | null = null;
let retryAfter = 0;
const listeners = new Set<(s: TrackingState) => void>();

const setState = (s: TrackingState) => {
    state = s;
    listeners.forEach((l) => l(s));
};

export const trackingState = () => state;
export const onTrackingState = (fn: (s: TrackingState) => void) => {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
};

const readQueue = (): TrackPoint[] => {
    try {
        const raw = localStorage.getItem(QUEUE_KEY);
        return raw ? (JSON.parse(raw) as TrackPoint[]) : [];
    } catch {
        return [];
    }
};
const writeQueue = (q: TrackPoint[]) => {
    try {
        localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-MAX_QUEUE)));
    } catch {
        /* storage full: keep going, the newest points matter most */
    }
};

/** Keep a point unless it is too inaccurate or a near-duplicate of the previous one. */
export const acceptPoint = (prev: TrackPoint | undefined, p: TrackPoint) => {
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return false;
    if (p.accuracy > MAX_ACCURACY_M) return false;
    if (prev && p.at - prev.at < 5_000) return false;
    return true;
};

const toPoint = (l: Location): TrackPoint => ({
    lat: l.latitude,
    lng: l.longitude,
    accuracy: Math.round(l.accuracy),
    speed: l.speed == null ? null : Math.round(l.speed * 3.6 * 10) / 10, // km/h
    heading: l.bearing == null ? null : Math.round(l.bearing),
    at: l.time ?? Date.now(),
});

const push = (p: TrackPoint) => {
    const q = readQueue();
    if (!acceptPoint(q[q.length - 1], p)) return;
    q.push(p);
    writeQueue(q);
};

/** Upload queued points. Returns how many were sent. */
export const flushTrack = async (): Promise<number> => {
    if (Date.now() < retryAfter) return 0;
    const token = authService.getToken();
    if (!token) return 0;
    let sent = 0;
    for (;;) {
        const q = readQueue();
        if (!q.length) break;
        const batch = q.slice(0, BATCH);
        try {
            await axios.post(`${API_ENDPOINTS.RIDER}/locations`, { points: batch }, {
                headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
                timeout: 20_000,
            });
        } catch (e: any) {
            const status = e?.response?.status;
            // Endpoint not live yet (404/405) or server trouble: keep the points and try later.
            retryAfter = Date.now() + (status === 404 || status === 405 ? 5 * 60_000 : 60_000);
            if (status === 400 || status === 422) writeQueue(readQueue().slice(batch.length)); // bad batch: drop it, don't block the queue
            return sent;
        }
        writeQueue(readQueue().slice(batch.length));
        sent += batch.length;
    }
    return sent;
};

const start = async () => {
    if (watcherId || starting) return;
    starting = true;
    try {
        watcherId = await BackgroundGeolocation.addWatcher(
            {
                backgroundTitle: "ParcelFlow: on delivery",
                backgroundMessage: "Sharing your location with your station while you deliver.",
                requestPermissions: true,
                stale: false,
                distanceFilter: 20,
            },
            (location, error) => {
                if (error) {
                    setState(error.code === "NOT_AUTHORIZED" ? "denied" : "error");
                    if (error.code === "NOT_AUTHORIZED") void stop();
                    return;
                }
                if (location) {
                    if (state !== "on") setState("on");
                    push(toPoint(location));
                }
            },
        );
        setState("on");
        if (!flushTimer) flushTimer = setInterval(() => void flushTrack(), FLUSH_MS);
    } catch {
        setState("error");
    } finally {
        starting = false;
    }
};

const stop = async () => {
    const id = watcherId;
    watcherId = null;
    if (id) {
        try { await BackgroundGeolocation.removeWatcher({ id }); } catch { /* already gone */ }
    }
    if (flushTimer) { clearInterval(flushTimer); flushTimer = null; }
    await flushTrack();
    if (state === "on") setState("off");
};

export const hasLocationConsent = () => {
    try { return localStorage.getItem(CONSENT_KEY) === "yes"; } catch { return false; }
};

const apply = () => {
    if (!isNativeApp()) return;
    const wanted = online && hasWork && !!authService.getToken();
    if (wanted && !hasLocationConsent()) {
        if (state !== "consent") setState("consent");
        return;
    }
    if (wanted) void start();
    else {
        if (state === "consent") setState("off");
        void stop();
    }
};

/** The rider agreed on the in-app explanation (Google Play's "prominent disclosure"). */
export const giveLocationConsent = () => {
    try { localStorage.setItem(CONSENT_KEY, "yes"); } catch { /* ignore */ }
    setState("off");
    apply();
};

/** The rider's Online/Offline switch. */
export const setRiderOnline = (v: boolean) => { online = v; apply(); };
/** Whether the rider has deliveries in hand (tracking only runs while working). */
export const setRiderHasWork = (v: boolean) => { hasWork = v; apply(); };
/** On logout: stop and send what's left. */
export const stopRiderTracking = async () => { online = false; hasWork = false; await stop(); };

export const openLocationSettings = async () => {
    try { await BackgroundGeolocation.openSettings(); } catch { /* not available */ }
};
/** Try again after the rider changed the permission. */
export const retryTracking = () => { if (state === "denied" || state === "error") { setState("off"); apply(); } };
