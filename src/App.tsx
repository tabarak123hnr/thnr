import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ProtectedRoute } from "./components/auth/ProtectedRoute";
import { RestaurantProtectedRoute } from "./components/restaurant/RestaurantProtectedRoute";
import { RestaurantShell } from "./components/restaurant/RestaurantShell";
import { AppShell } from "./components/layout/AppShell";
import { ScrollControls } from "./components/layout/ScrollControls";
import { AppProvider } from "./context/AppProvider";
import { AuthProvider } from "./context/AuthProvider";
import { ToastProvider } from "./context/ToastProvider";
import { AccountsPage } from "./pages/AccountsPage";
import { BookingRequestsPage } from "./pages/BookingRequestsPage";
import { CheckInPage } from "./pages/CheckInPage";
import { AttendancePage } from "./pages/AttendancePage";
import { CounterPage } from "./pages/CounterPage";
import { DutiesRosterPage } from "./pages/DutiesRosterPage";
import { EmployeesPage } from "./pages/EmployeesPage";
import { FeedbackPage } from "./pages/FeedbackPage";
import { GuestFeedbackPage } from "./pages/GuestFeedbackPage";
import { GuestsPage } from "./pages/GuestsPage";
import { HousekeepingPage } from "./pages/HousekeepingPage";
import { InventoryPage } from "./pages/InventoryPage";
import { InvoicesPage } from "./pages/InvoicesPage";
import { LoginPage } from "./pages/LoginPage";
import { MenuPage } from "./pages/MenuPage";
import { NotificationsPage } from "./pages/NotificationsPage";
import { OrdersPage } from "./pages/OrdersPage";
import { ParcelOrdersPage } from "./pages/restaurant/ParcelOrdersPage";
import { ParcelPage } from "./pages/restaurant/ParcelPage";
import { QrCardsPage } from "./pages/QrCardsPage";
import { ReportsPage } from "./pages/ReportsPage";
import { RoomsPage } from "./pages/RoomsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { UserManagementPage } from "./pages/UserManagementPage";

const DashboardPage = lazy(() =>
  import("./pages/DashboardPage").then((mod) => ({ default: mod.DashboardPage })),
);

export default function App() {
  return (
    <AppProvider>
      <AuthProvider>
        <ToastProvider>
        <BrowserRouter>
          <ScrollControls />
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/feedback" element={<GuestFeedbackPage />} />

            <Route element={<RestaurantProtectedRoute />}>
              <Route path="/restaurant" element={<RestaurantShell />}>
                <Route index element={<Navigate to="parcel" replace />} />
                <Route path="parcel" element={<ParcelPage />} />
                <Route path="orders" element={<ParcelOrdersPage />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute />}>
              <Route element={<AppShell />}>
                <Route
                  index
                  element={
                    <Suspense
                      fallback={
                        <div className="py-16 text-center text-sm text-muted">
                          Loading dashboard…
                        </div>
                      }
                    >
                      <DashboardPage />
                    </Suspense>
                  }
                />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="rooms" element={<RoomsPage />} />
                <Route path="check-in" element={<CheckInPage />} />
                <Route path="guests" element={<GuestsPage />} />
                <Route path="booking-requests" element={<BookingRequestsPage />} />
                <Route path="housekeeping" element={<HousekeepingPage />} />
                <Route path="qr-cards" element={<QrCardsPage />} />
                <Route path="feedbacks" element={<FeedbackPage />} />
                <Route path="counter" element={<CounterPage />} />
                <Route path="orders" element={<OrdersPage />} />
                <Route path="menu" element={<MenuPage />} />
                <Route path="accounts" element={<AccountsPage />} />
                <Route path="invoices" element={<InvoicesPage />} />
                <Route path="employees" element={<EmployeesPage />} />
                <Route path="duties-roster" element={<DutiesRosterPage />} />
                <Route path="attendance" element={<AttendancePage />} />
                <Route path="reports" element={<ReportsPage />} />
                <Route path="inventory" element={<InventoryPage />} />
                <Route path="user-management" element={<UserManagementPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Route>
          </Routes>
        </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </AppProvider>
  );
}
