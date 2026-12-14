/**
 * Push notifications in the Android app (new deliveries, reassignments). Needs Firebase:
 * android/app/google-services.json and VITE_PUSH_ENABLED=1 at build time (docs/RIDER_APP.md).
 * Without them, nothing here runs, so the app never crashes on a missing Firebase setup.
 */
import { PushNotifications } from "@capacitor/push-notifications";
import axios from "axios";
import { API_ENDPOINTS } from "../config/api";
import authService from "../services/authService";
import { isNativeApp, nativePlatform } from "./platform";

const TOKEN_KEY = "pf-push-token";
export const pushEnabled = () => isNativeApp() && import.meta.env.VITE_PUSH_ENABLED === "1";

let listenersAdded = false;

/** Register this phone for the logged-in rider. `go` opens a screen when a notification is tapped. */
export const registerPush = async (go: (path: string) => void) => {
    if (!pushEnabled() || !authService.getToken()) return;
    try {
        if (!listenersAdded) {
            listenersAdded = true;
            await PushNotifications.addListener("registration", async ({ value }) => {
                try { localStorage.setItem(TOKEN_KEY, value); } catch { /* ignore */ }
                try {
                    await axios.post(`${API_ENDPOINTS.RIDER}/devices`, { token: value, platform: nativePlatform(), appVersion: import.meta.env.VITE_APP_VERSION ?? "1.0.0" }, {
                        headers: { Authorization: `Bearer ${authService.getToken()}` },
                    });
                } catch { /* endpoint not live yet: try again next start */ }
            });
            await PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
                const route = (notification.data as Record<string, string> | undefined)?.route;
                go(route && route.startsWith("/rider/") ? route : "/rider/dashboard");
            });
        }
        let perm = await PushNotifications.checkPermissions();
        if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") perm = await PushNotifications.requestPermissions();
        if (perm.receive !== "granted") return;
        await PushNotifications.register();
    } catch {
        /* Firebase not configured on this build */
    }
};

/** On logout, tell the server to stop sending to this phone. */
export const unregisterPush = async (authToken: string | null) => {
    if (!pushEnabled()) return;
    let token: string | null = null;
    try { token = localStorage.getItem(TOKEN_KEY); } catch { /* ignore */ }
    if (token && authToken) {
        try {
            await axios.delete(`${API_ENDPOINTS.RIDER}/devices/${encodeURIComponent(token)}`, { headers: { Authorization: `Bearer ${authToken}` } });
        } catch { /* ignore */ }
    }
    try { await PushNotifications.unregister(); } catch { /* ignore */ }
};
