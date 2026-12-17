# Storage Hub: backend spec

For the backend developer. This spec describes the server side of the Storage Hub, built from the **Storage Hub SRS v0.1**. Storage facilities use it to take in students' luggage, keep every item tracked to a shelf, and hand items back to the right person.

The Storage Hub is sold in two ways, and one backend serves both:

1. **Inside ParcelFlow.** A delivery company switches Storage on. Its staff open the hub from the sidebar ("Storage Hub").
2. **On its own.** An organisation that only does storage (a campus store, a left-luggage desk) signs up at `/storage-hub` and gets the storage dashboard and nothing else.

**Status of the frontend.**
- The frontend is finished and runs on sample data (`npm run dev:mock`). Any password works.
- Storage-only organisation (Campus Store Ltd):
  - `0200000010`: Ama Darko, storage admin, sees both facilities.
  - `0200000011`: Yaw Mensah, intake, storekeeper and release, Legon only.
  - `0200000012`: Efua Sarpong, auditor (read-only).
- ParcelFlow company with Storage switched on: manager `0200000002` (supervisor at Legon) and admin `0200000001`.
- The sample one-time collection code is always **123456**.

**Reference implementation.**
- The sample backend in `src/mocks/storageMock.ts` is the reference implementation. When this document and that file disagree, the file wins; please tell us so we can fix the document.
- Rules and messages live in `src/utils/storageRules.ts`. Where this spec says "use `xxxProblems`", port that function rather than re-inventing it.
- Rules are tested in `src/utils/storageRules.test.ts`. Endpoint behaviour is tested in `src/mocks/storageMock.test.ts`.
- Browser tests are in `e2e/storage.e2e.ts`: intake, put away, collection with the code, the student's receipt, and a stock count.
- The frontend calls the server through `src/services/storageService.ts`.

**Until this backend exists:**
- The hub shows "Storage Hub isn't available on the server yet." (any 404 on the base path).
- In production builds, the sidebar link only shows when login returns `products` containing `"STORAGE"`, or when the build sets `VITE_STORAGE_HUB=true`.

---

## 1. Basics

**Base path.** Staff endpoints sit under **`/api-storage`**, with the normal Bearer token from login. The student's receipt sits under **`/api-storage/public`**, with no token.

**Responses.** Return the object itself, or the usual `{ success, message, data }` envelope. The frontend accepts both.

**Errors.**
- **400** with `data: { field: message }` shows each message under its form field. Nested fields use dots, e.g. `customer.phone`, `items.0.photos`, `consent.typedName`.
- Plain 400, 403, 409 and 429 errors show `message` to the user, so write it for a person ("SH-LGN01-000471-01: Already released.", not "INVALID_STATE").
- **401** logs the user out.
- **404** on the whole base path means "not deployed yet". On the public receipt, 404 means "this link isn't valid or has expired".

**Time.**
- Timestamps are epoch milliseconds.
- Facilities have a `timezone` (default `Africa/Accra`, UTC+0). "Today" in the dashboard and "due today" use the facility's timezone.

**Money.** GHS, as numbers with two decimals (`185.00`).

**Ids and references.**
- Ids are opaque strings.
- **Booking ref**: `SH-{year}-{5-digit sequence}`, e.g. `SH-2026-00471`. The sequence is per organisation.
- **Item ref**: `SH-{facility code}{2-digit facility number}-{6-digit booking sequence}-{2-digit item number}`, e.g. `SH-LGN01-000471-02`. Refs never repeat and are never reused (FR-006).
- **QR tokens** (`qrToken`): random, unguessable, at least 14 characters. Items use the prefix `sq_`, locations `sl_`.
- **Receipt token** (`receiptToken`): random, unguessable, prefix `rc_`, at least 14 characters.

**Labels and QR codes.** A label holds no personal data.
- **Item label QR**: the link `{web origin}/storage/scan?c={qrToken}`. A staff phone camera opens it and lands on the item. A handheld scanner types the same link into the scan box.
- **Shelf label QR**: the bare token `sl_…`, plus its short `code` printed in text (e.g. `LA1-R2-S3`).
- **Printed text**: the item ref, the student's first name and initial ("Akua T."), the booking ref and "item 2 of 4".

---

## 2. Organisations, products, roles and sign-up

### 2.1 Products

Storage Hub is one of several separate modules. Each person also needs it given to them (`modules` at login). **See `docs/MODULE_ACCESS_BACKEND_SPEC.md`**; it takes precedence over this section where they differ.

Every company (tenant) has a list of **products** (modules): `PARCEL`, `HR`, `CONTACT_CENTRE`, `STORAGE`. A storage-only organisation has `["STORAGE"]`.

**Login.** Add `products` to the login response next to `role`, `companyId` and `companyName`:

```json
{ "token": "…", "role": "ADMIN", "companyId": "org-campus", "companyName": "Campus Store Ltd", "products": ["STORAGE"], "office": null }
```

The frontend uses it as follows:

- **`["STORAGE"]` only (storage-only organisation).**
  - Every user lands on `/storage/dashboard`.
  - Any parcel page redirects there.
  - The account menu has no parcel items.
- **Includes `"PARCEL"`.** Users keep their existing home page. Users who have a storage role see "Storage Hub" in the sidebar.
- **Missing.** Treated as `["PARCEL"]`, which is how it works today.

