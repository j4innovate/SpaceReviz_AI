import { NavLink, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderKanban,
  PlusCircle,
  ShieldCheck,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function TabletShell() {
  const { user, logout } = useAuth();

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/projects', label: 'Projects', icon: FolderKanban },
    { to: '/sessions/new', label: 'New Session', icon: PlusCircle },
    ...(user?.role === 'admin'
      ? [{ to: '/admin', label: 'Admin', icon: ShieldCheck }]
      : []),
  ];

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-brand-surface text-slate-900">
      {/* Sidebar for tablet landscape & desktop */}
      <aside className="hidden md:flex md:w-60 md:flex-col bg-brand-navy text-white p-4 shrink-0">
        <div className="flex items-center gap-2 px-2 py-3 mb-6">
          <span className="text-xl font-bold tracking-tight">
            Space<span className="text-brand-teal">Reviz</span> AI
          </span>
        </div>

        <nav className="flex flex-col gap-1.5 flex-1">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-brand-teal text-brand-navy font-semibold'
                    : 'text-slate-200 hover:bg-white/10'
                }`
              }
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="pt-4 border-t border-white/10 space-y-2 px-2">
          <div className="text-xs">
            <div className="font-semibold text-white truncate">{user?.name}</div>
            <div className="text-slate-400 capitalize truncate">
              {user?.role.replace('_', ' ')}
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full inline-flex items-center gap-2 text-xs text-slate-300 hover:text-white py-1.5"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Top bar for mobile / tablet portrait */}
      <header className="md:hidden flex items-center justify-between bg-brand-navy text-white px-4 py-3">
        <span className="text-lg font-bold tracking-tight">
          Space<span className="text-brand-teal">Reviz</span> AI
        </span>
        <button
          type="button"
          onClick={logout}
          className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </header>

      {/* Main content */}
      <main className="flex-1 p-4 md:p-6 pb-20 md:pb-6 max-w-full overflow-x-hidden">
        <Outlet />
      </main>

      {/* Bottom nav for mobile / tablet portrait */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 flex justify-around py-2 z-20">
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 px-2 py-1 text-xs font-medium ${
                isActive ? 'text-brand-teal-dark' : 'text-slate-500'
              }`
            }
          >
            <Icon className="w-5 h-5" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
