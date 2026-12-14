# Ticket: Ticketing Hub (frontend): finish, test and connect to the backend

**Area:** web app, Ticketing Hub (`/ticketing/…`), public booking site (`/book`), Parcel Hub Bus Cargo (`/parcel/bus-cargo`)
**Branch to start from:** `feature/ticketing-hub`
**Depends on:** backend work in `docs/TICKETING_BACKEND_SPEC.md` (part B only)

## Background

The Ticketing Hub is a third workspace next to the Parcel Hub and the Delivery Hub, for bus terminal ticketing, from the M&M TMS user stories (MVP v1.0). Bus companies set up their routes and buses, station masters run the day's trips, ticketing officers sell at the counter, boarding officers check tickets at the bus, and finance reconciles and settles the money. Passengers can also book online at `/book`.

**The screens are already built** and run on sample data, all 8 phases. This ticket takes them from "works on sample data" to "in use at a pilot terminal".

Before you start:
- Run `npm run dev:mock` and log in with any password. The logins are in section 1 of `docs/TICKETING_BACKEND_HANDOVER.md` (station master `0200000010`, ticketing officer `0200000011`, boarding officer `0200000012`, driver `0200000013`, finance `0200000014`, auditor `0200000015`, admin `0200000001`, super admin `0200000006`).
- Read `docs/TICKETING_BACKEND_SPEC.md`. **It is the contract with the backend.**

Where things are:

| What | Where |
|---|---|
| Screens | `src/screens/Ticketing/`: `TicketingHub` (routing by `/ticketing/:section`), `ticketingSections.ts` (sidebar, titles, who sees what), one file per page, `ticketingUi.tsx` (seat board and shared pieces), `TicketSlip.tsx` (80 mm printed ticket) |
| Public site | `src/screens/Book/PublicBooking.tsx`, with its own API client `src/services/publicBookingService.ts` |
| Parcel Hub | `src/screens/BusCargo/BusCargo.tsx`, linked from `ParcelSidebar.tsx` |
| Rules and messages | `src/utils/ticketingRules.ts`, tested in `ticketingRules.test.ts` |
| API calls | `src/services/ticketingService.ts` |
| Sample backend | `src/mocks/ticketingMock.ts`, tested in `ticketingMock.test.ts` |
| Layout | `src/layouts/TicketingLayout.tsx` and `TicketingSidebar.tsx`; the hub switcher in the top bar |
| UI kit | `src/screens/Fleet/fleetUi.tsx`. Please reuse it rather than adding new components. |
| Browser tests | `e2e/ticketing*.e2e.ts` (37 tests) |
| Feature flag | `VITE_TICKETING=true` shows the hub, `/book` and Bus Cargo. Without it they stay hidden. Sample-data mode always shows them. |

**Sample data lives in the browser page.** A full page reload resets it, so the browser tests move between pages with sidebar links, not `page.goto`, once they've set something up.

---

## Part A: now, no backend needed

### A1. Real devices at the terminal
- **Ticket printer.** Print the 80 mm slip (`TicketSlip.tsx`) on the thermal printer the pilot terminal will use. Check the margins, the QR size (it must scan from a phone camera at the door) and that one ticket is one slip.
- **Scanner.** Most USB and Bluetooth barcode scanners type the code and press Enter. Check this with the pilot's scanner in the "Ticket code" box on Boarding.
- **Camera.** The camera button uses the browser's built-in barcode reader (`BarcodeDetector`), which Chrome on Android has, but Safari on iPhone and Firefox don't. There the page falls back to typing or a scanner. If boarding officers will use iPhones, add a small QR library as the fallback.

### A2. Keyboard use at the counter
Ticketing officers sell all day. Add:
- `/`: focus the From box on Sell
- `Enter` in the search: search
- `Ctrl+Enter`: take payment
- `F`: find a booking

Show the shortcuts in a small help, and don't fire them while typing in a field.

### A3. Accessibility pass
- Every control reachable and usable by keyboard, with a visible focus, including the seat board.
- Seat states (free, held, sold, boarded, blocked) have text, not only colour. The legend already exists; check that screen readers announce each seat's state.
- The hold countdown on Sell and `/book` isn't announced every second.

