/**
 * Public page for the Storage Hub as a product on its own (/storage-hub). Organisations that only need storage
 * (campus storage, left-luggage, warehouses) sign up from here and get the storage dashboard, nothing else.
 */
import { Link } from "react-router-dom";
import { ArrowRight, Camera, ClipboardCheck, KeyRound, MapPinned, QrCode, ScrollText, ShieldCheck } from "lucide-react";
import { BrandMark } from "../../components/BrandMark";

const FEATURES = [
    { icon: Camera, title: "Photo at drop-off", text: "Every item is photographed and its condition noted before the student leaves the desk." },
    { icon: QrCode, title: "A QR label on every item", text: "Labels carry no personal data, just a code. Scan it to see the item, its shelf and its history." },
    { icon: MapPinned, title: "Know the exact shelf", text: "Zones, rooms, racks, shelves and bays. Every move is scanned, so the location is always current." },
    { icon: KeyRound, title: "Verified collection", text: "One-time code to the student's phone, ID check, fees settled, and every item scanned out." },
    { icon: ClipboardCheck, title: "Stock counts", text: "Count a shelf or a whole room. Missing, extra and misplaced items are reported straight away." },
    { icon: ScrollText, title: "Full custody history", text: "Who received, moved and released each item and when. Nothing is deleted, corrections are recorded." },
];

const STEPS = [
    ["Sign up your organisation", "Free trial, no card needed."],
    ["Add your storage facility", "Name, opening hours, rules and fees."],
    ["Build your location tree and print shelf labels", "Rooms, racks and shelves, each with its own QR."],
    ["Invite your staff", "Intake, storekeepers, release desk, supervisors and auditors."],
];

export const StorageLanding = () => (
    <div className="min-h-screen bg-white text-neutral-900">
        <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
            <Link to="/" className="flex items-center"><BrandMark /></Link>
            <div className="flex items-center gap-2">
                <Link to="/login" className="rounded-lg px-3 py-2 text-sm font-semibold text-neutral-700 hover:text-[#ea690c]">Log in</Link>
                <Link to="/signup?product=storage" className="rounded-lg bg-[#ea690c] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#ff7a1a]">Start free trial</Link>
            </div>
        </header>

        <section className="mx-auto max-w-6xl px-4 pb-14 pt-10 sm:pt-16">
            <p className="text-sm font-semibold text-[#ea690c]">Storage Hub</p>
            <h1 className="mt-2 max-w-3xl text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">Keep every stored item accounted for, from drop-off to collection.</h1>
            <p className="mt-4 max-w-2xl text-base text-neutral-600 sm:text-lg">For campus storage over the holidays, left-luggage desks and small warehouses. Use it on its own, or alongside ParcelFlow if you already run deliveries with us.</p>
            <div className="mt-7 flex flex-wrap gap-3">
                <Link to="/signup?product=storage" className="inline-flex items-center gap-2 rounded-xl bg-[#ea690c] px-5 py-3 text-sm font-semibold text-white hover:bg-[#ff7a1a]">Create your organisation <ArrowRight className="h-4 w-4" /></Link>
                <Link to="/login" className="inline-flex items-center gap-2 rounded-xl border border-neutral-300 px-5 py-3 text-sm font-semibold text-neutral-800 hover:bg-neutral-50">I already have an account</Link>
            </div>
        </section>

        <section className="bg-neutral-50 py-14">
            <div className="mx-auto grid max-w-6xl gap-4 px-4 sm:grid-cols-2 lg:grid-cols-3">
                {FEATURES.map(({ icon: Icon, title, text }) => (
                    <div key={title} className="rounded-2xl border border-neutral-200 bg-white p-5">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50"><Icon className="h-5 w-5 text-[#ea690c]" /></div>
                        <h3 className="mt-3 font-semibold">{title}</h3>
                        <p className="mt-1 text-sm text-neutral-600">{text}</p>
                    </div>
                ))}
            </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14">
            <h2 className="text-2xl font-bold tracking-tight">Up and running in an afternoon</h2>
            <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {STEPS.map(([t, d], i) => (
                    <li key={t} className="rounded-2xl border border-neutral-200 p-5">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#ea690c] text-sm font-bold text-white">{i + 1}</span>
                        <p className="mt-3 font-semibold">{t}</p>
                        <p className="mt-1 text-sm text-neutral-600">{d}</p>
                    </li>
                ))}
            </ol>
            <div className="mt-10 flex flex-col items-start gap-3 rounded-2xl bg-neutral-900 p-6 text-white sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-center gap-2 text-sm"><ShieldCheck className="h-5 w-5 text-[#ff8c3a]" />Students get a private receipt link with photos of their items. Staff never see full phone numbers unless they need to.</p>
                <Link to="/signup?product=storage" className="shrink-0 rounded-xl bg-[#ea690c] px-4 py-2.5 text-sm font-semibold hover:bg-[#ff7a1a]">Start free trial</Link>
            </div>
        </section>
        <footer className="border-t py-6 text-center text-xs text-neutral-400">© 2026 Synergetics Hub</footer>
    </div>
);