**Sign-up.** `POST /api-company/register` accepts a new optional field: `products: ["PARCEL"] | ["STORAGE"]`. The default is `["PARCEL"]`. `/signup?product=storage` sends `["STORAGE"]`.

A storage-only organisation needs:
- no stations,
- no delivery pricing,
- no riders.

Its first user is the organisation admin, with platform role `ADMIN` and storage role `ADMIN`.

**Super admin.** Tenant management needs a way to switch Storage on or off for a company. Turning it off hides the hub. Data is kept.

### 2.2 Platform role `STORAGE`

Add a new platform role, **`STORAGE`**, for staff of a storage-only organisation who are not its admin. Such staff:
- may sign in, and
- can only open `/storage/…`.

ParcelFlow staff (`MANAGER`, `FRONTDESK`, `CALLER`, `ADMIN`) keep their platform role and are *given storage roles* on top (section 2.3).

### 2.3 Storage roles (what each person can do in the hub)

Storage roles are separate from platform roles. A person can hold several. They are managed on the hub's **Staff** page (section 3.11) and returned by `GET /me`.

| Storage role | Can |
|---|---|
| `INTAKE` (intake officer) | Create bookings, take photos, record payments, add authorisations, open exceptions |
| `STOREKEEPER` | Put away and move items, change item status (not lift holds), run stock counts, open exceptions |
| `RELEASE` (release officer) | Hand items back, record payments, add authorisations, open exceptions |
| `SUPERVISOR` | Everything above, plus approving overrides, resolving exceptions, lifting holds, reports, exports and the audit log; sees full contact details |
| `ADMIN` (storage admin) | Everything, plus facilities, locations, rules and staff; works at every facility |
| `AUDITOR` | Read-only: dashboard, search, reports, exports, audit log |

The exact matrix is `ACTIONS` in `storageRules.ts`. Port it as is and use `can(roles, action)` on every endpoint. A refused action returns **403** with a sentence, e.g. "Your storage role can't release items."

**Facilities.** Every staff member has a list of facilities they work at.
- `ADMIN`, or an empty list, means every facility.
- Every list endpoint filters to the user's facilities.
- Asking for another facility gives **403** "You don't work at that facility."

**Default roles for ParcelFlow companies.** When Storage is switched on, give these storage roles until an admin changes them:
- company `ADMIN` → storage `ADMIN`;
- `MANAGER` → `SUPERVISOR`, `INTAKE`, `STOREKEEPER` and `RELEASE`, at the facilities linked to their station (or none until assigned).

Everyone else has no storage role until added on the Staff page.

**No storage role.** A user with no storage role gets **403** on every endpoint: "You don't have a Storage Hub role. Ask your administrator to add you."

### 2.4 Contact masking (SRS 8.5)

Only `SUPERVISOR` and `ADMIN` see full contact details (`canSeeContacts: true`). For everyone else, mask on the server, never only in the browser:

- phone: `+233•••••1773` (keep the last 4; `maskPhone` in rules);
- email: `•••`;
- student ID: `•••195` (keep the last 3);
- a representative's phone: same as the student's phone.

The release desk does not need the full number. The one-time code goes to the number on file, and the screen only shows where it went (masked).

---

## 3. Endpoints

All endpoints are under `/api-storage` unless marked *public*.

The shapes are the TypeScript types in `src/services/storageService.ts` and `src/utils/storageRules.ts`. The tables name them; section 4 lists their fields.

### 3.1 Me, dashboard, lookup

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/me` | | `StorageMe` |
| GET | `/dashboard` | `?facilityId` (optional: all of the user's facilities) | `Dashboard` |
| GET | `/lookup` | `?q&facilityId` | `LookupResult` |
| GET | `/customers` | `?q` (phone, name or student ID; at least 3 characters) | `Customer[]` (masked per 2.4) |

**`GET /me`** returns:
- `roles`;
- `facilities` (active only);
- `canSeeContacts`;
- `org: { id, name, products, logoUrl }`.

The frontend calls it once per sign-in to build the menu.

**`GET /lookup`** is behind every scan box. `q` is whatever was scanned or typed. Parse it with `parseScan` from rules, then match in this order:

1. **Item.** Either the `c=` token of a scan link or an `sq_` token, or an item ref. Return `match: "ITEM"`, the `item` and its booking. An item at another facility gives **403**.
2. **Location.** An `sl_` token, or a location `code` (case-insensitive). Return `match: "LOCATION"` and the `location` with its `itemCount`.
3. **Booking ref.** Return `match: "BOOKING"`.
4. **Phone.** Normalise to `+233…`. Return `match: "CUSTOMER"` and all of that customer's bookings. Audit it as `LOOKUP_PHONE` with the masked number.
5. **Anything else.** Match a student ID exactly, a name (contains, case-insensitive) or part of a booking ref. Return `match: "CUSTOMER"`, or `"NONE"`.

Fewer than 3 characters gives **400** `{ q: "Type at least 3 characters." }`. Audit every item lookup (`LOOKUP`) (FR-014, SRS 8.4).

**`GET /dashboard`** returns:
- **`kpis`** (`StorageKpis`):
  - `held`: items in a held status, i.e. `HELD` in rules;
  - `receivedToday`, `releasedToday`;
  - `readyForCollection`;
  - `dueSoon`: bookings due today or within `reminderDaysBefore`;
  - `overdue`;
  - `uncollected`: past `abandonedAfterDays`;
  - `onHold`, `missing`, `damaged`;
  - `incompleteIntake`: items with no location, no overall photo, no seal where required, or no label printed;
  - `openExceptions`;
  - `pendingOverrides`: requested by someone else, so ones the user could decide;
  - `capacity`: the sum of storable locations' capacities, or null.
- **`byLocation`**: every storable location with `items` and `capacity`.
- **`recentMovements`**: the last 15 custody events, each with its `itemRef`.
- **`dueBookings`**: open bookings that are due soon, due today, overdue or uncollected, most urgent first.
- **`incomplete`**: `{ itemId, ref, bookingRef, missing: ["location", "photo", …] }`.

### 3.2 Bookings (intake)

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/bookings` | `?facilityId&status&due&q&page` | `{ items: Booking[], total }` (20 per page) |
| GET | `/bookings/{id}` | | `BookingDetail` |
| POST | `/bookings` | `NewBooking` | `BookingDetail` |
| PUT | `/bookings/{id}` | `{ dueAt?, notes?, customer? }` | `BookingDetail` |
| POST | `/bookings/{id}/cancel` | `{ reason }` | `BookingDetail` |
| POST | `/bookings/{id}/receipt/send` | `{}` | `{ sentTo }` (masked) |
| POST | `/bookings/{id}/payments` | `{ amount, method, reference?, note?, overrideId? }` | `Payment` |

