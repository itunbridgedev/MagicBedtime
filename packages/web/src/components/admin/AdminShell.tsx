import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAdminStore } from '@/store/adminStore';

const NAV = [
  { to: '/admin/characters',        label: 'Characters' },
  { to: '/admin/player-characters', label: 'Player Characters' },
  { to: '/admin/stories',           label: 'Stories' },
];

export default function AdminShell() {
  const { adminUser, logout } = useAdminStore();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/admin/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col">
      {/* Top bar */}
      <header className="bg-gray-800 text-white px-6 py-3 flex items-center justify-between shrink-0">
        <span className="font-semibold text-sm tracking-wide">MagicBedtime Admin</span>
        <div className="flex items-center gap-4">
          <span className="text-gray-400 text-xs">{adminUser?.email}</span>
          <button onClick={handleLogout} className="text-gray-300 hover:text-white text-xs underline min-h-0 py-0">
            Sign out
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <nav className="w-48 bg-white border-r border-gray-200 flex flex-col py-4 shrink-0">
          {NAV.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `px-4 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-primary-50 text-primary-700 border-r-2 border-primary-600'
                    : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                }`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>

        {/* Main content */}
        <main className="flex-1 overflow-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
