/**
 * Service worker for the whole app (offline shell + "install app"). It updates itself: when a new
 * version is deployed it takes over and the page reloads once, so staff always get new screens.
 * Not used in sample-data mode, local development or the Android app.
 */
import { isNativeApp } from "../native/platform";

export const registerServiceWorker = () => {
    // The Android app ships its files inside the app, so no service worker there.
    if (isNativeApp() || import.meta.env.DEV || import.meta.env.MODE === "mock" || !("serviceWorker" in navigator)) return;
    import("virtual:pwa-register")
        .then(({ registerSW }) => {
            registerSW({
                immediate: true,
                onRegisteredSW(_url, registration) {
                    // Check for a new deploy every hour on pages that stay open all day.
                    if (registration) setInterval(() => registration.update().catch(() => undefined), 60 * 60 * 1000);
                },
            });
        })
        .catch(() => undefined);
};
