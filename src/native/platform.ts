/**
 * The rider screens also ship as an Android app (Capacitor, see capacitor.config.json).
 * These helpers let shared code behave a little differently inside the app.
 */
import { Capacitor } from "@capacitor/core";

/** True inside the Android (or later iOS) app, false in a browser. */
export const isNativeApp = (): boolean => {
    try {
        return Capacitor.isNativePlatform();
    } catch {
        return false;
    }
};

export const nativePlatform = (): string => {
    try {
        return Capacitor.getPlatform();
    } catch {
        return "web";
    }
};
