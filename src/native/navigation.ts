/**
 * Directions to a delivery. In the Android app, Google Maps opens straight into turn-by-turn
 * navigation (google.navigation intent); in a browser it opens Google Maps directions.
 */
import { AppLauncher } from "@capacitor/app-launcher";
import { isNativeApp } from "./platform";

export interface NavTarget { lat: number; lng: number }

export const webDirectionsUrl = ({ lat, lng }: NavTarget) =>
    `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;

/** Android intent that starts voice navigation at once (no "Start" tap needed). */
export const nativeNavigationUrl = ({ lat, lng }: NavTarget) => `google.navigation:q=${lat},${lng}&mode=d`;

export const openExternal = async (url: string) => {
    if (isNativeApp()) {
        try {
            await AppLauncher.openUrl({ url });
            return;
        } catch {
            /* fall through to the browser */
        }
    }
    window.open(url, "_blank", "noopener,noreferrer");
};

export const startNavigation = async (to: NavTarget) => {
    if (isNativeApp()) {
        try {
            const { value } = await AppLauncher.canOpenUrl({ url: "com.google.android.apps.maps" });
            if (value) {
                await AppLauncher.openUrl({ url: nativeNavigationUrl(to) });
                return;
            }
        } catch {
            /* Google Maps missing or the intent was refused: use the web link */
        }
    }
    await openExternal(webDirectionsUrl(to));
};

/**
 * Inside the app, links to other sites (Google Maps, WhatsApp) and tel:/sms:/mailto: links must open
 * in the phone's own apps, not inside the app's web view. Installed once at start-up.
 */
export const installExternalLinkHandler = () => {
    if (!isNativeApp()) return;
    document.addEventListener(
        "click",
        (e) => {
            if (e.defaultPrevented || e.button !== 0) return;
            const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
            if (!a) return;
            const href = a.getAttribute("href") ?? "";
            let external = /^(tel|sms|mailto|geo|whatsapp|intent):/i.test(href);
            if (!external && /^https?:/i.test(href)) {
                try {
                    external = new URL(href).host !== window.location.host;
                } catch {
                    external = false;
                }
            }
            if (!external) return;
            e.preventDefault();
            void openExternal(href);
        },
        true,
    );
};
