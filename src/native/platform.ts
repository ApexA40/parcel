/**
 * The rider screens also ship as an Android app (Capacitor, see capacitor.config.json).
 * These helpers let shared code behave a little differently inside the app.
 */

/** True inside the Android (or later iOS) app, false in a browser. */
export const isNativeApp = (): boolean => false;

export const nativePlatform = (): string => "web";
