import React from 'react';
import {
  LayoutDashboard,
  Cpu,
  AlertTriangle,
  Wrench,
  Settings,
  Shield,
} from 'lucide-react';

export default function Sidebar({
  activeTab,
  setActiveTab,
  activeAlertsCount = 0,
  activeIncidentsCount = 0,
}) {
  const totalBadges = (Number(activeAlertsCount) || 0) + (Number(activeIncidentsCount) || 0);
  const navItems = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      badge: null,
    },
    {
      id: 'machines',
      label: 'Machines',
      icon: Cpu,
      badge: null,
    },
    {
      id: 'alerts',
      label: 'Alerts & Incidents',
      icon: AlertTriangle,
      badge: totalBadges > 0 ? totalBadges : null,
    },
    {
      id: 'maintenance-history',
      label: 'Maintenance History',
      icon: Wrench,
      badge: null,
    },
  ];

  const isSettings = activeTab === 'settings';

  return (
    <aside className="w-60 shrink-0 border-r border-slate-200 bg-white flex flex-col justify-between h-screen sticky top-0">
      <div>
        {/* Brand Header (matches h-16 Navbar divider height) */}
        <div className="h-16 px-4 border-b border-slate-200 flex items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-700 border border-blue-200 shadow-xs">
              <Shield className="h-5 w-5 text-blue-600" />
            </div>
            <div>
              <div className="font-bold text-base tracking-tight text-slate-900 leading-tight">
                MachineGuard
              </div>
              <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                Industrial Monitoring
              </p>
            </div>
          </div>
        </div>

        {/* Primary Navigation */}
        <nav className="p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-50/80 text-blue-800 font-semibold border border-blue-200/90 shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon className={`h-4 w-4 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
                  <span className={isActive ? 'font-semibold text-blue-900' : ''}>{item.label}</span>
                </div>

                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold font-mono ${
                      isActive
                        ? 'bg-rose-100 text-rose-800 border border-rose-200'
                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Settings Navigation Footer */}
      <div className="p-3 border-t border-slate-200 bg-slate-50/50">
        <button
          onClick={() => setActiveTab('settings')}
          className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
            isSettings
              ? 'bg-blue-50/80 text-blue-800 font-semibold border border-blue-200/90 shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
          title="Connection status, cloud sync, database & ML diagnostics"
        >
          <Settings className={`h-4 w-4 ${isSettings ? 'text-blue-600' : 'text-slate-400'}`} />
          <span className={isSettings ? 'font-semibold text-blue-900' : ''}>Settings</span>
        </button>
      </div>
    </aside>
  );
}
