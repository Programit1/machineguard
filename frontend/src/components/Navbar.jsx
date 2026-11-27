import React from 'react';
import { Settings } from 'lucide-react';

export default function Navbar({
  title,
  subtitle,
  activeTab,
  onOpenSettings,
}) {
  const isSettings = activeTab === 'settings';

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-slate-200 bg-white/95 px-6 backdrop-blur-md shadow-xs">
      <div>
        <h1 className="text-base font-bold text-slate-900 tracking-tight">{title}</h1>
        {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={onOpenSettings}
          className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
            isSettings
              ? 'border-blue-200 bg-blue-50 text-blue-800 font-semibold'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
          title="Open Settings & Infrastructure Status"
        >
          <Settings className={`h-3.5 w-3.5 ${isSettings ? 'text-blue-600' : 'text-slate-500'}`} />
          <span>Settings</span>
        </button>
      </div>
    </header>
  );
}
