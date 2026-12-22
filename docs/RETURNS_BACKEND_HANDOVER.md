# Return parcels: what the app needs from the backend

For the backend developer. The frontend for return parcels is finished on sample data: the Returns page in the Parcel Hub and the Delivery Hub, starting a return from Parcel Search, and what the recipient sees. This note lists what the app expects from the server, and where we had to decide something.

**The spec is the contract.** [RETURNS_BACKEND_SPEC.md](RETURNS_BACKEND_SPEC.md) describes every record, step, endpoint and message. The frontend side of connecting to your server is in [RETURNS_FRONTEND_TICKET.md](RETURNS_FRONTEND_TICKET.md).

---

## 1. The idea in one minute

There are two kinds of return parcel:

| | Back at the station (exists today) | Back to the sender (new) |
|---|---|---|
| When | The rider went out but didn't meet the recipient | The parcel isn't going to the recipient any more |
| Recorded as | `returned: true`, from the rider's `RETURNED` status | A new `ParcelReturn` record |
| What next | "Deliver again", or send it back to the sender | It travels back and is handed to the sender |

**Please don't reuse `returned` for the second kind.** Rider reports count it as a failed delivery.

## 2. How to see what the app expects

- **Run it on sample data:** `npm run dev:mock`, then log in with any password:

  | Phone | Role | Where Returns is |
  |---|---|---|
  | 0200000002 | Manager | Delivery Hub menu, and Parcel Hub menu |
  | 0200000003 | Front desk | Parcel Hub menu |

  Nothing leaves the browser in this mode. You are "Accra Central". Two returns are already on their way to you from another station.
- **Reference backend.** [src/mocks/returnsMock.ts](../src/mocks/returnsMock.ts) runs in the browser and behaves the way the real one must. [src/mocks/returnsMock.test.ts](../src/mocks/returnsMock.test.ts) holds acceptance checks for you.
- **Field names and types.** These files are the contract:
  - [src/utils/returnRules.ts](../src/utils/returnRules.ts): every record, and the rules;
  - [src/services/returnsService.ts](../src/services/returnsService.ts): every request.

  `startBlocker`, `returnActions`, `startProblems`, `sendProblems`, `returnCharges` and `readyText` are plain TypeScript. Port them as they are, so the server and the app agree.

## 3. What we need, in order

Until stages 1 and 2 are on a server, the page stays hidden there (`VITE_RETURNS` is off).

### Stage 1: the return itself

| Area | Endpoints |
|---|---|
| Deciding | `GET /returns/candidates`, `POST /returns/candidates/{parcelId}/deliver-again` |
| Returns | `GET /returns`, `POST /returns` |
| Steps | `POST /returns/{id}/send`, `/arrive`, `/hand-over`, `/cancel` |
| Return fee | `GET /returns/settings`, `PUT /returns/settings` (managers only) |
| Text message | To the sender, when the parcel is ready to collect |

All under `/api-frontdesk`, with the Bearer token.

### Stage 2: the rest of the system respects it

| Area | Change |
|---|---|
| Parcel records | `returnToSender` on every parcel response |
| `POST /assign-parcels`, `POST /parcel/picked-up` | 409 while the parcel is going back |
| `GET /parcels/home-delivery` | Leaves the parcel out |
| Customer delivery booking | Refused for the parcel |
| Driver fee lines (handoff M3) | `READY` once the parcel is back with the sender |

**This is not optional.** Without it, a parcel could be sent back to the sender and out with a rider at the same time.

### Stage 3: contact centre

- A `REFUSED` call outcome puts the parcel in `GET /returns/candidates`.
- Starting a return closes the parcel's open calls to the recipient.

## 4. What we decided

1. **The sender pays only the return fee, and it is 0 by default** (decided by the business, 22 December 2026). A manager can set a fee for their station, or change it for one parcel. The company absorbs the inbound fee and storage. A fee that is paid goes into the counter cash-up; a free return adds nothing there. See spec sections 4 and 9.
2. **Only the station holding the parcel can record a step.** The sending station can't confirm arrival for the other one.
3. **A return can be cancelled only before the parcel leaves.**
4. **A return is never a delivery.** The parcel doesn't become `delivered` or `pickedUp`.
5. **"Deliver again" clears the parcel's flag, not the rider's record.** The failed assignment stays as it is.
6. **Any front desk or manager account can start a return.** No approval step.
7. **The driver who first brought the parcel in is paid once, for that first trip** (decided by the business). The return never adds a second payment. It changes one Driver Payments rule: see spec section 7.
8. **The sender gets a text when the parcel is ready to collect. It says only that the delivery failed** (decided by the business). The reason staff chose stays inside the company. See spec section 8.

## 5. Not covered

The app doesn't record what the driver taking the parcel back is paid.

## 6. How to tell us it's ready

Put stages 1 and 2 on the test server and tell us. We build the test app with `VITE_RETURNS=true` and run the checks in the frontend ticket, part B.
