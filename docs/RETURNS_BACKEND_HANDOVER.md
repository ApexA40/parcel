# Return to sender: what the app needs from the backend

For the backend developer. The frontend is finished on sample data. The page stays hidden until these endpoints exist; then set `VITE_RETURNS=true` in the build.

## 1. Two kinds of return

| | Back at the station (exists today) | Back to the sender (new) |
|---|---|---|
| When | The rider didn't meet the recipient | The parcel isn't going to the recipient any more |
| Recorded as | `returned: true` after `PUT /api-rider/.../status` with `RETURNED` | A `ParcelReturn` record |
| What next | Call again, assign again | Travel back, hand to the sender |

**Nothing changes for the first kind.** Please don't reuse `returned` for the second: rider reports count it as a failed delivery.

## 2. The steps

| Route | Steps |
|---|---|
| `STATION` | `WAITING_TO_LEAVE` → `ON_THE_WAY` → `READY_FOR_SENDER` → `HANDED_OVER` |
| `DRIVER` (straight to the sender) | `WAITING_TO_LEAVE` → `ON_THE_WAY` → `HANDED_OVER` |
| `COLLECT_HERE` (sender comes to this station) | `READY_FOR_SENDER` → `HANDED_OVER` |

A return can be `CANCELLED` only while the parcel is still at the station that started it.

- The station that started the return does `send` and `cancel`. On `DRIVER` and `COLLECT_HERE` it also does `hand-over`.
- On `STATION`, the receiving station does `arrive` and `hand-over`.

`returnActions()` in `src/utils/returnRules.ts` is this table in code. Port it as it is.

## 3. Endpoints

All under `/api-frontdesk/returns`, for `FRONTDESK` and `MANAGER`. The station comes from the login token.

| Endpoint | Does |
|---|---|
| `GET /candidates` | Parcels at this station that may have to go back: failed deliveries (`why: NOT_DELIVERED`, `detail` = the rider's reason) and parcels the recipient refused on a contact centre call (`why: REFUSED`). Leave out delivered, assigned and already returning parcels. |
| `GET /` | Returns that start at or go to this station, newest first. |
| `POST /` | Starts one. Body: `parcelId, reason, note?, route, toOfficeId?, senderName, senderPhoneNumber`. Also saves the sender's name and phone on the parcel. |
| `POST /{id}/send` | `driverName, driverPhoneNumber, vehicleNumber` |
| `POST /{id}/arrive` | No body |
| `POST /{id}/hand-over` | `collectedByName, collectedByPhone` |
| `POST /{id}/cancel` | `reason` |

Every `POST` returns the `ParcelReturn`. Its fields, and `ReturnCandidate`, are in `src/utils/returnRules.ts`.

**Errors:** 400 with `{ message, data: { field: "problem" } }` for a bad form, 404 for an unknown parcel or return, 409 when the step isn't allowed now. The app shows `message` as it is.

## 4. On the parcel

Add `returnToSender: { returnId, status }` wherever a parcel is returned, including `GET /api-user/parcel-search`, `GET /api-user/customer-links/{token}` and `/api-tracking`. Use `null` when there is no return or it was cancelled. Keep it after `HANDED_OVER`.

## 5. Rules the server must enforce

While `returnToSender` is set:

1. `POST /assign-parcels` and `POST /parcel/picked-up` answer 409.
2. `GET /parcels/home-delivery` leaves the parcel out.
3. A customer's delivery booking for it is refused.
4. The parcel never becomes `delivered`. A return is not a delivery in any report.

When a return starts, close the parcel's open contact centre tasks for the recipient. The sample data doesn't do this.

## 6. Money

- **The sender pays nothing** (decided 22 Dec 2026). The company absorbs the trip back, the inbound fee and storage. Record no payment, and keep it out of the counter cash-up.
- **The driver who brought the parcel in** is still owed the inbound fee: the driver fee line becomes `READY` at `HANDED_OVER`, with `readyReason: "RETURNED_TO_SENDER"`. This is our reading of "the company absorbs the inbound fee". It replaces `NOT_PAYABLE` (handoff M3) for these parcels only. **Please confirm with the business before building it.**
- **Paying the driver who takes the parcel back** isn't recorded by the app yet.

## 7. How to check

`npm run dev:mock`, log in as 0200000003 with any password, open **Returns**. The sample backend is `src/mocks/returnsMock.ts`; `src/mocks/returnsMock.test.ts` holds acceptance checks for you.
