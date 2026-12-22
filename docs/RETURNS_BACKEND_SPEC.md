# Return parcels: backend spec

For the backend developer. This spec covers the server side of the Returns page (`/parcel/returns` and `/delivery/returns`). Start with [RETURNS_BACKEND_HANDOVER.md](RETURNS_BACKEND_HANDOVER.md), which gives the order of work.

**Reference implementation.** `src/mocks/returnsMock.ts`. When this document and that file disagree, tell us, so we can fix the wrong one. Section 10 lists what the sample backend leaves out.

---

## 1. Basics

**Base path.** `/api-frontdesk/returns`, with a Bearer token.

**Who.** `FRONTDESK` and `MANAGER`. Only `MANAGER` can set a return fee (section 9). The station always comes from the token, never from the request. Anyone else gets 403.

**Responses.** Return the record itself, or the usual `{ success, message, data }` envelope. The app accepts both.

**Errors.** The app shows `message` to staff word for word, so write it for a person.

| Code | When | Body |
|---|---|---|
| 400 | A form field is wrong | `{ message, data: { field: "problem" } }`; each problem shows under its field |
| 404 | The parcel or return doesn't exist, or isn't this station's | `{ message }` |
| 403 | Someone other than a manager sets a fee | `{ message }` |
| 409 | The step isn't allowed now | `{ message }` |

**Time.** Timestamps are epoch milliseconds.

## 2. Records

### 2.1 `ParcelReturn`

| Field | Type | Notes |
|---|---|---|
| `id` | string | |
| `parcelId` | string | At most one open return per parcel |
| `status` | see section 3 | |
| `route` | `STATION`, `DRIVER`, `COLLECT_HERE` | How it goes back |
| `reason` | string | One of `RETURN_REASONS` in `returnRules.ts` |
| `note` | string or null | Required when `reason` is `Other` |
| `fromOfficeId`, `fromOfficeName` | string | The station that started it |
| `toOfficeId`, `toOfficeName` | string or null | Only for `STATION` |
| `senderName`, `senderPhoneNumber` | string | As confirmed when the return started |
| `receiverName`, `parcelDescription` | string or null | Copied from the parcel |
| `driverName`, `driverPhoneNumber`, `vehicleNumber` | string or null | Set by `send` |
| `startedAt`, `startedByName` | | |
| `sentAt`, `arrivedAt`, `closedAt` | number or null | `closedAt` is set on hand-over and on cancel |
| `senderTextedAt` | number or null | When the "ready to collect" text went out (section 8) |
| `returnFee` | number | What the sender pays at handover, in GHS. Copied from the setting when the return starts. 0 means free |
| `feePaid` | number or null | What they paid. `null` until handover, or when the fee is 0 |
| `collectedByName` | string or null | Who took it. Store their phone too |
| `cancelReason` | string or null | |
| `history` | list of `{ at, action, byName }` | Oldest first. `action`: `START`, `SEND`, `ARRIVE`, `HAND_OVER`, `CANCEL` |

`history` is the audit trail. Never edit or delete an entry.

### 2.2 `ReturnCandidate`: a parcel that may have to go back

`parcelId`, `senderName`, `senderPhoneNumber`, `receiverName`, `recieverPhoneNumber` (spelled as on the parcel), `parcelDescription`, `shelfName`, `homeDelivery`, and:

| Field | Notes |
|---|---|
| `why` | `NOT_DELIVERED`: a rider brought it back. `REFUSED`: the recipient told the contact centre they don't want it. `REFUSED` wins if both apply |
| `detail` | The rider's `returnReason`, or what the recipient said |
| `since` | When that happened |

### 2.3 On the parcel

`returnToSender: { returnId, status }`, or `null` when there is no return or it was cancelled. Keep it after `HANDED_OVER`.

Add it to:
- the `/api-frontdesk`, `/api-admin` and `/api-call-center` parcel lists;
- `GET /api-user/parcel-search` and `GET /api-user/customer-links/{token}`;
- `GET /api-tracking/{id}/track`.

The customer endpoints need only these two fields. Don't send the sender's phone or the driver to the recipient.

## 3. Statuses and steps