**List filters.**
- `status`: a booking status, or `OPEN` meaning `ACTIVE` or `PART_RELEASED`.
- `due`: `soon`, `overdue` or `abandoned`, worked out with `dueStateOf`.
- `q`: matches ref, name, phone or student ID.

**`POST /bookings`** creates the booking, the customer (or links `customerId`), every item, and their first custody events. All of it is one transaction.

- **Idempotency.** `idempotencyKey` is required. The same key from the same organisation returns the **same** booking with 200 and does nothing else. A double tap or a dropped connection never makes two bookings.
- **Checks** (400 with dotted field errors). Use `customerProblems`, `itemProblems`, `consentProblems` and `duplicateSeals`:
  - Customer: name, valid Ghana phone, email format.
  - At least one item.
  - Per item:
    - category, size and description of at least 5 characters;
    - at least `policy.minPhotos` photos, at least one of kind `OVERALL`;
    - a seal number when `policy.sealRequired`;
    - a chosen `locationId` must be in this facility, storable, active and not full.
  - Seal numbers are unique within the booking and among held items at the facility (`items.N.sealNumber`).
  - Consent:
    - `prohibitedDeclared`;
    - `acceptedAt` set;
    - `termsVersion` equals the facility's current version, otherwise error `consent.termsVersion`: "The terms changed. Show the student the new terms."
    - `typedName` equals the customer's name (case-insensitive) unless `method` is `STUDENT_LINK` (BR-10).
  - `dueAt` is in the future.
  - Payment: `reference` is required for `MOMO` and `CARD`.
- **Photos.** Every `photoId` must have been uploaded by this organisation (section 3.5) and not already used on another item.
- **What it creates:**
  - The booking, with `status: ACTIVE`, `startAt: now`, a new `receiptToken`, and `baseFee` from the policy (`baseFeeOf`).
  - Items with refs and `qrToken`s. Status is `IN_STORAGE` if a location was chosen, else `RECEIVED`. `receivedById` is the current user.
  - Events for each item, in order: `BOOKED`, `RECEIVED`, a `PHOTO_ADDED` per photo, and `PLACED` if a location was chosen (BR-01, BR-02, FR-011).
  - The payment, if one was sent.
  - An `INTAKE` receipt.
  - If `policy.notifyOnIntake`, an SMS to the student with the receipt link `{web origin}/s/{receiptToken}`.
  - Audit `BOOKING_CREATED`.
- A customer is found by phone within the organisation. A returning student (same phone) reuses the record. Update their details only when they're given.

**`PUT /bookings/{id}`.**
- Changing `dueAt` re-works fees and due state.
- Changing customer details writes a `DETAILS_EDITED` event on each item, with what changed (old and new values in `note`).
- Never change items here.

**Cancel.**
- Only possible while every item is still `EXPECTED` or `DECLINED`. Otherwise **409** "Items from this booking are in storage. Release or decline them instead of cancelling."
- A reason is required (at least 5 characters).

**Fees** (BR-12, all from the facility policy):
- `baseFee`: from `feeMode`, which is `NONE`, `FLAT_PER_ITEM` × items, or `BY_SIZE` (the sum of `sizeFees`).
- `lateFee`: `lateFeePerDay` × held items × days late after `graceDays`, computed when read (`lateFeeOf`).
- `feesDue = baseFee + lateFee`; `paid` is the sum of payments (refunds count negative).

**Payments.**
- `amount` is greater than 0.
- `method` is one of `CASH`, `MOMO`, `CARD`, `WAIVER` or `REFUND`.
- `WAIVER` and `REFUND` are for supervisors only (**403** "Only a supervisor can waive or refund fees."). They need a `note` of at least 10 characters. A non-supervisor asks for a `WAIVE_FEES` override first, and sends its `overrideId`.
- Audit every payment.

