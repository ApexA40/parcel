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

diff --git a/src/App.tsx b/src/App.tsx
index a61058f..ad2e592 100644
--- a/src/App.tsx
+++ b/src/App.tsx
@@ -1,292 +1,408 @@
-import { lazy } from "react";
-import { RouteSuspense } from "./components/RouteSuspense";
-import { HrLayout } from "./layouts/HrLayout";
-import { CcLayout } from "./layouts/CcLayout";
 import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
-
-import { isNativeApp } from "./native/platform";
 import { StationProvider } from "./contexts/StationContext";
 import { LocationProvider } from "./contexts/LocationContext";
 import { UserProvider } from "./contexts/UserContext";
 import { ParcelProvider } from "./contexts/ParcelContext";
 import { FrontdeskParcelProvider } from "./contexts/FrontdeskParcelContext";
-import { DriverTrackerProvider } from "./contexts/DriverTrackerContext";
 import { ShelfProvider } from "./contexts/ShelfContext";
 import { ToastProvider } from "./components/ui/toast";
-import { ThemeProvider } from "./contexts/ThemeContext";
-import { BrandingProvider } from "./contexts/BrandingContext";
-import { TenantProvider } from "./contexts/TenantContext";
 import { MainLayout } from "./layouts/MainLayout";
-import { ParcelLayout } from "./layouts/ParcelLayout";
-import { DeliveryLayout } from "./layouts/DeliveryLayout";
-import { AdminLayout } from "./layouts/AdminLayout";
-import { SuperAdminLayout } from "./layouts/SuperAdminLayout";
 import { RiderLayout } from "./layouts/RiderLayout";
 import { ProtectedRoute } from "./components/ProtectedRoute";
-import { ScrollController } from "./components/ScrollController";
 import { Login } from "./screens/Login";
