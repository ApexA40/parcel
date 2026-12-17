# Storage Hub and module access: still needed

Hi, thanks for the latest fixes. Three things are still open on backend-test.

## 1. Shelf names in the stock count report

| Report list | Add |
|---|---|
| `missing[]` | `locationPath` |
| `misplaced[]` | `recordedPath`, `foundPath` |
| `unexpected[]` | `recordedPath`, `foundPath`, `status` |

## 2. Dashboard KPI key names

Please confirm that the dashboard's `kpis` object uses exactly these keys:

`held`, `receivedToday`, `releasedToday`, `readyForCollection`, `dueSoon`, `overdue`, `uncollected`, `onHold`, `missing`, `damaged`, `incompleteIntake`, `openExceptions`, `pendingOverrides`, `capacity`

## 3. Module migration

- What does `allModules=true` do on `POST /api-admin/modules/migrate`?
- Please run it once on backend-test, and let me know when it's done.