**Booking status.** Derive it, don't store it by hand (`bookingStatusOf`):
- `CANCELLED` if cancelled;
- `CLOSED` when every item is `RELEASED` or `DECLINED` (BR-11);
- `PART_RELEASED` when some are;
- otherwise `ACTIVE`.

### 3.3 Items

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/items` | `?facilityId&status&locationId&q&incomplete&page&size` | `{ items: Item[], total }` |
| GET | `/items/{id}` | | `Item & { events: CustodyEvent[] }` |
| POST | `/items/{id}/receive` | `{ condition, photoIds, sealNumber? }` | `Item` |
| POST | `/items/{id}/move` | `{ toLocationId, scannedCode?, note?, countId? }` | `Item` |
| POST | `/items/{id}/status` | `{ status, reason, overrideId? }` | `Item` |
| POST | `/items/{id}/photos` | `{ photoId }` | `Item` |
| POST | `/items/{id}/corrections` | `{ eventId, note, locationId? }` | `CustodyEvent` |
| POST | `/items/{id}/reverse-release` | `{ reason, overrideId }` | `Item` |
| POST | `/labels/printed` | `{ itemIds }` | `{ count }` |

**List.**
- `size` defaults to 50. Exports ask for up to **5000**; reject more.
- `incomplete=true` returns only items listed in the dashboard's `incomplete`.
- `locationId` includes every location under it.

**Receive** (an `EXPECTED` item, pre-booked online in a later release). It moves to `RECEIVED` and needs the same photo and seal checks as intake.

**Move** (BR-03, BR-04, FR-010). Use `moveProblems`:
- The item must be held and not `MISSING`.
- The destination is in the same facility, storable (`SHELF` or `BAY`), active, not the current location, and not full.
- **`scannedCode`.** When sent, it must equal the destination's `qrToken` (after `parseScan`) or its `code`. Otherwise **400** `{ toLocationId: "The scanned location doesn't match the one chosen." }`. This catches a storekeeper choosing one shelf and placing the item on another.
- Move problems are returned as 400 on `toLocationId`.
- **Effect:**
  - set `locationId`;
  - `RECEIVED` becomes `IN_STORAGE`;
  - write `PLACED` (first time) or `MOVED`, with `fromLocationId`, `toLocationId` and `note`.
- **There is no other way to change an item's location.** No PUT on items (BR-04).

**Status** (FR-011).
- Only the transitions in `MANUAL_TRANSITIONS` are allowed. Anything else is **409**.
- **Supervisor needed** (`statusChangeNeedsSupervisor`): lifting `ON_HOLD` and declining. If the user isn't a supervisor, they need an approved `LIFT_HOLD` override for this item, otherwise **403**.
- An item with an open exception can't be changed here (**409**). Resolve the exception instead.
- A `reason` is required (at least 5 characters).
- Writes `STATUS_CHANGED` with `fromStatus` and `toStatus`.
- Statuses set by other flows (`MISSING`, `DAMAGED_REVIEW`, `RELEASED`) can't be set here.

**Corrections** (BR-08).
- **Never** edit or delete a custody event.
- A correction adds a new `CORRECTION` event, with `correctsEventId` and a `note` of at least 10 characters.
- If the wrong event was a location, `locationId` sets the item's real location in the same transaction.
- Events have no PUT or DELETE. Enforce this in the database too (no UPDATE or DELETE grants on the events table).

**Reverse a release.**
- Only for a `RELEASED` item, and only with an approved `REVERSE_RELEASE` override that names it.
- The item goes back to `RECEIVED` (with no location), with a `RELEASE_REVERSED` event.
- The override becomes `USED`.

**Labels printed.** Sets `labelPrintedAt` and writes `LABEL_PRINTED` for each item.

### 3.4 Collection (release)

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/bookings/{id}/authorisations` | `{ name, phone, idType?, idLast4, relationship?, itemIds, validFrom, validUntil, source }` | `Authorisation` |
| POST | `/authorisations/{id}/revoke` | `{ reason }` | `Authorisation` |
| POST | `/bookings/{id}/release/otp` | `{}` | `{ sentTo, expiresAt }` |
| POST | `/bookings/{id}/release` | `ReleaseInput` | `{ receipt: Receipt, booking: BookingDetail }` |

**Authorisations** (BR-06, FR-016). Use `authorisationProblems`:
- name, phone, the last 4 characters of their ID;
- valid until after valid from, in the future, at most 60 days.

`source` says how the student authorised: `STAFF_WITH_OWNER`, `WRITTEN_LETTER` or (later) `STUDENT_LINK`. An empty `itemIds` covers every item.

**One-time code.**
- 6 random digits.
- Stored **hashed**.
- Valid for **10 minutes**.
- At most **5 wrong tries**, then **429** "Too many wrong codes. Send a new code."
- One send per minute, otherwise **429**.
- Sent by SMS **only to the phone on the booking's customer record**, never to a number typed at the counter.
- Returns the masked number.
- A new send replaces the old code.

**`POST /bookings/{id}/release`** (FR-015 to FR-017, BR-05 to BR-07, BR-09). Run the checks in this order:

