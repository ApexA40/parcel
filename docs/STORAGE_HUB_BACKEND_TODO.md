# Storage Hub and module access: still needed

Hi, thanks for the latest fixes. Four things are still open.

## 1. Deploy to backend-new

Production uses backend-new. It has none of the following yet:

- the `/api-storage` endpoints;
- the module endpoints;
- `products` and `modules` in the login response.

## 2. Shelf names in the stock count report

| Report list | Add |
|---|---|
| `missing[]` | `locationPath` |
| `misplaced[]` | `recordedPath`, `foundPath` |
| `unexpected[]` | `recordedPath`, `foundPath`, `status` |

## 3. Dashboard KPI key names

Please confirm that the dashboard's `kpis` object uses exactly these keys:

`held`, `receivedToday`, `releasedToday`, `readyForCollection`, `dueSoon`, `overdue`, `uncollected`, `onHold`, `missing`, `damaged`, `incompleteIntake`, `openExceptions`, `pendingOverrides`, `capacity`

## 4. Module migration

- What does `allModules=true` do on `POST /api-admin/modules/migrate`?
- Please run it once on each server before go-live, and let me know when it's done.
