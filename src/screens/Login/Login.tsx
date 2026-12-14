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

diff --git a/src/screens/Login/Login.tsx b/src/screens/Login/Login.tsx
index b0dd094..50463c6 100644
--- a/src/screens/Login/Login.tsx
+++ b/src/screens/Login/Login.tsx
@@ -1,63 +1,54 @@
 import { useState, useEffect } from "react";
 import { useNavigate, Link } from "react-router-dom";
-import { BrandMark } from "../../components/BrandMark";
 import {
-  PhoneIcon,
+  UserIcon,
   LockIcon,
   EyeIcon,
   EyeOffIcon,
   ArrowRightIcon,
-  TruckIcon,
-  MapPinIcon,
+  PackageIcon,
+  GiftIcon,
+  MailIcon,
   AlertCircleIcon,
   Loader,
-  CheckCircle2,
-  Zap,
 } from "lucide-react";
 import { Button } from "../../components/ui/button";
 import { Input } from "../../components/ui/input";
 import { Label } from "../../components/ui/label";
-import { useStation, normalizeRole } from "../../contexts/StationContext";
+import { Card, CardContent } from "../../components/ui/card";
+import { useStation } from "../../contexts/StationContext";
 import authService from "../../services/authService";
-import { isCompanyNotActivated } from "../../utils/companyActivation";
-import { isNativeApp } from "../../native/platform";
-import { CC_LIVE } from "../Contact/ccSections";
 
 export const Login = (): JSX.Element => {
   const [showPassword, setShowPassword] = useState(false);
+  const [loginType, setLoginType] = useState<"email" | "phone">("phone");
+  const [email, setEmail] = useState("");
   const [phoneNumber, setPhoneNumber] = useState("");
   const [password, setPassword] = useState("");
   const [error, setError] = useState("");
   const [loading, setLoading] = useState(false);
   const [rememberMe, setRememberMe] = useState(false);
-  const [capsLockOn, setCapsLockOn] = useState(false);
-  const [phoneValid, setPhoneValid] = useState<boolean | null>(null);
   const navigate = useNavigate();
   const { setUser, setStation, isAuthenticated, userRole } = useStation();
-  // In the Android rider app, the sign-in screen is the app's own (no website marketing or sign-up link).
-  const native = isNativeApp();
-
 
   // Redirect if already authenticated
   useEffect(() => {
+    console.log("Checking authentication - isAuthenticated:", isAuthenticated, "userRole:", userRole);
     if (isAuthenticated && userRole) {
+      console.log("User is authenticated with role:", userRole);
+
+      // Small delay to ensure state is properly updated
       const timer = setTimeout(() => {
-        if (userRole === "SUPER_ADMIN") {
-          navigate("/admin/dashboard", { replace: true });
-        } else if (userRole === "ADMIN") {
-          navigate("/admin/dashboard", { replace: true });
-        } else if (userRole === "MANAGER") {
-          navigate("/delivery/search", { replace: true });
-        } else if (userRole === "FRONTDESK") {
-          navigate("/parcel/search", { replace: true });
-        } else if (userRole === "CALLER") {
-          navigate(CC_LIVE ? "/cc/workspace" : "/delivery/call-center", { replace: true });
+        if (userRole === "ADMIN") {
+          console.log("Redirecting to admin dashboard");
+          navigate("/admin/stations", { replace: true });
+          return;
         } else if (userRole === "RIDER") {
           navigate("/rider/dashboard", { replace: true });
-        } else if (userRole === "VENDOR") {
-          navigate("/partner", { replace: true });
+        } else if (userRole === "CALLER") {
+          navigate("/call-center", { replace: true });
         } else {
-          navigate("/parcel/intake", { replace: true });
+          navigate("/parcel-search", { replace: true });
         }
       }, 100);
 
@@ -65,83 +56,47 @@ export const Login = (): JSX.Element => {
     }
   }, [isAuthenticated, userRole, navigate]);
 
+  // Normalize phone number for backend: add +233 if user didn't include it
   const normalizePhoneForBackend = (input: string): string => {
-    const trimmed = input.trim().replace(/\s|-/g, "");
+    const trimmed = input.trim().replace(/\s/g, "");
     if (!trimmed) return trimmed;
+    // Remove leading 0 (e.g., 0531656697 -> 531656697)
     let digits = trimmed.startsWith("0") ? trimmed.slice(1) : trimmed;
+    // Remove + if present for easier handling
     if (digits.startsWith("+")) digits = digits.slice(1);
+    // If already starts with 233, add + prefix
     if (digits.startsWith("233")) return `+${digits}`;
+    // Otherwise prepend +233
     return `+233${digits}`;
   };
 
-  const validatePhone = (phone: string): boolean => {
-    const cleaned = phone.trim().replace(/\s|-/g, "");
-    const ghanaPattern = /^(0\d{9}|\d{9}|\+233\d{9})$/;
-    return ghanaPattern.test(cleaned);
-  };
-
-  const formatPhoneInput = (value: string): string => {
-    const cleaned = value.replace(/\D/g, "");
-    if (cleaned.length === 0) return "";
-    if (cleaned.startsWith("0")) {
-      if (cleaned.length <= 3) return cleaned;
-      if (cleaned.length <= 6) return `${cleaned.slice(0, 3)}-${cleaned.slice(3)}`;
-      return `${cleaned.slice(0, 3)}-${cleaned.slice(3, 6)}-${cleaned.slice(6, 10)}`;
-    } else {
-      if (cleaned.length <= 3) return cleaned;
-      if (cleaned.length <= 6) return `${cleaned.slice(0, 3)}-${cleaned.slice(3)}`;
-      return `${cleaned.slice(0, 3)}-${cleaned.slice(3, 6)}-${cleaned.slice(6, 9)}`;
-    }
-  };
-
-  const handlePhoneChange = (value: string) => {
-    const formatted = formatPhoneInput(value);
-    setPhoneNumber(formatted);
-    setError("");
-    if (formatted.length >= 10) {
-      setPhoneValid(validatePhone(formatted));
-    } else {
-      setPhoneValid(null);
-    }
-  };
-
-  const handleKeyDown = (e: React.KeyboardEvent) => {
-    if (e.getModifierState && e.getModifierState("CapsLock")) {
-      setCapsLockOn(true);
-    } else {
-      setCapsLockOn(false);
-    }
-  };
-
-  const handleKeyUp = (e: React.KeyboardEvent) => {
-    if (e.getModifierState && e.getModifierState("CapsLock")) {
-      setCapsLockOn(true);
-    } else {
-      setCapsLockOn(false);
-    }
-  };
-
   const handleLogin = async (e: React.FormEvent) => {
     e.preventDefault();
     setError("");
     setLoading(true);
 
     try {
-      if (!phoneNumber.trim()) {
-        setError("Phone number is required.");
-        setLoading(false);
-        return;
-      }
-      const phoneForBackend = normalizePhoneForBackend(phoneNumber);
-      const response = await authService.loginWithPhone(phoneForBackend, password);
+      let response;
 
-      if (!response.success) {
-        if (isCompanyNotActivated(response)) {
-          // Not a wrong password: the company's email was never verified. Send them to the page that explains it and resends the link.
-          navigate("/verify-email?pending=1", { state: { reason: response.message } });
+      if (loginType === "email") {
+        if (!email.trim()) {
+          setError("Email is required.");
+          setLoading(false);
+          return;
+        }
+        response = await authService.loginWithEmail(email, password);
+      } else {
+        if (!phoneNumber.trim()) {
+          setError("Phone number is required.");
           setLoading(false);
           return;
         }
+        const phoneForBackend = normalizePhoneForBackend(phoneNumber);
+        response = await authService.loginWithPhone(phoneForBackend, password);
+      }
+      console.log("Login response:", response);
+
+      if (!response.success) {
         setError(response.message);
         setLoading(false);
         return;
@@ -149,17 +104,31 @@ export const Login = (): JSX.Element => {
 
       if (response.data) {
         const userData = response.data.user;
-        const normalizedRole = normalizeRole(userData.role);
+        // Normalize role - handle both old and new role formats and backend variants
+        let normalizedRole = userData.role?.toUpperCase() || "FRONTDESK";
+        // Map old role names to new ones
+        if (["STATION-MANAGER", "STATION_MANAGER", "STATION MANAGER"].includes(normalizedRole)) {
+          normalizedRole = "MANAGER";
+        }
+        if (["FRONT-DESK", "FRONT_DESK", "FRONT DESK"].includes(normalizedRole)) {
+          normalizedRole = "FRONTDESK";
+        }
+        if (["CALL-CENTER", "CALLCENTER", "CALL_CENTER", "CALL CENTER"].includes(normalizedRole)) {
+          normalizedRole = "CALLER";
+        }
 
+        console.log("Setting user with role:", normalizedRole);
+
+        // Set user in context
         setUser({
           id: userData.id,
           name: userData.name,
           email: userData.email,
           role: normalizedRole as any,
-          stationId: userData.stationId,
-          office: userData.office,
+          stationId: userData.stationId, // Will be undefined for admin
         });
 
+        // Set station only if user has a stationId (not admin)
         if (userData.stationId) {
           setStation({
             id: userData.stationId,
@@ -167,31 +136,34 @@ export const Login = (): JSX.Element => {
             location: "Location",
           });
         } else {
+          // Admin user - no station
           setStation(null);
         }
-
-        if (rememberMe || native) {
+        // why is this needed?
+        // Store remember me preference
+        if (rememberMe) {
           localStorage.setItem("rememberMe", "true");
-          localStorage.setItem("rememberedPhone", phoneNumber);
+          localStorage.setItem("loginType", loginType);
+          if (loginType === "email") {
+            localStorage.setItem("rememberedEmail", email);
+          } else {
+            localStorage.setItem("rememberedPhone", phoneNumber);
+          }
         }
 
+        // Redirect based on role - do it directly instead of waiting for context update
+        console.log("Redirecting with role:", normalizedRole);
         setTimeout(() => {
-          if (normalizedRole === "SUPER_ADMIN") {
-            navigate("/admin/dashboard", { replace: true });
-          } else if (normalizedRole === "ADMIN") {
-            navigate("/admin/dashboard", { replace: true });
-          } else if (normalizedRole === "MANAGER") {
-            navigate("/delivery/search", { replace: true });
-          } else if (normalizedRole === "FRONTDESK") {
-            navigate("/parcel/search", { replace: true });
-          } else if (normalizedRole === "CALLER") {
-            navigate(CC_LIVE ? "/cc/workspace" : "/delivery/call-center", { replace: true });
+          console.log("Navigating based on role:", normalizedRole);
+          if (normalizedRole === "ADMIN") {
+            console.log("Navigate to admin dashboard");
+            navigate("/admin/stations", { replace: true });
           } else if (normalizedRole === "RIDER") {
             navigate("/rider/dashboard", { replace: true });
-          } else if (normalizedRole === "VENDOR") {
-            navigate("/partner", { replace: true });
+          } else if (normalizedRole === "CALLER") {
+            navigate("/call-center", { replace: true });
           } else {
-            navigate("/parcel/intake", { replace: true });
+            navigate("/parcel-search", { replace: true });
           }
         }, 500);
       }
@@ -203,253 +175,241 @@ export const Login = (): JSX.Element => {
     }
   };
 
+  const handleDemoCallerLogin = () => {
+    // Pure UI demo: no auth, no token, no context changes.
+    // This route is not protected, so it will always load.
+    setError("");
+    navigate("/call-center-demo", { replace: true });
+  };
+
+  // Load remembered credentials
   useEffect(() => {
     const rememberMe = localStorage.getItem("rememberMe") === "true";
     if (rememberMe) {
-      const savedPhone = localStorage.getItem("rememberedPhone");
-      if (savedPhone) {
-        setPhoneNumber(savedPhone);
+      const savedLoginType = localStorage.getItem("loginType") as "email" | "phone" | null;
+      if (savedLoginType === "email") {
+        const savedEmail = localStorage.getItem("rememberedEmail");
+        if (savedEmail) {
+          setEmail(savedEmail);
+          setLoginType("email");
+        }
+      } else if (savedLoginType === "phone") {
+        const savedPhone = localStorage.getItem("rememberedPhone");
+        if (savedPhone) {
+          setPhoneNumber(savedPhone);
+          setLoginType("phone");
+        }
       }
       setRememberMe(true);
     }
   }, []);
 
   return (
-    <div className="min-h-screen min-h-[100dvh] w-full overflow-x-hidden flex flex-col lg:flex-row bg-white">
-      {/* LEFT SIDE - Brand Hero (Desktop Only) */}
-      <div className="relative hidden overflow-hidden border-r border-orange-100 bg-gradient-to-b from-[#fff4ea] via-[#fbfaf8] to-[#fff7f0] lg:flex lg:w-[45%] lg:min-h-screen lg:flex-col lg:justify-between p-10 xl:p-14">
-        {/* dotted texture */}
-        <div
-          aria-hidden
-          className="pointer-events-none absolute inset-0"
-          style={{ backgroundImage: "radial-gradient(rgba(20,20,20,0.06) 1px, transparent 1px)", backgroundSize: "26px 26px" }}
-        />
-        <div
-          aria-hidden
-          className="pointer-events-none absolute -left-24 top-1/4 h-[420px] w-[420px] rounded-full opacity-[0.14] blur-3xl"
-          style={{ background: "radial-gradient(circle, #ea690c, transparent 70%)" }}
-        />
-        <div
-          aria-hidden
-          className="pointer-events-none absolute -bottom-32 right-0 h-[380px] w-[380px] rounded-full opacity-[0.12] blur-3xl"
-          style={{ background: "radial-gradient(circle, #1e40af, transparent 70%)" }}
-        />
-
-        {/* logo */}
-        <div className="relative flex items-center gap-3">
-          <div>
-            <BrandMark size="lg" />
-            <p className="mt-1 text-sm text-neutral-500">Sign in to your company's workspace</p>
-          </div>
+    <div className="min-h-screen w-full bg-gradient-to-br from-blue-50 via-orange-50 to-yellow-50 relative overflow-hidden">
+      {/* Background Delivery Icons */}
+      <div className="absolute inset-0 overflow-hidden pointer-events-none">
+        <div className="absolute top-20 left-10 opacity-20">
+          <PackageIcon className="w-32 h-32 text-orange-400" />
         </div>
-
-        {/* headline + features */}
-        <div className="relative">
-          <h2 className="text-3xl font-extrabold leading-tight tracking-tight text-neutral-900 xl:text-4xl">
-            Fast, reliable delivery
-            <br />
-            <span className="bg-gradient-to-r from-[#ea690c] to-[#ff8c3a] bg-clip-text text-transparent">across Ghana.</span>
-          </h2>
-          <p className="mt-4 max-w-md text-base leading-relaxed text-neutral-500">
-            Manage parcels, track deliveries, and streamline operations — all from one purpose-built workspace.
-          </p>
-          <ul className="mt-8 space-y-4">
-            {[
-              { icon: MapPinIcon, label: "Real-time delivery tracking across every branch" },
-              { icon: Zap, label: "Fast parcel intake and rider dispatch" },
-              { icon: TruckIcon, label: "Reliable fleet and automated reconciliation" },
-            ].map((f) => (
-              <li key={f.label} className="flex items-start gap-3 text-sm text-neutral-600">
-                <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-orange-50">
-                  <f.icon className="h-4 w-4 text-[#ea690c]" />
-                </span>
-                {f.label}
-              </li>
-            ))}
-          </ul>
-
-          {/* stat strip */}
-          <div className="mt-10 flex items-center gap-6">
-            {[
-              { value: "10K+", label: "Parcels delivered" },
-              { value: "10+", label: "Active stations" },
-              { value: "99%", label: "Success rate" },
-            ].map((s, i) => (
-              <div key={s.label} className={i > 0 ? "border-l border-neutral-200 pl-6" : ""}>
-                <p className="text-2xl font-extrabold text-neutral-900">{s.value}</p>
-                <p className="mt-0.5 text-[11px] uppercase tracking-wider text-neutral-400">{s.label}</p>
-              </div>
-            ))}
-          </div>
+        <div className="absolute top-40 right-20 opacity-15">
+          <GiftIcon className="w-40 h-40 text-blue-400" />
+        </div>
+        <div className="absolute bottom-20 left-20 opacity-20">
+          <MailIcon className="w-36 h-36 text-yellow-400" />
+        </div>
+        <div className="absolute bottom-40 right-10 opacity-15">
+          <PackageIcon className="w-28 h-28 text-orange-500" />
+        </div>
+        <div className="absolute top-1/2 left-1/4 opacity-10">
+          <GiftIcon className="w-24 h-24 text-blue-500" />
+        </div>
+        <div className="absolute top-1/3 right-1/3 opacity-15">
+          <MailIcon className="w-30 h-30 text-yellow-500" />
         </div>
-
-        <p className="relative text-xs text-neutral-400">© 2026 Mealex &amp; Mailex · Every parcel. Every branch. One platform.</p>
       </div>
 
-      {/* RIGHT SIDE - Login Form */}
-      <div className={native
-        ? "flex min-h-[100dvh] w-full flex-1 items-center justify-center bg-white px-6 pt-[var(--safe-area-inset-top,env(safe-area-inset-top))] pb-[calc(var(--safe-area-inset-bottom,env(safe-area-inset-bottom))+1rem)]"
-        : "flex w-full flex-1 items-start justify-center overflow-y-auto bg-white px-4 py-8 sm:items-center sm:px-6 lg:w-[55%] lg:min-h-screen lg:p-8"}>
-        <div className="mx-auto w-full max-w-md min-w-0">
-          {native && (
-            <div className="mb-8 flex flex-col items-center text-center">
-              <img src="/parcelflow-icon-192.png" alt="" className="h-14 w-14 rounded-2xl" />
-              <h1 className="mt-4 text-2xl font-bold tracking-tight text-neutral-900">ParcelFlow Rider</h1>
-              <p className="mt-1 text-sm text-gray-500">Sign in to start your deliveries</p>
-            </div>
-          )}
-          {/* Mobile logo */}
-          <div className={`mb-8 flex items-center gap-3 min-w-0 lg:hidden ${native ? "hidden" : ""}`}>
-            <div className="min-w-0">
-              <BrandMark />
-              <p className="mt-1 text-xs text-gray-500 sm:text-sm">Sign in to your company's workspace</p>
+      <div className="relative z-10 flex items-center justify-center min-h-screen p-4">
+        <Card className="w-full max-w-md rounded-2xl border border-[#d1d1d1] bg-white shadow-xl">
+          <CardContent className="p-8">
+            {/* Logo */}
+            <div className="flex flex-col items-center mb-6">
+              <div className="flex items-center gap-2 mb-2">
+                <div className="w-12 h-12 bg-[#ea690c] rounded-lg flex items-center justify-center">
+                  <PackageIcon className="w-8 h-8 text-white" />
+                </div>
+                {/* <span className="text-[#ea690c] font-bold text-xl">DELIVERY</span> */}
+              </div>
+              <div className="text-center">
+                <div className="flex items-center justify-center gap-2 mb-1">
+                  <span className="text-[#ea690c] font-bold text-2xl">Mealex & Mailex</span>
+                  <span className="text-neutral-800 font-bold text-2xl">(M&M)</span>
+                </div>
+                <p className="text-neutral-600 text-sm">Parcel Delivery System</p>
+              </div>
             </div>
-          </div>
 
-          <div className={native ? "" : "rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-8"}>
-            <div className={native ? "hidden" : "mb-7"}>
-              <h2 className="text-2xl font-extrabold tracking-tight text-neutral-900 sm:text-3xl">Welcome back</h2>
-              <p className="mt-1.5 text-sm text-gray-500 sm:text-base">Sign in to access your dashboard.</p>
+            {/* Welcome Message */}
+            <div className="text-center mb-6">
+              <h1 className="font-body-lg-semibold font-[number:var(--body-lg-semibold-font-weight)] text-neutral-800 text-[length:var(--body-lg-semibold-font-size)] mb-2">
+                Welcome Back!
+              </h1>
+              <p className="font-body-md font-[number:var(--body-md-font-weight)] text-[#5d5d5d] text-[length:var(--body-md-font-size)]">
+                Enter your credentials to login
+              </p>
             </div>
 
-              {error && (
-                <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3 animate-fade-in">
-                  <AlertCircleIcon className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
-                  <p className="text-sm text-red-800 flex-1">{error}</p>
-                </div>
-              )}
-
-              <form onSubmit={handleLogin} className="space-y-5">
-                <div className="space-y-2">
-                  <Label htmlFor="phone" className="text-sm font-semibold text-neutral-800">
-                    Phone Number
+            {/* Error Message */}
+            {error && (
+              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
+                <AlertCircleIcon className="w-5 h-5 text-red-600 flex-shrink-0" />
+                <p className="text-sm text-red-800">{error}</p>
+              </div>
+            )}
+
+            {/* Login Form */}
+            <form onSubmit={handleLogin} className="flex flex-col gap-4">
+              {/* Email/Phone Field */}
+              {loginType === "email" ? (
+                <div className="flex flex-col gap-2">
+                  <Label htmlFor="email" className="[font-family:'Lato',Helvetica] font-semibold text-neutral-800 text-sm">
+                    Email<span className="text-[#e22420]">*</span>
                   </Label>
-                  <div className="relative group">
-                    <PhoneIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 group-focus-within:text-[#ea690c] transition-colors pointer-events-none z-10" />
+                  <div className="relative">
+                    <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#9a9a9a] pointer-events-none z-10" />
                     <Input
-                      id="phone"
-                      type="tel"
-                      placeholder="055-012-3456"
-                      value={phoneNumber}
-                      onChange={(e) => handlePhoneChange(e.target.value)}
+                      id="email"
+                      type="email"
+                      placeholder="eg. admin@parcel.com"
+                      value={email}
+                      onChange={(e) => {
+                        setEmail(e.target.value);
+                        setError("");
+                      }}
                       disabled={loading}
                       required
-                      className={`pl-11 pr-11 h-11 sm:h-12 w-full min-w-0 rounded-xl border-2 bg-white text-neutral-800 placeholder:text-gray-400 focus:ring-4 transition-all disabled:opacity-50 disabled:cursor-not-allowed ${phoneValid === true
-                          ? "border-green-400 focus:border-green-500 focus:ring-green-100"
-                          : phoneValid === false
-                            ? "border-red-400 focus:border-red-500 focus:ring-red-100"
-                            : "border-gray-200 focus:border-[#ea690c] focus:ring-orange-100"
-                        }`}
+                      className="pl-10 pr-3 w-full rounded-lg border border-[#d1d1d1] bg-white py-2.5 [font-family:'Lato',Helvetica] font-normal text-neutral-700 placeholder:text-[#b0b0b0] focus:outline-none focus:ring-2 focus:ring-[#ea690c] focus:border-[#ea690c] disabled:opacity-50 disabled:cursor-not-allowed"
                     />
-                    {phoneValid === true && (
-                      <CheckCircle2 className="absolute right-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-green-500 animate-fade-in" />
-                    )}
-                    {phoneValid === false && (
-                      <AlertCircleIcon className="absolute right-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-red-500 animate-fade-in" />
-                    )}
                   </div>
-                  {phoneValid === false && (
-                    <p className="text-xs text-red-600 flex items-center gap-1 animate-fade-in">
-                      <AlertCircleIcon className="w-3 h-3" />
-                      Please enter a valid Ghana phone number
-                    </p>
-                  )}
                 </div>
-
-                <div className="space-y-2">
-                  <Label htmlFor="password" className="text-sm font-semibold text-neutral-800">
-                    Password
+              ) : (
+                <div className="flex flex-col gap-2">
+                  <Label htmlFor="phone" className="[font-family:'Lato',Helvetica] font-semibold text-neutral-800 text-sm">
+                    Phone Number<span className="text-[#e22420]">*</span>
                   </Label>
-                  <div className="relative group">
-                    <LockIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 group-focus-within:text-[#ea690c] transition-colors pointer-events-none z-10" />
+                  <div className="relative">
+                    <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#9a9a9a] pointer-events-none z-10" />
                     <Input
-                      id="password"
-                      type={showPassword ? "text" : "password"}
-                      value={password}
+                      id="phone"
+                      type="tel"
+                      placeholder="e.g. 0550123456 or 550123456"
+                      value={phoneNumber}
                       onChange={(e) => {
-                        setPassword(e.target.value);
+                        setPhoneNumber(e.target.value);
                         setError("");
                       }}
-                      onKeyDown={handleKeyDown}
-                      onKeyUp={handleKeyUp}
                       disabled={loading}
-                      placeholder="Enter your password"
                       required
-                      className="pl-11 pr-12 h-11 sm:h-12 w-full min-w-0 rounded-xl border-2 border-gray-200 bg-white text-neutral-800 placeholder:text-gray-400 focus:border-[#ea690c] focus:ring-4 focus:ring-orange-100 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
+                      className="pl-10 pr-3 w-full rounded-lg border border-[#d1d1d1] bg-white py-2.5 [font-family:'Lato',Helvetica] font-normal text-neutral-700 placeholder:text-[#b0b0b0] focus:outline-none focus:ring-2 focus:ring-[#ea690c] focus:border-[#ea690c] disabled:opacity-50 disabled:cursor-not-allowed"
                     />
-                    <button
-                      type="button"
-                      onClick={() => setShowPassword(!showPassword)}
-                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#ea690c] transition-colors z-10 disabled:opacity-50"
-                      tabIndex={-1}
-                      disabled={loading}
-                    >
-                      {showPassword ? <EyeOffIcon className="w-5 h-5" /> : <EyeIcon className="w-5 h-5" />}
-                    </button>
                   </div>
-                  {capsLockOn && (
-                    <div className="flex items-center gap-2 p-2 bg-amber-50 border border-amber-200 rounded-lg animate-fade-in">
-                      <AlertCircleIcon className="w-4 h-4 text-amber-600 flex-shrink-0" />
-                      <p className="text-xs text-amber-700 font-medium">Caps Lock is ON</p>
-                    </div>
-                  )}
                 </div>
+              )}
 
-                <div className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pt-1 ${native ? "items-end" : ""}`}>
-                  <label className={`flex items-center gap-2 cursor-pointer group ${native ? "hidden" : ""}`}>
-                    <input
-                      type="checkbox"
-                      checked={rememberMe}
-                      onChange={(e) => setRememberMe(e.target.checked)}
-                      className="w-4 h-4 rounded border-gray-300 text-[#ea690c] focus:ring-[#ea690c] focus:ring-offset-0 cursor-pointer shrink-0"
-                    />
-                    <span className="text-sm text-gray-600 group-hover:text-gray-800 transition-colors">Remember me</span>
-                  </label>
-                  <Link
-                    to="/forgot-password"
-                    className="text-sm font-semibold text-[#ea690c] hover:text-orange-700 transition-colors sm:text-right"
+              {/* Password Field */}
+              <div className="flex flex-col gap-2">
+                <Label htmlFor="password" className="[font-family:'Lato',Helvetica] font-semibold text-neutral-800 text-sm">
+                  Password<span className="text-[#e22420]">*</span>
+                </Label>
+                <div className="relative">
+                  <LockIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#9a9a9a] pointer-events-none z-10" />
+                  <Input
+                    id="password"
+                    type={showPassword ? "text" : "password"}
+                    value={password}
+                    onChange={(e) => {
+                      setPassword(e.target.value);
+                      setError("");
+                    }}
+                    disabled={loading}
+                    placeholder="Enter your password"
+                    required
+                    className="pl-10 pr-10 w-full rounded-lg border border-[#d1d1d1] bg-white py-2.5 [font-family:'Lato',Helvetica] font-normal text-neutral-700 placeholder:text-[#b0b0b0] focus:outline-none focus:ring-2 focus:ring-[#ea690c] focus:border-[#ea690c] disabled:opacity-50 disabled:cursor-not-allowed"
+                  />
+                  <button
+                    type="button"
+                    onClick={() => setShowPassword(!showPassword)}
+                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9a9a9a] hover:text-neutral-800 z-10 disabled:opacity-50"
+                    tabIndex={-1}
+                    disabled={loading}
                   >
-                    Forgot password?
-                  </Link>
+                    {showPassword ? (
+                      <EyeOffIcon className="w-5 h-5" />
+                    ) : (
+                      <EyeIcon className="w-5 h-5" />
+                    )}
+                  </button>
                 </div>
+              </div>
 
-                <Button
-                  type="submit"
-                  disabled={loading}
-                  className="w-full h-11 sm:h-12 bg-[#ea690c] text-white hover:bg-orange-700 rounded-xl font-semibold text-sm sm:text-base shadow-lg shadow-orange-200 hover:shadow-xl hover:shadow-orange-300 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none flex items-center justify-center gap-2 mt-4 sm:mt-6"
+              {/* Remember Me & Forgot Password */}
+              <div className="flex items-center justify-between">
+                <label className="flex items-center gap-2 cursor-pointer">
+                  <input
+                    type="checkbox"
+                    checked={rememberMe}
+                    onChange={(e) => setRememberMe(e.target.checked)}
+                    className="w-4 h-4 rounded border-[#d1d1d1] text-[#ea690c] focus:ring-[#ea690c]"
+                  />
+                  <span className="text-sm text-[#5d5d5d]">Remember me</span>
+                </label>
+                <Link
+                  to="/forgot-password"
+                  className="text-[#ea690c] hover:underline text-sm font-medium"
                 >
-                  {loading ? (
-                    <>
-                      <Loader className="w-5 h-5 animate-spin" />
-                      <span>Signing in...</span>
-                    </>
-                  ) : (
-                    <>
-                      <span>Sign In</span>
-                      <ArrowRightIcon className="w-5 h-5" />
-                    </>
-                  )}
-                </Button>
-              </form>
-
-              {native ? (
-                <p className="mt-6 text-center text-xs text-gray-400">
-                  Can't sign in? Ask your station manager.
-                </p>
-              ) : (<>
-              <p className="mt-6 text-center text-sm text-gray-500">
-                Don't have an account?{" "}
-                <Link to="/signup" className="font-semibold text-[#ea690c] hover:underline">
-                  Create one
+                  Forgot password?
                 </Link>
-              </p>
-
-              <div className="mt-6 border-t border-gray-100 pt-5 text-center">
-                <p className="text-xs text-gray-400">Version 1.0.0 · Secure API Integration</p>
               </div>
-              </>)}
-          </div>
-        </div>
+
+              {/* Login Button */}
+              <Button
+                type="submit"
+                disabled={loading}
+                className="w-full bg-[#ea690c] text-white hover:bg-[#ea690c]/90 mt-2 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
+              >
+                {loading ? (
+                  <>
+                    <Loader className="w-4 h-4 animate-spin" />
+                    <span>Logging in...</span>
+                  </>
+                ) : (
+                  <>
+                    <span className="[font-family:'Lato',Helvetica] font-semibold text-sm">
+                      Login
+                    </span>
+                    <ArrowRightIcon className="w-4 h-4" />
+                  </>
+                )}
+              </Button>
+
+              {/* Demo Call Center Login */}
+              {/* <Button
+                type="button"
+                variant="outline"
+                disabled={loading}
+                onClick={handleDemoCallerLogin}
+                className="w-full border border-[#d1d1d1] text-[#ea690c] hover:bg-orange-50 text-sm flex items-center justify-center gap-2"
+              >
+                <span>Login as Call Center (Demo)</span>
+              </Button> */}
+            </form>
+
+            {/* Version */}
+            <p className="text-center text-[#9a9a9a] text-xs mt-4">
+              Version 1.0.0 
+              {/* | Secure API Integration */}
+            </p>
+          </CardContent>
+        </Card>
       </div>
     </div>
   );
