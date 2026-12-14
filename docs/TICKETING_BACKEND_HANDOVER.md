# Ticketing Hub: backend handover

**Area:** web app, Ticketing Hub (`/ticketing/…`), from the M&M TMS user stories (MVP v1.0, 14 December 2026)
**Frontend status:** phase 1 of 8 (foundation) built on sample data. This note grows with each phase.

The Ticketing Hub is a third workspace next to the Parcel Hub and the Delivery Hub, for bus terminal ticketing. The screens run on sample data today. To see them, run `npm run dev:mock` and log in with any password as one of these users:

| Phone | Person | Role |
|---|---|---|
| 0200000010 | Ama Serwaa | Station master |
| 0200000011 | Yaw Boakye | Ticketing officer **and** boarding officer |
| 0200000012 | Efua Mensah | Boarding officer |
| 0200000013 | Kwabena Ofori | Driver |
| 0200000014 | Adwoa Badu | Finance officer |
| 0200000015 | Kojo Nyarko | Auditor |
| 0200000001 | Abena Owusu | Admin (the bus company's operator administrator) |

The sample backend is `src/mocks/ticketingMock.ts`, and its tests are in `ticketingMock.test.ts`. The shared rules are in `src/utils/ticketingRules.ts`. **Where this note and the sample backend disagree, ask: one of them is wrong.**

The hub stays hidden on the live site until `VITE_TICKETING=true` is set.

## 1. Decisions already made

- **Each bus company (operator) is a tenant.** We reuse the existing multi-company setup. A company's `ADMIN` is its operator administrator. M&M's `SUPER_ADMIN` is the platform administrator. **Please confirm this works for you before phase 2.**
- **The public booking site lives in this app at `/book`**, like `/receive` for parcel customers (phase 8).
- **Seats for MVP:** someone getting on or off at a middle stop still holds the seat for the whole trip. Only the price differs.

## 2. Accounts and roles (needed now)

1. **New role values**, accepted wherever roles are stored, created and returned:
   `STATION_MASTER`, `TICKET_OFFICER`, `BOARDING_OFFICER`, `TRANSPORT_DRIVER`, `FINANCE_OFFICER`, `AUDITOR`.
   `TRANSPORT_DRIVER` is a bus driver. It is not the same as `RIDER`, the parcel delivery rider.
2. **Several roles per person.** The brief says one employee may hold several roles. Please add a `roles` list to the login response next to the existing `role`:
   ```json
   { "userId": "…", "token": "…", "role": "TICKET_OFFICER", "roles": ["BOARDING_OFFICER"], "office": { … } }
   ```
   `role` stays the main role, so older screens keep working. The app treats the person as holding all of them. Leave `roles` out or send `[]` when there are none.
3. **New department value `TICKETINGHUB`**, next to `PARCELHUB` and `DELIVERYHUB`, when creating users.
4. **A terminal per person.** Station masters, ticketing officers, boarding officers and drivers belong to one terminal. Admins, finance officers and auditors cover all terminals. Terminals could be the existing offices with a type, or a new table. Your choice; tell us which.

## 3. Rules for every ticketing endpoint

- Base path: **`/api-ticketing`**. Every endpoint needs the login token.
- **Find the operator from the token, never from the request.** No request names an operator, so nobody can ask for another company's records (brief: platform admin US-04, security).
- **Refuse anyone without a ticketing role** (the six above, `ADMIN` or `SUPER_ADMIN`): HTTP 403 with
  `"The Ticketing Hub is for ticketing staff and administrators."`
- Errors use the usual shape: `{ "message": "…", "data": { "field": "problem" } }`, with 400 for field problems and 404 for unknown records.
- Times are milliseconds since 1970 (like the rest of the API). Money is in GHS as a number.

## 4. Phase 1 endpoints (read-only)

Phase 1 only reads the company's set-up. Creating and editing these records comes in phase 2, so the frontend can live with records you enter in the database for now.

| Method and path | Returns | Notes |
|---|---|---|
| `GET /me` | `{ operator, terminal, roles }` | `terminal` is null for people who cover every terminal. `roles` is the full list. |
| `GET /summary` | `{ terminals, routes, vehicles, seats, drivers }` | Counts active terminals and routes, and buses in service with their seats. |
| `GET /terminals` | `Terminal[]` | |
| `GET /routes` | `Route[]` | Stops in travel order, inside each route. |
| `GET /fares?routeId=` | `Fare[]` | 400 without `routeId`, 404 for an unknown route. |
| `GET /seat-layouts` | `SeatLayout[]` | |
| `GET /vehicles` | `Vehicle[]` | |
| `GET /vehicle-owners` | `VehicleOwner[]` | |
| `GET /drivers` | `TransportDriver[]` | |

The record shapes are the TypeScript types in `src/utils/ticketingRules.ts`. In short:

- **Operator** `{ id, name, code, status: "ACTIVE"|"SUSPENDED", phone }`
- **Terminal** `{ id, operatorId, name, code, town, region, phone, active }`
- **Route** `{ id, operatorId, code, name, stops: RouteStop[], distanceKm, reportingMinutes, bookingCutoffMinutes, active }`
  - **RouteStop** `{ id, name, kind: "BOARDING"|"DROPPING"|"BOTH", terminalId, minutesFromStart }`
- **Fare** `{ routeId, fromStopId, toStopId, amount }`: one price per pair of stops a passenger can travel between.
- **SeatLayout** `{ id, operatorId, name, numbering: "NUMBERED"|"UNASSIGNED", rows: LayoutCell[][], capacity }`
  - **LayoutCell** `{ kind: "SEAT", label }` or `{ kind: "AISLE" }` or `{ kind: "EMPTY" }`, row by row from the front. `UNASSIGNED` is for fill-and-go buses where passengers sit anywhere.
- **Vehicle** `{ id, operatorId, regNumber, make, model, layoutId, ownerId, cargoCapacityKg, status: "ACTIVE"|"OUT_OF_SERVICE" }`
- **VehicleOwner** `{ id, operatorId, name, phone }`
- **TransportDriver** `{ id, operatorId, name, phone, licenceNo, licenceExpiry }`

Checks the server should apply when these records are saved (phase 2 will send them): `routeProblems` and `layoutProblems` in `ticketingRules.ts`. A route needs boarding at the first stop and getting off at the last. Stops must come in time order. A seat plan can't contain the same seat label twice.

## 5. Coming in later phases

These need the server and will be specified as their screens are built:

1. Seat locking: two counters, or a counter and the website, never get the same seat. Holds expire on the server clock after 10 minutes.
2. Payments: Mobile Money and card, verified with the provider. A repeated callback never issues a second ticket. Late payments go to a refund or rebooking list.
3. Signed QR codes on tickets, checked at boarding. A ticket is marked used only once, even if two phones scan it together.
4. Records are never erased. Corrections are linked adjustments, and every sensitive action is logged with who, when and why.
5. SMS and email tickets and notices. A failed send never creates a second ticket.
6. Public booking: rate limits, and a one-time code to the passenger's phone before showing or changing a booking.
7. Parcel Hub link: one shared Trip ID, cargo capacity per trip, and trip status changes sent to the Parcel Hub.
8. Settlements for operators, vehicle owners, unions and M&M, calculated on the server.

## 6. Questions for the business (from section 13 of the brief)

Pilot operator and routes, real seat layouts, required passenger fields, refund policy, fees, payment provider and who owns settlement, whether fill-and-go trips can be booked online, and the manual procedure for network outages.
