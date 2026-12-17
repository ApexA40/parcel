/**
 * Sidebar of the Ticketing Hub, built like the Parcel and Delivery hub sidebars. It lists only the pages the
 * signed-in person's roles allow (see TICKETING_SECTIONS).
 */
import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { LogOut, X } from "lucide-react";
import { CompanyName } from "../components/BrandMark";
import { useStation } from "../contexts/StationContext";
import { useBranding } from "../contexts/BrandingContext";
import { rolesOf } from "../utils/ticketingRules";
import { sectionsFor } from "../screens/Ticketing/ticketingSections";

interface SidebarProps {
    isOpen: boolean;
    onToggle: () => void;
}

export const TicketingSidebar: React.FC<SidebarProps> = ({ isOpen, onToggle }) => {
    const location = useLocation();
    const { currentUser, logout } = useStation();
    const { branding } = useBranding();
    const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
    const sections = sectionsFor(rolesOf(currentUser));

    return (
        <>
            {isOpen && <div className="fixed inset-0 z-30 bg-black bg-opacity-50 lg:hidden" onClick={onToggle} />}

            <aside className={`fixed inset-y-0 left-0 z-40 w-64 transform bg-gradient-to-b from-white to-gray-50/50 dark:from-gray-900 dark:to-gray-950 transition-transform duration-300 ease-in-out lg:translate-x-0 border-r border-gray-200 dark:border-gray-800 shadow-xl flex flex-col ${isOpen ? "translate-x-0" : "-translate-x-full"}`}>
                <div className="flex items-center gap-3 border-b border-gray-200 dark:border-gray-800 px-4 py-3 flex-shrink-0 bg-white/50 dark:bg-gray-900/50">
                    <div className="flex items-center justify-between w-full">
                        <div className="flex items-center gap-3">
                            <img className="h-[40px] w-[40px] object-cover rounded-lg shadow-lg ring-2 ring-emerald-100 dark:ring-emerald-900/30" alt="Logo" src={branding.logoUrl || "/logo-1.png"} />
                            <div className="flex flex-col">
                                <CompanyName name={branding.branchName || branding.companyName} />
                                <span className="text-[10px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Ticketing Hub</span>
                            </div>
                        </div>
                        <button onClick={onToggle} aria-label="Close menu" className="rounded-lg p-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 lg:hidden">
                            <X size={24} />
                        </button>
                    </div>
                </div>

                <nav className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 space-y-1" aria-label="Ticketing Hub">
                    {sections.map((s, i) => {
                        const Icon = s.icon;
                        const path = `/ticketing/${s.key}`;
                        const isActive = location.pathname === path;
                        const heading = s.group !== "main" && sections[i - 1]?.group !== s.group;
                        return (
                            <div key={s.key}>
                            {heading && <p className="px-3 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-wider text-gray-500">{s.group}</p>}
                            <Link to={path} onClick={onToggle} aria-current={isActive ? "page" : undefined}
                                className={`group flex items-center gap-3 rounded-lg px-3 py-2.5 font-medium transition-all duration-200 ${isActive
                                    ? "bg-gradient-to-r from-emerald-600 to-emerald-700 text-white shadow-lg shadow-emerald-600/30"
                                    : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800/50 hover:translate-x-1"}`}>
                                <div className={`p-1.5 rounded-lg transition-colors ${isActive ? "bg-white/20" : "bg-gray-100 dark:bg-gray-800 group-hover:bg-emerald-50 dark:group-hover:bg-emerald-900/20"}`}>
                                    <Icon size={18} className={isActive ? "" : "text-gray-600 dark:text-gray-400 group-hover:text-emerald-700"} />
                                </div>
                                <span className="text-sm">{s.label}</span>
                            </Link>
                            </div>
                        );
                    })}
                </nav>

                <div className="border-t border-gray-200 dark:border-gray-800 p-3 flex-shrink-0">
                    <button onClick={() => setShowLogoutConfirm(true)}
                        className="flex w-full items-center gap-3 rounded-lg bg-gradient-to-r from-red-50 to-red-100 dark:from-red-900/20 dark:to-red-800/20 px-3 py-2.5 font-medium text-red-600 dark:text-red-400 hover:shadow-lg hover:shadow-red-500/20">
                        <div className="p-1.5 rounded-lg bg-red-100 dark:bg-red-900/30"><LogOut size={18} /></div>
                        <span className="text-sm font-semibold">Logout</span>
                    </button>
                </div>
            </aside>

            {showLogoutConfirm && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div role="dialog" aria-modal="true" aria-label="Confirm logout" className="bg-white dark:bg-gray-900 rounded-xl shadow-xl border border-[#d1d1d1] dark:border-gray-700 w-full max-w-sm p-6">
                        <h3 className="text-base font-bold text-neutral-800 dark:text-gray-100 mb-1">Confirm Logout</h3>
                        <p className="text-sm text-[#5d5d5d] dark:text-gray-400 mb-5">Are you sure you want to log out?</p>
                        <div className="flex gap-3">
                            <button onClick={() => setShowLogoutConfirm(false)} className="flex-1 px-4 py-2.5 rounded-lg border border-[#d1d1d1] dark:border-gray-700 text-sm font-medium text-neutral-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800">Cancel</button>
                            <button onClick={() => { logout(); window.location.href = "/login"; }} className="flex-1 px-4 py-2.5 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700">Logout</button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};
