commit 8a3efad8aee7e8b3a29f2e65f1527d5c4325d2f4
Author: ApexA40 <agyinjohn97@gmail.com>
Date:   Mon Dec 14 06:59:05 2026 +0000

    SaaS migration: Phases 1-5 complete + pickup cost minimum
    
    - Fix Login.tsx: correct post-login redirects for all roles (SUPER_ADMIN, MANAGER, FRONTDESK, CALLER)
    - Fix Navbar: replace all old-path routeTitles with new shell-prefixed paths, make account menu shell-aware
    - Phase 4: Add BranchSettings screen (/parcel/settings, /delivery/settings)
    - Phase 4: Add TenantSettings screen (/admin/settings)
    - Phase 5: Add TenantManagement screen (/admin/tenants)
    - Phase 5: Add CrossTenantAnalytics screen (/admin/analytics)
    - Wire all new screens into App.tsx routes
    - CostInput: add min prop to enforce minimum value
    - PickupRequest: set default pickup/delivery cost to minimum (GHC 10), enforce minimum on input

diff --git a/src/layouts/Navbar.tsx b/src/layouts/Navbar.tsx
index c17c977..9b2c2c9 100644
--- a/src/layouts/Navbar.tsx
+++ b/src/layouts/Navbar.tsx
@@ -1,143 +1,143 @@
 import React, { useState, useRef, useEffect } from "react";
-import { Menu, BellIcon, SettingsIcon, ChevronDownIcon, HelpCircleIcon, LogOut, Moon, Sun, Package, Truck } from "lucide-react";
+import { Menu, BellIcon, SettingsIcon, ChevronDownIcon, HelpCircleIcon, LogOut } from "lucide-react";
 import { useLocation, useNavigate } from "react-router-dom";
 import { Avatar, AvatarFallback, AvatarImage } from "../components/ui/avatar";
 import { Badge } from "../components/ui/badge";
 import { Button } from "../components/ui/button";
 import { useStation } from "../contexts/StationContext";
