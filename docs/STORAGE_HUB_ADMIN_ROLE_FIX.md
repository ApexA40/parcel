# Storage Hub: company admins get the wrong storage roles

Hi, we found one blocking problem on backend-test. Existing ParcelFlow companies can't set up Storage Hub.

## What happens

We logged in as the company admin of **Mnm Parcel Delivery Service** and opened Storage Hub. `GET /api-storage/me` returns:

```json
{ "roles": ["SUPERVISOR", "INTAKE", "STOREKEEPER", "RELEASE"], "facilities": [] }
```

That is the role set for a `MANAGER`. Without storage `ADMIN`, the admin can't open Settings or Staff, so nobody can add the first facility or assign staff. Everyone in the company gets "You aren't assigned to a storage facility yet."

## What it should be (spec section 2.3)

When Storage is switched on for a ParcelFlow company, give these storage roles until an admin changes them:

| Platform role | Storage roles | Facilities |
|---|---|---|
| `ADMIN` | `ADMIN` | Every facility |
| `MANAGER` | `SUPERVISOR`, `INTAKE`, `STOREKEEPER`, `RELEASE` | Those linked to their station; none until assigned |
| Anyone else | None, until added on the Staff page | None |

## What we need

1. **Fix the mapping.** A platform `ADMIN` must get storage `ADMIN`, both when Storage is switched on and in `POST /api-admin/modules/migrate`.
2. **Repair existing companies.** Re-run the fix for companies that already have Storage, so their admins get storage `ADMIN`. Don't change roles that an admin has already edited on the Staff page.
3. **`facilities` in `GET /me`** must list the actual active facility objects the user can use. For a storage `ADMIN`, that's every active facility in the company. An empty list should mean the user has none. The frontend uses this list to fill the facility picker.

## How to check

1. Log in as the Mnm company admin and call `GET /api-storage/me`. `roles` should include `"ADMIN"`.
2. Open Storage Hub in the app. An Admin pill should appear, along with a prompt to add the first facility.
3. Add a facility, then on Staff give it to a manager. When that manager logs in, `facilities` should list that facility and the Collection page should open.

Please let us know when this is on backend-test.