| Route | Path |
|---|---|
| `STATION` | `WAITING_TO_LEAVE`, `ON_THE_WAY`, `READY_FOR_SENDER`, `HANDED_OVER` |
| `DRIVER` | `WAITING_TO_LEAVE`, `ON_THE_WAY`, `HANDED_OVER` |
| `COLLECT_HERE` | `READY_FOR_SENDER`, `HANDED_OVER` |

| Step | From status | Who | To status |
|---|---|---|---|
| `send` | `WAITING_TO_LEAVE` | Starting station | `ON_THE_WAY` |
| `arrive` | `ON_THE_WAY`, route `STATION` | Receiving station | `READY_FOR_SENDER` |
| `hand-over` | `READY_FOR_SENDER`, route `STATION` | Receiving station | `HANDED_OVER` |
| `hand-over` | `ON_THE_WAY`, route `DRIVER` | Starting station | `HANDED_OVER` |
| `hand-over` | `READY_FOR_SENDER`, route `COLLECT_HERE` | Starting station | `HANDED_OVER` |
| `cancel` | `WAITING_TO_LEAVE`, or `READY_FOR_SENDER` on `COLLECT_HERE` | Starting station | `CANCELLED` |

Anything else: 409, "This return has moved on. Refresh to see where it is."

## 4. Endpoints

### `GET /returns/candidates`
Parcels at the caller's station that were not delivered or were refused, oldest first. Leave out parcels that are delivered, collected, with a rider, or already going back.

### `POST /returns/candidates/{parcelId}/deliver-again`
The recipient still wants it. Clear the parcel's `returned` flag and any refusal, so a home-delivery parcel shows in `GET /parcels/home-delivery` again. **Don't change the failed assignment**: it stays in the rider's record. 409 if the parcel can't be returned (section 5) or has nothing to clear.

### `GET /returns`
Returns that start at, or go to, the caller's station, newest first. Return every open one, and those closed in the last 90 days. The app doesn't page yet.

### `POST /returns`

| Field | Rule |
|---|---|
| `parcelId` | At the caller's station, and returnable (section 5) |
| `reason` | Required |
| `note` | Required when `reason` is `Other` |
| `route` | Required |
| `toOfficeId` | Required for `STATION`, and not the caller's own station |
| `senderName`, `senderPhoneNumber` | Required. Save them on the parcel too: staff often correct them here |
| `returnFee` | Optional, 0 or more. **Managers only**: 403 from anyone else. When it is missing, copy the station's fee |

Starts as `READY_FOR_SENDER` for `COLLECT_HERE`, otherwise `WAITING_TO_LEAVE`.

### `POST /returns/{id}/send`
`driverName`, `driverPhoneNumber`, `vehicleNumber`, all required.

### `POST /returns/{id}/arrive`
No fields.

### `POST /returns/{id}/hand-over`
`collectedByName`, `collectedByPhone`, both required. When the return has a fee, also the payment (section 9).

### `POST /returns/{id}/cancel`
`reason`, required. Set the parcel's `returnToSender` to `null`. The parcel is then where it was before.

Every `POST` on a return answers with the updated `ParcelReturn`.

### `GET /returns/settings`
`{ returnFee, updatedAt, updatedByName }` for the caller's station. `returnFee` is 0 until a manager changes it.

### `PUT /returns/settings`
`{ returnFee }`, a number that is 0 or more, with at most two decimals. **Managers only.** Answers with the updated settings.

## 5. When a return can't start

Answer 409 with these messages (`startBlocker`):

| Parcel | Message |
|---|---|
| Already going back | This parcel is already going back to the sender. |
| Delivered | This parcel was already delivered. |
| Collected | This parcel was already collected. |
| With a rider | This parcel is with a rider. Take it off the rider first. |

**Careful with pickup requests** (`typeofParcel: "PICKUP"`): there, `pickedUp: true` means the rider collected the parcel from the sender. It doesn't block a return.

## 6. Rules for the rest of the system

While `returnToSender` is set:

1. `POST /assign-parcels` answers 409 for the whole request and assigns nothing.
2. `POST /parcel/picked-up` answers 409.
3. `GET /parcels/home-delivery` leaves the parcel out.
4. The customer can't book a delivery for it.
5. The parcel stays `delivered: false` and `pickedUp: false`, also after `HANDED_OVER`. Reports must not count it as delivered, or as waiting at the station.

Message for 1 and 2: "PF123456 is going back to the sender. Cancel the return first."

