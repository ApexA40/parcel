/** Small pieces shared by Ticketing Hub screens. Built on the Fleet UI kit (fleetUi.tsx). */
import { useMemo } from "react";
import { Pill, type Tone } from "../Fleet/fleetUi";
import type { Booking, LayoutCell, SeatLayout, Trip, TripSeat } from "../../utils/ticketingRules";

/** Draws a seat plan from the front of the bus: seats as numbered boxes, the aisle as a gap. */
export const SeatPlan = ({ layout }: { layout: SeatLayout }) => (
    <figure>
        <figcaption className="mb-2 flex items-center gap-2 text-sm font-medium text-neutral-800">
            {layout.name}
            <Pill tone="gray">{layout.capacity} seats</Pill>
            <Pill tone={layout.numbering === "NUMBERED" ? "blue" : "amber"}>{layout.numbering === "NUMBERED" ? "Numbered seats" : "Sit anywhere"}</Pill>
        </figcaption>
        <div className="inline-block rounded-lg border border-[#e5e7eb] bg-gray-50 p-3" role="img" aria-label={`${layout.name}: ${layout.capacity} seats`}>
            <div className="mb-2 text-center text-[10px] uppercase tracking-wider text-[#6b7280]">Front</div>
            {layout.rows.map((row, i) => (
                <div key={i} className="mb-1 flex gap-1">
                    {row.map((c, j) => <Cell key={j} cell={c} />)}
                </div>
            ))}
        </div>
    </figure>
);

export const Cell = ({ cell }: { cell: LayoutCell }) =>
    cell.kind === "SEAT"
        ? <div className="flex h-7 w-7 items-center justify-center rounded border border-emerald-300 bg-white text-[11px] font-medium text-emerald-800">{cell.label}</div>
        : <div className="h-7 w-7" />;

/** Seat colours on the live seat board. One list of seats is shared by the counter, online and the station master. */
export const SEAT_STYLE: Record<TripSeat["state"], string> = {
    AVAILABLE: "border-emerald-400 bg-white text-emerald-800",
    HELD: "border-amber-400 bg-amber-100 text-amber-900",
    SOLD: "border-sky-500 bg-sky-500 text-white",
    BOARDED: "border-emerald-700 bg-emerald-700 text-white",
    BLOCKED: "border-gray-300 bg-gray-200 text-gray-500 line-through",
};
export const SEAT_WORD: Record<TripSeat["state"], string> = { AVAILABLE: "available", HELD: "held for payment", SOLD: "sold", BOARDED: "boarded", BLOCKED: "blocked" };

export const BOOKING_TONE: Record<Booking["status"], Tone> = { HELD: "amber", CONFIRMED: "blue", BOARDED: "green", CANCELLED: "gray", NO_SHOW: "red" };
export const BOOKING_WORD: Record<Booking["status"], string> = { HELD: "Awaiting payment", CONFIRMED: "Paid", BOARDED: "Boarded", CANCELLED: "Cancelled", NO_SHOW: "No-show" };

/**
 * The live seat board: the bus drawn from the front, each seat a button coloured by its state.
 * `selected` outlines seats the officer is picking at the counter; `disabled` greys out seats that can't be picked.
 */
export const SeatBoard = ({ trip, layout, onSeat, selected, disabled }: {
    trip: Pick<Trip, "seats">; layout: SeatLayout; onSeat: (s: TripSeat) => void; selected?: string[]; disabled?: (s: TripSeat) => boolean;
}) => {
    // A Map from label to seat so each cell finds its seat without searching the whole list.
    const byLabel = useMemo(() => new Map(trip.seats.map((s) => [s.label, s])), [trip.seats]);
    return (
        <div className="inline-block rounded-lg border border-[#e5e7eb] bg-gray-50 p-3">
            <div className="mb-2 text-center text-[10px] uppercase tracking-wider text-[#6b7280]">Front</div>
            {layout.rows.map((row, i) => (
                <div key={i} className="mb-1 flex gap-1">
                    {row.map((cell, j) => {
                        if (cell.kind !== "SEAT") return <div key={j} className="h-8 w-8" />;
                        const seat = byLabel.get(cell.label) ?? { label: cell.label, state: "AVAILABLE" as const };
                        const picked = selected?.includes(seat.label);
                        const off = disabled?.(seat) ?? false;
                        return (
                            <button key={j} type="button" onClick={() => onSeat(seat)} disabled={off} aria-pressed={selected ? !!picked : undefined}
                                aria-label={`Seat ${seat.label}, ${picked ? "selected" : SEAT_WORD[seat.state]}`}
                                className={`flex h-8 w-8 items-center justify-center rounded border text-[11px] font-medium disabled:cursor-not-allowed ${picked ? "border-[#ea690c] bg-[#ea690c] text-white ring-2 ring-[#ea690c]/40" : SEAT_STYLE[seat.state]}`}>{seat.label}</button>
                        );
                    })}
                </div>
            ))}
        </div>
    );
};

export const SeatLegend = () => (
    <ul className="mt-3 flex flex-wrap gap-3 text-xs text-[#4b5563]" aria-label="Seat colours">
        {(Object.keys(SEAT_STYLE) as TripSeat["state"][]).map((s) => (
            <li key={s} className="flex items-center gap-1"><span className={`inline-block h-3 w-3 rounded border ${SEAT_STYLE[s]}`} />{SEAT_WORD[s]}</li>
        ))}
    </ul>
);

/**
 * Saves rows as a CSV file the browser downloads. Every cell is quoted, so commas and quotes in names are safe.
 * Excel opens it directly.
 */
export const downloadCsv = (fileName: string, rows: unknown[][]) => {
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = rows.map((r) => r.map(q).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(a.href);
};