1. **Items.** Every `itemId` is in this booking, otherwise 400.
2. **Override.** If `overrideId` is sent, it must be an `APPROVED` override of kind `RELEASE` that covers all these items. Otherwise **409** "That approval isn't valid any more."
3. **Blocks** (`itemReleaseBlocks`). Return **409** with the item ref and reason for any item that:
   - is already `RELEASED` (FR-017);
   - is `DECLINED`;
   - is in a blocked status (`ON_HOLD`, `MISSING`, `DAMAGED_REVIEW`, `EXPECTED`, `MOVEMENT_PENDING`) (BR-09);
   - was received by this same user when `separateIntakeAndRelease` is on and the user isn't a supervisor.

   An approved override lifts holds and the separation rule. It **never** allows releasing an item that is `RELEASED`, `DECLINED` or `MISSING`.
4. **Code.** If `otpRequired`, check it (section above). A wrong code gives 400 `{ otp: "Wrong code. 3 tries left." }`.
5. **The rest** (`releaseProblems`, 400 with fields):
   - Representative: `allowRepresentatives` is on, the authorisation is valid now and covers these items, and `idLast4` matches it.
   - `idChecked` if `idCheckRequired`.
   - Payment: if `payBeforeRelease`, `paid >= feesDue`, or an override.
   - **Every item** has a check with `photoMatches` and `conditionMatches` true, and `sealMatches` true where the item has a seal. A mismatch must go to an exception, not through release (BR-07), unless there's an override.
   - `acknowledgement.typedName` equals the collector's name and `acceptedAt` is set.

   Work out `paymentSettled` on the server; don't trust the browser's value.
6. **Effect** (all in one transaction):
   - Each item becomes `RELEASED`, with `releasedAt` set, `releasedToName` (the student or the representative), and its location cleared.
   - Write a `RELEASED` event whose note records the collector type, "code verified", the ID type checked and the override id.
   - The override becomes `USED`.
   - Delete the code.
   - Create a `RELEASE` receipt and send it by SMS.
   - Audit `RELEASE`.

**Race safety.** Two desks releasing the same item at the same moment must not both succeed. Lock the item rows (`SELECT … FOR UPDATE`) or use a version column, and re-check the status inside the transaction.

### 3.5 Photos (SRS 6.2)

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/photos` | multipart: `file`, `kind` | `PhotoRef & { url }` |
| GET | `/photos/{id}/link` | | `{ url, expiresAt }` |

- The frontend shrinks photos to at most 1600 px JPEG before upload. Reject anything over **5 MB**, or anything that isn't `image/jpeg`, `image/png` or `image/webp`.
- Store photos in a **private** bucket. Never return a permanent public URL.
- `url` is a signed link that expires in **10 minutes or less** (the sample uses 5). The frontend asks for a new one when needed.
- Strip location (GPS) EXIF data.
- Record `takenAt` (server time), `takenById`, `takenByName`, `kind` and the organisation.
- A photo can only be linked from this organisation.

### 3.6 Overrides (supervisor approvals)

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/overrides` | `?status&facilityId` | `Override[]` (newest first) |
| POST | `/overrides` | `{ kind, bookingId?, itemIds, reason }` | `Override` |
| POST | `/overrides/{id}/decision` | `{ approve, note }` | `Override` |

- `kind` is one of:
  - `RELEASE`: release despite a hold, check or unpaid fee;
  - `REVERSE_RELEASE`;
  - `LIFT_HOLD`;
  - `WAIVE_FEES`;
  - `DELETE_REQUEST`: a student's data-deletion request (SRS 8.6), handled by an admin.
- `reason` must be at least 15 characters (`overrideReasonProblem`).
- **A supervisor's own request is approved at once.** It is recorded with them as both requester and approver, and audited as such.
- A non-supervisor's request is `PENDING` until a supervisor at that facility decides.
- Only a supervisor decides (**403** otherwise), and only a `PENDING` request (**409** "This request was already decided.").
- **Nobody may decide their own request:** **403** "Someone else must approve your own request."
- A `note` of at least 5 characters is required on a rejection.
- An approved override is single-use. It becomes `USED` when the action it allows happens.
- Suggested: approvals expire after **24 hours** unused. The sample backend doesn't expire them.
- Audit every request and decision.