**Two people at once.** Check and change the parcel in one transaction, with a row lock or a version check. Otherwise one person can start a return while another assigns the same parcel. Two clicks on the same step must give one change and one 409.

## 7. Paying the driver who brought the parcel in

**The driver is paid once: the original fee for bringing the parcel in the first time.** The return never adds a second fee.

This changes one rule in handoff M3 ("Returned parcels become `NOT_PAYABLE`").

| Parcel | Driver's fee line |
|---|---|
| Failed delivery, back at the station | `NOT_PAYABLE`, as today |
| Going back to the sender | No change yet |
| `HANDED_OVER` to the sender | **`READY`**, with `readyReason: "RETURNED_TO_SENDER"` and `readyAt` = `closedAt` |

- This applies also when the parcel had a failed delivery first (`returned: true`).
- One parcel has one fee line for this driver. Don't create another when a return starts, arrives or is handed over.
- A line that is already `PAID` stays `PAID`. The handover must not make it `READY` again.
- A line that is `ON_HOLD` stays on hold.
- The company pays this fee. It has nothing to do with the sender's return fee.

## 8. The text to the sender

Send it once, when a return becomes `READY_FOR_SENDER`: on `arrive`, or at the start for `COLLECT_HERE`. Send none on `DRIVER`, because the parcel is brought to them.

> Hello {senderName}, your parcel {parcelId} has come back because the delivery failed. Collect it at {station}. Nothing to pay.

- **With a return fee**, the last sentence is "Fee to pay: GHS 20.00."
- **When `reason` is "Sender asked for it back"**, write "has come back as you asked", because no delivery failed.

`{station}` is the receiving station, or the starting station for `COLLECT_HERE`. Port `readyText()` in `returnRules.ts`: the app shows staff the same text before they start the return.

- **Never send the reason or the note.** The form tells staff that the sender doesn't see the note.
- **A failed text must not undo the step.** Set `senderTextedAt` when it goes out, and leave it `null` if it fails. The app then shows "Text not sent: call the sender".

## 9. The return fee

- **The setting belongs to the station, and is 0 by default.** Each new return copies it. A later change doesn't touch returns that already started.
- **The starting station's fee applies**, also when the sender collects at another station. The receiving station collects the money.
- **Take the amount due from the return, never from the request.**

When `returnFee` is above 0, `hand-over` also gets the payment. The fields are the same as for "Mark Picked Up" at the counter:

| Field | Rule |
|---|---|
| `amountPaid` | Required, 0 or more |
| `paymentMethod` | `CASH` or `MOMO`. Required when `amountPaid` is above 0 |
| `momoReference` | Required for `MOMO` |
| `varianceReason` | Required when `amountPaid` isn't the fee |
| `varianceNote` | Required when `varianceReason` is `Other` |

The app also sends `amountDue`, `varianceAmount` and `charges`. Work them out on the server instead of trusting them. Answer 400 with a `message` when a rule is broken.

Then add one row to `GET /counter-collections` for the station that handed the parcel over, so its cash-up expects the money. Use one charge line: `{ key: "return", label: "Return fee", amount }`. Save the row and the handover in one transaction. **A free return adds no row.**

## 10. What the sample backend leaves out

- Closing the contact centre's open calls to the recipient when a return starts.
- Refusing the customer's delivery booking on the server. The app only hides the button.
- Really sending the text. It only sets `senderTextedAt`.
- Adding a return fee to the receiving station's own cash-up. It only has the one station.
- Row locking, and the 90-day limit on `GET /returns`.
- It always acts as Accra Central, so you can't play the other station.

## 11. Done when

- [ ] Every check in `src/mocks/returnsMock.test.ts` holds on the server.
- [ ] Station A sends a parcel, station B confirms arrival and hands it over, and each gets a 409 when it tries the other's step.
- [ ] A returning parcel can't be assigned or collected, and can again after a cancel.
- [ ] Rider figures don't change when a parcel goes back to its sender.
- [ ] After a handover, the driver who brought the parcel in shows it as ready to be paid, once. If they were already paid, nothing changes.
- [ ] Front desk gets a 403 when it sets a fee. A new fee changes new returns only.
- [ ] A fee paid at handover shows in that station's cash-up for the day.
- [ ] The sender gets one text when the parcel is ready to collect. It never holds the reason or the note staff entered.
- [ ] `returnToSender` is on every response in section 2.3.
