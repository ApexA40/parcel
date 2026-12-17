/**
 * The student's page (/s/:token), opened from the receipt text or the QR shown at intake. No login: the token in the
 * link is the key, so it shows only what the student needs (no staff names, no shelf locations, no full phone numbers).
 */
import { useParams } from "react-router-dom";
import { Clock, MapPin, Phone, ShieldCheck } from "lucide-react";
import storageService from "../../services/storageService";
import { CATEGORY_LABEL, ITEM_STATUS_LABEL, BOOKING_STATUS_LABEL } from "../../utils/storageRules";
import { Loading, day, money, useLoad } from "../Fleet/fleetUi";

export const StorageReceipt = () => {
    const { token = "" } = useParams();
    const r = useLoad(() => storageService.publicReceipt(token), [token]);
    const d = r.data;
    return (
        <div className="min-h-screen bg-gray-50 px-4 py-8">
            <div className="mx-auto max-w-lg space-y-4">
                <div className="text-center">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#ea690c]">Storage receipt</p>
                    {d && <h1 className="mt-1 text-xl font-semibold">Hi {d.customerFirstName}, your items are safe with us</h1>}
                </div>
                {r.loading && !d ? <Loading /> : !d ? (
                    <div className="rounded-xl border bg-white p-6 text-center text-sm text-[#6b7280]">{r.error ?? "This link isn't valid."} Ask the storage office for a new one.</div>
                ) : (
                    <>
                        <div className="rounded-xl border bg-white p-4">
                            <div className="flex items-center justify-between"><span className="font-mono text-sm font-semibold">{d.bookingRef}</span><span className="rounded-full bg-orange-50 px-2 py-0.5 text-xs font-medium text-[#ea690c]">{BOOKING_STATUS_LABEL[d.status]}</span></div>
                            <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                                <div><span className="block text-xs text-gray-500">Stored on</span>{day(d.startAt)}</div>
                                <div><span className="block text-xs text-gray-500">Collect by</span><b>{day(d.dueAt)}</b></div>
                                <div><span className="block text-xs text-gray-500">Fees</span>{money(d.feesDue)}</div>
                                <div><span className="block text-xs text-gray-500">Paid</span>{money(d.paid)}{d.feesDue > d.paid && <span className="block text-xs text-red-600">{money(d.feesDue - d.paid)} to pay at collection</span>}</div>
                            </div>
                        </div>
                        <div className="rounded-xl border bg-white">
                            <h2 className="border-b px-4 py-3 text-sm font-semibold">Your {d.items.length} item{d.items.length === 1 ? "" : "s"}</h2>
                            <ul className="divide-y">
                                {d.items.map((i) => (
                                    <li key={i.ref} className="flex items-center gap-3 px-4 py-3">
                                        {i.photoUrl ? <img src={i.photoUrl} alt="" className="h-14 w-14 rounded-lg border object-cover" /> : <div className="h-14 w-14 rounded-lg bg-gray-100" />}
                                        <div className="min-w-0 flex-1 text-sm"><div className="font-mono text-xs">{i.ref}</div><div className="truncate">{CATEGORY_LABEL[i.category]} · {i.description}</div></div>
                                        <span className="text-xs text-[#6b7280]">{ITEM_STATUS_LABEL[i.status]}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                        <div className="space-y-2 rounded-xl border bg-white p-4 text-sm">
                            <h2 className="font-semibold">Collecting</h2>
                            <p className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 flex-none text-[#ea690c]" />{d.collectionNote}</p>
                            {d.authorisations.filter((a) => !a.revoked).map((a) => <p key={a.name} className="text-xs text-[#6b7280]">{a.name} can also collect until {day(a.validUntil)}.</p>)}
                            <p className="flex gap-2"><MapPin className="mt-0.5 h-4 w-4 flex-none text-gray-400" />{d.facility.name}{d.facility.address ? `, ${d.facility.address}` : ""}</p>
                            {d.facility.openingHours && <p className="flex gap-2"><Clock className="mt-0.5 h-4 w-4 flex-none text-gray-400" />{d.facility.openingHours}</p>}
                            {d.facility.phone && <a href={`tel:${d.facility.phone}`} className="flex gap-2 text-[#ea690c]"><Phone className="mt-0.5 h-4 w-4 flex-none" />{d.facility.phone}</a>}
                        </div>
                        <p className="text-center text-xs text-[#6b7280]">You accepted the storage terms ({d.termsVersion}) on {day(d.acceptedAt)}. Keep this link private: anyone with it can see this page.</p>
                    </>
                )}
            </div>
        </div>
    );
};