### A4. Phone width
- `/book` and `/book/manage` are built for phones. Check every step at 390 px with no sideways scroll.
- Boarding, Luggage and My trips are used standing at the bus: check them at 390 px too.

### A5. Ask before leaving a sale
While seats are held and payment isn't finished on Sell or `/book`, warn on closing the tab or changing page, and release the hold when the person leaves.

---

## Part B: when the backend endpoints arrive

The backend developer builds in the order of the spec's section 9. Start each step when its endpoints are on the test server (`backend-test`).

### B1. Check the server against the app before testing pages
We did this for HR, and it found real mismatches. The test server publishes its API listing at `https://backend-test.mandmservicescorp.org/shortly/v3/api-docs`. Compare it with `ticketingService.ts` and `publicBookingService.ts`:
- every path and method the app calls exists, under `/api-ticketing`;
- field names and types match the types in `ticketingRules.ts` and the services;
- the login response carries `roles[]` and the new roles.

**Watch the dates and money.** The spec uses epoch milliseconds for times, `YYYY-MM-DD` for dates in queries, and GHS as a plain number. The HR backend got dates wrong; see `docs/HR_BACKEND_REVIEW.md`.

Report mismatches to the backend developer. Where it's cheap and safe, make the app accept both shapes, as `src/services/peopleNormalize.ts` does for HR.

### B2. Test every page on the test server
- Run `npm run dev:test` with `VITE_TICKETING=true`, and log in with test accounts on the test server.
- Do the flows in the browser tests as each role: admin (set-up), station master (trips, approvals), ticketing officer (sell, bookings, shift), boarding officer, driver, finance, auditor, super admin (platform), a passenger on `/book`, and parcel front desk (Bus Cargo).
- **Two officers, one seat.** On two computers, hold the same seat at the same moment: one must get "Seat N was just taken."
- **Payments** only with the providers' test accounts and our own phones. Check a declined prompt, a slow confirmation and a repeated callback (one ticket only).
- For each failure, send the backend developer the request, the response and what the spec says.

**Never send test writes to the live server.**

### B3. Turn it on
1. After sign-off on the test server, the pilot company's admin sets up terminals, buses, routes, fares and staff, and **sets its policy, passenger details and settlement shares**. M&M's platform admin sets M&M's fees for that company. No sample figure should reach the live system.
2. Build with `VITE_TICKETING=true` for staging, then for live.
   The Platform page lists every company with its tickets and M&M's earnings: check the pilot company's figures there after the first day.
3. Pilot at one terminal with cash and Mobile Money first. Turn on online booking (Policies, "Sell tickets online") once the counter runs smoothly.

---

## Part C: later

- **Email tickets** next to SMS (spec section 6).
- **Network outages.** Once the business decides the manual procedure, add a way to enter tickets sold on paper afterwards (spec section 8).
- **Pushed trip updates to the Parcel Hub.** Bus Cargo reloads to see departures and arrivals; switch it to the backend's events once they exist (spec section 3.8).
- **One-time code on Manage a booking**, once the backend sends it (spec section 7).

---

## Rules for this work

- **The spec is the contract.** If the app and the spec need to differ, change the spec in the same PR and tell the backend developer.
- **Rules live in `ticketingRules.ts`.** When a rule changes, update its test and the sample backend too, so sample mode keeps matching the real behaviour.
- **No business figure in code.** Refunds, fees, levy and shares come from the policy and the platform fees.
- **Keep the checks green before each PR:**
  - `npm test` passes.
  - `npm run e2e` passes.
  - The type-check doesn't add errors (`npx -p typescript@5.6 tsc -p tsconfig.app.json --noEmit`; there are 134 old errors elsewhere today).
  - `npm run build` passes. The build fails if any single file is over 3 MB (the offline cache limit), so keep new screens lazy-loaded.
- **Words on screen:** plain, short and for the person at the counter or the bus door, as in the existing screens. Error messages say what to do.

## Done when

- [ ] Part A merged, with the browser tests passing.
- [ ] Each backend step from the spec's build order checked (B1) and tested on the test server (B2).
- [ ] The pilot terminal sells, boards and reconciles on the live app.
- [ ] Online booking switched on for the pilot company.
