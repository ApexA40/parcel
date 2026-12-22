# Ticket: return parcels (frontend): connect to the backend

**Area:** web app, Returns (`/parcel/returns`, `/delivery/returns`)
**Depends on:** [RETURNS_BACKEND_SPEC.md](RETURNS_BACKEND_SPEC.md), stages 1 and 2 of [RETURNS_BACKEND_HANDOVER.md](RETURNS_BACKEND_HANDOVER.md)

## Where things are

| What | Where |
|---|---|
| Screen | `src/screens/Returns/Returns.tsx` |
| Rules and records | `src/utils/returnRules.ts`, tested in `returnRules.test.ts` |
| API calls | `src/services/returnsService.ts` |
| Sample backend | `src/mocks/returnsMock.ts`, tested in `returnsMock.test.ts` |
| Browser tests | `e2e/returns.e2e.ts` |
| Starting a return from a parcel | `src/screens/ParcelSearch/ParcelSearch.tsx`, Actions |
| What the recipient sees | `src/screens/CustomerParcelHub/trackParcelUtils.ts` |
| Feature flag | `VITE_RETURNS=true`. Sample-data mode always shows Returns |

## Part A: done, on sample data

- [x] To decide: failed deliveries and refused parcels, with Deliver again and Return to sender
- [x] Going back: three routes, with send, arrive, hand over and cancel
- [x] Finished returns, search, and the history of each return
- [x] Start a return from Parcel Search
- [x] Parcel Search and the customer page show "Going back to sender"
- [x] The sender's text, shown to staff before they start a return, and a warning when it wasn't sent
- [x] Driver Payments shows the original driver as owed, once, when the parcel is back with the sender
- [x] Return fee: 0 by default, set by a manager for the station or for one parcel, collected at handover
- [x] Returning parcels are left out of recipient text lists

## Part B: when the backend is on the test server

1. Set `VITE_RETURNS=true` in the test build.
2. Test with two stations and two logins:
   - A sends a parcel to B, B confirms arrival and hands it over.
   - A sends one by driver and confirms the handover.
   - A keeps one for the sender to collect, then cancels it.
3. Try to assign a returning parcel to a rider, and to mark it picked up. Both must show the server's message.
4. Check a failed delivery with Deliver again: it shows in Package Assignments, and the rider's failed count doesn't change.
5. Open a returning parcel as the recipient on `/receive`: no amount to pay and no delivery button.
6. Use your own phone as the sender's number: one text arrives when the parcel is ready, and it says only that the delivery failed.
7. After the handover, open the original driver in Driver Payments: the parcel is ready to be paid, marked "returned to sender". Pay it, and check it can't be paid again.
8. As a manager, set a return fee on the Returns page. Start a return, hand it over, and check the money shows in that station's cash-up. Front desk must see the fee but not be able to change it.
9. When all pass, set the flag in the live build.

## Done when

- [ ] Part B passes on the test server.
- [ ] The flag is on in the live build, and front desk and managers see Returns.
