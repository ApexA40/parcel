import { BadgeCheck, Globe, Briefcase, ClipboardCheck, FileSpreadsheet, History, Landmark, Navigation, ReceiptText, ScanLine, Scale, Building2, Bus, CalendarClock, Ticket, TicketCheck, Wallet, LayoutDashboard, Armchair, Route as RouteIcon, ScrollText, UserRound, Users, type LucideIcon } from "lucide-react";
import { TICKETING_HUB_ROLES } from "../../utils/ticketingRules";

const ADMINS = ["ADMIN", "SUPER_ADMIN"];
const MONEY = ["FINANCE_OFFICER", "AUDITOR", ...ADMINS];
const ALL_BUT_DRIVER = TICKETING_HUB_ROLES.filter((r) => r !== "TRANSPORT_DRIVER");

/**
 * The pages of the Ticketing Hub (/ticketing/<key>), in sidebar order, with the roles that see each one.
 * Later phases add their pages here: trips, counter, shift, boarding, finance.
 */
export const TICKETING_SECTIONS: { key: string; label: string; title: string; description: string; icon: LucideIcon; roles: string[]; group: string }[] = [
    { key: "overview", label: "Overview", title: "Ticketing overview", description: "Your bus company's terminals, routes and buses", icon: LayoutDashboard, roles: TICKETING_HUB_ROLES, group: "main" },
    // Operations (phases 3 to 6)
    { key: "trips", label: "Trips", title: "Trips and loading", description: "Departures, buses, drivers, the seat board and manifests", icon: CalendarClock, roles: ALL_BUT_DRIVER, group: "Operations" },
    { key: "boarding", label: "Boarding", title: "Boarding", description: "Check tickets at the bus door and see who hasn't reported", icon: ScanLine, roles: ["BOARDING_OFFICER", "STATION_MASTER", ...ADMINS], group: "Operations" },
    { key: "luggage", label: "Luggage handover", title: "Luggage handover", description: "Hand luggage over against the passenger's ticket", icon: Briefcase, roles: ["BOARDING_OFFICER", "STATION_MASTER", ...ADMINS], group: "Operations" },
    { key: "my-trips", label: "My trips", title: "My trips", description: "Your trips, route, manifest and reports to the station master", icon: Navigation, roles: ["TRANSPORT_DRIVER"], group: "main" },
    { key: "approvals", label: "Approvals", title: "Free ticket approvals", description: "Complimentary tickets waiting for a station master", icon: BadgeCheck, roles: ["STATION_MASTER", ...ADMINS], group: "Operations" },
    // The counter: ticketing officers (phases 4 and 5)
    { key: "sell", label: "Sell tickets", title: "Sell tickets", description: "Find a trip, pick seats, take payment and print the ticket", icon: Ticket, roles: ["TICKET_OFFICER"], group: "Counter" },
    { key: "bookings", label: "Find a booking", title: "Find a booking", description: "Reprint, resend, change or cancel a ticket, and add luggage", icon: TicketCheck, roles: ["TICKET_OFFICER", "STATION_MASTER", ...ADMINS], group: "Counter" },
    { key: "shift", label: "My shift", title: "My cashier shift", description: "Open your drawer, see your takings, and close with a cash count", icon: Wallet, roles: ["TICKET_OFFICER"], group: "Counter" },
    // Finance (phase 7). The auditor sees these read-only.
    { key: "reconciliation", label: "Reconciliation", title: "Reconciliation", description: "Cash, Mobile Money and card against tickets and provider reports", icon: Scale, roles: MONEY, group: "Finance" },
    { key: "refunds", label: "Refunds", title: "Refunds", description: "Approve or refuse refunds; never one you asked for", icon: ReceiptText, roles: MONEY, group: "Finance" },
    { key: "shift-review", label: "Shift review", title: "Cashier shift review", description: "Check each closed shift's cash count", icon: ClipboardCheck, roles: MONEY, group: "Finance" },
    { key: "settlements", label: "Settlements", title: "Settlements", description: "What M&M, the union, bus owners and the company are owed", icon: Landmark, roles: MONEY, group: "Finance" },
    { key: "reports", label: "Reports & exports", title: "Reports and exports", description: "Sales, refunds, charges and net collections, by date, terminal and channel", icon: FileSpreadsheet, roles: MONEY, group: "Finance" },
    { key: "audit-log", label: "Activity log", title: "Activity log", description: "Who did what, when and why", icon: History, roles: MONEY, group: "Finance" },
    // M&M's platform administrator (phase 8)
    { key: "platform", label: "Platform", title: "Platform administration", description: "Bus companies, their branding, and fees and shares", icon: Globe, roles: ["SUPER_ADMIN"], group: "Platform" },
    // Set-up: the operator administrator (phase 2)
    { key: "routes", label: "Routes & fares", title: "Routes and fares", description: "Stops, fares, reporting times, booking cutoffs and schedules", icon: RouteIcon, roles: ADMINS, group: "Set-up" },
    { key: "terminals", label: "Terminals", title: "Terminals", description: "The stations your buses leave from", icon: Building2, roles: ADMINS, group: "Set-up" },
    { key: "buses", label: "Buses", title: "Buses and owners", description: "Buses, their seat plans, cargo space and owners", icon: Bus, roles: ADMINS, group: "Set-up" },
    { key: "seat-plans", label: "Seat plans", title: "Seat plans", description: "How the seats are laid out in each kind of bus", icon: Armchair, roles: ADMINS, group: "Set-up" },
    { key: "drivers", label: "Drivers", title: "Drivers", description: "Bus drivers and their licences", icon: UserRound, roles: ADMINS, group: "Set-up" },
    { key: "staff", label: "Staff & roles", title: "Staff and roles", description: "Who works where, what they may do, and their access", icon: Users, roles: ADMINS, group: "Set-up" },
    { key: "policies", label: "Policies", title: "Ticketing policies", description: "Refunds, changes, online booking and luggage", icon: ScrollText, roles: ADMINS, group: "Set-up" },
];

export const sectionsFor = (roles: string[]) => TICKETING_SECTIONS.filter((s) => s.roles.some((r) => roles.includes(r)));
