# ParcelFlow Rider: Android app

The rider screens (My deliveries, History, Earnings, My bike, Fuel) packaged as an Android app with Capacitor. Managers, front desk and admins keep using the web app. The screens are the same code as the web rider app, so every fix to the rider screens reaches both.

**What the app adds over the browser version**

| | Browser | Android app |
|---|---|---|
| Directions | Opens Google Maps directions; rider taps Start | **"Navigate to next stop"** starts Google Maps voice navigation straight away |
| Rider location | Only from the bike's GPS tracker | Also the **phone's GPS**, with the screen off or the app in the background, while the rider is online and has deliveries |
| New delivery alerts | None when the page is closed | **Push notifications** (once Firebase is set up) |
| Phone and Maps links | Open in the browser | Open the dialer, SMS, WhatsApp and Maps apps |

In-app turn-by-turn (Google Navigation SDK) is the next step, once the client confirms the Navigation SDK and its billing (see "Next steps").

---

## Building and installing

### From GitHub (no setup needed)

Every push that touches the app builds a test APK (`.github/workflows/android-rider-app.yml`). Open the repository's **Actions** tab, open the latest **Android rider app** run and download the APK from **Artifacts**. To build against the production backend, use **Run workflow** and choose `production`.

To install it on a phone: copy the APK to the phone, open it and allow "Install unknown apps" for the file manager or browser when asked.

### On a computer

Requirements: Node 22, JDK 21, Android Studio (or the Android SDK with platform 36).

```bash
npm ci
npm run android:apk:test     # test backend → android/app/build/outputs/apk/debug/app-debug.apk
npm run android:apk          # production backend
npx cap open android         # or open the project in Android Studio
```

After changing web code, `npm run android:sync` (or `:test`) copies the new build into the Android project.

### Configuration

| Setting | Where |
|---|---|
| Backend | Same as the web app: production by default, `--mode staging` for the test backend (`.env.staging`). |
| Google Maps key | `VITE_GOOGLE_MAPS_API_KEY` in `.env` locally, or the repository secret of the same name for GitHub builds. If the key is restricted by website, add **`https://localhost/*`** (the app's own address). |
| App ID | `com.mandm.parcelflow.rider` (`capacitor.config.json`). It can't be changed after the first Play Store release. |
| Name, icon, splash | `android/app/src/main/res` (generated from `public/parcelflow-icon-maskable-512.png`). |

---

## Push notifications (Firebase)

1. In the [Firebase console](https://console.firebase.google.com), create a project (or use the one tied to the client's Google Cloud project) and add an **Android app** with package name `com.mandm.parcelflow.rider`.
2. Download `google-services.json`.
3. For GitHub builds, save its whole content as the repository secret **`GOOGLE_SERVICES_JSON`**. For local builds, put the file in `android/app/` (it's git-ignored) and build with `VITE_PUSH_ENABLED=1`.
4. Give the backend developer a Firebase **service account key** (Project settings → Service accounts) so the server can send messages. Never put it in the app.

Without these, the app works normally and simply doesn't register for notifications.

---

## Backend requirements

The same requirements are in **Part L of `docs/FLEET_BACKEND_SPEC.md`** (the backend developer's spec), which is the version to send.

### 1. CORS (required before the app can log in)

The app's pages are served from **`https://localhost`**. Every API used by riders must allow this origin, with the `Authorization` and `Content-Type` headers and the methods GET, POST, PUT, DELETE, OPTIONS. (Add `capacitor://localhost` too if an iPhone version follows.)

### 2. Phone locations: `POST /api-rider/locations` (required)

```json
{ "points": [
  { "lat": 5.6037, "lng": -0.1870, "accuracy": 12, "speed": 23.4, "heading": 270, "at": 1764849600000 }
] }
```

- Up to 200 points per call, oldest first. `speed` km/h, `heading` degrees, `accuracy` metres, `at` epoch ms (the phone's fix time). `speed` and `heading` can be null.
- The rider comes from the token. Return 200/204. The app keeps points on the phone and resends after any failure, so **ignore duplicates** (same rider and `at`).
- Return 400 only for a malformed batch (the app drops that batch); 404 until the endpoint exists (the app keeps the points and retries every 5 minutes).
- Points arrive late after time without signal: store by `at`, not by arrival time.
- Store as a source of rider positions alongside the bike tracker:
  - `GET /api-admin/riders/location` and the manager's rider map: use the newest of tracker and phone, and say which (`source: "TRACKER" | "PHONE"`). Riders with no tracker (today a 422) get their phone position.
  - `GET /api-admin/riders/track` and the off-route and off-task checks: use phone points when the tracker has none for that period.
- Keep 90 days, like other tracking data.

When the app sends points: only while the rider is **Online**, has **deliveries in hand**, and has agreed to the in-app explanation. Android shows a "Sharing your location" notification the whole time.

### 3. Devices for push: `POST /api-rider/devices`, `DELETE /api-rider/devices/{token}` (required for push)

- POST `{ "token": "<FCM token>", "platform": "android", "appVersion": "1.0.0" }`. Store per rider; a rider can have more than one phone. The same token for another rider moves to that rider.
- DELETE on logout.
- Delete tokens that Firebase reports as unregistered.

### 4. Sending notifications (required for push)

Send with the Firebase Admin SDK (HTTP v1 API) to the rider's tokens:

| When | Title / body | `data.route` |
|---|---|---|
| Parcels assigned to the rider | "New deliveries" / "3 parcels from Osu station" | `/rider/dashboard` |
| A parcel taken from the rider (reassigned, cancelled) | "Delivery changed" / "Parcel … was moved to another rider" | `/rider/dashboard` |
| Payout made to the rider | "Payment sent" / "GHS 120.00" | `/rider/earnings` |
| Fuel request approved or rejected | "Fuel request approved" | `/rider/fuel-request` |
| Inspection rejected / vehicle taken off the road (fleet) | "Your bike can't go out" / reason | `/rider/vehicle` |

`data.route` must start with `/rider/`; tapping the notification opens that screen.

---

## Google Play

- **Signing:** the GitHub build is a debug APK for testing. For the Play Store, create an upload key (`keytool -genkey -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`), keep it safe outside the repository, and build a signed bundle (`./gradlew bundleRelease` with the signing config, or Android Studio → Build → Generate Signed Bundle). We can add this to the GitHub workflow with the key stored as secrets.
- **Background location declaration:** Play asks apps with location in a foreground service to fill in a declaration and show a short video of the feature. The app already shows the required in-app explanation before Android asks for permission ("Share your location while you deliver").
- **Data safety form:** declare precise location (collected, shared with the employer/station, for app functionality), phone number and name.
- **Privacy policy URL** is required.
- If the app is only for the company's own riders, publish it as a **closed testing / internal** release or share the APK directly, instead of a public listing.

---

## Next steps

1. **Backend:** CORS, then `POST /api-rider/locations`; push endpoints once Firebase is set up.
2. **Client:** Firebase project; Google Play developer account (in the client's name); privacy policy page.
3. **Navigation inside the app:** Google Navigation SDK for Android in the client's Google Cloud project, with billing agreed. Then we add a native screen that guides the rider stop by stop without leaving ParcelFlow.
4. **Test on riders' phones** (especially battery savers on Tecno, Infinix, Samsung: riders may need to set ParcelFlow Rider to "No restrictions" in battery settings so tracking isn't stopped).
