
import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Wallet,
  TrendingUp,
  PieChart,
  Landmark,
  Settings,
  DollarSign,
  Target,
  Menu,
  X
} from 'lucide-react';

const NavItem = ({ to, icon: Icon, label, active, onClick }: { to: string; icon: any; label: string; active: boolean; onClick?: () => void }) => (
  <Link
    to={to}
    onClick={onClick}
    className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
      active
        ? 'bg-blue-600 text-white shadow-md'
        : 'text-slate-400 hover:bg-slate-800 hover:text-white'
    }`}
  >
    <Icon size={20} />
    <span className="font-medium">{label}</span>
  </Link>
);

export const Sidebar = () => {
  const location = useLocation();
  const [open, setOpen] = useState(false);

  // Close sidebar on route change
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  // Prevent body scroll when sidebar is open
  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  return (
    <>
      {/* Hamburger toggle button - always visible */}
      <button
        onClick={() => setOpen(true)}
        className="fixed top-4 left-4 z-50 p-2 rounded-lg bg-slate-900/80 backdrop-blur border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors shadow-lg"
        aria-label="Open menu"
        style={{ display: open ? 'none' : 'flex' }}
      >
        <Menu size={24} />
      </button>

      {/* Overlay backdrop */}
      <div
        className={`fixed inset-0 z-50 bg-black/50 backdrop-blur-sm transition-opacity duration-300 ${
          open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={() => setOpen(false)}
      />

      {/* Sidebar drawer */}
      <div
        className={`w-72 bg-slate-900 text-slate-100 flex flex-col h-screen fixed left-0 top-0 z-50 overflow-y-auto border-r border-slate-800 shadow-2xl transition-transform duration-300 ease-in-out ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-6 flex items-center justify-between">
          <h1 className="text-2xl font-bold flex items-center gap-2 text-white">
            <div className="bg-blue-600 p-1.5 rounded-lg">
              <DollarSign size={24} className="text-white" />
            </div>
            SoloWealth
          </h1>
          <button
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close menu"
          >
            <X size={22} />
          </button>
        </div>
        <p className="text-xs text-slate-500 px-6 -mt-3 mb-2">Local. Private. Secure.</p>

        <nav className="flex-1 px-3 space-y-1">
          <NavItem to="/" icon={LayoutDashboard} label="Dashboard" active={location.pathname === '/'} onClick={() => setOpen(false)} />
          <NavItem to="/expenses" icon={Wallet} label="Expenses" active={location.pathname === '/expenses'} onClick={() => setOpen(false)} />
          <NavItem to="/income" icon={TrendingUp} label="Income" active={location.pathname === '/income'} onClick={() => setOpen(false)} />
          <NavItem to="/budget" icon={PieChart} label="Budget" active={location.pathname === '/budget'} onClick={() => setOpen(false)} />
          <NavItem to="/goals" icon={Target} label="Savings Goals" active={location.pathname === '/goals'} onClick={() => setOpen(false)} />
          <NavItem to="/assets" icon={Landmark} label="Assets & Net Worth" active={location.pathname === '/assets'} onClick={() => setOpen(false)} />
          <NavItem to="/settings" icon={Settings} label="Settings & Export" active={location.pathname === '/settings'} onClick={() => setOpen(false)} />
        </nav>

        <div className="p-4 border-t border-slate-800">
          <div className="text-xs text-slate-500 text-center">
            v1.1.0 &copy; 2026
          </div>
        </div>
      </div>
    </>
  );
};
