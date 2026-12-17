import {
    ArchiveRestore, BarChart3, BookOpenCheck, ClipboardList, Gauge, MoveRight, PackagePlus, ScanLine, ScrollText, Settings2, ShieldAlert, ShieldCheck, Users, Warehouse,
    type LucideIcon,
} from "lucide-react";
import type { StorageAction } from "../../utils/storageRules";

/** The pages of Storage Hub (/storage/<key>), in sidebar order. `action` = the permission needed to see the page; none = everyone. */
export const STORAGE_SECTIONS: { key: string; label: string; title: string; description: string; icon: LucideIcon; group: string; action?: StorageAction }[] = [
    { key: "dashboard", label: "Dashboard", title: "Storage dashboard", description: "What's in storage, what's due and what needs attention", icon: Gauge, group: "main" },
    { key: "find", label: "Find / scan", title: "Find an item", description: "Scan a label or search by booking, phone, student ID or name", icon: ScanLine, group: "main" },
    { key: "intake", label: "New intake", title: "New intake", description: "Register a student and their items, take photos and print labels", icon: PackagePlus, group: "main", action: "intake" },
    { key: "release", label: "Collection", title: "Collection", description: "Check identity and items, then hand them back", icon: ArchiveRestore, group: "main", action: "release" },
    { key: "bookings", label: "Bookings", title: "Bookings", description: "Every booking, its items, payments and history", icon: BookOpenCheck, group: "Work" },
    { key: "items", label: "Inventory", title: "Inventory", description: "Every item, where it is and its status", icon: Warehouse, group: "Work" },
    { key: "move", label: "Put away & move", title: "Put away & move", description: "Scan an item, then scan where it goes", icon: MoveRight, group: "Work", action: "move" },
    { key: "exceptions", label: "Exceptions", title: "Exceptions", description: "Damage, missing items, seal problems and disputes", icon: ShieldAlert, group: "Work" },
    { key: "approvals", label: "Approvals", title: "Supervisor approvals", description: "Overrides that need a supervisor and a reason", icon: ShieldCheck, group: "Work" },
    { key: "counts", label: "Stock counts", title: "Stock counts", description: "Scan what's on the shelves and find discrepancies", icon: ClipboardList, group: "Work", action: "count" },
    { key: "reports", label: "Reports", title: "Storage reports", description: "Reconciliation, custody, exceptions, occupancy and revenue", icon: BarChart3, group: "Oversight", action: "reports" },
    { key: "audit", label: "Audit log", title: "Audit log", description: "Sign-ins, lookups, exports, overrides and releases", icon: ScrollText, group: "Oversight", action: "audit" },
    { key: "settings", label: "Facilities & rules", title: "Facilities & rules", description: "Facilities, shelves and the rules each one follows", icon: Settings2, group: "Setup", action: "settings" },
    { key: "staff", label: "Staff & roles", title: "Staff & roles", description: "Who can do what, and where", icon: Users, group: "Setup", action: "staff" },
];

/** Platform roles that may open Storage Hub; what they can do inside comes from GET /me. */
export const STORAGE_PLATFORM_ROLES = ["ADMIN", "SUPER_ADMIN", "MANAGER", "FRONTDESK", "CALLER", "STORAGE"];

/**
 * Storage Hub needs the backend in docs/STORAGE_HUB_BACKEND_SPEC.md. A company has it when its login says so
 * (products includes "STORAGE"). Older logins don't send products: then VITE_STORAGE_HUB=true (always on with sample data) shows it.
 */
export const STORAGE_FLAG = import.meta.env.VITE_STORAGE_HUB === "true" || import.meta.env.VITE_USE_MOCK_API === "true";
export const hasStorage = (products?: string[] | null) => (products ? products.includes("STORAGE") : STORAGE_FLAG);
/** A company that only uses Storage Hub (no parcels). */
export const isStorageOnly = (products?: string[] | null) => !!products && products.includes("STORAGE") && !products.includes("PARCEL");
