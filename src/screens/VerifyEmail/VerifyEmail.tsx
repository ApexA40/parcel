import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
    AlertCircle, ArrowRight, CheckCircle2, Loader, Mail, XCircle,
} from "lucide-react";
import companyService from "../../services/companyService";
import { BrandMark } from "../../components/BrandMark";

/** "pending": no link token, e.g. sent here from login because the company isn't activated yet. */
type Status = "verifying" | "success" | "error" | "pending";

export const VerifyEmail = (): JSX.Element => {
    const [searchParams] = useSearchParams();
    const token = searchParams.get("token") || "";
    const loginReason = (useLocation().state as { reason?: string } | null)?.reason;

    const [status, setStatus] = useState<Status>(token ? "verifying" : "pending");
    const [message, setMessage] = useState("");
    const [adminEmail, setAdminEmail] = useState("");
    const [companyName, setCompanyName] = useState("");

    const [resendEmail, setResendEmail] = useState("");
    const [resending, setResending] = useState(false);
    const [resendMessage, setResendMessage] = useState("");
    const [resendOk, setResendOk] = useState(false);

    // A verification token works once; don't send it twice (React StrictMode runs effects twice in dev).
    const sentFor = useRef<string | null>(null);

    useEffect(() => {
        if (sentFor.current === token) return;
        sentFor.current = token;
        if (!token) {
            setStatus("pending");
            return;
        }

        const verify = async () => {
            const result = await companyService.verifyEmail(token);
            if (result.success) {
                setStatus("success");
                setMessage(result.message);
                setAdminEmail(result.data?.adminEmail || "");
                setCompanyName(result.data?.displayName || result.data?.companyName || "");
            } else {
                setStatus("error");
                setMessage(result.message);
            }
        };

        verify();
    }, [token]);

    const handleResend = async () => {
        if (!resendEmail.trim()) return;
        setResending(true);
        setResendMessage("");
        const result = await companyService.resendVerification(resendEmail.trim().toLowerCase());
        setResending(false);
        setResendOk(result.success);
        setResendMessage(result.success ? `${result.message} Check ${resendEmail.trim().toLowerCase()} (and the spam folder) and open the new link.` : result.message);
    };

    const resendForm = (
        <div className="mt-6 border-t border-neutral-100 pt-6 text-left">
            <label htmlFor="resend-email" className="text-sm font-medium text-neutral-700">
                {status === "pending" ? "Didn't get the email? Send a new link" : "Request a new verification link"}
            </label>
            <p className="mt-1 text-xs text-neutral-500">Use the company email address the account was registered with.</p>
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void handleResend(); }}>
                <input
                    id="resend-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@company.com"
                    value={resendEmail}
                    onChange={e => { setResendEmail(e.target.value); setResendMessage(""); }}
                    className="h-10 min-w-0 flex-1 rounded-lg border border-neutral-200 px-3 text-sm focus:border-[#ea690c] focus:outline-none focus:ring-2 focus:ring-[#ea690c]/20"
                />
                <button
                    type="submit"
                    disabled={resending || !resendEmail.trim()}
                    className="shrink-0 rounded-lg bg-[#ea690c] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#ff7a1a] disabled:cursor-not-allowed disabled:opacity-60"
                >
                    {resending ? "Sending..." : "Resend"}
                </button>
            </form>
            {resendMessage && (
                <p role="status" className={`mt-2 flex items-start gap-1.5 text-xs ${resendOk ? "text-green-700" : "text-red-600"}`}>
                    {resendOk ? <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0" /> : <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" />}
                    <span>{resendMessage}</span>
                </p>
            )}
        </div>
    );

    return (
        <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-[#fff4ea] via-[#fbfaf8] to-[#fff7f0] px-6 py-12">
            <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-8 text-center shadow-sm">
                <Link to="/" className="mb-6 inline-flex items-center">
                    <BrandMark />
                </Link>

                {status === "pending" && (
                    <>
                        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-50">
                            <Mail className="h-8 w-8 text-[#ea690c]" />
                        </div>
                        <h2 className="mt-6 text-2xl font-extrabold tracking-tight text-neutral-900">
                            Verify your company email
                        </h2>
                        <p className="mt-3 text-sm leading-relaxed text-neutral-500">
                            {loginReason ? "You can't sign in yet because your company account isn't active. " : ""}
                            When the company was registered, we emailed a verification link to the company email address.
                        </p>
                        <ol className="mt-5 space-y-2.5 text-left text-sm text-neutral-700">
                            {[
                                "Open the email from ParcelFlow. If it isn't in the inbox, check Spam or Promotions.",
                                "Tap the verification link in the email.",
                                "Come back here and sign in.",
                            ].map((t, i) => (
                                <li key={i} className="flex gap-3">
                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-50 text-xs font-bold text-[#ea690c]">{i + 1}</span>
                                    <span className="pt-0.5">{t}</span>
                                </li>
                            ))}
                        </ol>
                        <p className="mt-4 rounded-xl bg-neutral-50 px-3.5 py-3 text-left text-xs leading-relaxed text-neutral-500">
                            Not the person who registered the company? Ask your company admin to verify the company email. Your account works as soon as they do.
                        </p>

                        {resendForm}

                        <Link to="/login" className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#ea690c] hover:underline">
                            I've verified, sign in <ArrowRight className="h-4 w-4" />
                        </Link>
                    </>
                )}

                {status === "verifying" && (
                    <>
                        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-50">
                            <Loader className="h-8 w-8 animate-spin text-[#ea690c]" />
                        </div>
                        <h2 className="mt-6 text-xl font-extrabold tracking-tight text-neutral-900">
                            Verifying your email...
                        </h2>
                        <p className="mt-3 text-sm text-neutral-500">
                            Hang tight, this only takes a moment.
                        </p>
                    </>
                )}

                {status === "success" && (
                    <>
                        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-green-50">
                            <CheckCircle2 className="h-8 w-8 text-green-500" />
                        </div>
                        <h2 className="mt-6 text-2xl font-extrabold tracking-tight text-neutral-900">
                            {companyName ? `${companyName} is verified!` : "Email verified!"}
                        </h2>
                        <p className="mt-3 text-sm leading-relaxed text-neutral-500">
                            {adminEmail
                                ? <>Your admin account (<span className="font-semibold text-neutral-700">{adminEmail}</span>) is ready. Sign in to start setting up your branches.</>
                                : message}
                        </p>
                        <Link
                            to="/login"
                            className="mt-8 inline-flex items-center gap-2 rounded-xl bg-[#ea690c] px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-orange-200 transition-colors hover:bg-[#ff7a1a]"
                        >
                            Continue to login <ArrowRight className="h-4 w-4" />
                        </Link>
                    </>
                )}

                {status === "error" && (
                    <>
                        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50">
                            <XCircle className="h-8 w-8 text-red-500" />
                        </div>
                        <h2 className="mt-6 text-xl font-extrabold tracking-tight text-neutral-900">
                            Verification failed
                        </h2>
                        <p className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-left text-sm text-red-700">
                            <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                            <span>{message}</span>
                        </p>

                        {resendForm}

                        <Link to="/login" className="mt-6 inline-block text-sm font-semibold text-[#ea690c] hover:underline">
                            Back to login
                        </Link>
                    </>
                )}
            </div>
        </div>
    );
};
