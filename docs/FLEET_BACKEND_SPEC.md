# Fleet, rider operations and rider app: backend requirements

For the backend developer. These endpoints back the new **Fleet & Riders** screens (manager and admin) and the **My bike** tab in the rider app, built from SOP Volume 7 (Fleet & Rider Operations). **Part L** covers the new **ParcelFlow Rider Android app** (CORS, phone GPS, push notifications); its CORS change is needed before the app can log in at all. The frontend is finished and runs on sample data (`npm run dev:mock`); it switches to the real backend as soon as these endpoints exist. Shapes below are exactly what the frontend sends and reads (`src/services/fleetService.ts`, `src/utils/fleetRules.ts`). The sample backend in `src/mocks/fleetMock.ts` shows every rule working and can be read as a reference implementation.

**Conventions (same as the rest of the API):**
- Times are epoch milliseconds. Money is GHS as a number. Distances are km.
- Responses may be wrapped as `{ success, message, data }`; the frontend unwraps it.
- **400** with `data` = `{ field: "message" }` puts messages under the form fields. **403** and **409** show `message` to the user, so write it for a person ("Check the vehicle in before sending it to the workshop.").
- **404** on any fleet endpoint is shown as "Fleet records aren't available on the server yet." Don't return 404 for an empty list; return `[]`.
- Every write records who did it and when (`…ByName`, `…At`) from the token, never from the body.

---

## Part A: Scopes, roles and permissions (required)

Three base paths with identical shapes:

| Role | Base path | Sees |
|---|---|---|
| MANAGER (branch manager) | `/api-frontdesk/fleet` | Their own station only. Ignore any `officeId` sent. |
| ADMIN, SUPERADMIN | `/api-admin/fleet` | All stations; optional `?officeId=` filters to one. |
| RIDER | `/api-rider/fleet` | Only their own vehicle, inspections, defects and incidents. |

Actions only an admin can take (return **403** to a manager):
- Save fleet rules (`PUT /settings`).
- Approve or reject a repair quote **above** `repairApprovalLimit`.
- Approve or reject a disposal.

Everything else on the manager list is allowed for MANAGER and ADMIN. A vehicle belongs to one station (`officeId`); a manager can only read and change vehicles, riders and records of their station. The only cross-station action is a **transfer**, which the receiving station signs for.

---

## Part B: Settings and uploads (required)

### `GET /settings`, `PUT /settings` (admin only for PUT)

One record per company.

```json
{
  "inspectionPolicy": "BLOCK",
  "repairApprovalLimit": 500,
  "expiryReminderDays": 30,
  "defaultServiceIntervalKm": 3000,
  "defaultServiceIntervalDays": 90,
  "afterHoursStart": "20:00",
  "afterHoursEnd": "06:00",
  "fuelVarianceThresholdPct": 25
}
```

- Return these defaults when nothing is saved yet.
- `inspectionPolicy`: `BLOCK` or `WARN` (see Part E). `afterHours*` are `HH:mm` station local time (Africa/Accra); the window can run past midnight.
- Validate: limit ≥ 0, days ≥ 1, intervals > 0, times as `HH:mm`, threshold 1–100. Return 400 with field errors.
- Readable by RIDER too (the rider app reads `inspectionPolicy` and `expiryReminderDays` through `/today`).

### `POST /uploads` (all three scopes)

Multipart, field `file`. Images (jpeg, png, webp, heic) and PDF, up to 8 MB. Returns `{ "url": "https://…" }`. Used for inspection photos, damage photos, receipts, quotes, invoices, scanned documents and disposal evidence. URLs must be readable by logged-in staff of the same company (signed URLs are fine if they last long enough to view a record later; otherwise serve through an authenticated endpoint).

---

## Part C: Vehicles, documents, transfers, disposal (required)

### Vehicle

```ts
{
  id, assetId,                 // assetId e.g. "MM-MC-001", unique per company, set by the user
  type: "MOTORCYCLE" | "TRICYCLE" | "VAN" | "CAR",
  make, model, year?, colour?, plateNumber,   // plateNumber unique
  chassisNumber?, engineNumber?,
  acquiredOn?, purchasePrice?, ownership?: "OWNED" | "FINANCED" | "LEASED", financier?,
  officeId, officeName,
  status: "ACTIVE" | "RESTRICTED" | "IN_REPAIR" | "OUT_OF_SERVICE" | "IN_TRANSIT" | "PENDING_DISPOSAL" | "DISPOSED",
  statusReason?,
  trackerId?, trackerImei?,     // TracksolidPro device, stored only (see Part J)
  odometerKm,                   // latest known reading, never goes down
  lastServiceKm?, lastServiceAt?, serviceIntervalKm?, serviceIntervalDays?,
  expectedLifeKm?, expectedLifeMonths?,
  defaultRiderId?, defaultRiderName?,     // usual rider (not custody)
  currentRiderId?, currentRiderName?,     // from the open check-out
  photos?: string[], notes?,
  docsBlocking: DocType[],      // required docs expired or missing, computed (Part C docs)
  createdAt, updatedAt
}
```

