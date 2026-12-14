/**
 * Cancellation, refund, rescheduling, online booking and luggage rules (operator admin US-05).
 * Counter staff and the booking site apply these; nobody can override them at the counter.
 */
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useToast } from "../../components/ui/toast";
import { Btn, Card, Check, ErrorNote, Field, Input, Loading, Select, money, useLoad, useSubmit } from "../Fleet/fleetUi";
import { ticketingService } from "../../services/ticketingService";
import { FIELD_RULE_WORD, policyProblems, refundFor, type FieldRule, type PlatformFees, type TicketingPolicy } from "../../utils/ticketingRules";

export const TicketingPolicies = () => {
    const { data, error, loading, reload } = useLoad(ticketingService.getPolicy, []);
    // M&M's charges, shown read-only so the admin sees the whole picture next to their own shares.
    const fees = useLoad(ticketingService.getFees, []);
    const [p, setP] = useState<TicketingPolicy | null>(null);
    const { busy, errors, setErrors, run } = useSubmit();
    const { showToast } = useToast();
    useEffect(() => { if (data) setP(structuredClone(data)); }, [data]);

    if (loading && !p) return <div className="p-4 sm:p-6"><Loading /></div>;
    if (error || !p) return <div className="p-4 sm:p-6"><ErrorNote message={error ?? "Couldn't load the policies."} onRetry={reload} /></div>;

    const num = (v: string) => (v === "" ? NaN : Number(v));
    const setTier = (i: number, k: "minHoursBefore" | "refundPercent", v: string) =>
        setP({ ...p, refundTiers: p.refundTiers.map((t, j) => (j === i ? { ...t, [k]: num(v) } : t)) });
    const save = async () => {
        const e = policyProblems(p);
        if (Object.keys(e).length) return setErrors(e);
        const saved = await run(() => ticketingService.savePolicy(p), showToast, "Policies saved");
        if (saved) setP(structuredClone(saved));
    };
    // A worked example so the admin sees what the tiers mean for a GHS 150 ticket.
    const example = [48, 12, 1].map((h) => ({ h, refund: refundFor(p, 150, h) }));

    return (
        <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
            <Card title="Cancellations and refunds">
                <div className="space-y-3 p-4">
                    <p className="text-sm text-[#4b5563]">The refund depends on how early the passenger cancels. Cancelling later than every line below gets no refund.</p>
                    {p.refundTiers.map((t, i) => (
                        <div key={i} className="flex flex-wrap items-end gap-2">
                            <Field label="At least (hours before departure)" className="w-56"><Input type="number" min={0} value={Number.isNaN(t.minHoursBefore) ? "" : t.minHoursBefore} onChange={(e) => setTier(i, "minHoursBefore", e.target.value)} /></Field>
                            <Field label="Refund (%)" className="w-32"><Input type="number" min={0} max={100} value={Number.isNaN(t.refundPercent) ? "" : t.refundPercent} onChange={(e) => setTier(i, "refundPercent", e.target.value)} /></Field>
                            <button type="button" aria-label={`Remove refund line ${i + 1}`} onClick={() => setP({ ...p, refundTiers: p.refundTiers.filter((_, j) => j !== i) })} className="mb-1 rounded p-2 text-red-500 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
                        </div>
                    ))}
                    {errors.refundTiers && <p className="text-xs text-red-600" role="alert">{errors.refundTiers}</p>}
                    <Btn small kind="outline" onClick={() => setP({ ...p, refundTiers: [...p.refundTiers, { minHoursBefore: 0, refundPercent: 0 }] })}><Plus className="h-4 w-4" />Add a refund line</Btn>
                    <p className="text-xs text-[#6b7280]">For a {money(150)} ticket: {example.map((x) => `${x.h} h before gets ${money(x.refund)}`).join(", ")}.</p>
                </div>
            </Card>

            <Card title="Changing to another trip">
                <div className="grid gap-3 p-4 sm:grid-cols-2">
                    <Field label="Allowed until (hours before departure)" error={errors.rescheduleUntilHours}><Input type="number" min={0} value={p.rescheduleUntilHours} onChange={(e) => setP({ ...p, rescheduleUntilHours: num(e.target.value) })} /></Field>
                    <Field label="Fee (GHS)" error={errors.rescheduleFee}><Input type="number" min={0} value={p.rescheduleFee} onChange={(e) => setP({ ...p, rescheduleFee: num(e.target.value) })} /></Field>
                </div>
            </Card>

            <Card title="Online booking">
                <div className="grid gap-3 p-4 sm:grid-cols-2">
                    <div className="sm:col-span-2"><Check checked={p.onlineBooking.enabled} onChange={(v) => setP({ ...p, onlineBooking: { ...p.onlineBooking, enabled: v } })}>Sell tickets online</Check></div>
                    <Field label="Hold unpaid seats for (minutes)" error={errors.holdMinutes} hint="Then the seats go back on sale">
                        <Input type="number" min={5} max={30} value={p.onlineBooking.holdMinutes} onChange={(e) => setP({ ...p, onlineBooking: { ...p.onlineBooking, holdMinutes: num(e.target.value) } })} />
                    </Field>
                    <Field label="Most seats in one booking" error={errors.maxSeatsPerBooking}>
                        <Input type="number" min={1} max={20} value={p.onlineBooking.maxSeatsPerBooking} onChange={(e) => setP({ ...p, onlineBooking: { ...p.onlineBooking, maxSeatsPerBooking: num(e.target.value) } })} />
                    </Field>
                    <Field label="Share of each trip sold online (%)" error={errors.defaultOnlineSharePercent} hint="Station masters can change this per trip">
                        <Input type="number" min={0} max={100} value={p.onlineBooking.defaultOnlineSharePercent} onChange={(e) => setP({ ...p, onlineBooking: { ...p.onlineBooking, defaultOnlineSharePercent: num(e.target.value) } })} />
                    </Field>
                    <div className="flex items-end"><Check checked={p.onlineBooking.allowFillAndGo} onChange={(v) => setP({ ...p, onlineBooking: { ...p.onlineBooking, allowFillAndGo: v } })}>Allow booking fill-and-go trips online</Check></div>
                </div>
            </Card>

            <Card title="Luggage">
                <div className="grid gap-3 p-4 sm:grid-cols-2">
                    <Field label="Free luggage per passenger (kg)" error={errors.freeKg}><Input type="number" min={0} value={p.luggage.freeKg} onChange={(e) => setP({ ...p, luggage: { ...p.luggage, freeKg: num(e.target.value) } })} /></Field>
                    <Field label="Charge per extra kg (GHS)" error={errors.chargePerKg}><Input type="number" min={0} step="0.5" value={p.luggage.chargePerKg} onChange={(e) => setP({ ...p, luggage: { ...p.luggage, chargePerKg: num(e.target.value) } })} /></Field>
                </div>
            </Card>

            <Card title="Passenger details">
                <div className="grid gap-3 p-4 sm:grid-cols-3">
                    <p className="text-sm text-[#4b5563] sm:col-span-3">What the counter and the booking site ask each passenger for the manifest. Name and phone are always needed; email is asked once per booking.</p>
                    {([["nextOfKinPhone", "Next of kin phone"], ["idNumber", "ID number"], ["email", "Email"]] as [keyof TicketingPolicy["passengerFields"], string][]).map(([k, l]) => (
                        <Field key={k} label={l}>
                            <Select value={p.passengerFields[k]} onChange={(e) => setP({ ...p, passengerFields: { ...p.passengerFields, [k]: e.target.value as FieldRule } })}>
                                {(Object.keys(FIELD_RULE_WORD) as FieldRule[]).map((r) => <option key={r} value={r}>{FIELD_RULE_WORD[r]}</option>)}
                            </Select>
                        </Field>
                    ))}
                </div>
            </Card>

            <Card title="Settlement shares">
                <div className="grid gap-3 p-4 sm:grid-cols-2">
                    <p className="text-sm text-[#4b5563] sm:col-span-2">Your agreements with the transport union and bus owners. Settlements use these figures; each saved statement keeps the figures it used.</p>
                    <Field label="Union levy per ticket (GHS)" error={errors.unionLevyPerTicket}><Input type="number" min={0} step="0.5" value={p.shares.unionLevyPerTicket} onChange={(e) => setP({ ...p, shares: { ...p.shares, unionLevyPerTicket: num(e.target.value) } })} /></Field>
                    <Field label="Bus owner's share (%)" hint="Of the fare left after commission and levy, for buses the company doesn't own" error={errors.ownerSharePct}><Input type="number" min={0} max={100} value={p.shares.ownerSharePct} onChange={(e) => setP({ ...p, shares: { ...p.shares, ownerSharePct: num(e.target.value) } })} /></Field>
                    {fees.data && <MmFees f={fees.data} />}
                </div>
            </Card>

            <div className="flex justify-end gap-2">
                <Btn kind="outline" onClick={() => data && setP(structuredClone(data))}>Undo changes</Btn>
                <Btn onClick={save} disabled={busy}>Save policies</Btn>
            </div>
        </div>
    );
};

/** M&M's figures can only be changed by the platform administrator, so they're plain text here. */
const MmFees = ({ f }: { f: PlatformFees }) => (
    <p className="text-xs text-[#6b7280] sm:col-span-2">
        Set by M&M: commission {f.mmCommissionPct.COUNTER}% at the counter and {f.mmCommissionPct.ONLINE}% online, and a booking fee of {money(f.onlineFeePerSeat)} per online seat, paid by the passenger.
    </p>
);
