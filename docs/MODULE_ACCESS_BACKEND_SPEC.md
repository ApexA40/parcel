# Module access: backend spec

For the backend developer.

ParcelFlow is sold as **separate modules**:

| Module | Code | Pages |
|---|---|---|
| Parcel & delivery | `PARCEL` | Parcel hub, delivery hub, rider app, and the admin's parcel pages |
| HR | `HR` | HR dashboard (`/hr/…`) |
| Contact centre | `CONTACT_CENTRE` | `/cc/…` |
| Storage Hub | `STORAGE` | `/storage/…` (see `STORAGE_HUB_BACKEND_SPEC.md`) |

**Access to one module never gives access to another.** A front desk officer with parcel access can't open HR, the contact centre or Storage Hub unless they are given it.

The frontend rules are in `src/utils/modules.ts`, with tests in `src/utils/modules.test.ts`. The sample backend is `src/mocks/mockAdapter.ts`: login, `/api-admin/users`, `/api-admin/register` and `/users/{id}/modules`.

---

## 1. Two layers

Someone can open a module only when both of these are true:

1. **The company has it.** The company's `products` list is what it signed up and pays for.
2. **The person was given it.** The user's `modules` list is set by the company admin on the Users page.

Exceptions:
- A **company admin** (`ADMIN`) can open every module the company has. They don't need a `modules` list.
- A **super admin** (platform owner) can open everything.
- **My HR** (staff self-service: leave, training, attendance) is open to every employee of a company that has `HR`. It doesn't need the `HR` module, which is for people who *run* HR.
- Admin pages for users, settings and billing are open to every company admin, whatever modules the company has.

**The server must enforce this too.** Every module's endpoints must refuse with **403** a user who doesn't have that module ("You don't have access to the contact centre. Ask your administrator."). Hiding links in the browser is not security.

| Module | Endpoints to guard |
|---|---|
| `PARCEL` | `/api-frontdesk`, `/api-delivery`, `/api-rider`, and the admin's parcel endpoints |
| `HR` | `/api-people` (except a person's own My HR endpoints) |
| `CONTACT_CENTRE` | `/api-call-center/contact` |
| `STORAGE` | `/api-storage` (except `/api-storage/public`) |

---

## 2. Login

Add two fields to the login response:

```json
{
  "role": "FRONTDESK",
  "companyId": "company-demo",
  "products": ["PARCEL", "HR", "CONTACT_CENTRE", "STORAGE"],
  "modules": ["PARCEL"]
}
```

- `products`: the company's modules.
- `modules`: this person's modules. Only modules the company has. It may be omitted for `ADMIN` and `SUPER_ADMIN`.

**Where people land after login.**
1. Their role's usual page, if they can open it.
2. Otherwise, the first module they have: HR, then the contact centre, then Storage Hub.
3. Otherwise, a "No access yet" page.

**What changes for current users.**
- If login sends **neither** field, the frontend keeps today's behaviour:
  - managers see HR and the contact centre;
  - callers see the contact centre;
  - everyone sees parcels.

  Nobody gets locked out while the backend is being updated.
- Once login sends `products` but no `modules` for a person, that person gets **only their role's own module** (parcels, or Storage for the `STORAGE` role) until the admin gives them more.

**Suggested migration** when this ships, so existing companies keep working:
- `products`: `PARCEL`, plus `HR` and `CONTACT_CENTRE` for companies already using them.
- `modules`:
  - managers: `PARCEL`, `HR` and `CONTACT_CENTRE`;
  - callers: `PARCEL` and `CONTACT_CENTRE`;
  - everyone else: `PARCEL`.

---

## 3. Endpoints

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/api-admin/users` | (as today) | Each user gains `modules: string[]` |
| POST | `/api-admin/register` | (as today) plus `modules?: string[]` | The user, with `modules` |
| PUT | `/api-admin/users/{userId}/modules` | `{ modules: string[] }` | The user, with `modules` |

**Rules:**
- **Who can change modules.** Only `ADMIN` and `SUPER_ADMIN`, and only for users in their own company.
- **Valid values.** At least one module. Every module must be in the company's `products`, otherwise 400 "Your company doesn't have that module."
- **Default.** `register` without `modules` gives `["PARCEL"]`.
- **Admins.** No list is stored for `ADMIN` users; they always get everything the company has.
- **When changes apply.** Changes take effect at the person's next sign-in or token refresh. If tokens carry modules, re-issue them or check modules on the server per request.
- **Audit.** Record who changed whose access, with the old and new lists.

**Company products.** The super admin's tenant management switches modules on and off for a company. Switching a module off hides it for everyone in that company. Data is kept.

**Sign-up** (`POST /api-company/register`) takes `products`. Today the frontend sends `["PARCEL"]`, or `["STORAGE"]` from the Storage Hub sign-up page. HR and the contact centre are added later by the super admin, or by a future billing page.