-import { useTheme } from "../contexts/ThemeContext";
-import { API_V2 } from "../config/api";
-import { HR_SECTIONS } from "../screens/People/hrSections";
-import { CC_SECTIONS } from "../screens/Contact/ccSections";
-import { confirmLogout } from "../utils/unsavedGuard";
 
 interface NavbarProps {
     onMenuClick: () => void;
 }
 
 const routeTitles: Record<string, { title: string; description: string }> = {
-    // Parcel Hub
-    "/parcel/search": { title: "Parcel Search", description: "Find parcels by recipient, phone, ID, or date range" },
-    "/parcel/intake": { title: "Parcel Intake", description: "Manage parcel intake, assignments, and payments" },
-    "/parcel/edit": { title: "Edit Parcels", description: "Edit parcel information and properties (Manager Only)" },
-    "/parcel/transfer": { title: "Parcel Transfer", description: "Transfer parcels between stations" },
-    "/parcel/incoming": { title: "Incoming Parcels", description: "View and manage incoming parcels" },
-    "/parcel/outgoing": { title: "Outgoing Parcels", description: "View and manage outgoing parcels" },
-    "/parcel/shelf": { title: "Shelves", description: "Manage parcel shelf locations for this office" },
-    "/parcel/pickup": { title: "Pickup Request", description: "Request pickup of parcels from one location for delivery to another" },
-    "/parcel/driver-tracker": API_V2
-        ? { title: "Driver Payments", description: "What we owe the drivers who bring parcels in, and what we've paid them" }
-        : { title: "Driver Tracker", description: "Track inbound driver reconciliation" },
-    "/parcel/assignments": { title: "Package Assignments", description: "Select parcels to assign to riders" },
-    "/parcel/settings": { title: "Settings", description: "Manage branch configuration and account preferences" },
-    "/parcel/cash-up": { title: "Counter Cash-up", description: "Payments taken at the counter and the end-of-day count" },
-    "/parcel/branch-settings": { title: "Branch Settings", description: "Branding, branch details, printing and station charges" },
-    "/parcel/preferences": { title: "Settings", description: "Manage branch configuration and account preferences" },
-    "/parcel/help": { title: "Help & Support", description: "Get help and support for using the system" },
-    // Delivery Hub
-    "/delivery/assignments": { title: "Package Assignments", description: "Select parcels to assign to riders" },
-    "/delivery/rider-selection": { title: "Rider Selection", description: "Select an available rider for delivery" },
-    "/delivery/active": { title: "Active Deliveries", description: "View and manage ongoing deliveries" },
-    "/delivery/rider-map": { title: "Rider Map", description: "Live rider positions and route history" },
-    "/delivery/reconciliation": { title: "Reconciliation", description: "Reconcile rider payments and commissions" },
-    "/delivery/reconciliation-confirmation": { title: "Reconciliation Confirmation", description: "Confirm reconciliation details" },
-    "/delivery/analytics": { title: "Reconciliation Analytics", description: "Analytics and insights on reconciliation" },
-    "/delivery/rider-detail": { title: "Rider Detail", description: "View detailed rider performance" },
-    // "/delivery/financial": { title: "Financial Dashboard", description: "View financial overview and reports" },
-    // "/delivery/fuel-requests":            { title: "Fuel Requests",             description: "Manage rider fuel requests" },
-    // "/delivery/call-center":              { title: "Pre-Delivery Queue",        description: "Contact customers and record delivery preferences" },
-    "/delivery/call-center/follow-up": { title: "Post-Delivery Follow-Up", description: "Follow up on delivered parcels" },
-    "/delivery/call-center/home-delivery": { title: "Home Delivery Watchlist", description: "Monitor home delivery requests" },
-    "/delivery/intake": { title: "Parcel Intake", description: "Manage parcel intake, assignments, and payments" },
-    "/delivery/search": { title: "Parcel Search", description: "Find parcels by recipient, phone, ID, or date range" },
-    "/delivery/pickup": { title: "Pickup Request", description: "Request pickup of parcels from one location for delivery to another" },
-    "/delivery/addresses": { title: "Saved Addresses", description: "Delivery address presets with cost for this office" },
-    "/delivery/settings": { title: "Settings", description: "Manage branch configuration and account preferences" },
-    "/delivery/cash-up": { title: "Counter Cash-up", description: "Payments taken at the counter and the end-of-day count" },
-    "/delivery/branch-settings": { title: "Branch Settings", description: "Branding, branch details, printing and station charges" },
-    "/delivery/preferences": { title: "Settings", description: "Manage branch configuration and account preferences" },
-    "/delivery/help": { title: "Help & Support", description: "Get help and support for using the system" },
-    // Admin Shell
-    "/admin/dashboard": { title: "Admin Dashboard", description: "System-wide overview and analytics" },
-    "/admin/statistics": { title: "Delivery Statistics", description: "Revenue, delivery, and rider performance built from live reconciliation records" },
-    "/admin/rider-map": { title: "Rider Map", description: "Live rider positions and route history across stations" },
-    "/admin/stations": { title: "Station Management", description: "Create and manage all delivery stations" },
-    "/admin/users": { title: "User Management", description: "Manage all system users across stations" },
-    "/admin/parcels": { title: "System Parcel Overview", description: "Global visibility of all parcels across all stations" },
-    "/admin/reconciliation": { title: "Admin Reconciliation", description: "Reconcile payments across all stations" },
-    "/admin/delivery-analytics": { title: "Delivery Analytics", description: "Monthly delivery performance and comparison across stations" },
-    "/admin/rider-detail": { title: "Rider Performance", description: "Detailed monthly performance report for a rider" },
-    "/admin/financial": { title: "Financial Dashboard", description: "Financial overview across all stations" },
-    "/admin/financial-reports": { title: "Financial Reports", description: "Comprehensive financial analytics and insights" },
-    "/admin/fleet": { title: "Fleet & Riders", description: "Vehicles, inspections, repairs, incidents and rider safety" },
-    "/delivery/fleet": { title: "Fleet & Riders", description: "Vehicles, inspections, repairs, incidents and rider safety" },
-    "/delivery/my-hr": { title: "My HR", description: "Your leave, training, attendance and reviews" },
-    "/parcel/my-hr": { title: "My HR", description: "Your leave, training, attendance and reviews" },
-    "/admin/sms": { title: "Send SMS", description: "Text a message to a list of phone numbers" },
-    "/parcel/sms": { title: "Send SMS", description: "Text a message to a list of phone numbers" },
-    "/delivery/sms": { title: "Send SMS", description: "Text a message to a list of phone numbers" },
-    "/admin/partner-requests": { title: "Partner Requests", description: "Businesses asking to send parcels through you" },
-    "/admin/pricing-review": { title: "Delivery Pricing Review", description: "What deliveries cost, what customers accept, and proposed prices" },
-    "/admin/cash-reports": { title: "Cash & Driver Reports", description: "Counter cash-ups, driver payouts, POD owed to senders and follow-ups" },
-    "/admin/system-logs": { title: "System Logs", description: "View system activity and audit logs" },
-    "/admin/fuel-requests": { title: "Fuel Requests", description: "Manage all rider fuel requests" },
-    "/admin/settings": { title: "Tenant Settings", description: "Configure branding and settings for this tenant" },
-    "/admin/billing": { title: "Billing & Subscription", description: "Manage your plan, payment method, and billing details" },
-    "/admin/delivery-income": { title: "Delivery Income", description: "Income generated by Delivery Hub operations" },
-    "/admin/accountability": { title: "Delivery Accountability", description: "Delivery Hub work with costs attributed to the Parcel Hub" },
-    "/admin/tenants": { title: "Tenant Management", description: "Manage all tenants across the platform" },
-    "/admin/analytics": { title: "Cross-Tenant Analytics", description: "Analytics and insights across all tenants" },
-    // Legacy sub-pages
-    "/parcel-costs-pod": { title: "Parcel Costs & POD", description: "Review costs and upload proof of delivery" },
-    "/parcel-review": { title: "Parcel Review", description: "Review parcel details before confirmation" },
-    "/parcel-sms-success": { title: "SMS Sent Successfully", description: "Parcel registration completed" },
-};
 
