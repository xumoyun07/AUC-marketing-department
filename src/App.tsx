import React from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation
} from 'react-router-dom';
import { Loader2 } from 'lucide-react';

import { LanguageProvider } from './context/LanguageContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider, useToast } from './components/Toast';

import AppLayout from './components/Layout';

import LoginPage from './pages/Login';
import Dashboard from './pages/Dashboard';

import EmployeesList from './pages/Employees';
import EmployeeCreateEdit from './pages/EmployeeCreateEdit';

import StudentProfilesList from './pages/Profiles';
import ProfileCreate from './pages/ProfileCreate';
import ProfileView from './pages/ProfileView';
import ProfileEdit from './pages/ProfileEdit';
import AuditLogs from './pages/AuditLogs';
import Settings from './pages/Settings';
import EmployeeProfile from './pages/EmployeeProfile';
import ManageSystemAdmins from './pages/ManageSystemAdmins';

function RouteGuard({ children, allowedRoles }: { children: React.ReactNode; allowedRoles?: ('vip_admin' | 'employee')[] }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  const { error } = useToast();

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-slate-50 gap-3">
        <Loader2 size={32} className="text-indigo-600 animate-spin" />
        <span className="text-xs font-bold text-slate-400 uppercase tracking-widest select-none">Verifying session...</span>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    setTimeout(() => {
      error(`Role unauthorized. Access forbidden for ${user.role?.replace('_', ' ')}s.`);
    }, 100);
    return <Navigate to="/dashboard" replace />;
  }

  return <AppLayout>{children}</AppLayout>;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-slate-50 gap-3">
        <Loader2 size={32} className="text-indigo-600 animate-spin" />
        <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Verifying session...</span>
      </div>
    );
  }

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <ToastProvider>
      <LanguageProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route
                path="/login"
                element={
                  <PublicRoute>
                    <LoginPage />
                  </PublicRoute>
                }
              />

              <Route
                path="/dashboard"
                element={
                  <RouteGuard>
                    <Dashboard />
                  </RouteGuard>
                }
              />

              <Route
                path="/admin/employees"
                element={
                  <RouteGuard allowedRoles={['vip_admin']}>
                    <EmployeesList />
                  </RouteGuard>
                }
              />
              <Route
                path="/admin/employees/create"
                element={
                  <RouteGuard allowedRoles={['vip_admin']}>
                    <EmployeeCreateEdit />
                  </RouteGuard>
                }
              />
              <Route
                path="/admin/employees/:id/edit"
                element={
                  <RouteGuard allowedRoles={['vip_admin']}>
                    <EmployeeCreateEdit />
                  </RouteGuard>
                }
              />

              <Route
                path="/admin/audit-logs"
                element={
                  <RouteGuard allowedRoles={['vip_admin']}>
                    <AuditLogs />
                  </RouteGuard>
                }
              />

              <Route
                path="/admin/settings"
                element={
                  <RouteGuard allowedRoles={['vip_admin']}>
                    <Settings />
                  </RouteGuard>
                }
              />

              <Route
                path="/admin/system-admins"
                element={
                  <RouteGuard allowedRoles={['vip_admin']}>
                    <ManageSystemAdmins />
                  </RouteGuard>
                }
              />

              <Route
                path="/profiles"
                element={
                  <RouteGuard allowedRoles={['vip_admin', 'employee']}>
                    <StudentProfilesList />
                  </RouteGuard>
                }
              />
              <Route
                path="/profiles/create"
                element={
                  <RouteGuard allowedRoles={['vip_admin', 'employee']}>
                    <ProfileCreate />
                  </RouteGuard>
                }
              />

              <Route
                path="/profiles/:id"
                element={
                  <RouteGuard allowedRoles={['vip_admin', 'employee']}>
                    <ProfileView />
                  </RouteGuard>
                }
              />
              <Route
                path="/profiles/:id/edit"
                element={
                  <RouteGuard allowedRoles={['vip_admin', 'employee']}>
                    <ProfileEdit />
                  </RouteGuard>
                }
              />

              <Route
                path="/employee/profile"
                element={
                  <RouteGuard allowedRoles={['vip_admin', 'employee']}>
                    <EmployeeProfile />
                  </RouteGuard>
                }
              />

              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </LanguageProvider>
    </ToastProvider>
  );
}