### 3.7 Exceptions (incidents)

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/incidents` | `?facilityId&status&category` (`status=ACTIVE` means OPEN or INVESTIGATING) | `Incident[]` |
| GET | `/incidents/{id}` | | `Incident` |
| POST | `/incidents` | `{ category, description, itemIds, bookingId?, evidencePhotoIds }` | `Incident` |
| POST | `/incidents/{id}/actions` | `{ note, evidencePhotoIds?, status?: "INVESTIGATING" }` | `Incident` |
| POST | `/incidents/{id}/resolve` | `{ resolution, itemStatus, locationId? }` | `Incident` |

**Open** (FR-019, BR-07). Use `incidentProblems`:
- a category;
- a description of at least 10 characters;
- at least one item, or a booking.

The server also checks:
- All items are from the same booking.
- An item with an open exception gets **409**: "… already has an open exception. Add to that one instead."
- Evidence photos are optional. The screen asks for them on damage and seal problems.

Then:
- `ref` is `EX-{4-digit sequence}`, per organisation.
- `severity` comes from `incidentSeverity`.
- Each item moves to `INCIDENT_ITEM_STATUS[category]`:
  - `DAMAGE` → `DAMAGED_REVIEW`;
  - `MISSING` → `MISSING`;
  - seal, wrong item, disputed collection, location mismatch and prohibited item → `ON_HOLD`.
- The item stores `holdReason` and `openIncidentId`.
- Write `EXCEPTION_OPENED`.
- Notify the facility's supervisors (in-app; SMS for `HIGH`).

**Resolve** (supervisor). Use `resolutionProblems`:
- a resolution of at least 10 characters;
- `itemStatus` from `RESOLUTION_ITEM_STATUSES`;
- a location when the item goes back into storage.

Then:
- Items move to that status, with `EXCEPTION_RESOLVED`. The hold is cleared.
- Status becomes `RESOLVED`.
- An admin can later set `CLOSED`.

### 3.8 Stock counts (FR-022)

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/counts` | `?facilityId` | `CountSession[]` |
| POST | `/counts` | `{ facilityId, locationIds }` | `CountSession` |
| GET | `/counts/{id}` | | `CountSession` |
| POST | `/counts/{id}/scan` | `{ code, locationId }` | `CountSession & { last: { ref, note } }` |
| POST | `/counts/{id}/finish` | `{}` | `CountSession` with `report` |

**Start.**
- The scope is the chosen locations and everything under them.
- `expected` is the number of held items recorded there when the count starts. Keep that snapshot.
- At least one location, all in this facility (400 otherwise).
- Suggested: only one open count covering a location at a time (**409**). The sample backend doesn't check this yet.

**Scan.**
- `code` is any item code (`parseScan`); `locationId` is the shelf being counted.
- A second scan of the same item updates its found location.
- `last.note` explains anything odd, e.g.:
  - "Recorded on Shelf 2, found on Shelf 3";
  - "Released on 12 Dec, shouldn't be here";
  - "Not in this count".
- Write a `COUNTED` event.

**Finish.** Compare with `countDiscrepancies` to produce the report:
- `matched`;
- `missing`: expected but not scanned;
- `misplaced`: scanned on a different shelf in scope;
- `unexpected`: scanned but released, from another location, or another facility.

**Finishing changes nothing automatically.** Staff move misplaced items and open exceptions themselves.

### 3.9 Reports, exports, audit

| Method | Path | Query / body | Returns |
|---|---|---|---|
| GET | `/reports/{kind}` | `?facilityId&from&to` | `ReportResult` (`columns`, `rows`, `summary`) |
| POST | `/exports` | `{ report, facilityId?, from?, to?, rows }` | `{ allowed }` |
| GET | `/audit` | `?from&to&actor&action&page` | `{ items: AuditEntry[], total }` (50 per page) |

Report kinds:
- `reconciliation`: items held now, by location and status (ignores dates);
- `custody`: events in the period;
- `exceptions`;
- `occupancy`: by location, fill against capacity;
- `revenue`: fees and payments by method.

The frontend draws the tables and the CSV from `columns` and `rows`, so new columns need no frontend change.

**Exports** (FR-026). The frontend calls `POST /exports` **before** every CSV download. Refuse with 403 if the user can't export. Record who exported what, which period and how many rows. The frontend also guards CSVs against formula injection.

**Audit log** (FR-020, SRS 8.4). Record at least:
- sign-ins;
- lookups (item and phone);
- booking created, edited and cancelled;
- payments;
- status changes;
- overrides (requested and decided);
- releases and reversals;
- authorisations (added and revoked);
- exports;
- changes to rules, locations, facilities and staff (old → new);
- the code being sent.

Each entry has `at`, `actorName`, `action`, `target`, `detail` and the IP. The audit log is append-only.

### 3.10 Setup: facilities, rules, locations

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/facilities` | | `Facility[]` |
| POST / PUT | `/facilities` · `/facilities/{id}` | `Facility` without `id` | `Facility` |
| GET | `/facilities/{id}/policy` | | `StoragePolicy` |
| PUT | `/facilities/{id}/policy` | `StoragePolicy` | `StoragePolicy` |
| GET | `/facilities/{id}/locations` | | `StorageLocation[]` (with `itemCount`) |
| POST / PUT | `/locations` · `/locations/{id}` | `{ facilityId, parentId, kind, name, code, capacity, active? }` | `StorageLocation` |

**Facilities** (admin only).
- `code` is 2 to 6 letters or numbers and unique in the organisation. It starts every item ref, so it shouldn't change once items exist.
- A new facility gets `DEFAULT_POLICY`.

**Rules.**
- Check with `policyProblems`.
- **Changing `termsText` or the prohibited list must change `termsVersion`.** Then a booking made with the old version is refused (section 3.2), and every booking keeps the version the student accepted.
- Audit the old → new values.

**Locations** (FR-010). Use `locationProblems`:
- A child kind must be allowed under its parent (`CHILD_KINDS`):
  - top level: zone or room;
  - zone: room, rack or bay;
  - room: rack or bay;
  - rack: shelf.
- Only shelves and bays hold items (`isStorable`).
- `code` is 1 to 20 letters, numbers or dashes, unique in the facility.
- `capacity` is a whole number from 1 to 10,000, or empty (no limit). It can't go below what the location holds now.
- A location can't be deactivated while it holds items (**409**), and can't move to another parent.
- Never delete a location; deactivate it.
- A new location gets a `qrToken`.

### 3.11 Staff

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/staff` | | `StaffMember[]` |
| POST / PUT | `/staff` · `/staff/{id}` | `{ name, phone, email?, roles, facilityIds, active? }` | `StaffMember` |