| Endpoint | Notes |
|---|---|
| `GET /vehicles?status&q&officeId` | `q` matches assetId, plate, make, model. Exclude `DISPOSED` unless `status=DISPOSED`. |
| `GET /vehicles/{id}` | Returns `VehicleDetail`: `{ vehicle, documents, inspections, checkouts, defects, workOrders, fuel, incidents, transfers, disposal, events }`. Lists newest first; the last 50 of each is enough. |
| `POST /vehicles` | Body: vehicle fields without computed ones. New vehicles start `ACTIVE` (then shown as blocked until documents are added). 400 on duplicate assetId/plate. |
| `PUT /vehicles/{id}` | Partial update. 400 if `odometerKm` is lower than the current reading. 400 if `officeId` changes ("Move a vehicle to another station with a transfer"). |
| `POST /vehicles/{id}/status` `{status, reason}` | Reason required. Allowed targets: ACTIVE, RESTRICTED, IN_REPAIR, OUT_OF_SERVICE. **409** going to ACTIVE while `docsBlocking` is not empty, or while a defect with disposition REMOVE_FROM_SERVICE is not CLOSED. 400 for IN_TRANSIT / PENDING_DISPOSAL / DISPOSED (those come from transfer and disposal). |

`events` (`{at, kind, text, byName}`) is a per-vehicle history log written by every action in this document: status changes, check-out/in, inspections, defects, work orders, transfers, fuel, incidents, documents, disposal. Kinds used: `STATUS`, `CHECKOUT`, `INSPECTION`, `DEFECT`, `WORK_ORDER`, `TRANSFER`, `FUEL`, `INCIDENT`, `DOCUMENT`, `DISPOSAL`.

### Documents

```ts
{ id, ownerType: "VEHICLE" | "RIDER", ownerId, ownerName,
  docType: "INSURANCE" | "ROADWORTHY" | "REGISTRATION" | "DRIVING_LICENCE" | "OTHER",
  number?, issuedOn?, expiresOn?,      // no expiresOn = doesn't expire
  fileUrl?, verifiedByName, verifiedAt,
  replacedById? }                      // set on the old one when renewed
```

- `GET /documents?ownerType&ownerId&expiringWithinDays&officeId` — current (not replaced) documents unless `ownerId` is given, then include history. Rider documents belong to the rider's station.
- `POST /documents` with optional `replacesId`: renewing keeps the old document and sets its `replacedById`. Never delete documents.
- **Required documents:** a VEHICLE needs INSURANCE, ROADWORTHY, REGISTRATION; a RIDER needs DRIVING_LICENCE. A document is EXPIRED when `expiresOn < now`, EXPIRING within `expiryReminderDays`, MISSING when there's no current one.
- `docsBlocking` on a vehicle = required vehicle docs that are EXPIRED or MISSING.

**Nightly job (required):**
1. Any `ACTIVE` vehicle whose `docsBlocking` is not empty → `OUT_OF_SERVICE`, reason "Documents expired or missing", with an event.
2. Reminders at `expiryReminderDays`, 7 and 1 day before expiry and on the day: SMS to the branch manager (and to the rider for their licence), using the existing SMS service.

### Transfers

```ts
{ id, vehicleId, assetId, fromOfficeId, fromOfficeName, toOfficeId, toOfficeName,
  reason, transporterName?, odometerKm, fuelLevel, condition?, accessories?,
  status: "IN_TRANSIT" | "RECEIVED" | "REJECTED" | "CANCELLED",
  sentAt, sentByName, receivedAt?, receivedByName?, receiveNote?, discrepancy? }
```
`fuelLevel` everywhere is `"EMPTY" | "QUARTER" | "HALF" | "THREE_QUARTER" | "FULL"`.

