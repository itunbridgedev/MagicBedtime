import { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAdminStore } from '@/store/adminStore';
import { getAdminMe } from '@/api/admin/auth';

export default function AdminRequireAuth() {
  const { token, adminUser, setAuth, logout } = useAdminStore();
  const [verifying, setVerifying] = useState(!adminUser && !!token);

  useEffect(() => {
    if (!token || adminUser) return;
    getAdminMe()
      .then((user) => { setAuth(token, user); setVerifying(false); })
      .catch(() => { logout(); setVerifying(false); });
  }, [token, adminUser, setAuth, logout]);

  if (!token) return <Navigate to="/admin/login" replace />;
  if (verifying) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <p className="text-sm text-gray-500">Verifying session…</p>
      </div>
    );
  }

  return <Outlet />;
}
