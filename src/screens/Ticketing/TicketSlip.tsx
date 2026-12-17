/**
 * The printed ticket: an 80 mm thermal slip with the QR code the boarding officer scans.
 *
 * How printing works: the slips sit on the page as normal, and a print-only stylesheet hides everything else, so
 * window.print() sends just the slips to the receipt printer. Each slip starts on a new paper cut.
 */
import { QRCodeSVG } from "qrcode.react";
import { money } from "../Fleet/fleetUi";
import type { Booking, Luggage, Route, SeatNumbering } from "../../utils/ticketingRules";
import { stopTime } from "../../utils/ticketingRules";
import type { Trip } from "../../utils/ticketingRules";

export interface SlipData {
    booking: Booking;
    trip: Pick<Trip, "departureAt" | "delayMinutes">;
    route: Route;
    vehicleReg?: string | null;
    numbering?: SeatNumbering;
    operatorName: string;
}

const PRINT_CSS = `
@media print {
  body * { visibility: hidden !important; }
  .ticket-print, .ticket-print * { visibility: visible !important; }
  .ticket-print { position: absolute; left: 0; top: 0; width: 72mm; }
  .ticket-slip { break-after: page; border: none !important; box-shadow: none !important; }
  @page { size: 80mm auto; margin: 4mm; }
}`;

const when = (at: number) => new Date(at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const TicketSlip = ({ booking: b, trip, route, vehicleReg, numbering = "NUMBERED", operatorName }: SlipData) => {
    const from = route.stops.find((s) => s.id === b.fromStopId);
    const to = route.stops.find((s) => s.id === b.toStopId);
    const leaves = from ? stopTime(trip, from) : trip.departureAt;
    const reprint = (b.printCount ?? 0) > 1;
    return (
        <article className="ticket-slip w-[72mm] rounded-lg border border-dashed border-[#d1d1d1] bg-white p-3 font-mono text-[11px] leading-snug text-black" aria-label={`Ticket ${b.ref}`}>
            <header className="text-center">
                <div className="text-sm font-bold">{operatorName}</div>
                <div>BUS TICKET{reprint ? ` · REPRINT ${b.printCount! - 1}` : ""}</div>
            </header>
            <div className="my-2 flex justify-center">
                {b.qrCode ? <QRCodeSVG value={b.qrCode} size={120} level="M" includeMargin={false} /> : <div className="py-6 text-center">No QR: not paid</div>}
            </div>
            <div className="text-center text-base font-bold tracking-wider">{b.ref}</div>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2">
                <dt>From</dt><dd className="font-bold">{from?.name}</dd>
                <dt>To</dt><dd className="font-bold">{to?.name}</dd>
                <dt>Leaves</dt><dd>{when(leaves)}</dd>
                <dt>Report by</dt><dd>{when(leaves - route.reportingMinutes * 60_000)}</dd>
                <dt>Seat</dt><dd className="font-bold">{numbering === "UNASSIGNED" ? "Any free seat" : b.seatLabel ?? "-"}</dd>
                {vehicleReg && <><dt>Bus</dt><dd>{vehicleReg}</dd></>}
                <dt>Passenger</dt><dd>{b.passenger.name}</dd>
                <dt>Phone</dt><dd>{b.passenger.phone}</dd>
                <dt>Fare</dt><dd>{money(b.fare)}{b.paymentMethod ? ` · ${b.paymentMethod === "MOMO" ? "MoMo" : b.paymentMethod.toLowerCase()}` : ""}</dd>
                {b.soldBy && <><dt>Sold by</dt><dd>{b.soldBy}</dd></>}
            </dl>
            <p className="mt-2 border-t border-dashed border-black pt-1 text-center text-[10px]">Show this ticket at boarding. Valid for this trip only.</p>
        </article>
    );
};

/** A row of slips on screen that also prints on its own. `skipPrint` leaves them out while a luggage tag prints. */
export const PrintableTickets = ({ slips, skipPrint }: { slips: SlipData[]; skipPrint?: boolean }) => (
    <>
        <style>{PRINT_CSS}</style>
        <div className={`ticket-print flex flex-wrap gap-3 ${skipPrint ? "print:hidden" : ""}`}>
            {slips.map((s) => <TicketSlip key={s.booking.id} {...s} />)}
        </div>
    </>
);

/**
 * The luggage tag (ticketing officer US-06): tied to the bag, linked to the ticket by its reference. Its QR code
 * holds the tag, which the boarding officer scans on Luggage handover. Only shows when printing.
 */
export const PrintableLuggageTag = ({ luggage: l, booking: b, route, departureAt, operatorName }: { luggage: Luggage; booking: Booking; route: Route; departureAt: number; operatorName: string }) => {
    const to = route.stops.find((s) => s.id === b.toStopId);
    return (
        <>
            <style>{PRINT_CSS}</style>
            <div className="ticket-print hidden print:block">
                <article className="ticket-slip w-[72mm] bg-white p-3 font-mono text-[11px] leading-snug text-black" aria-label={`Luggage tag ${l.tag}`}>
                    <header className="text-center"><div className="text-sm font-bold">{operatorName}</div><div>LUGGAGE TAG</div></header>
                    <div className="my-2 flex justify-center"><QRCodeSVG value={l.tag} size={110} level="M" includeMargin={false} /></div>
                    <div className="text-center text-lg font-bold tracking-wider">{l.tag}</div>
                    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2">
                        <dt>To</dt><dd className="font-bold">{to?.name}</dd>
                        <dt>Leaves</dt><dd>{when(departureAt)}</dd>
                        <dt>Ticket</dt><dd>{b.ref}</dd>
                        <dt>Passenger</dt><dd>{b.passenger.name}</dd>
                        <dt>Item</dt><dd>{l.description} · {l.weightKg} kg</dd>
                    </dl>
                    <p className="mt-2 border-t border-dashed border-black pt-1 text-center text-[10px]">Handed over only against the matching ticket.</p>
                </article>
            </div>
        </>
    );
};
