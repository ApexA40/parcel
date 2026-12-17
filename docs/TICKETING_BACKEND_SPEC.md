# Ticketing Hub: backend spec

For the backend developer. This spec describes the server side of the Ticketing Hub (`/ticketing/…`), the public booking site (`/book`) and the Bus Cargo page in the Parcel Hub. It comes from the M&M TMS user stories (MVP v1.0) and covers what bus companies use to:

- set up terminals, buses, drivers, routes, fares, timetables, seat plans, staff and policies,
- run the day's trips, sell tickets at the counter and online, and board passengers,
- reconcile the money, settle with M&M, the union and bus owners, and audit it all.

**Status of the frontend.** The frontend is finished and runs on sample data (`npm run dev:mock`). The logins are in section 1 of [TICKETING_BACKEND_HANDOVER.md](TICKETING_BACKEND_HANDOVER.md).

**Reference implementation.**
- The sample backend in `src/mocks/ticketingMock.ts` is the reference implementation. When this document and that file disagree, the file wins; please tell us so we can fix the document.
- Rules, record shapes and messages live in `src/utils/ticketingRules.ts`. Where this spec says "use `xxxProblems`" or names a rule function, port that function rather than re-inventing it.
- Rules are tested in `src/utils/ticketingRules.test.ts`. Endpoint behaviour is tested in `src/mocks/ticketingMock.test.ts`.
- Staff screens call the server through `src/services/ticketingService.ts`; the public site through `src/services/publicBookingService.ts`.

**Until this backend exists:**
- The Ticketing Hub, `/book` and Bus Cargo stay hidden on the live site.
- To show them, build the frontend with `VITE_TICKETING=true`.

---

## 1. Basics

### 1.1 Rules for every endpoint

**Base path:** `/api-ticketing`.
  - Every endpoint needs the login token, except `/public/*` (section 5).
- **Tenant isolation:** find the operator from the token, never from the request. No request names an operator.
- **Hub access:** refuse anyone without a ticketing role, `ADMIN` or `SUPER_ADMIN` with 403 and `"The Ticketing Hub is for ticketing staff and administrators."`
- **Errors:** use `{ "message": "…", "data": { "field": "problem" } }`.
  - 400 for field problems: the screen shows each message under its field, so use the field names given here.
  - 403 for the wrong role.
  - 404 for unknown records.
  - 409 when the request is valid but the record's state forbids it (seat taken, trip left, already decided).
- **Units:**
  - times are milliseconds since 1970;
  - money is GHS as a number;
  - dates in query strings are `YYYY-MM-DD` in Ghana time, with both ends included.
- **Error wording:** the messages quoted below are what staff will read. Please keep them, or tell us your wording.
- **Responses:** a bare record or a `{ message, data }` wrapper both work.

### 1.2 Accounts and roles

1. **New role values**, accepted wherever roles are stored, created and returned: `STATION_MASTER`, `TICKET_OFFICER`, `BOARDING_OFFICER`, `TRANSPORT_DRIVER`, `FINANCE_OFFICER`, `AUDITOR`.
   - `TRANSPORT_DRIVER` is a bus driver. It is not `RIDER`, the parcel delivery rider.
2. **Several roles per person.** Add a `roles` list to the login response next to `role`:
   ```json
   { "userId": "…", "token": "…", "role": "TICKET_OFFICER", "roles": ["BOARDING_OFFICER"], "office": { … } }
   ```
   - `role` stays the main role, so older screens keep working.
   - Send `[]` when there are no other roles.
3. **Roles that can't be combined** (`roleConflict` in the rules file):
   - an `AUDITOR` holds no other role;
   - `TICKET_OFFICER` and `FINANCE_OFFICER` can't go together, because the person who takes the money must not also approve it.
4. **New department `TICKETINGHUB`** when creating users, next to `PARCELHUB` and `DELIVERYHUB`.
5. **A terminal per person.**
   - Station masters, ticketing, boarding officers and drivers belong to one terminal, and see only that terminal's trips.
   - Admins, finance and auditors cover every terminal.
   - Terminals could be the existing offices with a type, or a new table. Your choice; please tell us which.

**Who can do what.**