-const getAccountMenuItems = (pathname: string) => {
-    const isAdmin = pathname.startsWith("/admin");
-    const isDelivery = pathname.startsWith("/delivery");
-    const prefix = isAdmin ? "/parcel" : isDelivery ? "/delivery" : "/parcel";
-    return [
-        { label: "Preferences", icon: SettingsIcon, path: `${prefix}/preferences` },
-        { label: "Help & Support", icon: HelpCircleIcon, path: `${prefix}/help` },
-    ];
+    "/parcel-search": {
+        title: "Parcel Search",
+        description: "Find parcels by recipient, phone, ID, or date range",
+    },
+    "/parcel-intake": {
+        title: "Parcel Intake",
+        description: "Manage parcel intake, assignments, and payments",
+    },
+    "/pickup-request": {
+        title: "Pickup Request",
+        description: "Request pickup of parcels from one location for delivery to another",
+    },
+    "/call-center": {
+        title: "Call Center",
+        description: "Contact customers and record delivery preferences",
+    },
+    "/call-center/all-deliveries": {
+        title: "All Deliveries",
+        description: "View delivered parcels across all stations",
+    },
+    "/call-center/active-deliveries": {
+        title: "Active Deliveries",
+        description: "View active deliveries for follow-up",
+    },
+    "/call-center/history": {
+        title: "History",
+        description: "View follow-up history and remarks",
+    },
+    "/parcel-costs-pod": {
+        title: "Parcel Costs & POD",
+        description: "Review costs and upload proof of delivery",
+    },
+    "/parcel-review": {
+        title: "Parcel Review",
+        description: "Review parcel details before confirmation",
+    },
+    "/parcel-sms-success": {
+        title: "SMS Sent Successfully",
+        description: "Parcel registration completed",
+    },
+    "/package-assignments": {
+        title: "Package Assignments",
+        description: "Select parcels to assign to riders",
+    },
+    "/rider-selection": {
+        title: "Rider Selection",
+        description: "Select an available rider for delivery",
+    },
+    "/active-deliveries": {
+        title: "Active Deliveries",
+        description: "View and manage ongoing deliveries",
+    },
+    "/reconciliation": {
+        title: "Reconciliation",
+        description: "Reconcile rider payments and commissions",
+    },
+    "/reconciliation-confirmation": {
+        title: "Reconciliation Confirmation",
+        description: "Confirm reconciliation details",
+    },
+    "/financial-dashboard": {
+        title: "Financial Dashboard",
+        description: "View financial overview and reports",
+    },
+    "/shelf-management": {
+        title: "Shelf and Address",
+        description: "Manage shelf locations and assignments",
+    },
+    "/parcel-edit": {
+        title: "Edit Parcels",
+        description: "Edit parcel information and properties (Manager Only)",
+    },
+    "/admin/dashboard": {
+        title: "Admin Dashboard",
+        description: "System-wide overview and analytics",
+    },
+    "/admin/stations": {
+        title: "Station Management",
+        description: "Create and manage all delivery stations",
+    },
+    "/admin/users": {
+        title: "User Management",
+        description: "Manage all system users across stations",
+    },
+    "/admin/parcels": {
+        title: "System Parcel Overview",
+        description: "Global visibility of all parcels across all stations",
+    },
+    "/admin/financial-reports": {
+        title: "Financial Reports",
+        description: "Comprehensive financial analytics and insights",
+    },
+    "/preferences": {
+        title: "Preferences",
+        description: "Manage your account preferences and settings",
+    },
+    "/help": {
+        title: "Help & Support",
+        description: "Get help and support for using the system",
+    },
 };
 
