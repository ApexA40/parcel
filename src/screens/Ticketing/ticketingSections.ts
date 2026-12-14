import { LayoutDashboard, type LucideIcon } from "lucide-react";
import { TICKETING_HUB_ROLES } from "../../utils/ticketingRules";

/**
 * The pages of the Ticketing Hub (/ticketing/<key>), in sidebar order, with the roles that see each one.
 * Later phases add their pages here: set-up (operator admin), trips, counter, shift, boarding, finance.
 */
export const TICKETING_SECTIONS: { key: string; label: string; title: string; description: string; icon: LucideIcon; roles: string[] }[] = [
    { key: "overview", label: "Overview", title: "Ticketing overview", description: "Your bus company's terminals, routes and buses", icon: LayoutDashboard, roles: TICKETING_HUB_ROLES },
];

export const sectionsFor = (roles: string[]) => TICKETING_SECTIONS.filter((s) => s.roles.some((r) => roles.includes(r)));