Admin only.

**Adding a phone number:**
- If it already belongs to a ParcelFlow user in this company, give that user storage roles (`source: "PARCELFLOW"`).
- Otherwise create a new user with platform role `STORAGE`, send them an invite SMS to set a password, and set `source: "STORAGE"`.

**Rules:**
- At least one role.
- An admin can't remove their own `ADMIN` role, and the organisation always keeps at least one active admin (**409**).
- Deactivating someone blocks sign-in at once. It never deletes them, because their names stay in history.

**MFA.** `mfaEnabled` shows whether they use a second factor. SRS 8.1 asks for it on admin and supervisor accounts; see decisions (section 7).

### 3.12 Student receipt (*public*, no token)

| Method | Path | Returns |
|---|---|---|
| GET | `/api-storage/public/receipts/{token}` | `PublicReceipt` |

This is what the student opens from the SMS or the QR at intake (`/s/{token}`). It returns **only**:
- the facility's name, address, phone and opening hours;
- the student's **first name**;
- the booking ref and status;
- the start and due dates;
- items: ref, category, description, status, and a short-lived photo link (overall photo only);
- fees due and paid;
- the terms version and acceptance time;
- authorisations: name, valid until, revoked;
- a `collectionNote` (what to bring, from the policy).

It must **not** return:
- staff names;
- locations or shelf paths;
- phone numbers, student IDs or emails;
- internal notes;
- other students.

Also:
- Rate-limit by IP.
- An unknown token gives 404.
- The token stops working **90 days after the booking closes** (decision 7).

---

## 4. Data (field lists)

Full shapes are in `src/services/storageService.ts`. The main ones are below.

**`Item`**
- Identity: `id`, `ref`, `bookingId`, `bookingRef`, `facilityId`, `customerName`.
- Description: `category`, `description`, `size`, `colour?`, `brand?`, `sealNumber?`.
- Condition: `condition { grade, flags[], padlocked, notes? }`.
- Photos: `photos: PhotoRef[]`.
- Status: `status`, `locationId`, `locationPath?` (e.g. "Zone A › Room A1 › Rack 2 › Shelf 3"), `holdReason?`.
- `qrToken`.
- Receiving: `receivedAt?`, `receivedById?`, `receivedByName?`.
- Release: `releasedAt?`, `releasedToName?`.
- Other: `labelPrintedAt?`, `dueAt?`, `openIncidentId?`.

**`Booking`**
- Identity: `id`, `ref`, `facilityId`, `customer`, `status`.
- Counts: `itemCount`, `heldCount`, `releasedCount`.
- Dates: `startAt`, `dueAt`, `createdAt`, `createdByName`.
- Consent: `consent { termsVersion, acceptedAt, method, prohibitedDeclared, typedName }`.
- Money: `feesDue`, `paid`, `lateFee`.
- Other: `notes?`, `receiptToken`.

**`BookingDetail`** is `Booking` plus `items`, `events`, `authorisations`, `payments`, `incidents` and `receipts`.

**`CustodyEvent`**
- `id`, `itemId`, `bookingId`, `type`, `at`, `byId`, `byName`.
- Changes: `fromLocationId?`, `toLocationId?`, `fromStatus?`, `toStatus?`.
- `note?`, `correctsEventId?`, `deviceId?`.

Event types:
- intake: `BOOKED`, `RECEIVED`, `PHOTO_ADDED`, `LABEL_PRINTED`;
- location: `PLACED`, `MOVED`;
- status: `STATUS_CHANGED`, `COUNTED`;
- exceptions: `EXCEPTION_OPENED`, `EXCEPTION_RESOLVED`;
- release: `RELEASED`, `RELEASE_REVERSED`;
- fixes: `CORRECTION`, `DETAILS_EDITED`.

Every event also records the facility (FR-012).

**`StoragePolicy`** (per facility)
- Terms: `termsVersion`, `termsText`, `prohibitedItems[]`.
- Intake: `sealRequired`, `minPhotos`.
- Collection: `otpRequired`, `idCheckRequired`, `allowRepresentatives`, `separateIntakeAndRelease`, `payBeforeRelease`.
- Fees: `feeMode`, `flatFee`, `sizeFees { SMALL, MEDIUM, LARGE, XL }`, `lateFeePerDay`, `graceDays`.
- Dates: `defaultStorageDays`, `abandonedAfterDays`.
- Notifications: `notifyOnIntake`, `reminderDaysBefore`.
- Privacy: `maskContacts`.

**Item statuses** (SRS Appendix A):
- `EXPECTED`, `RECEIVED`, `IN_STORAGE`;
- `MOVEMENT_PENDING`, `READY_FOR_COLLECTION`;
- `ON_HOLD`, `MISSING`, `DAMAGED_REVIEW`;
- `RELEASED`, `DECLINED`.

The held, blocked and terminal groups are in rules (`HELD`, `BLOCKED_FOR_RELEASE`, `TERMINAL`).

