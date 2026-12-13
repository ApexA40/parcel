# HR testing checklist: test server

For whoever tests the HR pages against the backend developer's test server (`backend-test`), before HR goes to the live server.

Allow about 2 hours. Work through it in order: later steps use the staff, leave and training records created earlier.

---

## Before you start

**Accounts.** You need one test login for each of these, all in the same company:

| Who | Notes |
|---|---|
| Admin (HQ) | Sees all stations. |
| Manager A | Manager of station A. |
| Manager B | Manager of a *different* station B. Needed for the "own station only" checks. |
| Rider | At station A, and set up as an employee (step 2 creates one if needed). |
| Front desk | At station A. |

Use made-up names and phone numbers. Don't use real staff records.

**Running the app against the test server.**
1. In the project folder, run `npm run dev:test`.
2. Open the address it prints (usually http://localhost:5173) in Chrome.
3. Open Chrome's developer tools (F12) and its **Network** tab. Keep it open: it's how you capture what went wrong.

**Never test against the live server.** The live app is the `backend-new` address. If the address bar or the Network tab shows `backend-new`, stop.

**When something fails**, write down:
- the step number;
- what you did and what you expected;
- what happened (a screenshot of the page);
- from the Network tab, the failing request (in red, or status 400/403/409/500): click it, then copy its **Payload** and its **Response**.

Send these to the backend developer, or to us if the page itself looks wrong.

---

## 1. Admin: overview

Log in as **Admin**. Open **HR** (address `/hr/dashboard`).

- [ ] 1.1 The HR dashboard loads with charts, no error messages, and no "undefined" or "NaN" anywhere.
- [ ] 1.2 The station picker shows all stations. Choosing one changes the figures.
- [ ] 1.3 Each item in the HR menu opens without an error: Attendance, Leave, Staff, Training, Performance, Cases, Moves & exits, Payroll input, Rules.

## 2. Admin: staff and dates

Dates are what the backend just changed, so check each one carefully: the date you enter must be the date you see after saving and **reloading the page**.

- [ ] 2.1 **Staff → add a person** at station A: full name, phone, job title, start date. Save. Reload. The start date is the one you entered, and the probation end date is filled in.
- [ ] 2.2 Open their file. **Edit details**: change the phone. Save and reload. It stuck.
- [ ] 2.3 **Change pay** with an "Effective from" date. Save and reload. Amount and date are right.
- [ ] 2.4 **Add a document** with an expiry date. Save and reload. The expiry date is right.
- [ ] 2.5 Make a second person a **temporary** worker with an end date. Save and reload. The end date is right.
- [ ] 2.6 **Staff → critical roles**: add one with a holder and a backup. The list shows their **names** and the **station name**, not codes.

## 3. Admin: moves and exits

- [ ] 3.1 **Moves & exits → Propose a move**: transfer a person from station A to B, with an "Effective from" date. The list shows both **station names** and the right date.
- [ ] 3.2 Approve the move. Its status changes, and the person's file shows the new station from that date.
- [ ] 3.3 **Start an exit** for another test person: notice date and final working day. Reload. Both dates are right, and the exit shows the **station name**.
- [ ] 3.4 Tick a few clearance items, then close the exit. The person shows as having left.

## 4. Admin: training

- [ ] 4.1 **Training → new session** for tomorrow, with two or three people. Save and reload. The date is right, and the people are listed **by name**.
- [ ] 4.2 Before you record attendance, the session says it **isn't marked yet**. It must *not* say "0 attended".
- [ ] 4.3 **Record attendance**: tick one person, leave the others. Reload. It shows "1 of N attended".
- [ ] 4.4 Make another session and record attendance with **nobody** ticked. It shows "0 of N attended", not "not marked".
- [ ] 4.5 In a person's file, a sign-off with a refresher date shows that date correctly.

## 5. Admin: leave, performance, cases, payroll, rules

- [ ] 5.1 **Leave → Record leave** for a person, from today for 2 days. It appears with the right dates.
- [ ] 5.2 **Performance**: start a review for someone and save it. It appears in their file.
- [ ] 5.3 **Cases → Open a case** with a checkpoint date. Reload. The checkpoint date is right.
- [ ] 5.4 **Payroll input**: this month's sheet loads and lists the test people.
- [ ] 5.5 **Rules**: change one value (for example, minutes before someone counts as late), save, reload, then change it back.

## 6. Manager: own station only

Log in as **Manager A**.

- [ ] 6.1 HR opens. Staff, Attendance, Leave and Training show **only station A**. There's no station picker.
- [ ] 6.2 Open a person's file. **Pay is hidden** (managers don't see salaries).
- [ ] 6.3 **Attendance**: mark someone late with a reason. Save. It shows in the register.
- [ ] 6.4 **Leave**: approve or decline a request.
- [ ] 6.5 **Payroll input** is not in the menu.
- [ ] 6.6 **Another station is blocked.** In the admin login, open a station-B person's file and copy its address from the address bar. As Manager A, paste that address. You should see a "not allowed" message (403 in the Network tab), not the file.

Log in as **Manager B**:

- [ ] 6.7 Only station-B people appear. The person moved in step 3 appears here after the move date.

## 7. Rider and front desk: My HR

Log in as the **Rider**. Open **Me** (`/rider/me`).

- [ ] 7.1 The page loads with Today, Leave and My training.
- [ ] 7.2 **Tell your manager → Late**: pick today, an arrival time and a reason. Send. It shows "in by [time]". As **Manager A**, it appears in today's attendance.
- [ ] 7.3 **Request leave**: next week, 2 days, with a cover. Send. The request shows with the right dates. As **Manager A**, approve it; back as the rider, it shows approved.
- [ ] 7.4 **Raise a concern**. Send. As **Admin**, it appears under Cases.

Log in as **Front desk**. Open **My HR** (`/parcel/my-hr`):

- [ ] 7.5 The same page loads, with their own details only.

## 8. The availability gate (most important)

Riders who shouldn't work must not get parcels.

- [ ] 8.1 As **Admin** or **Manager A**, put the test rider **on leave for today** (Leave → Record leave), or change their status to **suspended**.
- [ ] 8.2 As **Manager A** or **Front desk**, try to **assign a parcel** to that rider. It must be **refused**, with a message saying why (409 in the Network tab). Use a test parcel, not a real customer's.
- [ ] 8.3 End the leave, or set the rider back to active. Assigning now works.

## 9. Finish

- [ ] 9.1 No page showed "undefined", "NaN", "Invalid date" or a blank screen.
- [ ] 9.2 Every failure is written down with its Payload and Response.
- [ ] 9.3 Delete or mark as left the test people you created, so they don't show in reports.

When everything passes, tell the backend developer HR is ready for the live server.
