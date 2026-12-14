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

diff --git a/src/components/ui/CostInput.tsx b/src/components/ui/CostInput.tsx
index 3dd9330..bc1674b 100644
--- a/src/components/ui/CostInput.tsx
+++ b/src/components/ui/CostInput.tsx
@@ -8,6 +8,8 @@ export interface CostInputProps
   value: number | undefined;
   onChange: (value: number | undefined) => void;
   presets?: number[];
+  /** Minimum allowed value — user can type higher but not lower */
+  min?: number;
   /** When true, show a "Leave blank" button for optional costs */
   allowClear?: boolean;
   className?: string;
@@ -24,6 +26,7 @@ const CostInput = React.forwardRef<HTMLInputElement, CostInputProps>(
       value,
       onChange,
       presets = DEFAULT_PRESETS,
+      min,
       allowClear = false,
       className,
       inputClassName,
@@ -37,12 +40,12 @@ const CostInput = React.forwardRef<HTMLInputElement, CostInputProps>(
     const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
       const raw = e.target.value;
       if (raw === "") {
-        onChange(undefined);
+        onChange(min !== undefined ? min : undefined);
         return;
       }
       const num = parseInt(raw, 10);
-      if (!isNaN(num) && num >= 0) {
-        onChange(num);
+      if (!isNaN(num)) {
+        onChange(min !== undefined ? Math.max(num, min) : num);
       }
     };
 
@@ -52,7 +55,7 @@ const CostInput = React.forwardRef<HTMLInputElement, CostInputProps>(
           ref={ref}
           type="number"
           inputMode="numeric"
-          min={0}
+          min={min ?? 0}
           step={1}
           placeholder={placeholder}
           value={displayValue}
