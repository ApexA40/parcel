/**
 * Modules are separate products. Access to one never gives access to another.
 *
 * Two layers decide whether someone can open a module:
 *  1. Company: the modules the company has switched on (login `products`).
 *  2. Person: the modules this user was given by their admin (login `modules`).
 * A company admin gets every module the company has. A super admin (platform owner) gets everything.
 *
 * Until the backend sends `products` and `modules`, the old behaviour applies (see legacyModules).
 */
export type Module = "PARCEL" | "HR" | "CONTACT_CENTRE" | "STORAGE";
export const MODULES: Module[] = ["PARCEL", "HR", "CONTACT_CENTRE", "STORAGE"];
export const MODULE_LABEL: Record<Module, string> = {
    PARCEL: "Parcel & delivery",
    HR: "HR",
    CONTACT_CENTRE: "Contact centre",
    STORAGE: "Storage Hub",
};
export const MODULE_HOME: Record<Module, string> = {
    PARCEL: "/parcel/search",
    HR: "/hr/dashboard",
    CONTACT_CENTRE: "/cc/workspace",
    STORAGE: "/storage/dashboard",
};

export interface ModuleUser {
    products?: string[] | null;
    modules?: string[] | null;
}

const STORAGE_ON = import.meta.env?.VITE_STORAGE_HUB === "true" || import.meta.env?.VITE_USE_MOCK_API === "true";
const asModules = (xs: string[]) => xs.map((x) => x.toUpperCase()).filter((x): x is Module => (MODULES as string[]).includes(x));

/** What an old backend (no products, no modules) gives each role: today's behaviour. */
const legacyModules = (role: string): Module[] => {
    switch (role) {
        case "SUPER_ADMIN": case "ADMIN": return ["PARCEL", "HR", "CONTACT_CENTRE", ...(STORAGE_ON ? ["STORAGE" as const] : [])];
        case "MANAGER": return ["PARCEL", "HR", "CONTACT_CENTRE", ...(STORAGE_ON ? ["STORAGE" as const] : [])];
        case "CALLER": return ["PARCEL", "CONTACT_CENTRE"];
        case "STORAGE": return ["STORAGE"];
        default: return ["PARCEL"];
    }
};

/** The modules the company has switched on. */
export const companyModules = (user: ModuleUser | null | undefined, role?: string | null): Module[] =>
    user?.products ? asModules(user.products) : legacyModules((role ?? "").toUpperCase());

/** The modules this person can open. */
export const userModules = (user: ModuleUser | null | undefined, role: string | null | undefined): Module[] => {
    const r = (role ?? "").toUpperCase();
    const company = companyModules(user, r);
    if (r === "SUPER_ADMIN") return MODULES;
    if (r === "ADMIN") return company;
    if (user?.modules) return asModules(user.modules).filter((m) => company.includes(m));
    if (user?.products) {
        // New backend, but no list for this person yet: only the module their role belongs to.
        const own: Module = r === "STORAGE" ? "STORAGE" : "PARCEL";
        return company.includes(own) ? [own] : [];
    }
    return legacyModules(r);
};

export const hasModule = (user: ModuleUser | null | undefined, role: string | null | undefined, m: Module) => userModules(user, role).includes(m);

/** Admin pages every company admin needs, whatever modules the company has. */
const ADMIN_ALWAYS = ["/admin/users", "/admin/settings", "/admin/billing", "/admin/tenants"];

/** The module a page belongs to, or null for pages any signed-in user may open (their role still applies). */
export const moduleForPath = (path: string): Module | null => {
    if (path.startsWith("/cc")) return "CONTACT_CENTRE";
    if (path.startsWith("/hr")) return "HR";
    if (path.startsWith("/storage")) return "STORAGE";
    if (path.startsWith("/admin")) return ADMIN_ALWAYS.some((p) => path.startsWith(p)) ? null : "PARCEL";
    if (/^\/(parcel|delivery|rider)(\/|$)/.test(path) || path.startsWith("/parcel-")) return "PARCEL";
    return null;
};

/** My HR (self-service) is for every employee of a company that uses HR, not only HR staff. */
export const isSelfServiceHr = (path: string) => /^\/(parcel|delivery)\/my-hr$/.test(path) || path === "/rider/me";

export const canOpen = (user: ModuleUser | null | undefined, role: string | null | undefined, path: string): boolean => {
    if (isSelfServiceHr(path) && !companyModules(user, role).includes("HR")) return false;
    const m = moduleForPath(path);
    return !m || hasModule(user, role, m);
};
