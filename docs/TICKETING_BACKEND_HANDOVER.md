# Ticketing Hub: what the app needs from the backend

For the backend developer. The frontend for the Ticketing Hub is finished on sample data, from the M&M TMS user stories (MVP v1.0): operator set-up, trips, counter sales and cashier shifts, boarding and the driver's page, finance and audit, platform administration, the public booking site at `/book`, and Bus Cargo in the Parcel Hub. This note lists what the app expects from the server, and where we had to decide something the user stories left open.

**The spec is the contract.** [TICKETING_BACKEND_SPEC.md](TICKETING_BACKEND_SPEC.md) describes every role, record and endpoint, the integrity work, notifications, privacy and the build order. The user stories still apply; the spec adds what they leave open. Section 3 below lists the decisions we made along the way, so you don't have to hunt for them.

The frontend side of connecting to your server is in [TICKETING_FRONTEND_TICKET.md](TICKETING_FRONTEND_TICKET.md).

---

## 1. How to see what the app expects

- **Run it on sample data:** `npm run dev:mock`, then log in with any password:

  | Phone | Person | Role | Lands on |
  |---|---|---|---|
  | 0200000010 | Ama Serwaa | Station master (Accra) | Trips |
  | 0200000011 | Yaw Boakye | Ticketing officer **and** boarding officer (Accra) | Overview |
  | 0200000012 | Efua Mensah | Boarding officer (Accra) | Boarding |
  | 0200000013 | Kwabena Ofori | Driver | My trips |
  | 0200000014 | Adwoa Badu | Finance officer | Reconciliation |
  | 0200000015 | Kojo Nyarko | Auditor | Activity log |
  | 0200000001 | Abena Owusu | Admin (the bus company's operator administrator) | Admin dashboard; Ticketing Hub through the hub switcher |
  | 0200000006 | Nana Osei | Super admin (M&M platform administrator) | Admin dashboard; Ticketing Hub, Platform |
  | 0200000003 | | Parcel front desk | Parcel Hub, Bus Cargo |

  Nothing leaves the browser in this mode. The public booking site is at `/book` (no sign-in). Mobile Money payments confirm after a few seconds; card payments after 3 seconds.
- **Reference backend.** The sample backend runs in the browser and behaves the way the real one must. Use it as a worked example of each endpoint, including validation and error messages:
  - [src/mocks/ticketingMock.ts](../src/mocks/ticketingMock.ts): every endpoint;
  - [src/mocks/ticketingMock.test.ts](../src/mocks/ticketingMock.test.ts): 48 tests, each an acceptance check for you.
- **Field names and types.** These files are the contract:
  - [src/utils/ticketingRules.ts](../src/utils/ticketingRules.ts): every record, and the rules;
  - [src/services/ticketingService.ts](../src/services/ticketingService.ts): every staff request and response shape;
  - [src/services/publicBookingService.ts](../src/services/publicBookingService.ts): the public site's requests.

  The rule functions in `ticketingRules.ts` (`policyProblems`, `roleConflict`, `boardingRefusal`, `refundFor`, `luggageCharge`, `reconcile`, `settlementLines`, `settlementTerms` and the others) are plain TypeScript. Port them as they are, so the server and the app agree.

---

## 2. What we need, in order

Everything under `/api-ticketing`, with the Bearer token (except `/public/*`). Until these exist, the hub stays hidden (`VITE_TICKETING` is off). Each stage can go to the test server on its own; the details of every endpoint are in the spec, section 3. The stages follow the spec's build order (section 9).

### Stage 1: accounts and set-up

| Area | Endpoints the app calls |
|---|---|
| Login | `roles[]` in the login response, the six new roles, department `TICKETINGHUB`, a terminal per person (spec section 1.2) |
| Who am I | `GET /me`, `GET /summary`, `GET /performance` |
| Set-up | `/terminals`, `/vehicle-owners`, `/vehicles`, `/drivers`, `/routes`, `/fares`, `/schedules`, `/seat-layouts`, `/policy`, `/staff` (`GET`, `POST`, `PUT /{id}`), `POST /staff/{id}/active`, `/reset-access` |

### Stage 2: trips, counter sales and shifts

| Area | Endpoints the app calls |
|---|---|
| Trips | `GET /trips`, `GET /trips/{id}`, `POST /trips/generate`, `POST /trips`, `POST /trips/{id}/assign`, `/sales`, `/delay`, `/cancel`, `/block-seat`, `/boarding`, `/depart`, `/arrive`, `/queue`, `POST /bookings/{id}/move` |
| Selling | `GET /stops`, `GET /search`, `POST /holds`, `POST /holds/release`, `POST /payments`, `GET /payments/{id}`, `POST /payments/{id}/callback` |
| Approvals | `GET /approvals`, `POST /approvals/{paymentId}` |
| Bookings | `GET /bookings`, `GET /bookings/{id}`, `POST /bookings/{id}/print`, `/sms`, `/seat`, `/reschedule`, `/cancel`, `/luggage` |
| Shift | `GET /shifts/current`, `POST /shifts/open`, `POST /shifts/close` |

Plus the server work in spec section 5: seat locking, holds that lapse, payment verification with the provider, idempotent ticket issuing and signed QR codes. **This is not optional.**

### Stage 3: boarding and the driver

| Area | Endpoints the app calls |
|---|---|
| Boarding | `GET /boarding/trips`, `GET /boarding/trips/{id}`, `POST /trips/{id}/board`, `POST /trips/{id}/unboard` |
| Luggage | `GET /luggage`, `POST /luggage/{id}/collect` |
| Driver | `GET /driver/trips`, `GET /driver/trips/{id}`, `POST /driver/trips/{id}/report` |

### Stage 4: finance and audit

| Area | Endpoints the app calls |
|---|---|
| Money | `GET /finance/transactions`, `GET /finance/reconciliation`, `POST /finance/exceptions/resolve`, `POST /finance/adjustments` |
| Refunds | `GET /refunds`, `POST /refunds/{id}` |
| Shifts | `GET /finance/shifts`, `POST /finance/shifts/{id}/review` |
| Settlements | `GET /finance/settlement`, `GET /finance/statements`, `POST /finance/statements` |
| Audit | `GET /audit/log` |

Plus a daily import of each payment provider's settlement report (spec section 3.5).

### Stage 5: platform, public booking site and Parcel Hub

| Area | Endpoints the app calls |
|---|---|
| Platform | `GET /platform/operators`, `POST /platform/operators`, `PUT /platform/operators/{id}`, `GET /platform/operators/{id}/activity`, `GET /platform/fees`, `PUT /platform/fees` (per company) |
| Public site | `GET /public/stops`, `/public/search`, `/public/trips/{id}/seats`, `POST /public/holds`, `/public/holds/release`, `/public/payments`, `GET /public/payments/{id}`, `GET /public/booking`, `POST /public/booking/cancel`, `/public/booking/reschedule` |
| Parcel Hub | `GET /pms/trips`, `POST /pms/trips/{id}/cargo`, `DELETE /pms/trips/{id}/cargo/{ref}`, `POST /pms/trips/{id}/cargo/{ref}/handover` |

Plus rate limits and a one-time code on the public site (spec section 3.7).

**Errors.** The app shows the server's `message` to staff word for word, so write it for them ("Seat 4 was just taken. Pick another seat.", not "Conflict"). For a 400, put field errors in `data` as `{ field: message }`; the app shows each one under its field. Full rules in spec section 1.1.

---

## 3. What we decided

### 3.1 Bus companies, roles and terminals
- **Each bus company (operator) is a tenant.** A company's `ADMIN` is its operator administrator; M&M's `SUPER_ADMIN` is the platform administrator. Find the company from the token, never from the request. **Please confirm this works for you.**
- **Six new roles**, and a person can hold several: the login response gains `roles[]` next to `role`. Two combinations are refused: an auditor holds no other role, and a ticketing officer can't also be finance (spec 1.2).
- **Two sample companies.** Sample Express (every sample login works there) and Coastal Line, which runs Accra to Kumasi too. The sample keeps their records apart the way your server must: Sample Express's staff can't find Coastal Line's passengers, while the public site searches and books both.
- **A terminal per person** for station masters, ticketing and boarding officers and drivers. Terminals could be the existing offices with a type, or a new table: your choice, **please tell us which**.
- **Driver login.** The sample links a driver's login to their driver record by name. You need a real link, such as `driverId` on the staff account.

### 3.2 Seats and payments
- **One seat list** for the counter, the public site and the station master. Two holds on one seat must never both succeed (spec 5).
- **Seats for MVP:** a passenger who gets on or off at a middle stop holds the seat for the whole trip. Only the price differs.
- **Tickets are issued only when the provider confirms the money**, once, however many callbacks arrive. Money that arrives after the hold lapsed issues no ticket and shows up in reconciliation.
- **The QR code is signed with HMAC** and re-signed after any seat or trip change, so an old printout stops working. A ticket boards once.
- **Reprints are counted, never sold again.** Refunds are never paid at the counter: cancelling creates a request that finance decides, and never the person who asked.

### 3.3 Money figures are settings
**No business figure is fixed in code.** The bus company's admin sets refunds, trip changes, online booking, luggage, which passenger details to collect, the union levy and the bus owners' share on Policies. The M&M platform admin sets M&M's commission and the online booking fee **for each company** on Platform. Settlements combine them with `settlementTerms`, and each saved statement keeps the figures it used (spec 4).

### 3.4 Finance
- **Corrections are new records** (`ADJUSTMENT`, linked to the original), never edits.
- **Reconciliation needs each provider's settlement report:** a daily import or API from MTN MoMo, Telecel, AirtelTigo and the card acquirer. **We need to know which providers and what format.**
- **Auditors read everything and change nothing.**

### 3.5 Public site and Parcel Hub
- **The public booking site lives in this app at `/book`**, like `/receive` for parcel customers. It needs rate limits and, on the live site, a one-time code to the phone before a booking is shown or changed (spec 3.7, 7).
- **The bus arriving doesn't mark a parcel received.** Parcel staff confirm each handover. The Parcel Hub should be told of departures, delays and arrivals by event or webhook (spec 3.8).

---

## 4. Questions for the client, not for you

These are business decisions. We'll get answers from M&M and pass them on.

1. Which operator and routes are in the pilot.
2. Real seat layouts.
3. Payment providers, and who owns settlement with them.
4. Whether fill-and-go trips can be booked online.
5. Whether the online booking fee is refunded when the company cancels a trip. The sample says it isn't.
6. The manual procedure for network outages.

The money figures (refunds, fees, levy, shares) and the passenger details to collect are no longer questions: the admins set them in the app (spec section 4, and section 3.3 below).

---

## 5. How we'll wire it together

1. As each stage reaches the **test server** (`backend-test`), tell us which endpoints are ready.
2. We point the app at the test server, switch on `VITE_TICKETING` there, and go through each role's screens, writing back what doesn't match (like the HR review).
3. Payments are tested only with the providers' test accounts and our own phones, never with live accounts or real passengers.
4. Nothing is tested against the live server. When we look at live data locally, the app blocks every request that would change anything (`VITE_READ_ONLY`).
5. Once a pilot company is set up and its admin has set its figures, we switch on `VITE_TICKETING` on the live site.

---

## 6. The 53 user stories, one by one

"Built" means the screen and the sample backend do it, with tests. "Needs you" means the screens are ready but the story only works for real once the server does its part. Nothing is live until your endpoints exist.

| Role | Built | Needs you |
|---|---|---|
| 1. Platform administrator | US-01 companies; US-02 branding and fees per company; US-03 tickets, M&M's earnings and activity per company | US-04 keeping companies apart: the sample does it, your server must enforce it (spec 1.1) |
| 2. Operator administrator | US-01 to US-05 set-up, staff, routes, seat plans, policies; US-06 sales, occupancy and departures by terminal | |
| 3. Station master | US-01 to US-06, including the cargo manifest on the trip page | |
| 4. Ticketing officer / cashier | US-01 to US-08, including the passenger details the company asks for and the printed luggage tag | |
| 5. Boarding officer | US-01 to US-05 | |
| 6. Driver | US-01 to US-03 | |
| 7. Finance officer | US-01 to US-05 | US-01 needs the providers' settlement reports (spec 3.5) |
| 8. Passenger | US-01 to US-04, US-07, US-08; US-05 printable ticket and SMS; US-06 find, cancel and change a booking | US-05 email confirmation (the app collects the address; your server sends it). US-06 the one-time code to the phone (spec 7) |
| 9. Parcel officer | US-01, US-02, US-04, US-05 | US-03 departure, delay and arrival updates pushed to the Parcel Hub; today the page shows them when it reloads |
| 10. Auditor | US-01 to US-03 | |

**Shared requirements (brief section 11).** Seat and payment integrity, printing, ticket retrieval and manifest export are built on sample data, and the server work is in spec section 5. **Not built:** showing cached information during a network outage, and the manual outage procedure, which the business still has to decide (section 4).