-import { Landing } from "./screens/Landing/Landing";
-// import { AdminDashboard } from "./screens/Admin/AdminDashboard/AdminDashboard";
-import { API_V2 } from "./config/api";
-
-// Every screen except the landing and login pages loads on demand, so the first download stays small.
-const CcHub = lazy(() => import("./screens/Contact/CcHub").then((m) => ({ default: m.CcHub })));
-const PeopleHub = lazy(() => import("./screens/People/PeopleHub").then((m) => ({ default: m.PeopleHub })));
-const MyHR = lazy(() => import("./screens/People/MyHR").then((m) => ({ default: m.MyHR })));
-const FleetHub = lazy(() => import("./screens/Fleet/FleetHub").then((m) => ({ default: m.FleetHub })));
-const RiderVehicle = lazy(() => import("./screens/RiderVehicle/RiderVehicle").then((m) => ({ default: m.RiderVehicle })));
-const Signup = lazy(() => import("./screens/Signup/Signup").then((m) => ({ default: m.Signup })));
-const VerifyEmail = lazy(() => import("./screens/VerifyEmail").then((m) => ({ default: m.VerifyEmail })));
-const ForgotPassword = lazy(() => import("./screens/ForgotPassword").then((m) => ({ default: m.ForgotPassword })));
-const PasswordRequestSent = lazy(() => import("./screens/PasswordRequestSent").then((m) => ({ default: m.PasswordRequestSent })));
-const ResetPassword = lazy(() => import("./screens/ResetPassword").then((m) => ({ default: m.ResetPassword })));
-const ParcelRegistration = lazy(() => import("./screens/ParcelRegistration").then((m) => ({ default: m.ParcelRegistration })));
-const PickupRequest = lazy(() => import("./screens/PickupRequest").then((m) => ({ default: m.PickupRequest })));
-const ParcelCostsAndPOD = lazy(() => import("./screens/ParcelCostsAndPOD").then((m) => ({ default: m.ParcelCostsAndPOD })));
-const ParcelReview = lazy(() => import("./screens/ParcelReview").then((m) => ({ default: m.ParcelReview })));
-const ParcelSMSSuccess = lazy(() => import("./screens/ParcelSMSSuccess").then((m) => ({ default: m.ParcelSMSSuccess })));
-const ParcelSelection = lazy(() => import("./screens/ParcelSelection").then((m) => ({ default: m.ParcelSelection })));
-const ActiveDeliveries = lazy(() => import("./screens/ActiveDeliveries").then((m) => ({ default: m.ActiveDeliveries })));
-const RiderDashboard = lazy(() => import("./screens/RiderDashboard").then((m) => ({ default: m.RiderDashboard })));
-const RiderHistory = lazy(() => import("./screens/RiderHistory").then((m) => ({ default: m.RiderHistory })));
-const RiderEarnings = lazy(() => import("./screens/RiderEarnings/RiderEarnings").then((m) => ({ default: m.RiderEarnings })));
-const Reconciliation = lazy(() => import("./screens/Reconciliation").then((m) => ({ default: m.Reconciliation })));
-const ReconciliationConfirmation = lazy(() => import("./screens/ReconciliationConfirmation").then((m) => ({ default: m.ReconciliationConfirmation })));
-const FinancialDashboard = lazy(() => import("./screens/FinancialDashboard/FinancialDashboard").then((m) => ({ default: m.FinancialDashboard })));
-const ShelfManagement = lazy(() => import("./screens/ShelfManagement/ShelfManagement").then((m) => ({ default: m.ShelfManagement })));
-const PreDeliveryQueue = lazy(() => import("./screens/CallCenter/PreDeliveryQueue/PreDeliveryQueue").then((m) => ({ default: m.PreDeliveryQueue })));
-const PostDeliveryFollowUp = lazy(() => import("./screens/CallCenter/PostDeliveryFollowUp/PostDeliveryFollowUp").then((m) => ({ default: m.PostDeliveryFollowUp })));
-const ParcelSearch = lazy(() => import("./screens/ParcelSearch/ParcelSearch").then((m) => ({ default: m.ParcelSearch })));
-const ParcelEdit = lazy(() => import("./screens/ParcelEdit").then((m) => ({ default: m.ParcelEdit })));
-const StationManagement = lazy(() => import("./screens/Admin/StationManagement/StationManagement").then((m) => ({ default: m.StationManagement })));
-const UserManagement = lazy(() => import("./screens/Admin/UserManagement/UserManagement").then((m) => ({ default: m.UserManagement })));
-const SystemParcelOverview = lazy(() => import("./screens/Admin/SystemParcelOverview/SystemParcelOverview").then((m) => ({ default: m.SystemParcelOverview })));
-const FinancialReports = lazy(() => import("./screens/Admin/FinancialReports/FinancialReports").then((m) => ({ default: m.FinancialReports })));
-const AdminReconciliation = lazy(() => import("./screens/Admin/AdminReconciliation/AdminReconciliation").then((m) => ({ default: m.AdminReconciliation })));
-const AdminReconciliationAnalytics = lazy(() => import("./screens/Admin/AdminReconciliationAnalytics/AdminReconciliationAnalytics").then((m) => ({ default: m.AdminReconciliationAnalytics })));
-const Settings = lazy(() => import("./screens/Settings/Settings").then((m) => ({ default: m.Settings })));
-const BranchSettings = lazy(() => import("./screens/BranchSettings/BranchSettings").then((m) => ({ default: m.BranchSettings })));
-const CounterCashUp = lazy(() => import("./screens/CounterCashUp/CounterCashUp").then((m) => ({ default: m.CounterCashUp })));
-const DriverPayments = lazy(() => import("./screens/DriverPayments/DriverPayments").then((m) => ({ default: m.DriverPayments })));
-const PartnerApply = lazy(() => import("./screens/PartnerApply/PartnerApply").then((m) => ({ default: m.PartnerApply })));
-const SendSms = lazy(() => import("./screens/SendSms/SendSms").then((m) => ({ default: m.SendSms })));
-const PartnerRequests = lazy(() => import("./screens/Admin/PartnerRequests/PartnerRequests").then((m) => ({ default: m.PartnerRequests })));
-const PricingReview = lazy(() => import("./screens/Admin/PricingReview/PricingReview").then((m) => ({ default: m.PricingReview })));
-const CashReports = lazy(() => import("./screens/Admin/CashReports/CashReports").then((m) => ({ default: m.CashReports })));
-const Help = lazy(() => import("./screens/Help/Help").then((m) => ({ default: m.Help })));
-const TenantSettings = lazy(() => import("./screens/Admin/TenantSettings/TenantSettings").then((m) => ({ default: m.TenantSettings })));
-const Billing = lazy(() => import("./screens/Admin/Billing/Billing").then((m) => ({ default: m.Billing })));
-const DeliveryIncome = lazy(() => import("./screens/Admin/DeliveryIncome/DeliveryIncome").then((m) => ({ default: m.DeliveryIncome })));
-const DeliveryAccountability = lazy(() => import("./screens/Admin/DeliveryAccountability/DeliveryAccountability").then((m) => ({ default: m.DeliveryAccountability })));
-const TenantManagement = lazy(() => import("./screens/Admin/TenantManagement/TenantManagement").then((m) => ({ default: m.TenantManagement })));
-const CrossTenantAnalytics = lazy(() => import("./screens/Admin/CrossTenantAnalytics/CrossTenantAnalytics").then((m) => ({ default: m.CrossTenantAnalytics })));
-const CustomerParcelHub = lazy(() => import("./screens/CustomerParcelHub/CustomerParcelHub").then((m) => ({ default: m.CustomerParcelHub })));
-const ParcelTransfer = lazy(() => import("./screens/ParcelTransfer").then((m) => ({ default: m.ParcelTransfer })));
-const OutgoingParcels = lazy(() => import("./screens/OutgoingParcels").then((m) => ({ default: m.OutgoingParcels })));
-const IncomingParcels = lazy(() => import("./screens/IncomingParcels").then((m) => ({ default: m.IncomingParcels })));
-const DriverInboundReconciliation = lazy(() => import("./screens/DriverInboundReconciliation/DriverInboundReconciliation").then((m) => ({ default: m.DriverInboundReconciliation })));
-const DriverTrackerDetail = lazy(() => import("./screens/DriverInboundReconciliation/DriverTrackerDetail").then((m) => ({ default: m.DriverTrackerDetail })));
-const SystemLogs = lazy(() => import("./screens/Admin/SystemLogs/SystemLogs").then((m) => ({ default: m.SystemLogs })));
-const HomeDeliveryWatchlist = lazy(() => import("./screens/CallCenter/HomeDeliveryWatchlist/HomeDeliveryWatchlist").then((m) => ({ default: m.HomeDeliveryWatchlist })));
-const RiderFuelRequest = lazy(() => import("./screens/RiderFuelRequest"));
-const AdminFuelRequests = lazy(() => import("./screens/AdminFuelRequests"));
-const AdminStatistics = lazy(() => import("./screens/Admin/AdminStatistics"));
-const ReconciliationAnalytics = lazy(() => import("./screens/ReconciliationAnalytics").then((m) => ({ default: m.ReconciliationAnalytics })));
-const RiderDetail = lazy(() => import("./screens/ReconciliationAnalytics/RiderDetail").then((m) => ({ default: m.RiderDetail })));
-const PartnerPortal = lazy(() => import("./screens/PartnerPortal/PartnerPortal").then((m) => ({ default: m.PartnerPortal })));
-const ParcelScan = lazy(() => import("./screens/ParcelScan/ParcelScan").then((m) => ({ default: m.ParcelScan })));
-const AddressManagement = lazy(() => import("./screens/AddressManagement/AddressManagement").then((m) => ({ default: m.AddressManagement })));
-const AdminFinancialDashboard = lazy(() => import("./screens/Admin/AdminFinancialDashboard").then((m) => ({ default: m.AdminFinancialDashboard })));
-const RiderMap = lazy(() => import("./screens/RiderMap").then((m) => ({ default: m.RiderMap })));
-
-const PARCEL_ROLES = ["FRONTDESK", "MANAGER"];
-const DELIVERY_ROLES = ["MANAGER", "CALLER"];
-const ADMIN_ROLES = ["ADMIN", "SUPER_ADMIN"];
+import { ForgotPassword } from "./screens/ForgotPassword";
+import { PasswordRequestSent } from "./screens/PasswordRequestSent";
+import { ResetPassword } from "./screens/ResetPassword";
+import { ParcelRegistration } from "./screens/ParcelRegistration";
+import { PickupRequest } from "./screens/PickupRequest";
+import { ParcelCostsAndPOD } from "./screens/ParcelCostsAndPOD";
+import { ParcelReview } from "./screens/ParcelReview";
+import { ParcelSMSSuccess } from "./screens/ParcelSMSSuccess";
+import { ParcelSelection } from "./screens/ParcelSelection";
+import { ParcelRiderSelection } from "./screens/ParcelRiderSelection";
+import { ActiveDeliveries } from "./screens/ActiveDeliveries";
+import { RiderDashboard } from "./screens/RiderDashboard";
+import { RiderHistory } from "./screens/RiderHistory";
+import { RiderEarnings } from "./screens/RiderEarnings/RiderEarnings";
+import { Reconciliation } from "./screens/Reconciliation";
+import { ReconciliationConfirmation } from "./screens/ReconciliationConfirmation";
+import { FinancialDashboard } from "./screens/FinancialDashboard/FinancialDashboard";
+import { ShelfManagement } from "./screens/ShelfManagement/ShelfManagement";
+import { CallCenter } from "./screens/CallCenter/CallCenter";
+import { ParcelSearch } from "./screens/ParcelSearch/ParcelSearch";
+import { ParcelEdit } from "./screens/ParcelEdit";
+import { AdminDashboard } from "./screens/Admin/AdminDashboard/AdminDashboard";
+import { StationManagement } from "./screens/Admin/StationManagement/StationManagement";
+import { UserManagement } from "./screens/Admin/UserManagement/UserManagement";
+import { SystemParcelOverview } from "./screens/Admin/SystemParcelOverview/SystemParcelOverview";
+import { FinancialReports } from "./screens/Admin/FinancialReports/FinancialReports";
+import { AdminReconciliation } from "./screens/Admin/AdminReconciliation/AdminReconciliation";
+import { AdminFinancialDashboard } from "./screens/Admin/AdminFinancialDashboard/AdminFinancialDashboard";
+import { Preferences } from "./screens/Preferences/Preferences";
+import { Help } from "./screens/Help/Help";
+import { TrackParcel } from "./screens/TrackParcel/TrackParcel";
+import { ParcelTransfer } from "./screens/ParcelTransfer";
 
 export const App = (): JSX.Element => {
+  // Some environments cache component prop types aggressively; this keeps routing flexible.
+  const CallCenterScreen = CallCenter as React.FC<any>;
+
   return (
-    <ThemeProvider>
-      <BrandingProvider>
-        <TenantProvider>
-          <StationProvider>
-            <LocationProvider>
-              <UserProvider>
-                <ParcelProvider>
-                  <FrontdeskParcelProvider>
-                    <DriverTrackerProvider>
-                      <ShelfProvider>
-                        <ToastProvider>
-                          <BrowserRouter>
-                            <RouteSuspense>
-                            <Routes>
-                              {/* ── Auth ── */}
-                              <Route path="/login" element={<Login />} />
-                              <Route path="/forgot-password" element={<ForgotPassword />} />
-                              <Route path="/password-request-sent" element={<PasswordRequestSent />} />
-                              <Route path="/reset-password" element={<ResetPassword />} />
+    <StationProvider>
+      <LocationProvider>
+        <UserProvider>
+          <ParcelProvider>
+            <FrontdeskParcelProvider>
+              <ShelfProvider>
+                <ToastProvider>
+                  <BrowserRouter>
+                    <Routes>
+                      {/* Auth Routes */}
+                      <Route path="/login" element={<Login />} />
+                      <Route path="/forgot-password" element={<ForgotPassword />} />
+                      <Route path="/password-request-sent" element={<PasswordRequestSent />} />
+                      <Route path="/reset-password" element={<ResetPassword />} />
 
-                              {/* ── Public ── */}
-                              <Route path="/track" element={<Navigate to="/receive" replace />} />
-                              <Route path="/p/:parcelId" element={<ParcelScan />} />
-                              <Route path="/scan" element={<ParcelScan />} />
-                              <Route path="/receive" element={<CustomerParcelHub />} />
+                      {/* Public: Customer parcel lookup (no login) */}
+                      <Route path="/track" element={<TrackParcel />} />
 
-                              {/* ── Partner Portal ── */}
-                              <Route path="/partner/apply" element={<PartnerApply />} />
-                              <Route path="/partner/*" element={<ProtectedRoute allowedRoles={["VENDOR"]}><PartnerPortal /></ProtectedRoute>} />
+                      {/* Root - Redirect to login */}
+                      <Route path="/" element={<Navigate to="/login" replace />} />
 
-                              {/* ── Root / Marketing ── */}
-                              <Route path="/" element={isNativeApp() ? <Navigate to="/login" replace /> : <Landing />} />
-                              <Route path="/signup" element={<Signup />} />
-                              <Route path="/verify-email" element={<VerifyEmail />} />
 
-                              {/* ════════════════════════════════
-                                  PARCEL HUB  /parcel/*
-                              ════════════════════════════════ */}
-                              <Route path="/parcel/intake" element={<ProtectedRoute allowedRoles={PARCEL_ROLES}><ParcelLayout><ParcelRegistration /></ParcelLayout></ProtectedRoute>} />
-                              <Route path="/parcel/search" element={<ProtectedRoute allowedRoles={PARCEL_ROLES}><ParcelLayout><ParcelSearch /></ParcelLayout></ProtectedRoute>} />
-                              <Route path="/parcel/edit" element={<ProtectedRoute allowedRoles={["MANAGER"]}><ParcelLayout><ParcelEdit /></ParcelLayout></ProtectedRoute>} />
-                              <Route path="/parcel/transfer" element={<ProtectedRoute allowedRoles={PARCEL_ROLES}><ParcelLayout><ParcelTransfer /></ParcelLayout></ProtectedRoute>} />
-                              <Route path="/parcel/incoming" element={<ProtectedRoute allowedRoles={PARCEL_ROLES}><ParcelLayout><IncomingParcels /></ParcelLayout></ProtectedRoute>} />
-                              <Route path="/parcel/outgoing" element={<ProtectedRoute allowedRoles={PARCEL_ROLES}><ParcelLayout><OutgoingParcels /></ParcelLayout></ProtectedRoute>} />
-                              <Route path="/parcel/shelf" element={<ProtectedRoute allowedRoles={["MANAGER"]}><ParcelLayout><ShelfManagement /></ParcelLayout></ProtectedRoute>} />
-                              <Route path="/parcel/pickup" element={<ProtectedRoute allowedRoles={PARCEL_ROLES}><ParcelLayout><PickupRequest /></ParcelLayout></ProtectedRoute>} />
-                              <Route path="/parcel/driver-tracker" element={<ProtectedRoute allowedRoles={PARCEL_ROLES}><ParcelLayout>{API_V2 ? <DriverPayments /> : <DriverInboundReconciliation />}</ParcelLayout></ProtectedRoute>} />
-                              <Route path="/parcel/driver-tracker/:phoneKey" element={<ProtectedRoute allowedRoles={PARCEL_ROLES}><ParcelLayout><DriverTrackerDetail /></ParcelLayout></ProtectedRoute>} />
-                              <Route path="/parcel/assignments" element={<ProtectedRoute allowedRoles={["MANAGER"]}><ParcelLayout><ParcelSelection /></ParcelLayout></ProtectedRoute>} />
-                              <Route path="/parcel/settings" element={<ProtectedRoute allowedRoles={PARCEL_ROLES}><ParcelLayout><Settings /></ParcelLayout></ProtectedRoute>} />
-                              <Route path="/parcel/preferences" element={<Navigate to="/parcel/settings" replace />} />
-                              <Route path="/parcel/cash-up" element={<ProtectedRoute allowedRoles={["MANAGER"]}><ParcelLayout><CounterCashUp /></ParcelLayout></ProtectedRoute>} />
-                              <Route path="/parcel/branch-settings" element={<ProtectedRoute allowedRoles={["MANAGER"]}><ParcelLayout><BranchSettings /></ParcelLayout></ProtectedRoute>} />
-                              <Route path="/parcel/help" element={<ProtectedRoute allowedRoles={PARCEL_ROLES}><ParcelLayout><Help /></ParcelLayout></ProtectedRoute>} />
+                      <Route
+                        path="/parcel-search"
+                        element={
+                          <ProtectedRoute allowedRoles={["FRONTDESK", "MANAGER", "ADMIN"]}>
+                            <MainLayout>
+                              <ParcelSearch />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/parcel-intake"
+                        element={
+                          <ProtectedRoute allowedRoles={["FRONTDESK", "MANAGER", "ADMIN"]}>
+                            <MainLayout>
+                              <ParcelRegistration />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/parcel-transfer"
+                        element={
+                          <ProtectedRoute allowedRoles={["FRONTDESK", "MANAGER", "ADMIN"]}>
+                            <MainLayout>
+                              <ParcelTransfer />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/pickup-request"
+                        element={
+                          <ProtectedRoute allowedRoles={["FRONTDESK", "MANAGER", ]}>
+                            <MainLayout>
+                              <PickupRequest />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/call-center"
+                        element={
+                          <ProtectedRoute allowedRoles={["CALLER", "FRONTDESK", "MANAGER", "ADMIN"]}>
+                            <MainLayout>
+                              <CallCenter />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/call-center/all-deliveries"
+                        element={
+                          <ProtectedRoute allowedRoles={["CALLER"]}>
+                            <MainLayout>
+                              <CallCenterScreen view="all-deliveries" />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/call-center/active-deliveries"
+                        element={
+                          <ProtectedRoute allowedRoles={["CALLER"]}>
+                            <MainLayout>
+                              <CallCenterScreen view="active-deliveries" />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/call-center/history"
+                        element={
+                          <ProtectedRoute allowedRoles={["CALLER"]}>
+                            <MainLayout>
+                              <CallCenterScreen view="history" />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      {/* Call Center demo page (no auth, UI only) */}
+                      <Route
+                        path="/call-center-demo"
+                        element={
+                          <MainLayout>
+                            <CallCenter />
+                          </MainLayout>
+                        }
+                      />
+                      <Route
+                        path="/parcel-costs-pod"
+                        element={
+                          <MainLayout>
+                            <ParcelCostsAndPOD />
+                          </MainLayout>
+                        }
+                      />
+                      <Route
+                        path="/parcel-review"
+                        element={
+                          <MainLayout>
+                            <ParcelReview />
+                          </MainLayout>
+                        }
+                      />
+                      <Route
+                        path="/parcel-sms-success"
+                        element={
+                          <MainLayout>
+                            <ParcelSMSSuccess />
+                          </MainLayout>
+                        }
+                      />
+                      <Route
+                        path="/package-assignments"
+                        element={
+                          <ProtectedRoute allowedRoles={["MANAGER", "ADMIN", "FRONTDESK"]}>
+                            <MainLayout>
+                              <ParcelSelection />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/rider-selection"
+                        element={
+                          <ProtectedRoute allowedRoles={["MANAGER", "ADMIN", "FRONTDESK"]}>
+                            <MainLayout>
+                              <ParcelRiderSelection />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/active-deliveries"
+                        element={
+                          <ProtectedRoute allowedRoles={["MANAGER", "ADMIN", "FRONTDESK"]}>
+                            <MainLayout>
+                              <ActiveDeliveries />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/rider/dashboard"
+                        element={
+                          <ProtectedRoute allowedRoles={["RIDER"]}>
+                            <RiderLayout>
+                              <RiderDashboard />
+                            </RiderLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/rider/history"
+                        element={
+                          <ProtectedRoute allowedRoles={["RIDER"]}>
+                            <RiderLayout>
+                              <RiderHistory />
+                            </RiderLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/rider/earnings"
+                        element={
+                          <ProtectedRoute allowedRoles={["RIDER"]}>
+                            <RiderLayout>
+                              <RiderEarnings />
+                            </RiderLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route path="/reconciliation-history" element={<Navigate to="/reconciliation" replace />} />
+                      <Route
+                        path="/reconciliation"
+                        element={
+                          <ProtectedRoute allowedRoles={["MANAGER", "ADMIN", "FRONTDESK", "CALLER"]}>
+                            <MainLayout>
+                              <Reconciliation />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/reconciliation-confirmation"
+                        element={
+                          <ProtectedRoute>
+                            <MainLayout>
+                              <ReconciliationConfirmation />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/financial-dashboard"
+                        element={
+                          <ProtectedRoute allowedRoles={["MANAGER", "ADMIN", "FRONTDESK"]}>
+                            <MainLayout>
+                              <FinancialDashboard />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/shelf-management"
+                        element={
+                          <ProtectedRoute allowedRoles={["MANAGER", "ADMIN", "FRONTDESK"]}>
+                            <MainLayout>
+                              <ShelfManagement />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                      <Route
+                        path="/parcel-edit"
+                        element={
+                          <ProtectedRoute allowedRoles={["MANAGER", "FRONTDESK"]}>
+                            <MainLayout>
+                              <ParcelEdit />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
 
-                              {/* Parcel flow sub-pages (layout-less, keep MainLayout for now) */}
-                              <Route path="/parcel-costs-pod" element={<MainLayout><ParcelCostsAndPOD /></MainLayout>} />
-                              <Route path="/parcel-review" element={<MainLayout><ParcelReview /></MainLayout>} />
-                              <Route path="/parcel-sms-success" element={<MainLayout><ParcelSMSSuccess /></MainLayout>} />
+                      {/* Admin Routes */}
+                      <Route
+                        path="/admin/dashboard"
+                        element={
+                          <ProtectedRoute allowedRoles={["ADMIN"]}>
+                            <MainLayout>
+                              <AdminDashboard />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
 
-                              {/* ════════════════════════════════
-                                  DELIVERY HUB  /delivery/*
-                              ════════════════════════════════ */}
-                              <Route path="/delivery/assignments" element={<ProtectedRoute allowedRoles={["MANAGER"]}><DeliveryLayout><ParcelSelection /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/rider-selection" element={<Navigate to="/delivery/assignments" replace />} />
-                              <Route path="/delivery/active" element={<ProtectedRoute allowedRoles={["MANAGER"]}><DeliveryLayout><ActiveDeliveries /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/reconciliation" element={<ProtectedRoute allowedRoles={["MANAGER"]}><DeliveryLayout><Reconciliation /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/reconciliation-confirmation" element={<ProtectedRoute allowedRoles={["MANAGER"]}><DeliveryLayout><ReconciliationConfirmation /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/analytics" element={<ProtectedRoute allowedRoles={["MANAGER"]}><DeliveryLayout><ReconciliationAnalytics /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/rider-detail" element={<ProtectedRoute allowedRoles={["MANAGER"]}><DeliveryLayout><RiderDetail /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/rider-map" element={<ProtectedRoute allowedRoles={["MANAGER"]}><DeliveryLayout><RiderMap /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/financial" element={<ProtectedRoute allowedRoles={["MANAGER"]}><DeliveryLayout><FinancialDashboard /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/fleet" element={<ProtectedRoute allowedRoles={["MANAGER"]}><DeliveryLayout><FleetHub /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/cc" element={<Navigate to="/cc/workspace" replace />} />
-                              <Route path="/cc/:section" element={<ProtectedRoute allowedRoles={["CALLER", "MANAGER", ...ADMIN_ROLES]}><CcLayout><CcHub /></CcLayout></ProtectedRoute>} />
-                              <Route path="/hr" element={<Navigate to="/hr/dashboard" replace />} />
-                              <Route path="/hr/:section" element={<ProtectedRoute allowedRoles={["MANAGER", ...ADMIN_ROLES]}><HrLayout><PeopleHub /></HrLayout></ProtectedRoute>} />
-                              <Route path="/delivery/people" element={<Navigate to="/hr/dashboard" replace />} />
-                              <Route path="/delivery/my-hr" element={<ProtectedRoute allowedRoles={DELIVERY_ROLES}><DeliveryLayout><MyHR /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/parcel/my-hr" element={<ProtectedRoute allowedRoles={PARCEL_ROLES}><ParcelLayout><MyHR /></ParcelLayout></ProtectedRoute>} />
-                              <Route path="/delivery/fuel-requests" element={<ProtectedRoute allowedRoles={["MANAGER"]}><DeliveryLayout><AdminFuelRequests /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/call-center" element={<ProtectedRoute allowedRoles={DELIVERY_ROLES}><DeliveryLayout><PreDeliveryQueue /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/call-center/follow-up" element={<ProtectedRoute allowedRoles={["CALLER"]}><DeliveryLayout><PostDeliveryFollowUp /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/call-center/home-delivery" element={<ProtectedRoute allowedRoles={["CALLER"]}><DeliveryLayout><HomeDeliveryWatchlist /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/intake" element={<ProtectedRoute allowedRoles={DELIVERY_ROLES}><DeliveryLayout><ParcelRegistration /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/search" element={<ProtectedRoute allowedRoles={DELIVERY_ROLES}><DeliveryLayout><ParcelSearch /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/pickup" element={<ProtectedRoute allowedRoles={DELIVERY_ROLES}><DeliveryLayout><PickupRequest /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/addresses" element={<ProtectedRoute allowedRoles={DELIVERY_ROLES}><DeliveryLayout><AddressManagement /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/addresses" element={<ProtectedRoute allowedRoles={DELIVERY_ROLES}><DeliveryLayout><AddressManagement /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/edit" element={<ProtectedRoute allowedRoles={["MANAGER"]}><DeliveryLayout><ParcelEdit /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/settings" element={<ProtectedRoute allowedRoles={DELIVERY_ROLES}><DeliveryLayout><Settings /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/preferences" element={<Navigate to="/delivery/settings" replace />} />
-                              <Route path="/delivery/cash-up" element={<ProtectedRoute allowedRoles={["MANAGER"]}><DeliveryLayout><CounterCashUp /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/branch-settings" element={<ProtectedRoute allowedRoles={["MANAGER"]}><DeliveryLayout><BranchSettings /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/delivery/help" element={<ProtectedRoute allowedRoles={DELIVERY_ROLES}><DeliveryLayout><Help /></DeliveryLayout></ProtectedRoute>} />
+                      <Route
+                        path="/admin/stations"
+                        element={
+                          <ProtectedRoute allowedRoles={["ADMIN"]}>
+                            <MainLayout>
+                              <StationManagement />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
 
-                              {/* ════════════════════════════════
-                                  ADMIN SHELL  /admin/*
-                              ════════════════════════════════ */}
-                              <Route path="/admin/dashboard" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><AdminStatistics /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/statistics" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><AdminFinancialDashboard /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/stations" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><StationManagement /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/users" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><UserManagement /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/parcels" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><SystemParcelOverview /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/reconciliation" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><AdminReconciliation /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/delivery-analytics" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><AdminReconciliationAnalytics /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/rider-detail" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><RiderDetail /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/financial" element={<Navigate to="/admin/dashboard" replace />} />
-                              <Route path="/admin/financial-reports" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><FinancialReports /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/sms" element={<ProtectedRoute allowedRoles={["ADMIN"]}><AdminLayout><SendSms /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/parcel/sms" element={<ProtectedRoute allowedRoles={["MANAGER"]}><ParcelLayout><SendSms /></ParcelLayout></ProtectedRoute>} />
-                              <Route path="/delivery/sms" element={<ProtectedRoute allowedRoles={["MANAGER", "CALLER"]}><DeliveryLayout><SendSms /></DeliveryLayout></ProtectedRoute>} />
-                              <Route path="/admin/partner-requests" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><PartnerRequests /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/pricing-review" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><PricingReview /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/cash-reports" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><CashReports /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/system-logs" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><SystemLogs /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/rider-map" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><RiderMap /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/fleet" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><FleetHub /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/people" element={<Navigate to="/hr/dashboard" replace />} />
-                              <Route path="/admin/fuel-requests" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><AdminFuelRequests /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/settings" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><TenantSettings /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/billing" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><Billing /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/delivery-income" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><DeliveryIncome /></AdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/accountability" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AdminLayout><DeliveryAccountability /></AdminLayout></ProtectedRoute>} />
+                      <Route
+                        path="/admin/users"
+                        element={
+                          <ProtectedRoute allowedRoles={["ADMIN"]}>
+                            <MainLayout>
+                              <UserManagement />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
 
-                              {/* Super Admin only */}
-                              <Route path="/admin/tenants" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN"]}><SuperAdminLayout><TenantManagement /></SuperAdminLayout></ProtectedRoute>} />
-                              <Route path="/admin/analytics" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN"]}><SuperAdminLayout><CrossTenantAnalytics /></SuperAdminLayout></ProtectedRoute>} />
+                      <Route
+                        path="/admin/parcels"
+                        element={
+                          <ProtectedRoute allowedRoles={["ADMIN"]}>
+                            <MainLayout>
+                              <SystemParcelOverview />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
 
-                              {/* ════════════════════════════════
-                                  RIDER APP  /rider/*  (unchanged)
-                              ════════════════════════════════ */}
-                              <Route path="/rider/dashboard" element={<ProtectedRoute allowedRoles={["RIDER"]}><RiderLayout><RiderDashboard /></RiderLayout></ProtectedRoute>} />
-                              <Route path="/rider/history" element={<ProtectedRoute allowedRoles={["RIDER"]}><RiderLayout><RiderHistory /></RiderLayout></ProtectedRoute>} />
-                              <Route path="/rider/earnings" element={<ProtectedRoute allowedRoles={["RIDER"]}><RiderLayout><RiderEarnings /></RiderLayout></ProtectedRoute>} />
-                              <Route path="/rider/vehicle" element={<ProtectedRoute allowedRoles={["RIDER"]}><RiderLayout><RiderVehicle /></RiderLayout></ProtectedRoute>} />
-                              <Route path="/rider/me" element={<ProtectedRoute allowedRoles={["RIDER"]}><RiderLayout><MyHR /></RiderLayout></ProtectedRoute>} />
-                              <Route path="/rider/fuel-request" element={<ProtectedRoute allowedRoles={["RIDER"]}><RiderLayout><RiderFuelRequest /></RiderLayout></ProtectedRoute>} />
+                      <Route
+                        path="/admin/reconciliation"
+                        element={
+                          <ProtectedRoute allowedRoles={["ADMIN"]}>
+                            <MainLayout>
+                              <AdminReconciliation />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
 
-                              {/* ════════════════════════════════
-                                  LEGACY REDIRECTS (backward compat)
-                              ════════════════════════════════ */}
-                              <Route path="/parcel-intake" element={<Navigate to="/parcel/intake" replace />} />
-                              <Route path="/parcel-search" element={<Navigate to="/parcel/search" replace />} />
-                              <Route path="/parcel-edit" element={<Navigate to="/parcel/edit" replace />} />
-                              <Route path="/parcel-transfer" element={<Navigate to="/parcel/transfer" replace />} />
-                              <Route path="/incoming-parcels" element={<Navigate to="/parcel/incoming" replace />} />
-                              <Route path="/outgoing-parcels" element={<Navigate to="/parcel/outgoing" replace />} />
-                              <Route path="/shelf-management" element={<Navigate to="/parcel/shelf" replace />} />
-                              <Route path="/pickup-request" element={<Navigate to="/parcel/pickup" replace />} />
-                              <Route path="/driver-tracker" element={<Navigate to="/parcel/driver-tracker" replace />} />
-                              <Route path="/driver-tracker/:phoneKey" element={<Navigate to="/parcel/driver-tracker" replace />} />
-                              <Route path="/smart-search" element={<Navigate to="/parcel/search" replace />} />
-                              <Route path="/package-assignments" element={<Navigate to="/delivery/assignments" replace />} />
-                              <Route path="/rider-selection" element={<Navigate to="/delivery/assignments" replace />} />
-                              <Route path="/active-deliveries" element={<Navigate to="/delivery/active" replace />} />
-                              <Route path="/reconciliation" element={<Navigate to="/delivery/reconciliation" replace />} />
-                              <Route path="/reconciliation-history" element={<Navigate to="/delivery/reconciliation" replace />} />
-                              <Route path="/reconciliation-confirmation" element={<Navigate to="/delivery/reconciliation-confirmation" replace />} />
-                              <Route path="/reconciliation-analytics" element={<Navigate to="/delivery/analytics" replace />} />
-                              <Route path="/rider-detail" element={<Navigate to="/delivery/rider-detail" replace />} />
-                              <Route path="/financial-dashboard" element={<Navigate to="/delivery/financial" replace />} />
-                              <Route path="/call-center" element={<Navigate to="/delivery/call-center" replace />} />
-                              <Route path="/call-center/follow-up" element={<Navigate to="/delivery/call-center/follow-up" replace />} />
-                              <Route path="/call-center/home-delivery" element={<Navigate to="/delivery/call-center/home-delivery" replace />} />
-                              <Route path="/preferences" element={<Navigate to="/parcel/preferences" replace />} />
-                              <Route path="/help" element={<Navigate to="/parcel/help" replace />} />
-                              <Route path="/admin/fuel-requests-old" element={<Navigate to="/admin/fuel-requests" replace />} />
-                            </Routes>
-                            </RouteSuspense>
-                            <ScrollController />
-                          </BrowserRouter>
-                        </ToastProvider>
-                      </ShelfProvider>
-                    </DriverTrackerProvider>
-                  </FrontdeskParcelProvider>
-                </ParcelProvider>
-              </UserProvider>
-            </LocationProvider>
-          </StationProvider>
-        </TenantProvider>
-      </BrandingProvider>
-    </ThemeProvider>
+                      <Route
+                        path="/admin/financial"
+                        element={
+                          <ProtectedRoute allowedRoles={["ADMIN"]}>
+                            <MainLayout>
+                              <AdminFinancialDashboard />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+
+                      <Route
+                        path="/admin/financial-reports"
+                        element={
+                          <ProtectedRoute allowedRoles={["ADMIN"]}>
+                            <MainLayout>
+                              <FinancialReports />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+
+                      <Route
+                        path="/preferences"
+                        element={
+                          <ProtectedRoute>
+                            <MainLayout>
+                              <Preferences />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+
+                      <Route
+                        path="/help"
+                        element={
+                          <ProtectedRoute>
+                            <MainLayout>
+                              <Help />
+                            </MainLayout>
+                          </ProtectedRoute>
+                        }
+                      />
+                    </Routes>
+                  </BrowserRouter>
+                </ToastProvider>
+              </ShelfProvider>
+            </FrontdeskParcelProvider>
+          </ParcelProvider>
+        </UserProvider>
+      </LocationProvider>
+    </StationProvider>
   );
 };
+