**Suggested tables:**
- `storage_facility`, `storage_policy` (versioned), `storage_location`;
- `storage_customer`, `storage_booking`, `storage_item`;
- `storage_photo`, `storage_item_photo`;
- `storage_event` (**append-only**);
- `storage_authorisation`, `storage_otp`;
- `storage_payment`, `storage_receipt`;
- `storage_incident`, `storage_incident_action`;
- `storage_override`;
- `storage_count`, `storage_count_scan`;
- `storage_staff_role`;
- `storage_audit` (append-only);
- `storage_idempotency`.

Every table carries `company_id`. **Every query filters by the caller's company**, so organisations never see each other's data.

---

## 5. Notifications (FR-023)

SMS goes through the company's existing SMS sender:

| When | To | Text (example) |
|---|---|---|
| Booking created (if `notifyOnIntake`) | Student | "Campus Store: 3 items stored, ref SH-2026-00471. Collect by 20 Jan. Your receipt: {link}" |
| `reminderDaysBefore` days before due, and on the due date | Student | "Reminder: collect your 3 items (SH-2026-00471) by Fri 20 Jan at Legon Hall Storage." |
| Overdue (day 1, then weekly) | Student | "Your items are overdue. Late fees of GHS 5.00 per item per day apply from 23 Jan." |
| Collection code | Student | "Your collection code is 482913. Only give it to the person collecting for you. It expires in 10 minutes." |
| Items released | Student | "3 items from SH-2026-00471 were collected by Mavis Owusu at 14:05. Not you? Call 0302 500 100." |
| High-severity exception, override waiting | Supervisors | In-app; SMS for HIGH |

Run the reminder and overdue jobs once a day per facility timezone.

---

## 6. Build order

Matches SRS 13.4:

1. **MVP / pilot**
   - products on login and sign-up, `/me`, staff roles;
   - facilities, locations, rules;
   - photos;
   - bookings (create, read, list), items, move, labels;
   - lookup;
   - release with code;
   - authorisations, incidents, overrides;
   - dashboard, receipts, the public receipt;
   - audit.
2. **Release 1.1**
   - reminders and overdue SMS;
   - stock counts;
   - reports and exports;
   - payments with waivers and refunds;
   - corrections and reverse release.
3. **Release 2**
   - online pre-booking (`EXPECTED` items, `receive`);
   - authorisation from the student link (`source: STUDENT_LINK`);
   - a payment gateway;
   - institution integrations.

---

## 7. Decisions needed from the product owner (SRS 13.3)

The frontend makes each of these a setting where it can, so the answers mostly change settings, not code. The sample backend uses the defaults shown.

| Decision | What the frontend does now | Default |
|---|---|---|
| Operating model | Per facility: institution, provider or joint | Joint |
| Student identity | Staff check a photo ID by hand; ID type and last 4 for representatives | ID check on |
| Student access | No account; a private receipt link (`/s/{token}`), code at collection | Link + code |
| Collection check | Code to the registered phone, plus photo ID | Both on |
| Representatives | Authorised by the student at the desk or by letter; up to 60 days; ID last 4 must match | Allowed |
| Item acceptance | Prohibited list per facility, shown and confirmed at intake | Sample list |
| Seals | Per facility: required or optional | Optional (Legon), required (Unity) |
| Payments | Recorded at the desk (cash, MoMo, card); no gateway yet | Pay before release |
| Notifications | SMS through the existing sender | On |
| Offline mode | **Not built.** Intake needs a connection; a draft survives a page reload | — |
| Retention | Not enforced yet: how long to keep photos, customer details, events and audit after a booking closes, and when the receipt link stops working | Proposed: 90 days for the link |
| MFA for supervisors and admins | Shown on the Staff page; not enforced | Off |
| Branding and ownership | Uses the company's branding settings | — |

---

## 8. Test checklist for the backend

- [ ] A storage-only sign-up returns `products: ["STORAGE"]` at login, and the admin lands on the storage dashboard.
- [ ] A user with no storage role gets 403 on every endpoint. A user from another company can't read any id.
- [ ] Intake: the same `idempotencyKey` twice makes one booking.
- [ ] Intake rejects:
  - [ ] missing photos;
  - [ ] a missing seal where required;
  - [ ] old terms;
  - [ ] a typed name that doesn't match.
- [ ] Moving with a `scannedCode` for a different shelf gives 400 on `toLocationId`. A full shelf is refused.
- [ ] Release refuses:
  - [ ] a wrong code (tries count down, then 429);
  - [ ] an expired code;
  - [ ] items on hold;
  - [ ] an item already released, even with an override;
  - [ ] self-release when separation is on;
  - [ ] an unpaid balance;
  - [ ] a representative with an expired or revoked authorisation, or the wrong ID digits.
- [ ] Two simultaneous releases of one item: exactly one succeeds.
- [ ] A supervisor can't approve their own pending request. An approval can be used only once.
- [ ] Events can't be updated or deleted. A correction adds an event.
- [ ] An auditor can read and export but not write. Every export is in the audit log.
- [ ] Non-supervisors see masked phones and student IDs in every response.
- [ ] The public receipt hides staff names, shelves, phones and IDs. Unknown tokens give 404.
- [ ] Photo links expire. There is no public bucket.
