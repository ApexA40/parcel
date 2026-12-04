import type { CapacitorConfig } from "@capacitor/cli";

/**
 * ParcelFlow Rider: the rider screens (/rider/*) packaged as an Android app.
 * Build: `npm run android:sync` (production API) or `npm run android:sync:test` (test API),
 * then build the APK in Android Studio or with `cd android && ./gradlew assembleDebug`.
 */
const config: CapacitorConfig = {
    appId: "com.mandm.parcelflow.rider",
    appName: "ParcelFlow Rider",
    webDir: "dist",
    android: {
        // The app is served from https://localhost; the API must allow this origin (see docs/RIDER_APP.md).
        allowMixedContent: false,
    },
    server: {
        androidScheme: "https",
    },
    plugins: {
        PushNotifications: {
            presentationOptions: ["badge", "sound", "alert"],
        },
    },
};

export default config;
