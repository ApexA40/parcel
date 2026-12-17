# Storage Hub and module access: backend review

Checked on 17 December 2026 against the API docs on **backend-test** (322 endpoints). The specs were `STORAGE_HUB_BACKEND_SPEC.md` and `MODULE_ACCESS_BACKEND_SPEC.md`.

## Summary

- **All 59 endpoints in the two specs exist on backend-test.** The backend developer also added two:
  - `POST /api-storage/incidents/{id}/close`;
  - `POST /api-admin/modules/migrate`.
- **Module access matches the spec in full:**
  - login returns `products` and `modules`;
  - `GET /api-admin/users` and `POST /api-admin/register` carry `modules`;
  - `PUT /api-admin/users/{userId}/modules` exists;
  - company sign-up takes `products`.
- **Storage Hub:**
  - Endpoints, request bodies, enums and the facility rules match.
  - Several response fields use different names from our TypeScript types. The frontend now translates them (`src/services/storageAdapt.ts`), so **no backend rename is needed**.
- **None of this is on backend-new (the production server) yet.** Production builds call backend-new. Until the backend is deployed there, Storage Hub shows "Storage Hub isn't available on the server yet", and module grants fall back to the role defaults.

## Re-check after the backend fixes (17 Dec 2026)

| # | Status |
|---|---|
| 1 Deploy to backend-new | **Not done.** backend-new still has no `/api-storage` endpoints, no modules endpoints, and no `products`/`modules` at login. |
| 2 Count report locations | **Not done.** Report lines still carry only `itemId, ref, category, description`. |
| 3 Count `locationNames` | **Done.** |
| 4 `itemRefs`/`bookingRef` on exceptions, `bookingRef` on overrides | **Done.** |
| 5 401 for a missing or expired token | **Done.** Checked live: no token → 401, bad token → 401. |
| 6 Dashboard `kpis` key names | **Still to confirm.** The docs still show an untyped map. The staging test (checklist H) will show any blank tile. |
| 7 Modules migration | **Partly answered.** The endpoint is now described as "Give existing companies and users their modules (super admin, run once)". `allModules` defaults to `false`. We still need to know what `true` does, and to confirm it was run. |

The frontend already reads the new fields, so no frontend change was needed.

## Still needed from the backend

| # | What | Why | Size |
|---|---|---|---|
| 1 | **Deploy Storage Hub and module access to backend-new** | The production app points there. Today it has none of the `/api-storage` endpoints, the modules endpoints, or `products`/`modules` at login. | Deploy |
| 2 | **Stock count report: add the locations.** In `report.missing[]`, add `locationPath`. In `report.misplaced[]` and `report.unexpected[]`, add `recordedPath` and `foundPath`, plus `status` on unexpected. | Today the lines carry only `itemId/ref/category/description`. The report can say an item is on the wrong shelf, but not which shelf it was found on. | Small |
| 3 | **Stock count: add `locationNames`** (the readable paths for `locationIds`) to `StorageCount` | The count list shows raw location IDs until then. | Small |
| 4 | **Exceptions: add `itemRefs` and `bookingRef`** to `StorageIncident`. **Approvals: add `bookingRef`** to `StorageOverride`. | Staff search by the printed refs. Until then the app shows "Item 1, Item 2" and "Open booking". | Small |
| 5 | **Return 401, not 403, when the token is missing or expired** on `/api-storage/**` | A request with no token gets `403 Forbidden` today. The app treats 403 as "you're not allowed", so an expired session never sends the user back to the login page. | Small |
| 6 | **Dashboard `kpis`: confirm the key names** | The API docs show `kpis` as an untyped map. The app reads exactly these keys: `held, receivedToday, releasedToday, readyForCollection, dueSoon, overdue, uncollected, onHold, missing, damaged, incompleteIntake, openExceptions, pendingOverrides, capacity`. A missing key shows as a blank tile. | Check |
| 7 | **`POST /api-admin/modules/migrate`: tell us what `allModules=true` and `false` do** and run it once on each server | Existing users have no `modules` yet. Run it before the frontend goes live, so nobody loses or gains access by accident. | Check |

## Fixed in the frontend (no backend change)

The backend's names are kept as built. `storageAdapt.ts` maps them in both directions:

| Backend sends or expects | Frontend uses | Where |
|---|---|---|
| customer `name`, `hall` (request and response) | `fullName`, `hostelOrRoom` | intake, booking edit, every booking |
| photo `id` | `photoId` | items, uploads |
| `POST /photos?kind=` (query parameter) | was a form field | photo upload: now sent as both |
| photo kinds `EVIDENCE`, `OTHER` (no `HANDOVER`) | had `HANDOVER` | `PhotoKind` updated |
| release `collectorType` | `collector` | release (`paymentSettled` is no longer sent: the server works it out) |
| incident `openedAt`, `openedByName`, `evidencePhotoIds` | `reportedAt`, `reportedByName`, `evidence[]` | exceptions |
| override `note` | `decisionNote` | approvals |
| count `scans[]`, `report.matched` as a list | `scanned[]`, `matched` as a number | stock counts |
| report `columns: [{key,label}]`, `rows: [{…}]` | `columns: string[]`, `rows: [[…]]` | reports and CSV export |
| receipt `items: [Line]` | `itemRefs` | booking receipts |
| public receipt `firstName`, `termsAcceptedAt` | `customerFirstName`, `acceptedAt` | the student's `/s/:token` page |
| lookup `booking` (single) | `bookings[]` | find and scan |
| new `POST /incidents/{id}/close` | — | **Close exception** button on resolved exceptions (supervisors) |

## Checked live (read-only, backend-test)

- `GET /api-storage/public/receipts/not-a-real-token` → `404 {"data":null,"message":"Receipt not found"}`. It needs no login and uses our envelope.
- `GET /api-storage/me` with no token → `403`. See item 5.

No POST or PUT requests were sent to any server.

## Tests

- **Unit:** 360/360, including 9 new tests for the translation layer.
- **Browser (mock server):** 27/27, including the Storage Hub and module-access flows.
- The mock server now accepts the backend's request names, so the tests send exactly what backend-test receives.