+const accountMenuItems = [
+    {
+        label: "Preferences",
+        icon: SettingsIcon,
+        path: "/preferences",
+    },
+    {
+        label: "Help & Support",
+        icon: HelpCircleIcon,
+        path: "/help",
+    },
+];
+
 export const Navbar: React.FC<NavbarProps> = ({ onMenuClick }) => {
     const location = useLocation();
     const navigate = useNavigate();
     const { currentUser, logout } = useStation();
-    useTheme();
     const [showAccountMenu, setShowAccountMenu] = useState(false);
-    const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
     const menuRef = useRef<HTMLDivElement>(null);
 
-    const hrSection = HR_SECTIONS.find((s) => location.pathname === `/hr/${s.key}`) ?? CC_SECTIONS.find((s) => location.pathname === `/cc/${s.key}`);
-    const routeInfo = routeTitles[location.pathname] || (hrSection && { title: hrSection.title, description: hrSection.description }) || {
+    const routeInfo = routeTitles[location.pathname] || {
         title: "Parcel Management",
         description: "Manage parcel operations",
     };
-    const accountMenuItems = getAccountMenuItems(location.pathname);
-
-    const isParcelShell = location.pathname.startsWith("/parcel");
-    const isDeliveryShell = location.pathname.startsWith("/delivery");
-    const showShellSwitcher = currentUser?.role === "MANAGER";
-
-    const switchShell = () => {
-        if (isParcelShell) {
-            const last = localStorage.getItem("pf_last_delivery") || "/delivery/assignments";
-            navigate(last);
-        } else {
-            const last = localStorage.getItem("pf_last_parcel") || "/parcel/intake";
-            navigate(last);
-        }
-    };
-
-    // Persist last visited path per shell
-    useEffect(() => {
-        if (isParcelShell) localStorage.setItem("pf_last_parcel", location.pathname);
-        if (isDeliveryShell) localStorage.setItem("pf_last_delivery", location.pathname);
-    }, [location.pathname, isParcelShell, isDeliveryShell]);
 
     useEffect(() => {
         const handleClickOutside = (event: MouseEvent) => {
@@ -158,7 +158,6 @@ export const Navbar: React.FC<NavbarProps> = ({ onMenuClick }) => {
         FRONTDESK: "Front Desk",
         RIDER: "Rider",
         CALLER: "Call Center",
-        VENDOR: "Vendor",
     };
 
     const getRoleLabel = (role: string) => {
@@ -166,235 +165,192 @@ export const Navbar: React.FC<NavbarProps> = ({ onMenuClick }) => {
     };
 
     return (
-        <>
-            <nav className="sticky top-0 z-20 border-b border-gray-200 dark:border-gray-800 bg-white/80 dark:bg-gray-900/80 backdrop-blur-xl shadow-sm">
-                <div className="flex h-16 items-center justify-between px-4 sm:px-6 lg:px-8">
-                    {/* Left Section - Menu and Title */}
-                    <div className="flex items-center gap-4 flex-1">
-                        <button
-                            onClick={onMenuClick}
-                            aria-label="Open menu"
-                            className="rounded-lg p-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all duration-200 hover:scale-105 lg:hidden"
-                        >
-                            <Menu size={24} />
-                        </button>
+        <nav className="sticky top-0 z-10 border-b border-[#d1d1d1] bg-white">
+            <div className="flex h-20 items-center justify-between px-4 sm:px-6 lg:px-8">
+                {/* Left Section - Menu and Title */}
+                <div className="flex items-center gap-4 flex-1">
+                    <button
+                        onClick={onMenuClick}
+                        className="rounded-lg p-2 text-[#5d5d5d] hover:bg-gray-100 transition-colors lg:hidden"
+                    >
+                        <Menu size={24} />
+                    </button>
 
-                        <div className="hidden sm:flex flex-col items-start gap-0.5">
-                            <h1 className="text-lg font-bold text-neutral-800 dark:text-gray-100">
-                                {routeInfo.title}
-                            </h1>
-                            <p className="text-xs text-[#5d5d5d] dark:text-gray-400">
-                                {routeInfo.description}
-                            </p>
-                        </div>
-
-                        <div className="flex sm:hidden flex-col items-start gap-0.5">
-                            <h1 className="text-base font-bold text-neutral-800 dark:text-gray-100">
-                                {routeInfo.title}
-                            </h1>
-                        </div>
+                    <div className="hidden sm:flex flex-col items-start gap-0.5">
+                        <h1 className="text-lg font-bold text-neutral-800">
+                            {routeInfo.title}
+                        </h1>
+                        <p className="text-xs text-[#5d5d5d]">
+                            {routeInfo.description}
+                        </p>
                     </div>
 
-                    {/* Right Section - Icons and Account */}
-                    <div className="flex items-center gap-1 sm:gap-2 lg:gap-4">
-                        {/* Dark Mode Toggle - Temporarily Disabled */}
+                    <div className="flex sm:hidden flex-col items-start gap-0.5">
+                        <h1 className="text-base font-bold text-neutral-800">
+                            {routeInfo.title}
+                        </h1>
+                    </div>
+                </div>
 
-                        {/* Notifications */}
-                        <Button
-                            variant="ghost"
-                            size="icon"
-                            className="relative h-10 w-10 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-all duration-200 hover:scale-105"
-                        >
-                            <BellIcon className="h-5 w-5 text-gray-600 dark:text-gray-300" />
-                            <Badge className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-r from-red-500 to-red-600 px-0 hover:from-red-500 hover:to-red-600 shadow-lg shadow-red-500/30">
-                                <span className="text-white text-[9px] font-bold">
-                                    9
-                                </span>
-                            </Badge>
-                        </Button>
+                {/* Right Section - Icons and Account */}
+                <div className="flex items-center gap-1 sm:gap-2 lg:gap-4">
+                    {/* Notifications */}
+                    <Button
+                        variant="ghost"
+                        size="icon"
+                        className="relative h-10 w-10 rounded-lg hover:bg-gray-100 transition-colors"
+                    >
+                        <BellIcon className="h-5 w-5 text-[#5d5d5d]" />
+                        <Badge className="absolute -right-0.5 -top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#e22420] px-0 hover:bg-[#e22420]">
+                            <span className="text-white text-[9px] font-bold">
+                                9
+                            </span>
+                        </Badge>
+                    </Button>
 
-                        {/* Settings */}
-                        <Button
-                            variant="ghost"
-                            size="icon"
-                            className="h-10 w-10 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-all duration-200 hover:scale-105"
-                        >
-                            <SettingsIcon className="h-5 w-5 text-gray-600 dark:text-gray-300" />
-                        </Button>
+                    {/* Settings */}
+                    <Button
+                        variant="ghost"
+                        size="icon"
+                        className="h-10 w-10 rounded-lg hover:bg-gray-100 transition-colors"
+                    >
+                        <SettingsIcon className="h-5 w-5 text-[#5d5d5d]" />
+                    </Button>
 
-                        {/* Divider */}
-                        <div className="hidden sm:block w-px h-6 bg-gray-300 dark:bg-gray-700 mx-1" />
+                    {/* Divider */}
+                    <div className="hidden sm:block w-px h-6 bg-[#d1d1d1] mx-1 lg:mx-2" />
 
-                        {/* Account Menu */}
-                        {currentUser && (
-                            <div className="relative inline-flex items-center gap-2 sm:gap-3" ref={menuRef}>
-                                <div className="hidden sm:inline-flex items-center gap-2 sm:gap-3 cursor-pointer hover:opacity-80 transition-opacity">
-                                    <Avatar className="h-9 w-9 border-2 border-orange-200 dark:border-orange-900/30 shadow-md ring-2 ring-orange-100 dark:ring-orange-900/20">
-                                        <AvatarImage src="/vector.svg" alt={currentUser.name} />
-                                        <AvatarFallback className="bg-gradient-to-br from-orange-400 to-orange-600 text-white font-semibold">
-                                            {currentUser.name
-                                                .split(" ")
-                                                .map((n) => n[0])
-                                                .join("")
-                                                .toUpperCase()
-                                                .slice(0, 2)}
-                                        </AvatarFallback>
-                                    </Avatar>
+                    {/* Account Menu */}
+                    {currentUser && (
+                        <div className="relative inline-flex items-center gap-2 sm:gap-3" ref={menuRef}>
+                            <div className="hidden sm:inline-flex items-center gap-2 sm:gap-3 cursor-pointer hover:opacity-80 transition-opacity">
+                                <Avatar className="h-9 w-9 border border-solid border-[#d1d1d1]">
+                                    <AvatarImage src="/vector.svg" alt={currentUser.name} />
+                                    <AvatarFallback>
+                                        {currentUser.name
+                                            .split(" ")
+                                            .map((n) => n[0])
+                                            .join("")
+                                            .toUpperCase()
+                                            .slice(0, 2)}
+                                    </AvatarFallback>
+                                </Avatar>
 
-                                    <div className="hidden md:flex flex-col items-start gap-0.5">
-                                        <div className="font-semibold text-sm text-neutral-800 dark:text-gray-100">
-                                            {currentUser.name}
-                                        </div>
-                                        <div className="text-xs text-[#5d5d5d] dark:text-gray-400">
-                                            {currentUser.office?.name || getRoleLabel(currentUser.role)}
-                                        </div>
+                                <div className="hidden md:flex flex-col items-start gap-0.5">
+                                    <div className="font-medium text-sm text-neutral-800">
+                                        {currentUser.name}
+                                    </div>
+                                    <div className="text-xs text-[#5d5d5d] capitalize">
+                                        {getRoleLabel(currentUser.role)}
                                     </div>
                                 </div>
+                            </div>
 
-                                <div className="sm:hidden">
-                                    <Avatar className="h-8 w-8 border-2 border-orange-200 dark:border-orange-900/30 shadow-md">
-                                        <AvatarImage src="/vector.svg" alt={currentUser.name} />
-                                        <AvatarFallback className="bg-gradient-to-br from-orange-400 to-orange-600 text-white font-semibold text-xs">
-                                            {currentUser.name
-                                                .split(" ")
-                                                .map((n) => n[0])
-                                                .join("")
-                                                .toUpperCase()
-                                                .slice(0, 2)}
-                                        </AvatarFallback>
-                                    </Avatar>
-                                </div>
+                            <div className="sm:hidden">
+                                <Avatar className="h-8 w-8 border border-solid border-[#d1d1d1]">
+                                    <AvatarImage src="/vector.svg" alt={currentUser.name} />
+                                    <AvatarFallback>
+                                        {currentUser.name
+                                            .split(" ")
+                                            .map((n) => n[0])
+                                            .join("")
+                                            .toUpperCase()
+                                            .slice(0, 2)}
+                                    </AvatarFallback>
+                                </Avatar>
+                            </div>
 
-                                <Button
-                                    variant="ghost"
-                                    size="icon"
-                                    className="w-5 h-5 p-0 hover:opacity-70 transition-opacity"
-                                    onClick={() => setShowAccountMenu(!showAccountMenu)}
-                                >
-                                    <ChevronDownIcon className={`w-4 h-4 text-[#5d5d5d] transition-transform duration-200 ${showAccountMenu ? 'rotate-180' : ''}`} />
-                                </Button>
+                            <Button
+                                variant="ghost"
+                                size="icon"
+                                className="w-5 h-5 p-0 hover:opacity-70 transition-opacity"
+                                onClick={() => setShowAccountMenu(!showAccountMenu)}
+                            >
+                                <ChevronDownIcon className={`w-4 h-4 text-[#5d5d5d] transition-transform duration-200 ${showAccountMenu ? 'rotate-180' : ''}`} />
+                            </Button>
 
-                                {/* Account Dropdown Menu */}
-                                {showAccountMenu && (
-                                    <div className="absolute right-0 top-full mt-3 w-72 rounded-xl border border-[#d1d1d1] dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl z-50">
-                                        {/* Header */}
-                                        <div className="p-4 border-b border-[#d1d1d1] dark:border-gray-700 bg-gray-50 dark:bg-gray-800 rounded-t-xl">
-                                            <div className="flex items-center gap-3">
-                                                <Avatar className="h-11 w-11 border border-solid border-[#d1d1d1]">
-                                                    <AvatarImage src="/vector.svg" alt={currentUser.name} />
-                                                    <AvatarFallback>
-                                                        {currentUser.name
-                                                            .split(" ")
-                                                            .map((n) => n[0])
-                                                            .join("")
-                                                            .toUpperCase()
-                                                            .slice(0, 2)}
-                                                    </AvatarFallback>
-                                                </Avatar>
-                                                <div className="flex flex-col">
-                                                    <div className="font-semibold text-neutral-800 dark:text-gray-100 text-sm">
-                                                        {currentUser.name}
-                                                    </div>
-                                                    <div className="text-xs text-[#5d5d5d] dark:text-gray-400">
-                                                        {currentUser.office?.name || getRoleLabel(currentUser.role)}
-                                                    </div>
+                            {/* Account Dropdown Menu */}
+                            {showAccountMenu && (
+                                <div className="absolute right-0 top-full mt-3 w-72 rounded-xl border border-[#d1d1d1] bg-white shadow-xl z-50">
+                                    {/* Header */}
+                                    <div className="p-4 border-b border-[#d1d1d1] bg-gray-50 rounded-t-xl">
+                                        <div className="flex items-center gap-3">
+                                            <Avatar className="h-11 w-11 border border-solid border-[#d1d1d1]">
+                                                <AvatarImage src="/vector.svg" alt={currentUser.name} />
+                                                <AvatarFallback>
+                                                    {currentUser.name
+                                                        .split(" ")
+                                                        .map((n) => n[0])
+                                                        .join("")
+                                                        .toUpperCase()
+                                                        .slice(0, 2)}
+                                                </AvatarFallback>
+                                            </Avatar>
+                                            <div className="flex flex-col">
+                                                <div className="font-semibold text-neutral-800 text-sm">
+                                                    {currentUser.name}
+                                                </div>
+                                                <div className="text-xs text-[#5d5d5d] capitalize">
+                                                    {getRoleLabel(currentUser.role)}
                                                 </div>
                                             </div>
                                         </div>
+                                    </div>
 
-                                        {/* Menu Items */}
-                                        <div className="p-2">
-                                            {showShellSwitcher && (
+                                    {/* Menu Items */}
+                                    <div className="p-2">
+                                        <div className="font-semibold text-neutral-800 text-xs px-3 py-2 mb-1 uppercase tracking-wide text-[#5d5d5d]">
+                                            My Account
+                                        </div>
+                                        {accountMenuItems.map((item, index) => {
+                                            const Icon = item.icon;
+                                            const isActive = location.pathname === item.path;
+                                            return (
                                                 <button
-                                                    onClick={() => { switchShell(); setShowAccountMenu(false); }}
-                                                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-neutral-700 dark:text-gray-300 hover:bg-orange-50 dark:hover:bg-orange-900/20 transition-colors mb-1"
+                                                    key={index}
+                                                    onClick={() => {
+                                                        navigate(item.path);
+                                                        setShowAccountMenu(false);
+                                                    }}
+                                                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 ${isActive
+                                                            ? "bg-[#ea690c] text-white shadow-sm"
+                                                            : "text-neutral-700 hover:bg-gray-50"
+                                                        }`}
                                                 >
-                                                    {isParcelShell ? (
-                                                        <Truck className="w-4 h-4 text-[#ea690c]" />
-                                                    ) : (
-                                                        <Package className="w-4 h-4 text-[#ea690c]" />
-                                                    )}
-                                                    <span className="text-sm font-medium">
-                                                        {isParcelShell ? "Switch to Delivery Hub" : "Switch to Parcel Hub"}
+                                                    <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? "text-white" : "text-[#5d5d5d]"}`} />
+                                                    <span className="text-sm font-medium text-left flex-1">
+                                                        {item.label}
                                                     </span>
+                                                    {isActive && (
+                                                        <div className="w-1.5 h-1.5 rounded-full bg-white" />
+                                                    )}
                                                 </button>
-                                            )}
-                                            <div className="font-semibold text-neutral-800 dark:text-gray-300 text-xs px-3 py-2 mb-1 uppercase tracking-wide text-[#5d5d5d] dark:text-gray-400">
-                                                My Account
-                                            </div>
-                                            {accountMenuItems.map((item, index) => {
-                                                const Icon = item.icon;
-                                                const isActive = location.pathname === item.path;
-                                                return (
-                                                    <button
-                                                        key={index}
-                                                        onClick={() => {
-                                                            navigate(item.path);
-                                                            setShowAccountMenu(false);
-                                                        }}
-                                                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 ${isActive
-                                                            ? "bg-[#ea690c] text-white shadow-sm"
-                                                            : "text-neutral-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
-                                                            }`}
-                                                    >
-                                                        <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? "text-white" : "text-[#5d5d5d]"}`} />
-                                                        <span className="text-sm font-medium text-left flex-1">
-                                                            {item.label}
-                                                        </span>
-                                                        {isActive && (
-                                                            <div className="w-1.5 h-1.5 rounded-full bg-white" />
-                                                        )}
-                                                    </button>
-                                                );
-                                            })}
-                                        </div>
-
-                                        {/* Logout */}
-                                        <div className="border-t border-[#d1d1d1] dark:border-gray-700 p-2">
-                                            <button
-                                                onClick={() => {
-                                                    setShowAccountMenu(false);
-                                                    setShowLogoutConfirm(true);
-                                                }}
-                                                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[#e22420] hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
-                                            >
-                                                <LogOut className="w-4 h-4" />
-                                                <span className="text-sm font-medium text-left">
-                                                    Logout
-                                                </span>
-                                            </button>
-                                        </div>
+                                            );
+                                        })}
                                     </div>
-                                )}
-                            </div>
-                        )}
-                    </div>
-                </div>
-            </nav>
 
-            {/* Logout Confirm Modal */}
-            {showLogoutConfirm && (
-                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
-                    <div className="bg-white dark:bg-gray-900 rounded-xl shadow-xl border border-[#d1d1d1] dark:border-gray-700 w-full max-w-sm p-6">
-                        <h3 className="text-base font-bold text-neutral-800 dark:text-gray-100 mb-1">Confirm Logout</h3>
-                        <p className="text-sm text-[#5d5d5d] dark:text-gray-400 mb-5">Are you sure you want to log out?</p>
-                        <div className="flex gap-3">
-                            <button
-                                onClick={() => setShowLogoutConfirm(false)}
-                                className="flex-1 px-4 py-2.5 rounded-lg border border-[#d1d1d1] dark:border-gray-700 text-sm font-medium text-neutral-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
-                            >
-                                Cancel
-                            </button>
-                            <button
-                                onClick={() => { if (!confirmLogout()) return; logout(); navigate("/login"); }}
-                                className="flex-1 px-4 py-2.5 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition-colors"
-                            >
-                                Logout
-                            </button>
+                                    {/* Logout */}
+                                    <div className="border-t border-[#d1d1d1] p-2">
+                                        <button
+                                            onClick={() => {
+                                                logout();
+                                                navigate("/login");
+                                                setShowAccountMenu(false);
+                                            }}
+                                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[#e22420] hover:bg-red-50 transition-colors"
+                                        >
+                                            <LogOut className="w-4 h-4" />
+                                            <span className="text-sm font-medium text-left">
+                                                Logout
+                                            </span>
+                                        </button>
+                                    </div>
+                                </div>
+                            )}
                         </div>
-                    </div>
+                    )}
                 </div>
-            )}
-        </>
+            </div>
+        </nav>
     );
 };
