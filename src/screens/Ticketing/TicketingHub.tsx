/**
 * Picks the Ticketing Hub page from the URL (/ticketing/<section>), like CcHub does for the contact centre.
 * A page the person's roles don't allow sends them to the first page they may see. The server refuses those
 * calls too; hiding the page only keeps people from hitting a wall.
 */
import { Navigate, useParams } from "react-router-dom";
import { useStation } from "../../contexts/StationContext";
import { rolesOf } from "../../utils/ticketingRules";
import { sectionsFor } from "./ticketingSections";
import { TicketingOverview } from "./TicketingOverview";
import { TicketingRoutes } from "./TicketingRoutes";
import { TicketingTerminals } from "./TicketingTerminals";
import { TicketingBuses } from "./TicketingBuses";
import { TicketingSeatPlans } from "./TicketingSeatPlans";
import { TicketingDrivers } from "./TicketingDrivers";
import { TicketingStaff } from "./TicketingStaff";
import { TicketingPolicies } from "./TicketingPolicies";
import { TicketingTrips } from "./TicketingTrips";
import { TicketingSell } from "./TicketingSell";
import { TicketingBookings } from "./TicketingBookings";
import { TicketingShift } from "./TicketingShift";
import { TicketingApprovals } from "./TicketingApprovals";
import { TicketingBoarding } from "./TicketingBoarding";
import { TicketingLuggage } from "./TicketingLuggage";
import { TicketingDriver } from "./TicketingDriver";
import { TicketingPlatform } from "./TicketingPlatform";
import { TicketingAuditLog, TicketingReconciliation, TicketingRefunds, TicketingReports, TicketingSettlements, TicketingShiftReview } from "./TicketingFinance";

const PAGES: Record<string, () => JSX.Element> = {
    overview: TicketingOverview,
    trips: TicketingTrips,
    approvals: TicketingApprovals,
    boarding: TicketingBoarding,
    luggage: TicketingLuggage,
    "my-trips": TicketingDriver,
    reconciliation: TicketingReconciliation,
    refunds: TicketingRefunds,
    "shift-review": TicketingShiftReview,
    settlements: TicketingSettlements,
    reports: TicketingReports,
    "audit-log": TicketingAuditLog,
    platform: TicketingPlatform,
    sell: TicketingSell,
    bookings: TicketingBookings,
    shift: TicketingShift,
    routes: TicketingRoutes,
    terminals: TicketingTerminals,
    buses: TicketingBuses,
    "seat-plans": TicketingSeatPlans,
    drivers: TicketingDrivers,
    staff: TicketingStaff,
    policies: TicketingPolicies,
};

export const TicketingHub = () => {
    const { section = "" } = useParams();
    const { currentUser } = useStation();
    const allowed = sectionsFor(rolesOf(currentUser));
    const Page = allowed.some((s) => s.key === section) ? PAGES[section] : undefined;
    if (!Page) return <Navigate to={`/ticketing/${allowed[0]?.key ?? "overview"}`} replace />;
    return <Page />;
};
