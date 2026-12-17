# Storage Hub and module access: test checklist

Run this on the **staging build** (`npm run build -- --mode staging`, which talks to backend-test). Use test accounts only. Tick each line.

## A. Module access

- [ ] Log in as a **front desk** user who has only ParcelFlow. The sidebar shows no HR, Contact centre or Storage Hub links. Typing `/hr/…`, `/cc/…` or `/storage/dashboard` sends you back to the parcel screens.
- [ ] As an **admin**, open Users. The role column shows each person's module chips.
- [ ] As the admin, open **Access for {name}** (key icon) on that front-desk user. Tick Storage Hub and save. After they log in again, they can open `/storage/dashboard`.
- [ ] Untick Storage Hub again. After they log in again, Storage Hub is gone.
- [ ] Create a new user with **What they can open** set to HR only. They land in HR, not on the parcel screens.
- [ ] Try to save a new user with no module ticked. The form refuses.
- [ ] A **manager** with every module sees links to ParcelFlow, Contact centre and Storage Hub in each area's sidebar.
- [ ] Call an `/api-storage/…` endpoint as a user without the STORAGE module (e.g. from the browser console). The server answers 403.

## B. Storage-only organisation

- [ ] Open `/storage-hub` and click **Get started**. The sign-up form talks about storage and creates the company with products `["STORAGE"]`.
- [ ] The new admin logs in and lands on the **Storage Hub dashboard**. `/parcel/intake` redirects away.
- [ ] Settings → add a facility (code of 2 to 6 letters or numbers), then zones, racks and shelves.
- [ ] Settings → staff. Add someone with INTAKE + STOREKEEPER at one facility. They see only that facility.

## C. Intake

- [ ] New intake with a student. Phone in 024… form. Add 2 items, each with a whole-item photo.
- [ ] Photos upload. The thumbnails stay visible after a page reload (short-lived links).
- [ ] Leave the typed name different from the student's name. The consent error appears under the name field.
- [ ] Finish. The booking ref and item refs show. **Open the receipt page** works.
- [ ] Print the labels. "Label printed" is recorded on the item.
- [ ] Search the student by **name** and by **hall** in Find. Both work. This checks the `name`/`hall` mapping.

## D. Put away and move

- [ ] Scan or type an item ref. Choose a shelf and type its code. Saved.
- [ ] Type the wrong shelf code. The error appears under the code field.
- [ ] The item's history shows PLACED or MOVED with your name.

## E. Release

- [ ] Release one item to the **owner**. Send the code (it goes to the phone on the booking), enter it, tick the ID and item checks, type the name, and confirm.
- [ ] With payment required: release is blocked until a payment is recorded.
- [ ] Add a **representative** and release to them. The receipt shows their name.
- [ ] The booking shows Part released, then Closed when all items are out.
- [ ] Reverse a release (supervisor approval needed). The item goes back in storage.

## F. Exceptions and approvals

- [ ] Open an exception on an item with an evidence photo. It shows who reported it and when.
- [ ] Add a note and mark it Investigating.
- [ ] Resolve it (resolution of at least 10 characters) and choose the item's new status.
- [ ] On the resolved exception, **Close exception** (supervisor). Its status becomes Closed. *(New backend endpoint.)*
- [ ] A non-supervisor asks to lift a hold. A supervisor approves it in Approvals with a note. The note shows.
- [ ] Known gap: item and booking refs show as "Item 1" and "Open booking" until backend item 4 lands.

## G. Stock count

- [ ] Start a count on one rack. Scan some items, skip one, and scan one from another shelf.
- [ ] Finish. The report shows matched, missing, wrong shelf and unexpected counts.
- [ ] Known gap: the "recorded at / found at" shelf names are blank until backend item 2 lands.
- [ ] Download the CSV. It opens in a spreadsheet.

## H. Reports, audit, dashboard

- [ ] Each report (reconciliation, custody, exceptions, occupancy, revenue) shows column headings and rows. This checks the `{key,label}` mapping.
- [ ] Every dashboard tile shows a number, not a blank. A blank tile means a `kpis` key name differs (backend item 6).
- [ ] The audit log lists the actions you just took, with pages.

## I. Student receipt link

- [ ] Open `/s/{token}` on a phone, logged out. It shows the first name, items with photos, fees and the collection note. No staff names and no shelf locations.
- [ ] A made-up token shows "This link isn't valid or has expired."

## J. Session

- [ ] Let the token expire, or delete it from local storage, then click something in Storage Hub. You should be sent to login. Until backend item 5 lands, you'll see "You don't have permission" instead.
