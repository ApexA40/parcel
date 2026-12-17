import { MODULE_HOME, MODULE_LABEL, MODULES, canOpen, userModules, type Module, type ModuleUser } from "./modules";
import { TICKETING_ROLES, rolesOf, ticketingHome } from "./ticketingRules";

/**
 * Where a user lands after logging in: their role's usual page if they may open it, otherwise the first
 * module they have (a storage-only organisation lands on Storage Hub), otherwise /no-access.
 */
export const homePathFor = (role: string | null | undefined, user?: ModuleUser | null, ccLive = false): string => {
    const r = (role ?? "").toUpperCase();
    if (r === "VENDOR") return "/partner";
    const usual = usualHome(r, user, ccLive);
    if (canOpen(user, r, usual)) return usual;
    const mods = userModules(user, r);
    const first = MODULES.find((m) => m !== "PARCEL" && mods.includes(m));
    return first ? MODULE_HOME[first] : "/no-access";
};

/** The role's own starting page, whether or not the person may open it. */
export const usualHome = (role: string, user?: ModuleUser | null, ccLive = false): string => {
    switch (role) {
        case "SUPER_ADMIN": case "ADMIN": return "/admin/dashboard";
        case "MANAGER": return "/delivery/search";
        case "FRONTDESK": return "/parcel/search";
        case "CALLER": return ccLive && canOpen(user, role, "/cc/workspace") ? "/cc/workspace" : "/delivery/call-center";
        case "RIDER": return "/rider/dashboard";
        case "STORAGE": return "/storage/dashboard";
        default:
            // Ticketing Hub staff start on their own ticketing page.
            if ((TICKETING_ROLES as readonly string[]).includes(role)) return ticketingHome(rolesOf({ role, roles: (user as { roles?: string[] } | null | undefined)?.roles }));
            return "/parcel/intake";
    }
};

/**
 * Links to the person's other modules, for an area's sidebar (Contact centre, HR, Storage Hub).
 * Only modules they may open; a module never links to one they weren't given.
 */
export const otherModuleLinks = (current: Module, role: string | null | undefined, user?: ModuleUser | null) => {
    const r = (role ?? "").toUpperCase();
    const mods = userModules(user, r);
    const out: { module: Module; label: string; path: string }[] = [];
    MODULES.filter((m) => m !== current && mods.includes(m)).forEach((m) => {
        if (m === "PARCEL") {
            const path = usualHome(r, user);
            if (canOpen(user, r, path) && !path.startsWith("/storage")) out.push({ module: m, label: current === "CONTACT_CENTRE" && r === "CALLER" ? "Classic call screens" : "ParcelFlow", path });
        } else out.push({ module: m, label: MODULE_LABEL[m], path: MODULE_HOME[m] });
    });
    // A company admin whose company doesn't use parcels still needs users, settings and billing.
    if ((r === "ADMIN" || r === "SUPER_ADMIN") && !mods.includes("PARCEL")) out.push({ module: "PARCEL", label: "Users & settings", path: "/admin/users" });
    return out;
};
