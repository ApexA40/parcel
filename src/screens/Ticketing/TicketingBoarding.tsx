/**
 * At the bus door (boarding officer US-01 to US-03): pick the trip, then scan or type each ticket. The server
 * decides whether the ticket is valid; this page shows the answer big enough to read at arm's length.
 *
 * Handheld QR scanners type what they read and press Enter, like a keyboard. So the code box keeps focus, and a
 * scan arrives as a normal form submit. Phones can use their camera instead (CameraScan) where the browser has
 * a built-in barcode reader.
 */
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Camera, CheckCircle2, XCircle } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, Empty, ErrorNote, Field, Loading, Modal, Pill, Stat, Table, TextArea, Input, time, useLoad, useSubmit } from "../Fleet/fleetUi";
import { ticketingService, type BoardingView } from "../../services/ticketingService";
import { TRIP_STATUS_LABEL, expectedDeparture, type Booking } from "../../utils/ticketingRules";

export const TicketingBoarding = () => {
    const [params] = useSearchParams();
    const id = params.get("trip");
    return id ? <BoardingDoor id={id} /> : <TripPicker />;
};

const TripPicker = () => {
    const trips = useLoad(() => ticketingService.boardingTrips(), []);
    if (trips.loading && !trips.data) return <Loading />;
    if (trips.error) return <ErrorNote message={trips.error} onRetry={trips.reload} />;
    return (
        <Card title="Which bus are you boarding?" actions={<Btn small kind="outline" onClick={trips.reload}>Refresh</Btn>}>
            {!trips.data?.length ? <Empty>No bus is loading at your terminal today.</Empty> : (
                <ul className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
                    {trips.data.map((t) => {
                        const paid = t.seats.filter((s) => s.state === "SOLD" || s.state === "BOARDED").length;
                        const on = t.seats.filter((s) => s.state === "BOARDED").length;
                        return (
                            <li key={t.id}>
                                <Link to={`/ticketing/boarding?trip=${t.id}`} className="block rounded-xl border border-[#e5e7eb] p-4 hover:border-emerald-400 hover:bg-emerald-50" aria-label={`${t.routeName} at ${time(expectedDeparture(t))}`}>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-lg font-semibold">{time(expectedDeparture(t))}</span>
                                        <Pill tone={t.status === "BOARDING" ? "green" : "gray"}>{TRIP_STATUS_LABEL[t.status]}</Pill>
                                    </div>
                                    <div className="mt-1 text-sm">{t.routeName}</div>
                                    <div className="mt-1 text-xs text-[#6b7280]">{t.vehicleReg} · {on} of {paid} on board</div>
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            )}
        </Card>
    );
};

type Verdict = { ok: true; booking: Booking; bags: number } | { ok: false; message: string };

const BoardingDoor = ({ id }: { id: string }) => {
    const view = useLoad(() => ticketingService.boardingTrip(id), [id]);
    const [code, setCode] = useState("");
    const [verdict, setVerdict] = useState<Verdict | null>(null);
    const [undo, setUndo] = useState<Booking | null>(null);
    const [camera, setCamera] = useState(false);
    const busy = useRef(false);

    // Other officers may be boarding the same bus: refresh the lists every 10 seconds.
    useEffect(() => { const t = setInterval(() => view.reload(), 10_000); return () => clearInterval(t); }, [view.reload]);

    const check = async (raw: string) => {
        if (!raw.trim() || busy.current) return;
        busy.current = true;
        const r = await ticketingService.board(id, raw);
        busy.current = false;
        setCode("");
        // fleetUi's Input doesn't pass refs through, so find the box by its id to put the cursor back.
        document.getElementById("ticket-code")?.focus();
        if (r.success) {
            setVerdict({ ok: true, booking: r.data.booking, bags: r.data.luggage.length });
            view.setData(r.data);
        } else setVerdict({ ok: false, message: r.message });
    };

    if (view.loading && !view.data) return <Loading />;
    if (view.error || !view.data) return <ErrorNote message={view.error ?? "Trip not found."} onRetry={view.reload} />;
    const { trip, route, vehicle, bookings } = view.data;
    const stop = (sid: string) => route.stops.find((s) => s.id === sid)?.name ?? sid;
    const waiting = bookings.filter((b) => b.status === "CONFIRMED").sort(bySeat);
    const boarded = bookings.filter((b) => b.status === "BOARDED").sort(bySeat);
    const open = trip.status === "BOARDING";

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
                <Link to="/ticketing/boarding" className="inline-flex items-center gap-1 text-sm text-[#6b7280] hover:underline"><ArrowLeft className="h-4 w-4" />All buses</Link>
                <h2 className="text-lg font-semibold">{route.name}, {time(expectedDeparture(trip))}</h2>
                <Pill tone={open ? "green" : "gray"}>{TRIP_STATUS_LABEL[trip.status]}</Pill>
                {vehicle && <span className="font-mono text-sm">{vehicle.regNumber}</span>}
            </div>
            <div className="grid grid-cols-3 gap-3">
                <Stat label="On board" value={boarded.length} tone="green" />
                <Stat label="Not reported yet" value={waiting.length} tone={waiting.length ? "amber" : undefined} />
                <Stat label="Paid passengers" value={boarded.length + waiting.length} />
            </div>

            {!open && <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">Boarding hasn't started for this trip. The station master starts it from the trip page.</div>}

            <Card title="Check a ticket">
                <form className="flex flex-wrap items-end gap-3 p-4" onSubmit={(e) => { e.preventDefault(); check(code); }}>
                    <Field label="Scan the QR code, or type the ticket reference" className="min-w-[260px] flex-1">
                        <Input id="ticket-code" value={code} onChange={(e) => setCode(e.target.value)} autoFocus autoComplete="off" placeholder="TK-AB12CD-7" disabled={!open} />
                    </Field>
                    <Btn type="submit" disabled={!open || !code.trim()}>Check</Btn>
                    <CameraButton disabled={!open} onOpen={() => setCamera(true)} />
                </form>
                {verdict && (
                    <div role="alert" className={`mx-4 mb-4 flex items-start gap-3 rounded-xl p-4 text-white ${verdict.ok ? "bg-emerald-600" : "bg-red-600"}`}>
                        {verdict.ok ? <CheckCircle2 className="h-8 w-8 shrink-0" /> : <XCircle className="h-8 w-8 shrink-0" />}
                        {verdict.ok ? (
                            <div>
                                <p className="text-xl font-bold">Board: {verdict.booking.passenger.name}</p>
                                <p>{verdict.booking.seatLabel ? `Seat ${verdict.booking.seatLabel} · ` : ""}to {stop(verdict.booking.toStopId)}{verdict.bags ? ` · ${verdict.bags} luggage item${verdict.bags > 1 ? "s" : ""}` : ""}</p>
                            </div>
                        ) : (
                            <div><p className="text-xl font-bold">Don't board</p><p>{verdict.message}</p></div>
                        )}
                    </div>
                )}
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
                <Card title={`Not reported yet (${waiting.length})`}>
                    {waiting.length === 0 ? <Empty>Everyone who paid is on board.</Empty> : (
                        <Table head={["Seat", "Passenger", "Ticket", "To", ""]}>
                            {waiting.map((b) => (
                                <tr key={b.id}>
                                    <td className="px-3 py-2 font-mono">{b.seatLabel ?? "—"}</td>
                                    <td className="px-3 py-2">{b.passenger.name}</td>
                                    <td className="px-3 py-2 font-mono text-xs">{b.ref}</td>
                                    <td className="px-3 py-2">{stop(b.toStopId)}</td>
                                    <td className="px-3 py-2 text-right">{open && <Btn small kind="outline" onClick={() => check(b.ref)}>Board</Btn>}</td>
                                </tr>
                            ))}
                        </Table>
                    )}
                </Card>
                <Card title={`On board (${boarded.length})`}>
                    {boarded.length === 0 ? <Empty>Nobody has boarded yet.</Empty> : (
                        <Table head={["Seat", "Passenger", "Boarded", ""]}>
                            {boarded.map((b) => (
                                <tr key={b.id}>
                                    <td className="px-3 py-2 font-mono">{b.seatLabel ?? "—"}</td>
                                    <td className="px-3 py-2">{b.passenger.name}</td>
                                    <td className="px-3 py-2">{time(b.boardedAt)}</td>
                                    <td className="px-3 py-2 text-right">{open && <Btn small kind="ghost" onClick={() => setUndo(b)}>Undo</Btn>}</td>
                                </tr>
                            ))}
                        </Table>
                    )}
                </Card>
            </div>
            {undo && <UndoDialog tripId={id} booking={undo} onClose={() => setUndo(null)} onDone={(v) => { setUndo(null); view.setData(v); setVerdict(null); }} />}
            {camera && <CameraScan onClose={() => setCamera(false)} onCode={(c) => { setCamera(false); check(c); }} />}
        </div>
    );
};

const bySeat = (a: Booking, b: Booking) => Number(a.seatLabel ?? 999) - Number(b.seatLabel ?? 999);

const UndoDialog = ({ tripId, booking, onClose, onDone }: { tripId: string; booking: Booking; onClose: () => void; onDone: (v: BoardingView) => void }) => {
    const [reason, setReason] = useState("");
    const { busy, errors, run } = useSubmit();
    const { showToast } = useToast();
    const save = async () => { const r = await run(() => ticketingService.unboard(tripId, booking.id, reason), showToast, `${booking.passenger.name} marked as not boarded`); if (r) onDone(r); };
    return (
        <Modal title={`${booking.passenger.name} is not on board?`} subtitle="Use this when a passenger was scanned by mistake or got off before departure." onClose={onClose}
            footer={<><Btn kind="outline" onClick={onClose}>Back</Btn><Btn onClick={save} disabled={busy}>Mark as not boarded</Btn></>}>
            <Field label="Reason" error={errors.reason}><TextArea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </Modal>
    );
};

// ── Camera scanning ─────────────────────────────────────────────
/**
 * Chrome on Android (and some others) has a built-in barcode reader, BarcodeDetector. Where it's missing the
 * button stays hidden and officers use a handheld scanner or type the reference. No extra library is needed.
 */
const hasDetector = () => typeof window !== "undefined" && "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia;

const CameraButton = ({ disabled, onOpen }: { disabled: boolean; onOpen: () => void }) =>
    hasDetector() ? <Btn kind="outline" onClick={onOpen} disabled={disabled}><Camera className="h-4 w-4" />Use camera</Btn> : null;

const CameraScan = ({ onClose, onCode }: { onClose: () => void; onCode: (code: string) => void }) => {
    const video = useRef<HTMLVideoElement>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        let stream: MediaStream | null = null;
        let timer: ReturnType<typeof setInterval> | undefined;
        let live = true;
        (async () => {
            try {
                stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
                if (!live || !video.current) return;
                video.current.srcObject = stream;
                await video.current.play();
                // BarcodeDetector isn't in TypeScript's built-in types yet, hence the cast.
                const detector = new (window as any).BarcodeDetector({ formats: ["qr_code"] });
                timer = setInterval(async () => {
                    if (!video.current) return;
                    const found = await detector.detect(video.current).catch(() => []);
                    if (found[0]?.rawValue) { clearInterval(timer); onCode(found[0].rawValue); }
                }, 300);
            } catch {
                setError("The camera couldn't start. Allow camera access, or type the reference instead.");
            }
        })();
        // Always switch the camera off when the dialog closes, or the phone keeps it running.
        return () => { live = false; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return (
        <Modal title="Point the camera at the QR code" onClose={onClose} footer={<Btn kind="outline" onClick={onClose}>Close</Btn>}>
            {error ? <p className="text-sm text-red-600">{error}</p> : <video ref={video} className="w-full rounded-lg bg-black" muted playsInline />}
        </Modal>
    );
};