- `GET /transfers?status&officeId` — for a manager: transfers from **or** to their station.
- `POST /transfers` `{vehicleId, toOfficeId, reason, transporterName?, odometerKm, fuelLevel, condition?, accessories?}` — 400 if the same station or no reason; 409 if the vehicle is checked out. Vehicle → `IN_TRANSIT`.
- `POST /transfers/{id}/receive` `{accept, odometerKm, note?, discrepancy?}` — only the receiving station (403 otherwise; admin may). 409 if not IN_TRANSIT. Accept: vehicle moves to `toOfficeId`, status back to ACTIVE (or OUT_OF_SERVICE if docs block), odometer updated. Reject: vehicle stays at the sender, back to its previous status. A `discrepancy` text creates an OPEN defect (category BODY, severity MEDIUM, source MANAGER) on the vehicle.

### Disposal

```ts
{ vehicleId, reason: "UNSAFE" | "UNECONOMIC_REPAIR" | "OBSOLETE" | "ACCIDENT_WRITE_OFF" | "SALE" | "OTHER",
  method: "SALE" | "WRITE_OFF" | "SCRAP" | "RETURN_TO_LESSOR",
  proceeds?, buyer?, notes?, brandingRemoved, trackerRemoved, documentsRetained, evidenceUrl?,
  status: "PENDING_APPROVAL" | "APPROVED" | "REJECTED", requestedByName, requestedAt, approvedByName?, approvedAt? }
```

- `POST /vehicles/{id}/disposal` — 409 if checked out. Vehicle → `PENDING_DISPOSAL`.
- `POST /vehicles/{id}/disposal/decision` `{approve, note}` — **admin only**. Approve → `DISPOSED` (kept for history, hidden from lists). Reject → back to `OUT_OF_SERVICE`.

---

## Part D: Daily inspection, readiness, check-out and check-in (required)

### Inspection

```ts
{ id, vehicleId, assetId, riderId, riderName, officeId, at,
  odometerKm, fuelLevel,
  items: { key, result: "OK" | "MONITOR" | "FAIL" | "NA", note?, photoUrl? }[],
  readiness: { ppe, fit, phone, box_secure, load_ok, weather? : boolean },
  notes?,
  disposition: "PASS" | "PASS_WITH_MONITORING" | "DO_NOT_DISPATCH",
  status: "SUBMITTED" | "VERIFIED" | "REJECTED",
  verifiedByName?, verifiedAt?, verifierNote?, defectIds? }
```

The checklist (SOP Appendix A) is 32 items. The server must check the same list; copy it from `INSPECTION_SECTIONS` in `src/utils/fleetRules.ts`:

| Item keys | Rule |
|---|---|
| `tyre_front`, `tyre_rear`, `tread`, `wheels`, `brake_front`, `brake_rear`, `steering`, `throttle`, `carrier`, `helmet` | **Critical** |
| `clutch`, `chain`, `waterproof`, `rain_gear` | May be `NA` |
| `visible_damage`, `plate`, `docs_on_board`, `licence_on_person`, `branding`, `headlight`, `brake_light`, `indicators`, `horn`, `dashboard`, `oil`, `engine`, `suspension`, `exhaust`, `box`, `box_lock`, `reflectors`, `vest` | Normal |

