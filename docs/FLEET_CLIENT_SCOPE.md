# Fleet & rider operations: what we're delivering and what we need from you

This covers SOP Volume 7 (Fleet & Rider Operations) in ParcelFlow. It lists what the system will do, what it can only partly do, what stays a matter of people and procedure, and five decisions we need from you. The screens are built; they go live once our backend work is finished.

---

## What ParcelFlow will do

**For riders (the "My bike" tab in the rider app)**
- Daily pre-ride inspection of the 32 checks in Appendix A, with a photo for any failed safety item, the odometer and fuel level, and the rider's own readiness check (helmet and gear, fit to ride, phone charged, box secure, load safe). The result (Pass, Pass with monitoring, Do not dispatch) is worked out automatically.
- Report a defect at any time, with photos.
- Report a breakdown, accident, theft or near miss with the phone's location, photos and a one-tap emergency call. The branch manager is notified immediately.
- Reminders when their licence is about to expire.

**For branch managers (Fleet & Riders)**
- **Today:** which riders are cleared to ride and why not; verify inspections; issue a vehicle (check-out) and take it back (check-in) with odometer, fuel, condition, keys and equipment; a key register of keys not returned.
- **Assignment control:** parcels can't be assigned to a rider who isn't cleared (no verified inspection, failed inspection, vehicle off the road, expired licence or vehicle documents).
- **Vehicles:** the fleet register (asset number, plate, chassis, purchase, usual rider, tracker number), documents with expiry dates and renewals, transfers between stations signed by both sides, and disposal requests.
- **Defects and repairs:** every defect gets a decision (keep using and monitor, restricted use, remove from service). Safety-critical defects always take the vehicle off the road. Repairs go through a work order: quote, approval, workshop, parts and labour, invoice, and a manager's check before the vehicle returns to service. Service schedule by km and by date.
- **Incidents:** the SOP response steps on screen, hand-over of the rider's parcels and cash to a rescue rider, police and insurance references, review and close with lessons learned.
- **Fuel:** fill-ups per vehicle with receipts, consumption per vehicle, and unusual fills flagged.
- **Riders:** a scorecard (deliveries, cash, safety, inspections, vehicle care, fuel) and a coaching log for the risky habits in Appendix D.

**For admins**
- Everything above across all stations, plus the fleet KPIs of Appendix C (availability, inspection compliance, service compliance, breakdowns per 1,000 km, maintenance cost per vehicle, fuel cost per km, downtime, utilisation, accidents per 10,000 km, repeat defects), a repair-or-replace review per vehicle, approval of large repairs and disposals, and the fleet rules.

**Automatic checks**
- Vehicles with expired insurance, roadworthy or registration are taken off the road each night until renewed. Reminders go out 30, 7 and 1 day before expiry.
- Every action is recorded with who did it and when. Nothing is deleted.

---

## What's only partly possible

| SOP item | What we can do | What's missing |
|---|---|---|
| **TracksolidPro trackers** | Store each vehicle's tracker ID and IMEI. | Mileage, location, speeding, power-cut and after-hours alarms need access to the Jimi IoT Open API (see decision 1). Until then, staff open TracksolidPro separately. |
| **Odometer and distance** | Riders and managers enter the reading at inspection, check-out, check-in and fuel; it can never go backwards. | Hand-entered readings can be wrong. With the tracker API we can read mileage automatically. |
| **Speeding and unsafe riding** | Managers record what they see or hear about in the coaching log, and it lowers the rider's score. | Measured speeding needs the tracker API. Phone GPS isn't reliable enough to accuse a rider. |
| **After-hours use** | Issuing a vehicle in the after-hours window needs an approval and a reason. | Detecting a vehicle that moves at night without a check-out needs the tracker API. |
| **Fuel** | Fill-ups per vehicle, receipts, consumption and flags. | Fuel requests in the rider app don't yet capture the vehicle and odometer; we're adding that. Siphoning can only be suspected from the figures, not proved. |
| **Customer complaints, on-time delivery, punctuality** | The scorecard has places for them. | ParcelFlow doesn't record complaints, delivery promises or shift start times yet, so those parts are left out of the score for now. |
| **Checking documents are genuine** | Store the document, number, expiry date and a scan; record who checked it. | We can't check them against DVLA or insurers. A person must check the original. |
| **Workshop and parts suppliers** | Record vendor, quote, parts and labour, invoice and warranty. | No supplier catalogue or purchasing; the vendor isn't on the system. |
| **Training records** | — | Rider induction and refresher training aren't tracked. We can add this later if wanted. |

---

## What stays outside the software

These parts of the SOP depend on people and procedure. The system records them but can't do them:
- Riding conduct and road law, and the decision to discipline a rider. The system shows the evidence; HR decides.
- Emergency response, first aid, police reports and insurance claims. The app shows the steps and stores the references.
- Liability for damage, losses and cash shortages, and any deductions from pay.
- Physical control of keys, spare keys and the parking area.
- Rider medical fitness, alcohol and drug checks beyond the rider's own declaration.
- Choosing workshops and negotiating prices.

---

## Decisions we need from you

| # | Decision | What we've set for now |
|---|---|---|
| 1 | **TracksolidPro access.** Can you request Jimi IoT Open API access (an app key and secret) for your TracksolidPro account, or put us in touch with your Jimi/TracksolidPro reseller? | Tracker ID and IMEI stored only; no live data. |
| 2 | **When a rider isn't cleared: block or warn?** *Block* means parcels can't be assigned until the rider has a verified inspection and a checked-out vehicle. *Warn* means the manager sees a warning, gives a reason, and can go ahead. | **Block** |
| 3 | **Repair approval limit.** Repairs quoted above this amount need an admin's approval; at or below it, the branch manager approves. | **GHS 500** |
| 4 | **After-hours window.** Vehicles issued in this window need approval and a reason. | **20:00 to 06:00** |
| 5 | **Service interval** for vehicles without their own. | **Every 3,000 km or 90 days**, whichever comes first |

All five can be changed at any time by an admin under **Fleet & Riders → Rules**, so we can start with these and adjust.

Two smaller questions:
- **Asset numbers:** we've used the format MM-MC-001 (motorbikes) and MM-TC-001 (tricycles). Do you already number your vehicles another way?
- **Who receives incident alerts** besides the branch manager (for example a fleet officer or operations head)?

---

## What happens next

1. Our backend team builds the server side (about the scope of the list above).
2. You send us the vehicle list (asset number, plate, make, model, station, usual rider, tracker IMEI) and current document expiry dates, and we load them.
3. We train branch managers and riders, starting with one station.
4. Once you answer decision 1, we connect TracksolidPro.