| Role | What they can do |
|---|---|
| `ADMIN` (bus company's operator administrator) | Set-up, policies and settlement shares, and everything a station master and finance officer can do, for their own company |
| `SUPER_ADMIN` (M&M platform administrator) | Bus companies, M&M's fees, and anything an `ADMIN` can do |
| `STATION_MASTER` | Trips at their terminal; approves free tickets |
| `TICKET_OFFICER` | Sells, changes and cancels tickets; luggage; their own cash shift |
| `BOARDING_OFFICER` | Checks tickets at the bus door; hands over luggage |
| `TRANSPORT_DRIVER` | Their own trips only, read-only, plus delay and arrival reports |
| `FINANCE_OFFICER` | Reconciliation, refunds, shift review, adjustments, settlements |
| `AUDITOR` | Reads everything in finance and the activity log; changes nothing |
| `FRONTDESK`, `MANAGER` (Parcel Hub) | Bus Cargo only |
| Anyone else | **403** with "The Ticketing Hub is for ticketing staff and administrators." |

### 1.3 Decisions to confirm

1. **Each bus company (operator) is a tenant.** We reuse the existing multi-company setup:
   - a company's `ADMIN` is its operator administrator;
   - M&M's `SUPER_ADMIN` is the platform administrator.

   **Please confirm this works for you.**
2. **The public booking site lives in this app at `/book`**, like `/receive` for parcel customers.
3. **Seats for MVP:** a passenger who gets on or off at a middle stop still holds the seat for the whole trip. Only the price differs (brief section 11).
4. **Every money figure is a setting the admins set, never a constant in code.** See section 4.
5. **Driver login.** The sample backend links a driver's login to their driver record by name. You need a real link, such as `driverId` on the staff account.

---

## 2. Data

The exact shapes are the TypeScript types in `src/utils/ticketingRules.ts`. Summary:

- **Operator** `{ id, name, code, status: ACTIVE|SUSPENDED, phone, email, brandColour }`
- **Terminal** `{ id, operatorId, name, code, town, region, phone, active }`
- **Route** `{ id, operatorId, code, name, stops: RouteStop[], distanceKm, reportingMinutes, bookingCutoffMinutes, active }`
  - **RouteStop** `{ id, name, kind: BOARDING|DROPPING|BOTH, terminalId, minutesFromStart }`, in travel order.
- **Fare** `{ routeId, fromStopId, toStopId, amount }`: one price per pair of stops a passenger can travel between.
- **SeatLayout** `{ id, name, numbering: NUMBERED|UNASSIGNED, rows: LayoutCell[][], capacity }`
  - Rows run from the front.
  - Each cell is `{kind:"SEAT",label}`, `{kind:"AISLE"}` or `{kind:"EMPTY"}`.
  - `UNASSIGNED` is for fill-and-go buses where passengers sit anywhere.
- **Vehicle** `{ id, regNumber, make, model, layoutId, ownerId, cargoCapacityKg, status: ACTIVE|OUT_OF_SERVICE }`
- **VehicleOwner** `{ id, name, phone }`
- **TransportDriver** `{ id, name, phone, licenceNo, licenceExpiry }`
- **Schedule** `{ id, routeId, kind: SCHEDULED|FILL_AND_GO, departureTime "HH:MM", days [0-6], defaultVehicleId, active }`
- **StaffMember** `{ id, name, phone, email, roles[], terminalId, active }`
- **TicketingPolicy** `{ refundTiers[{minHoursBefore, refundPercent}], rescheduleUntilHours, rescheduleFee, onlineBooking{enabled, holdMinutes, maxSeatsPerBooking, defaultOnlineSharePercent, allowFillAndGo}, luggage{freeKg, chargePerKg}, passengerFields{nextOfKinPhone, idNumber, email: OFF|OPTIONAL|REQUIRED}, shares{unionLevyPerTicket, ownerSharePct} }`
- **Trip** `{ id, routeId, scheduleId, kind, terminalId, departureAt, delayMinutes, vehicleId, driverId, status: PLANNED|BOARDING|DEPARTED|ARRIVED|CANCELLED, salesOpen, onlineSeats, seats: TripSeat[], queuePosition, departedAt, arrivedAt, history: TripEvent[], reports: DriverReport[], cargo: CargoItem[] }`
  - **TripSeat** `{ label, state: AVAILABLE|HELD|SOLD|BOARDED|BLOCKED, bookingId, heldAt, channel }`
  - **TripEvent** `{ at, by, what, reason }`
- **Booking** (one per seat) `{ id, ref "TK-XXXXXX-C", tripId, seatLabel, fromStopId, toStopId, passenger{name, phone, nextOfKinPhone, idNumber, email}, fare, status: HELD|CONFIRMED|BOARDED|CANCELLED|NO_SHOW, channel: COUNTER|ONLINE, paymentMethod, soldBy, soldAt, issue: NO_SEAT|TRIP_CANCELLED, refundDue, paymentId, qrCode, printCount, boardedAt, boardedBy }`
- **Payment** `{ id, bookingIds[], amount, fees, method: CASH|MOMO|CARD|COMPLIMENTARY, status: PENDING|SUCCESS|FAILED, payerPhone, network, providerRef, createdAt, verifiedAt, late, failureReason, approval }`
- **Transaction** `{ id, kind: FARE|BOOKING_FEE|LUGGAGE|CHANGE_FEE|REFUND|ADJUSTMENT, bookingRef, amount (negative for money out), method, at, by, terminalId, shiftId, paymentId, note, linkedTo }`
- **RefundRequest** `{ id, bookingId, bookingRef, amount, reason, requestedBy, requestedAt, status: PENDING|APPROVED|REJECTED, decidedBy, decidedAt, note }`
- **Luggage** `{ id, bookingId, bookingRef, tag, weightKg, description, charge, collected, collectedAt, collectedBy }`
- **Shift** `{ id, officerName, terminalId, openedAt, openingFloat, status: OPEN|CLOSED|REVIEWED, closedAt, expectedCash, countedCash, handedTo, note, review{by, at, note} }`

**Ticket reference.** `TK-` plus 6 characters plus a check character (`makeTicketRef` and `isTicketRef`). The check character catches most typing mistakes at the counter and the bus door.

---

## 3. Endpoints

All under `/api-ticketing`.

### 3.1 Operator set-up (operator administrator only)

**Who:** writes are `ADMIN` or `SUPER_ADMIN` only. Anyone else gets 403 with `"Only the operator administrator can change the set-up."`

**Save checks:** run the rules file's checks on every save: `terminalProblems`, `ownerProblems`, `vehicleProblems`, `driverProblems`, `routeProblems`, `fareProblems`, `scheduleProblems`, `layoutProblems`, `policyProblems`, `staffProblems`.

| Method and path | Notes |
|---|---|
| `GET /me`, `GET /summary` | `/me` returns `{ operator, terminal, roles }`. |
| `GET /performance?from&to` | Admin only. Per terminal: `{ terminal, trips, departed, delayed, cancelled, seatsOffered, seatsSold, occupancyPct, sales, refunds, net, online }` (operator admin US-06). |
| `GET, POST /terminals`, `PUT /terminals/:id` | `code` is unique per operator. |
| `GET, POST /vehicle-owners`, `PUT /vehicle-owners/:id` | |
| `GET, POST /vehicles`, `PUT /vehicles/:id` | Number plates are stored tidied (`normRegNumber`) and must be unique. |
| `GET, POST /drivers`, `PUT /drivers/:id` | Phone unique. |
| `GET, POST /routes`, `PUT /routes/:id` | When a stop is removed, drop the fares that used it. |
| `GET /fares?routeId=`, `PUT /fares?routeId=` | `PUT` body `{ amounts: { "fromStopId>toStopId": number } }` replaces the route's fares. |
| `GET, POST /schedules`, `PUT /schedules/:id` | |
| `GET, POST /seat-layouts`, `PUT /seat-layouts/:id` | `PUT` on a plan a bus uses returns 409 `"… Save it as a new plan instead."`. |
| `GET, PUT /policy` | `PUT` sends the whole policy, including `shares` (union levy and owner share, section 4). |
| `GET, POST /staff`, `PUT /staff/:id` | `roleConflict` applies. Terminal roles need a terminal. |
| `POST /staff/:id/active` `{active, reason}` | A reason is needed to switch someone off. |
| `POST /staff/:id/reset-access` | Sends a new sign-in code by SMS. Refused for switched-off accounts. |

### 3.2 Trips (station master)

**Who:**
- Reading trips: any ticketing role except a driver-only account, limited to the person's terminal.
- Changing trips: `STATION_MASTER` or admin. Anyone else gets 403 with `"Only the station master can change trips."`

| Method and path | Notes |
|---|---|
| `GET /trips?date=` | Rows also carry `conflicts` (passengers to sort out). |
| `GET /trips/:id` | `{ trip, route, vehicle, driver, layout, bookings, conflicts, blockers }`. `blockers` lists why it can't depart yet. |
| `POST /trips/generate` `{date}` | Creates the day's trips from schedules. Running it twice creates nothing new. |
| `POST /trips` `{routeId, kind, departureAt}` | Extra trip. |
| `POST /trips/:id/assign` `{vehicleId?, driverId?, reason?}` | See "Assigning a bus or driver" below. |
| `POST /trips/:id/sales` `{open?, onlineSeats?}` | |
| `POST /trips/:id/delay` `{minutes, reason}` | Texts every paid passenger. Returns `notified`. |
| `POST /trips/:id/cancel` `{reason}` | Paid passengers get `issue: TRIP_CANCELLED` and `refundDue = fare`. |
| `POST /trips/:id/block-seat` `{label, blocked}` | |
| `POST /bookings/:id/move` `{tripId?, seatLabel}` | Moves a passenger to another seat or trip. |
| `POST /trips/:id/boarding` | Starts boarding. |
| `POST /trips/:id/depart` | See "Departing" below. |
| `POST /trips/:id/arrive` `{note?}` | |
| `POST /trips/:id/queue` `{position}` | Fill-and-go loading order. |

**Assigning a bus or driver:**
- Refuse a bus that is out of service, or already on a trip at that time.
- Refuse a driver whose licence has expired, or who is already on a trip at that time.
- When passengers already exist, a reason is needed.
- If the new bus lacks some seat numbers, the passengers on those seats get `issue: NO_SEAT`. Holds on those seats just lapse.

**Departing:**
- Refused while there are blockers, or while any seat is still held for payment.
- Paid passengers who haven't boarded become `NO_SHOW`.
- The manifest is then final.

**History:** every change writes to `trip.history` with who, when and why.

### 3.3 Counter sales and cashier shift (ticketing officer)

**Who:**
- Selling, payment, print, SMS, seat change, trip change, cancel and luggage: `TICKET_OFFICER` only. Anyone else gets 403 with `"Only ticketing officers sell tickets."`
- Finding a booking: any ticketing role except a driver.

| Method and path | Notes |
|---|---|
| `GET /stops` | Stop names for the From and To boxes. |
| `GET /search?from&to&date` | `TripOffer[]` `{tripId, routeName, kind, fromStopId, toStopId, boardingAt, reportBy, fare, seatsFree, numbering, vehicleReg}`. Leaves out trips whose sales are closed (`salesClosedReason`). |
| `POST /holds` `{tripId, fromStopId, toStopId, seats[] or count}` | Returns `{ bookings, holdExpiresAt, numbering, passengerFields }`; the form asks for the details `passengerFields` turns on. Sit-anywhere buses send `count`. See section 5. |
| `POST /holds/release` `{bookingIds}` | |
| `POST /payments` | See "Taking payment" below. |
| `GET /payments/:id` | Checks with the provider and issues the tickets once the money is confirmed. Returns `{ payment, bookings }`. |
| `POST /payments/:id/callback` | The provider's callback. **Must be idempotent** (section 5). |
| `GET /approvals` | Free tickets waiting for approval. |
| `POST /approvals/:paymentId` `{approve, note}` | `STATION_MASTER` or admin, never the person who asked: 403 `"You can't approve a ticket you asked for."`. Refusing needs a note and releases the seats. |
| `GET /bookings?q=` | `q` is a ticket reference (with or without dashes) or a phone number. Returns `BookingView[]`. |
| `GET /bookings/:id` | `BookingView` `{ booking, trip, route, vehicle, layout, luggage, refunds, payment, refundIfCancelled, change }`. |
| `POST /bookings/:id/print` | Adds one to `printCount`. A reprint is counted, **never sold again**. Reprints are logged. |
| `POST /bookings/:id/sms` | Sends the ticket by SMS again. |
| `POST /bookings/:id/seat` `{seatLabel}` | Re-signs the QR code. |
| `POST /bookings/:id/reschedule` `{tripId, seatLabel?, method}` | Same route only, until the policy's cutoff. The change fee goes into the shift. The fee is free when the company cancelled the trip. Re-signs the QR code and texts the new ticket. |
| `POST /bookings/:id/cancel` `{reason}` | Frees the seat and creates a PENDING `RefundRequest` for `refundIfCancelled`. Officers never pay refunds out themselves. |
| `POST /bookings/:id/luggage` `{weightKg, description, method}` | Tag `<6 chars of ref>-L<n>`. The charge is `luggageCharge`. A charge needs an open shift. |
| `GET /shifts/current` | `ShiftView` `{ shift, transactions, totals{cash, momo, tickets, complimentary}, expectedCash }`, or null. |
| `POST /shifts/open` `{openingFloat}` | One open shift per officer. |
| `POST /shifts/close` `{countedCash, handedTo, note}` | `expectedCash` = float + cash taken − cash paid out. A difference over GHS 1 needs a note. |

**Taking payment.** `POST /payments` with `{bookingIds, passengers[], method, tendered?, payerPhone?, network?, reason?}`:
- The amount comes from the server's own fares. **Ignore any price the browser sends.**
- Passenger field errors are keyed `"0.name"`, `"1.phone"` and so on, one number per seat.
- Cash and Mobile Money at the counter need an open shift: 409 `"Open your shift before taking money."`
- Cash needs `tendered` of at least the amount. The response includes the change.
- `MOMO` needs `payerPhone` and `network` (`MTN`, `TELECEL` or `AIRTELTIGO`). It stays PENDING until the provider confirms.
- `CARD` is online only.
- `COMPLIMENTARY` needs a `reason` and creates a PENDING approval.

**Issuing tickets.** Tickets are issued only when the payment is SUCCESS. Issuing means:
- the seat becomes SOLD and the booking CONFIRMED;
- a signed `qrCode` is created;
- a FARE transaction is written;
- the ticket goes out by SMS.

### 3.4 Boarding and the driver

**Boarding: who.** `BOARDING_OFFICER`, `STATION_MASTER` or admin. Anyone else gets 403 with `"Only boarding officers check tickets at the bus."`

| Method and path | Notes |
|---|---|
| `GET /boarding/trips` | Today's PLANNED or BOARDING trips with a bus, at the officer's terminal. Includes `routeName` and `vehicleReg`. |
| `GET /boarding/trips/:id` | `{ trip, route, vehicle, layout, bookings }`. Bookings are CONFIRMED, BOARDED or NO_SHOW only. |
| `POST /trips/:id/board` `{code}` | See below. |
| `POST /trips/:id/unboard` `{bookingId, reason}` | Undoes a mistaken boarding. Only while the trip is BOARDING. Reason needed. |
| `GET /luggage?q=` | `q` is a tag or a ticket reference. |
| `POST /luggage/:id/collect` `{ticket}` | See below. |

**Checking a ticket at the door** (`POST /trips/:id/board`):
- `code` is either the scanned QR text or a typed reference. Accept `TK-AB12CD-7`, `tkab12cd7` or `AB12CD7` (`parseTicketCode`).
- A QR code whose signature doesn't match is refused as forged.
- Otherwise the reasons follow `boardingRefusal`, in this order, each as a 409 with the text from `BOARDING_REFUSAL_TEXT`:
  1. not found
  2. cancelled
  3. unpaid
  4. already used: add `" Boarded at HH:MM by <name>."`
  5. no-show
  6. wrong trip: add `" It's for <route> at HH:MM."`
  7. no seat on this bus
  8. boarding hasn't started
- On success, set `boardedAt` and `boardedBy`, and return `{ booking, luggage, …boarding view }`.

**Handing over luggage** (`POST /luggage/:id/collect`):
- The ticket must match the tag: 400 `{ticket: "This ticket doesn't match the luggage tag. Don't hand the item over."}`
- The passenger must have boarded.
- An item can be collected only once.

**Driver: who.** `TRANSPORT_DRIVER`, and only the trips assigned to them. Drivers are refused `GET /trips`, `/trips/:id` and `/bookings`: 403 `"Drivers see their own trips under My trips."`

| Method and path | Notes |
|---|---|
| `GET /driver/trips` | The driver's trips from yesterday onwards, with a passenger count. No seat or passenger details. |
| `GET /driver/trips/:id` | `{ trip, route, vehicle, passengers[{ref, name, seatLabel, fromStopId, toStopId, status}], luggage[], cargo[] }`. **No phone numbers, fares or payments.** |
| `POST /driver/trips/:id/report` | See below. |

**Driver reports** (`POST /driver/trips/:id/report`):
- `{kind: "DELAY", minutes, note}`:
  - minutes from 5 to 720, note required;
  - adds to `trip.reports` and the history;
  - **doesn't change the timetable**: the station master decides, and their trip page shows the report.
- `{kind: "ARRIVED", note?}`: only when DEPARTED. It sets the trip ARRIVED.

### 3.5 Finance and audit

**Who:**
- Reading: `FINANCE_OFFICER`, `AUDITOR` or admin.
- Changing: `FINANCE_OFFICER` or admin only. **Auditors can read every finance endpoint and change nothing.**

| Method and path | Notes |
|---|---|
| `GET /finance/transactions?from&to&terminalId&method&kind&channel&tripId` | `{ rows: (Transaction & {channel, tripId, routeCode, departureAt})[], totals{sales, refunds, charges, adjustments, net} }`. The screen exports this as CSV. |
| `GET /finance/reconciliation?from&to` | See below. |
| `POST /finance/exceptions/resolve` `{id, note, refund?, paymentId?}` | Records what was done. Each exception can be resolved only once. With `refund: true` it creates a PENDING refund request in the finance officer's name. |
| `GET /refunds?status=` | `[{ refund, passenger, phone, method, fare }]` |
| `POST /refunds/:id` `{approve, note}` | See below. |
| `GET /finance/shifts?status=CLOSED\|REVIEWED` | `ShiftView[]` |
| `POST /finance/shifts/:id/review` `{note}` | A note is required when the drawer didn't balance. |
| `POST /finance/adjustments` `{transactionId, amount, reason}` | A new `ADJUSTMENT` record with `linkedTo` set. The original record is never changed. |
| `GET /finance/settlement?from&to` | `{ lines[{party, kind: MM\|UNION\|OWNER\|OPERATOR, tickets, amount}], gross, terms }` from `settlementLines`, with `terms` from `settlementTerms(fees, policy)`. |
| `GET /finance/statements`, `POST /finance/statements` `{from, to}` | Saves a numbered statement (`ST-0001`) that can never be changed, with a copy of the terms it used. Refused for future periods and empty ones. |
| `GET /audit/log?from&to&q` | `AuditEntry[]` `{at, by, action, target, reason, terminalId}`, newest first, at most 500. |

**Reconciliation** (`GET /finance/reconciliation`) returns `{ byMethod{CASH, MOMO, CARD, COMPLIMENTARY: {tickets, sales, refunds, other, net, settled}}, exceptions[] }`, computed by `reconcile` in the rules file.
- **Exceptions:** `DUPLICATE`, `NO_TICKET`, `AMOUNT_MISMATCH`, `NOT_SETTLED`, `LATE_PAYMENT`.
- **Exception ids are stable** (`KIND:providerRef` or `KIND:paymentId`), so a resolution stays attached to its exception.
- **You need each provider's settlement report** (the `ProviderSettlement` records). This means a daily import or API from MTN MoMo, Telecel, AirtelTigo and the card acquirer. **We need to know which providers and what format.**

**Deciding a refund** (`POST /refunds/:id`):
- **Never the requester:** 403 `"You can't approve a refund you asked for. …"`
- Refusing needs a note.
- Approving writes a negative `REFUND` transaction, with `linkedTo` set to the original FARE.
- Either way, the passenger gets an SMS with the outcome.

**Settlement rules:**
- Each sale is net of its refunds.
- M&M takes its commission % by channel.
- The union takes a fixed levy per ticket.
- For buses with an owner, the owner gets their % of what's left.
- The operator gets the rest, so the lines always add up to the money collected.
- Online booking fees all go to M&M.

**What goes in the activity log:** policy, fare and staff changes, account switch-off and access reset, reprints, approvals, refund decisions, shift reviews, adjustments, resolutions, statements, platform changes, and every trip's history. Each entry has who, when, what, on what, and why.

### 3.6 Platform administration (`SUPER_ADMIN` only)

| Method and path | Notes |
|---|---|
| `GET /platform/operators?from&to` | `[{ operator, terminals, buses, staff, tickets, ticketMoney, mmEarnings, fees }]` for the period (platform US-03). `mmEarnings` is M&M's commission plus online booking fees. **With the activity endpoint below, the only endpoints that see across tenants.** |
| `GET /platform/operators/:id/activity` | That company's activity log, newest first, at most 200 entries (platform US-03). |
| `POST /platform/operators`, `PUT /platform/operators/:id` | `{name, code, phone, email, brandColour, status}`. `operatorProblems` applies. `code` is unique. |
| `GET /platform/fees?operatorId`, `PUT /platform/fees?operatorId` | M&M's charges **for one company** (platform US-02: each company has its own commercial arrangement): `{ mmCommissionPct{COUNTER, ONLINE}, onlineFeePerSeat }`. `feeProblems` applies. A company's own staff read their company's (the operator admin sees them on Policies) and never pass `operatorId`; only the platform administrator names a company and changes them. See section 4. |

### 3.7 Public booking (`/api-ticketing/public/*`, no sign-in)

The public site uses its own API client that never sends a staff token.

**Privacy (passenger US-08):**
- Passengers never see anyone else's details.
- Seats come back only as free or taken.
- A booking is found only with its reference **and** the phone number it was booked with, and the error never says which one was wrong.

**Server work to add:** rate limits on search, holds and lookups. **Before showing or changing a booking, the live site should also send a one-time code to the phone.**

| Method and path | Notes |
|---|---|
| `GET /public/stops`, `GET /public/search?from&to&date&passengers` | See "Search results" below. |
| `GET /public/trips/:id/seats` | `{ layout, seats[{label, free}] }` |
| `POST /public/holds` | Same as the counter, with channel ONLINE. See "Holding seats online" below. |
| `POST /public/holds/release` | |
| `POST /public/payments` `{bookingIds, passengers[], method: MOMO\|CARD, payerPhone?, network?}` | Returns `{paymentId, status, amount}`. The amount is fares plus the booking fee per seat. |
| `GET /public/payments/:id` | `{ status, failureReason, tickets[] }` |
| `GET /public/booking?ref&phone` | The passenger's own ticket, with QR, refund amount, change rules and conditions. |
| `POST /public/booking/cancel` `{ref, phone, reason}` | A refund request goes to finance. |
| `POST /public/booking/reschedule` `{ref, phone, tripId}` | The sample takes the change fee as an approved Mobile Money payment. The real server should prompt and wait, as for a new booking. |

**Search results.** The public search covers **every active company** with online booking on, in one list sorted by departure time, then fare, so passengers can compare companies (passenger US-02). Each offer also carries `operatorName`, `brandColour`, `fee`, `boardingPoint`, `dropPoint` and `conditions` (plain-language refund rules from `policySummary`, shown before payment). Leave out:
- trips with sales closed;
- trips with too few online seats left;
- fill-and-go trips, unless the policy allows them;
- everything, when online booking is off or the company is suspended.

**Holding seats online.** Respect `onlineSeats` and the trip's company's `maxSeatsPerBooking`. Returns `{bookingIds, seats, fare, fee, holdExpiresAt, numbering, passengerFields}`. Holds, payments and booking lookups go to the company that runs the trip; nothing in the request names a company.

**Payments online.**
- Each issued ticket also writes a `BOOKING_FEE` transaction.
- Card payments go to the provider's card page. The sample approves them after 3 seconds.

### 3.8 Parcel Hub link (parcel staff: `FRONTDESK`, `MANAGER`, admin)

**Privacy:** never return passenger details (PMS US-05).

| Method and path | Notes |
|---|---|
| `GET /pms/trips` | Today's and tomorrow's trips on the shared Trip ID. See "What a trip shows" below. |
| `POST /pms/trips/:id/cargo` `{ref, description, weightKg, toStopId}` | See "Loading a parcel" below. |
| `DELETE /pms/trips/:id/cargo/:ref` | Before departure only. |
| `POST /pms/trips/:id/cargo/:ref/handover` `{receivedBy}` | After arrival only. See "Handover" below. |

**What a trip shows** (`GET /pms/trips`): `status`, `delayMinutes`, `departedAt`, `arrivedAt`, `vehicleReg`, `capacityKg`, `spaceLeftKg` and `cargo[]`.

**Loading a parcel** (`POST /pms/trips/:id/cargo`):
- Only before departure.
- The weight must fit the bus's cargo capacity.
- A parcel can't be on two buses at once.
- The real server should check `ref` against the Parcel Hub's parcels.

**Handover** (`POST /pms/trips/:id/cargo/:ref/handover`):
- **The bus arriving doesn't mark the parcel received** (PMS US-04). Someone has to confirm the handover.
- The Parcel Hub should also be told of departures, delays, cancellations and arrivals by event or webhook, not only by polling.

---

## 4. Money figures: set by the admins, not in code

No business figure is fixed in the app. Each is a setting with its own owner, and the app shows them on two screens:

| Figure | Who sets it | Where in the app | Stored in |
|---|---|---|---|
| Refund tiers (hours before departure, % back) | Bus company admin | Ticketing Hub, Set-up, Policies | `policy.refundTiers` |
| Trip changes: until how many hours, and the fee | Bus company admin | Policies | `policy.rescheduleUntilHours`, `rescheduleFee` |
| Online booking: on or off, hold minutes, seats per booking, share of seats online, fill-and-go online | Bus company admin | Policies | `policy.onlineBooking` |
| Luggage: free kg, charge per extra kg | Bus company admin | Policies | `policy.luggage` |
| Union levy per ticket | Bus company admin | Policies, "Settlement shares" | `policy.shares.unionLevyPerTicket` |
| Bus owner's share | Bus company admin | Policies, "Settlement shares" | `policy.shares.ownerSharePct` |
| Passenger details asked for: next of kin phone, ID number, email (off, optional or required) | Bus company admin | Policies, "Passenger details" | `policy.passengerFields` |
| M&M commission, counter and online | M&M platform admin, **per company** | Ticketing Hub, Platform, "Fees" on the company's row | `fees.mmCommissionPct` |
| Online booking fee per seat | M&M platform admin, **per company** | Platform | `fees.onlineFeePerSeat` |

**What the server must do:**
- Store the policy and M&M's fees per bus company.
- Check passengers with `passengerProblems(passenger, policy.passengerFields, isFirstPassenger)`: name and phone always, the rest as the company chose. Email is asked of the first passenger only.
- Validate every save with `policyProblems` and `feeProblems`, and log each change in the activity log.
- Work settlements out with `settlementTerms(fees, policy)`: M&M's commission from the fees, the levy and owner share from the company's policy.
- Keep a copy of the terms in each saved statement, so changing a figure later never changes an old statement.
- Apply the refund, change and luggage figures at the moment of the action, from the server's copy, never from what the browser sends.
- **The sample figures are only there so the screens have something to show.** A new company on the live system should start with its policy unset, or with figures M&M agrees, and the admin should check them before selling. Sample values: refunds 100% at 24 h and 50% at 2 h; changes until 2 h for GHS 10; 40% online; 20 kg free then GHS 2/kg; union GHS 1; owners 70%; M&M 2% counter and 5% online; booking fee GHS 2.

---

## 5. Seat and payment integrity (brief section 11)

Server work, not optional.

1. **One seat list.** Counter, online and station master all use the same `TripSeat` rows. Two holds on one seat must never both succeed. Use one database transaction with a row lock, or a unique constraint. The loser gets 409 with `"Seat N was just taken. Pick another seat."`
2. **Holds lapse on the server clock** after `policy.onlineBooking.holdMinutes` (10). Run this before every read of seats. A free ticket waiting for approval doesn't lapse.
3. **Verify payments with the provider.** Never trust the browser or the callback body alone.
4. **Idempotent issuing.** A repeated callback or check never issues a second ticket or a second FARE record.
5. **Late payments.** Money that arrives after the hold lapsed issues no ticket. The payment gets `late: true` and appears in reconciliation for a refund or rebooking.
6. **Signed QR codes.** The QR holds `ref.tripId.signature`, with the signature made by HMAC using a server secret. The sample uses a simple hash: see `signQr`. Re-sign after any seat or trip change, so an old printout stops working.
7. **Boarding is once only**, even if two phones scan the same ticket at the same moment. Use a conditional update.
8. **A failed print or SMS never creates a second ticket.**

---

## 6. Notifications (SMS now, email later)

| When | Who gets it |
|---|---|
| A ticket is issued, moved or re-sent | The passenger: ticket details |
| A trip is delayed | Every paid passenger: the new time |
| A trip is cancelled | Every paid passenger |
| A refund is approved or refused | The passenger |
| Access is reset | The staff member: a sign-in code |
| A ticket is cancelled online | The passenger |

The sample keeps the messages it "sent" in `ticketingState.sms`, with their wording.

---

## 7. Privacy and data protection

Ghana's Data Protection Act, 2012 (Act 843) applies to passenger details.

1. **Need to know.**
   - Drivers see names, seats and stops, never phone numbers, fares or payments.
   - Parcel staff never see passenger details.
   - Staff at a terminal see only that terminal's trips.
2. **The public site** shows seats only as free or taken. A passenger finds a booking only with its reference **and** its phone number, and the error never says which was wrong. Add rate limits, and a one-time code to the phone before showing or changing a booking.
3. **Log access.** Booking lookups by phone number and every manifest export are personal data: log the user and time.
4. **Retention.** Keep bookings, payments and the activity log as long as the business's financial records require, then delete or anonymise passenger details.
5. **ID numbers.** Collect `idNumber` only if the business decides it is required (handover, section 4).

---

## 8. Network outages

The screens don't sell offline (brief section 11). The manual contingency procedure and how it is reconciled afterwards are still a business decision.

---

## 9. Build order

1. Roles, `roles[]` at login, terminals per person, `/me` and the set-up endpoints (sections 1, 3.1).
2. Trips (section 3.2).
3. Counter sales, payments and shifts, **with the integrity work in section 5**. **This is enough for a pilot at one terminal with cash and Mobile Money.** Switch on `VITE_TICKETING` on the test server.
4. Boarding and the driver (section 3.4).
5. Finance and audit, including the providers' settlement imports (section 3.5).
6. Platform administration and M&M's fees (sections 3.6, 4).
7. The public site, with rate limits and the one-time code (section 3.7).
8. The Parcel Hub link (section 3.8).

To check your server against the frontend, point the app at it and use each role's pages. Also run the same scenarios as `src/mocks/ticketingMock.test.ts` against your endpoints.