**Rider submits:** `POST /api-rider/fleet/inspections` `{vehicleId, odometerKm, fuelLevel, items, readiness, notes?}`
- 400 unless every item is present; `NA` only on the allowed items; a `note` on every FAIL/MONITOR; a `photoUrl` on every **critical FAIL**.
- 400 if `odometerKm` < the vehicle's reading. 409 if the vehicle is checked out to another rider.
- Readiness: `ppe`, `fit`, `phone`, `box_secure`, `load_ok` must all be true (400 otherwise).
- **Compute `disposition` on the server** (don't trust the client): any critical FAIL → DO_NOT_DISPATCH; else any FAIL or MONITOR → PASS_WITH_MONITORING; else PASS.
- Create one defect (source INSPECTION) per FAIL/MONITOR item: category from the item (brakes → BRAKES, tyres/wheels → TYRES, steering → STEERING, headlight/indicators/horn/dashboard → ELECTRICAL, oil/engine → ENGINE, chain → CHAIN, suspension → SUSPENSION, carrier/box → DELIVERY_BOX, else OTHER); severity CRITICAL for critical FAIL, HIGH for other FAIL, LOW for MONITOR. Don't create a duplicate if the same item already has an OPEN defect on that vehicle.
- Status SUBMITTED. Update the vehicle odometer. A rider may submit again the same day (the latest one counts).

**Manager:** `GET /inspections?date=YYYY-MM-DD&vehicleId&riderId&status&officeId`, and `POST /inspections/{id}/verify` `{approve, note}`
- 409 if not SUBMITTED; note required to reject.
- Verifying a DO_NOT_DISPATCH inspection sets the vehicle `OUT_OF_SERVICE` ("Failed daily inspection").

### Readiness: `GET /readiness?officeId`

One row per **active rider** of the station, for **today in Africa/Accra**:

```ts
{ riderId, riderName, phoneNumber,
  vehicleId, assetId, vehicleStatus,          // the vehicle checked out to them, else their usual vehicle
  inspection: { id, disposition, status, at } | null,    // today's latest
  checkout: { id, outAt, afterHoursApproved } | null,     // open check-out
  licence: { expiresOn } | null,              // current DRIVING_LICENCE
  vehicleDocsBlocking: DocType[] }
```

The frontend turns this into ready/blocked using `evaluateReadiness` in `fleetRules.ts`. The server must use **the same rule** for the assignment gate below. A rider is **ready** only when **all** of these hold:
1. they have a vehicle, and it is ACTIVE or RESTRICTED;
2. today's inspection exists, is VERIFIED, and is not DO_NOT_DISPATCH;
3. the vehicle is checked out to them now;
4. their driving licence is on file and not expired;
5. the vehicle has no blocking documents.

Warnings, not blockers: PASS_WITH_MONITORING; licence expiring within `expiryReminderDays`.

### Assignment gate (required, changes an existing endpoint)

On the existing **assign parcels to rider** endpoint (`/api-frontdesk/assign-parcels` and any admin equivalent):
- If `inspectionPolicy = BLOCK` and the rider isn't ready → **409** `"<Rider name> can't take parcels yet: <blockers joined by '; '>."` and assign nothing.
- If `WARN` → allow (the frontend has already asked the manager to confirm). Record a `fleetOverride: true` flag on the assignment for audit if you can.
- Also apply this to re-assignment endpoints, **except** the incident handover in Part F (a rescue rider is still checked for readiness, but the original rider isn't).

### Check-out: `POST /checkouts`

Body: `{vehicleId, riderId, inspectionId?, odometerKm, fuelLevel, condition?, keysIssued, equipment: string[], afterHoursApproved, afterHoursReason?, override?}`

Checks, in order:
1. **409** vehicle already has an open check-out; **409** rider already has one ("riders can't swap vehicles informally").
2. **409** vehicle status not ACTIVE/RESTRICTED; **409** vehicle `docsBlocking` not empty.
3. **400** `odometerKm` < vehicle reading.
4. If now (Africa/Accra) is inside the after-hours window: `afterHoursApproved` must be true and `afterHoursReason` given (400 field errors).
5. Readiness of the rider, **ignoring** item 3 (the check-out is what's being created): if not ready, BLOCK → **409** "Can't check out: …"; WARN → require `override` text (400 `{override: …}`), store it.

Creates `{…, status: "OUT", outAt, outOdometerKm, outFuelLevel, outCondition, issuedByName}`. Updates the vehicle odometer and `currentRider*`.

`GET /checkouts?date&status&officeId&vehicleId`.

### Check-in: `POST /checkouts/{id}/return`

Body: `{odometerKm, fuelLevel, condition?, keysReturned, newDamage?: {category, severity, description} | null}`
- 409 if already returned; 400 if odometer < the check-out reading.
- Sets `status: RETURNED`, `in*` fields, `receivedByName`. Clears `currentRider*`.
- `newDamage` creates a defect (source CHECK_IN, reported by the manager, against the rider).
- `keysReturned: false` must be visible on the record (the key register on the Today tab lists them).

**Nightly:** check-outs still OUT at end of day are left open but listed; nothing automatic.

---

## Part E: Defects and repair work orders (required)

### Defect

```ts
{ id, ref,                       // "DF-0001", sequential per company
  vehicleId, assetId, reportedById, reportedByName, reportedAt,
  source: "INSPECTION" | "RIDER_REPORT" | "MANAGER" | "INCIDENT" | "CHECK_IN",
  category: "BRAKES" | "TYRES" | "STEERING" | "ELECTRICAL" | "ENGINE" | "CHAIN" | "SUSPENSION" | "STRUCTURE" | "BODY" | "DELIVERY_BOX" | "TRACKER" | "OTHER",
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL",
  description, photos?,
  disposition?: "CONTINUE_MONITOR" | "RESTRICTED" | "REMOVE_FROM_SERVICE", dispositionByName?, dispositionNote?,
  status: "OPEN" | "IN_REPAIR" | "FIXED" | "CLOSED",
  workOrderId?, closedAt?, closeNote?,
  repeatOfId? }                  // same vehicle + category closed in the last 60 days
```

| Endpoint | Rule |
|---|---|
| `GET /defects?status&vehicleId&officeId` | Rider scope: defects on their vehicles that they reported. |
| `POST /defects` `{vehicleId, category, severity, description, photos?}` | Rider and manager. Description required. Set `repeatOfId` if a defect of the same vehicle and category was closed in the last 60 days. A rider report with severity CRITICAL sets the vehicle OUT_OF_SERVICE straight away. |
| `POST /defects/{id}/disposition` `{disposition, severity, note?}` | **409** unless REMOVE_FROM_SERVICE when severity is CRITICAL, or HIGH in BRAKES/TYRES/STEERING/STRUCTURE. REMOVE_FROM_SERVICE → vehicle OUT_OF_SERVICE; RESTRICTED → vehicle RESTRICTED (if it was ACTIVE). |
| `POST /defects/{id}/close` `{note}` | **409** if it has a work order that isn't VERIFIED ("a defect is closed with repair evidence, not deleted"). Without a work order, note required for REMOVE_FROM_SERVICE defects. Never delete defects. |

### Work order

```ts
{ id, ref,                       // "WO-0001"
  vehicleId, assetId, kind: "PREVENTIVE" | "REPAIR" | "ACCIDENT", defectIds: string[],
  description, vendorName?, vendorPhone?, quoteAmount?, quoteUrl?, emergency?,
  status: "REQUESTED" | "AWAITING_APPROVAL" | "APPROVED" | "REJECTED" | "AT_WORKSHOP" | "DONE" | "VERIFIED" | "CANCELLED",
  needsAdminApproval,            // quoteAmount > repairApprovalLimit
  approvedByName?, approvedAt?, rejectionReason?,
  sentAt?, returnedAt?,
  parts?: { name, qty, unitCost }[], labourCost?, totalCost?, invoiceUrl?, warrantyUntil?,
  odometerKm?, verifiedByName?, verifiedAt?, verificationNote?, createdAt, createdByName }
```

State machine (409 "Work order WO-… is <status>." for anything else):

| Endpoint | From → to |
|---|---|
| `POST /work-orders` `{vehicleId, kind, defectIds, description, vendorName?, vendorPhone?, quoteAmount?, quoteUrl?, emergency?}` | new → REQUESTED, or AWAITING_APPROVAL if a quote is given. Linked defects get `workOrderId`. |
| `POST /work-orders/{id}/quote` `{vendorName, vendorPhone?, quoteAmount, quoteUrl?}` | REQUESTED / AWAITING_APPROVAL / REJECTED → AWAITING_APPROVAL. Sets `needsAdminApproval`. |
| `POST /work-orders/{id}/decision` `{approve, reason?}` | AWAITING_APPROVAL → APPROVED / REJECTED. **403 for a manager when `needsAdminApproval`**. Reason required to reject. |
| `POST /work-orders/{id}/send` `{odometerKm}` | APPROVED → AT_WORKSHOP. **409 if the vehicle is checked out.** Vehicle → IN_REPAIR; defects → IN_REPAIR. |
| `POST /work-orders/{id}/complete` `{parts, labourCost, invoiceUrl?, warrantyUntil?, odometerKm}` | AT_WORKSHOP → DONE. `totalCost` = Σ qty×unitCost + labourCost (server computes). |
| `POST /work-orders/{id}/verify` `{ok, note}` | DONE → VERIFIED, or back to AT_WORKSHOP when `ok:false`. On VERIFIED: update odometer; PREVENTIVE sets `lastServiceKm/At`; close linked defects ("Repaired under WO-…"); vehicle → ACTIVE if no REMOVE_FROM_SERVICE defect is still open and docs don't block, else OUT_OF_SERVICE with the reason. |
| `POST /work-orders/{id}/cancel` `{reason}` | REQUESTED / AWAITING_APPROVAL / APPROVED / REJECTED → CANCELLED. Linked defects stay open. |

`emergency: true` (roadside repair) may be recorded straight at AT_WORKSHOP or DONE by the manager even above the limit, but must still show as `needsAdminApproval` until an admin approves after the fact. *(Optional; the frontend currently uses the normal flow.)*

Notify admins (SMS or in-app) when a work order is waiting for admin approval.

**Service due** is computed on the frontend from `lastServiceKm/At`, the vehicle's interval (else the default from settings) and `odometerKm`. Nothing more needed from the server.

---

## Part F: Incidents and parcel handover (required)

```ts
{ id, ref,                       // "IN-0001"
  type: "BREAKDOWN" | "ACCIDENT" | "THEFT" | "NEAR_MISS" | "OTHER",
  vehicleId?, assetId?, riderId?, riderName?, officeId, at,
  latitude?, longitude?, locationText?, description,
  injuries?, emergencyCalled?, policeReported?, policeRef?, insuranceRef?, thirdParties?, witnesses?, photos?,
  parcelsOnBoard: { assignmentId, parcelId, receiverName?, amount? }[],
  cashOnHand?,
  status: "OPEN" | "HANDOVER_DONE" | "UNDER_REVIEW" | "CLOSED",
  handover?: { toRiderId, toRiderName, parcelIds, cashAmount, at, byName, note? },
  workOrderId?, outcome?, lessons?, closedAt?, closedByName?, reportedByName }
```

| Endpoint | Rule |
|---|---|
| `GET /incidents?status&type&officeId`, `GET /incidents/{id}` | Rider scope: their own. |
| `POST /incidents` | Rider or manager. Description required. A rider's report defaults `riderId` and `vehicleId` to the rider and their checked-out vehicle. BREAKDOWN / ACCIDENT / THEFT → vehicle OUT_OF_SERVICE and an OPEN defect (source INCIDENT, severity HIGH; for THEFT, no defect). **Notify the branch manager immediately** by SMS with rider, type, location link. |
| `parcelsOnBoard` | While OPEN, computed live from the rider's active assignments (not DELIVERED/RETURNED/CANCELLED); after handover, the stored snapshot. |
| `POST /incidents/{id}/handover` `{toRiderId, assignmentIds, cashAmount, note?}` | 409 if not OPEN. Rescue rider must be a different active rider of the station. **Moves the listed assignments to the rescue rider** (same as reassigning; keep the original rider in the assignment history), records cash handed over, status → HANDOVER_DONE. Check the rescue rider's readiness as in the assignment gate. |
| `PUT /incidents/{id}` `{policeRef?, insuranceRef?, status?, note?}` | 409 if CLOSED. `status` may be set to UNDER_REVIEW. |
| `POST /incidents/{id}/close` `{outcome, lessons?}` | Outcome required. **409 if still OPEN with parcels on board** ("Hand over or account for the rider's parcels first."). |

Cash handed over should feed the existing driver-money reconciliation: the rescue rider now owes `cashAmount`, the original rider's balance goes down by the same. If that's a larger change, record it now and do the ledger move in a second step; tell us which.

---

## Part G: Fuel per vehicle (required)

```ts
{ id, vehicleId, assetId, riderId?, riderName?, at, litres, amount, odometerKm,
  station?, paymentMethod?, receiptUrl?, fullTank? }
```

- `GET /fuel?vehicleId&from&to&officeId`, `POST /fuel` (body as above plus optional `fuelRequestId`).
- 400 if litres ≤ 0, amount ≤ 0, or odometer lower than the vehicle's last fill-up. Update the vehicle odometer.
- **Change to the existing fuel request flow:** when a rider's fuel request is paid, it must carry `vehicleId`, `odometerKm` and a receipt photo, and create a fuel entry (pass `fuelRequestId` to link them). Until then, managers enter fill-ups on the Fuel tab.
- Consumption (km/l, flags against `fuelVarianceThresholdPct`, cost per km) is computed on the frontend.

---

## Part H: Reports (required)

### `GET /dashboard?from&to&officeId`

```ts
{ from, to,
  kpi: { activeVehicles, availableVehicles, requiredInspections, completedInspections,
         servicesScheduled, servicesOnTime, breakdowns, accidents, distanceKm,
         maintenanceCost, fuelCost, downtimeHours, vehicleDaysUsed, vehicleDaysAvailable,
         defectsRepaired, repeatDefects },
  vehicles: { vehicleId, assetId, officeName, purchasePrice, distanceKm, fuelCost, maintenanceCost,
              repairCost12m, breakdowns90d, repeatDefects, downtimeHours, daysUsed }[] }
```

Definitions (for the period, non-disposed vehicles):
- `activeVehicles`: not DISPOSED. `availableVehicles`: ACTIVE or RESTRICTED now.
- `requiredInspections`: Σ over riders of days they had a check-out; `completedInspections`: those days with an inspection submitted before check-out.
- `servicesScheduled`: preventive services that fell due in the period; `servicesOnTime`: done within 10% of the km interval or 7 days of the date.
- `breakdowns`, `accidents`: incidents of that type. `distanceKm`: Σ (check-in − check-out odometer).
- `maintenanceCost`: Σ `totalCost` of work orders VERIFIED in the period. `fuelCost`: Σ fuel `amount`.
- `downtimeHours`: Σ hours vehicles spent OUT_OF_SERVICE or IN_REPAIR (from the status events).
- `vehicleDaysUsed`: Σ over vehicles of days with ≥ 1 check-out; `vehicleDaysAvailable`: active vehicles × days.
- `defectsRepaired`: defects closed; `repeatDefects`: of those, with `repeatOfId`.
- Per vehicle: same figures, plus `repairCost12m` (last 12 months, not the period) and `breakdowns90d` (last 90 days).

### `GET /riders/performance?from&to&officeId`

One row per rider, **raw counts only** (the frontend computes the score):

```ts
{ riderId, riderName, assigned, delivered, onTime, cashExpected, cashShort,
  complaints, accidents, nearMisses, seriousHabits, minorHabits, workingDays,
  inspectionsDone, defectsReported, defectsHidden, fuelFlags, fuelFills, shiftsLate, shifts }
```

- `assigned` / `delivered`: from assignments. `cashExpected` / `cashShort`: from driver money reconciliation.
- `onTime`, `complaints`, `shiftsLate`, `shifts`: **return `null`** until those are tracked (the score leaves them out). See the client document.
- `seriousHabits` / `minorHabits`: observations in the period (SPEEDING, PHONE_WHILE_MOVING, UNSAFE_OVERTAKING, NO_PPE, IGNORING_DEFECTS, UNREPORTED_DAMAGE, UNAUTHORISED_USE, TRACKER_TAMPERING are serious; OVERLOADING, BOX_UNSECURED are minor).
- `defectsHidden`: CHECK_IN defects found on vehicles the rider had. `fuelFlags`: their fill-ups flagged by the consumption rule (server may approximate; return 0 if not computed).

### Observations (coaching log)

- `GET /riders/observations?riderId&officeId`
- `POST /riders/{riderId}/observations` `{habit, note, action: "COACHED" | "WARNING" | "DISCIPLINE" | "NOT_DISPATCHED", at}` — note required. Manager/admin only.

---

## Part I: Rider app (required)

| Endpoint | Returns |
|---|---|
| `GET /api-rider/fleet/today` | `{ rider: {id, name}, vehicle, available, lastOdometerKm, inspection, checkout, licence, openDefects, settings: {inspectionPolicy, expiryReminderDays} }`. `vehicle` = checked-out vehicle, else their usual one. `available` = station vehicles that are ACTIVE/RESTRICTED and not checked out (so a rider without a usual vehicle can pick one to inspect). `inspection` = today's latest. |
| `POST /api-rider/fleet/inspections` | Part D. |
| `POST /api-rider/fleet/defects`, `GET …/defects` | Part E. |
| `POST /api-rider/fleet/incidents`, `GET …/incidents` | Part F. |
| `POST /api-rider/fleet/uploads` | Part B. |
| `GET /api-rider/fleet/settings` | Part B (read only). |

---

## Part J: TracksolidPro (plan, waiting on the client)

For now the backend only **stores** `trackerId` and `trackerImei` on the vehicle. When the client gives Jimi IoT Open API access (app key and secret, see the client document), add:
- a scheduled pull of mileage per device → fill `odometerKm` and `distanceKm` instead of hand-entered readings;
- alarms (overspeed, power cut, geofence, movement in the after-hours window) → create observations (TRACKER_TAMPERING, SPEEDING) or incidents for the manager to review;
- `lastSeenAt`, `lastLat/Lng`, `online` on the vehicle for the overview.

Keep the app key server-side. Nothing in the frontend calls Jimi directly.

---

## Part K: Audit and data rules (required)

- Never hard-delete vehicles, documents, inspections, check-outs, defects, work orders, incidents, fuel entries or observations. Cancel or close them with a reason.
- Every write stores the user id and name from the token and a timestamp, and adds a vehicle event (Part C).
- Sequential refs per company: `DF-`, `WO-`, `IN-`, 4 digits.
- "Today" and the after-hours window are always Africa/Accra local time.
- Riders can only reach their own records; managers only their station's (return 403, or 404 for ids of other stations).

---

## Part L: ParcelFlow Rider Android app (required)

The rider screens now also ship as an Android app (`docs/RIDER_APP.md`). It calls the same `/api-rider/…` and fleet endpoints as the web rider app, plus the three items below. A test APK is built by GitHub on every push (Actions → **Android rider app** → Artifacts).

### L1. CORS (urgent: without it the app can't log in)

The app's pages are served from **`https://localhost`**, so every request from the app carries `Origin: https://localhost`.
- Allow this origin on **all** APIs riders use (login and token refresh, `/api-rider/…`, `/api/offices/…`, the fleet endpoints), including the `OPTIONS` preflight.
- Allowed headers: `Authorization`, `Content-Type`, `ngrok-skip-browser-warning`. Methods: GET, POST, PUT, DELETE, OPTIONS.
- Add `capacitor://localhost` as well, for a later iPhone version.
- Do this on the test backend first (the test APK points there), then production.

### L2. Phone locations: `POST /api-rider/locations`

```json
{ "points": [
  { "lat": 5.6037, "lng": -0.1870, "accuracy": 12, "speed": 23.4, "heading": 270, "at": 1764849600000 }
] }
```

- Up to 200 points per call, oldest first. `accuracy` metres, `speed` km/h, `heading` degrees (both may be null), `at` epoch ms = the phone's fix time. The rider comes from the token.
- Return 200 or 204. The app keeps points on the phone and resends after any failure, so **ignore duplicates** (same rider and `at`).
- Return 400 only for a malformed batch (the app drops that batch). Until the endpoint exists the app gets 404 and keeps retrying every 5 minutes, so nothing is lost.
- Points can arrive hours late after time without signal: store and order by `at`, not arrival time. Reject points with `at` more than 7 days old or in the future (more than 5 minutes ahead).
- The app only sends points while the rider is **Online**, has **deliveries in hand**, and has agreed to the in-app explanation. Keep them 90 days, like tracker data.

**Use them alongside the bike tracker:**
- `GET /api-admin/riders/location` (and the manager's rider map): return the newest of tracker and phone position, with `source: "TRACKER" | "PHONE"`. Riders with no tracker, who get 422 today, get their phone position instead.
- `GET /api-admin/riders/track` and the off-route / off-task checks: use phone points for any period where the tracker has none.
- Fleet distance (Part H): prefer the tracker; fall back to phone points only for a check-out with no tracker data.

### L3. Push notifications: devices and sending

**Devices**
- `POST /api-rider/devices` `{ "token": "<FCM token>", "platform": "android", "appVersion": "1.0.0" }` — store per rider (a rider can have more than one phone). If the token already belongs to another rider, move it to this one.
- `DELETE /api-rider/devices/{token}` — called on logout.
- Delete a token when Firebase reports it as unregistered or invalid.

**Sending** — use the Firebase Admin SDK (HTTP v1) with a service account key from the client's Firebase project, kept on the server only. Each message has a title, a body and `data.route` (must start with `/rider/`; tapping the notification opens that screen):

| Event | Title / body | `data.route` |
|---|---|---|
| Parcels assigned to the rider | "New deliveries" / "3 parcels from Osu station" | `/rider/dashboard` |
| Parcel moved away from the rider (reassigned, cancelled, incident handover) | "Delivery changed" / "Parcel PF… was moved to another rider" | `/rider/dashboard` |
| Payout made to the rider | "Payment sent" / "GHS 120.00" | `/rider/earnings` |
| Fuel request approved or rejected | "Fuel request approved" | `/rider/fuel-request` |
| Inspection rejected, or the rider's vehicle taken off the road (Parts D, E) | "Your bike can't go out" / the reason | `/rider/vehicle` |
| Document expiry reminder for the rider's licence (Part C nightly job) | "Your driving licence expires in 7 days" | `/rider/vehicle` |

Push replaces the SMS for riders who have a registered phone; keep SMS for riders without one.

---

## Checklist

- [ ] Part A: three scopes and the admin-only actions
- [ ] Part B: settings, uploads
- [ ] Part C: vehicles, events, documents, nightly expiry job and reminders, transfers, disposal
- [ ] Part D: inspections (server-side disposition and checks), readiness, check-out/in
- [ ] Part D: **assignment gate on assign-parcels** (409 under BLOCK)
- [ ] Part E: defects, work-order state machine with the approval limit
- [ ] Part F: incidents, SMS to manager, parcel and cash handover
- [ ] Part G: fuel per vehicle, fuel requests carry vehicle and odometer
- [ ] Part H: dashboard and rider performance figures, observations
- [ ] Part I: rider endpoints
- [ ] Part K: audit, no deletes, refs, Accra time
- [ ] Part L1: **CORS for `https://localhost`** (test backend first)
- [ ] Part L2: `POST /api-rider/locations`, and phone positions in rider location, track and off-route checks
- [ ] Part L3: device registration and push notifications (once the client's Firebase project exists)
- [ ] Part J later, once TracksolidPro access is confirmed

**Testing against the frontend:** run `npm run dev:mock` to see the expected behaviour, then point the app at the test backend. Demo logins in sample mode: manager 0200000002, admin 0200000001, rider 0200000005 (any password).
