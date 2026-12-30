import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  Film,
  Image as ImageIcon,
  Landmark,
  Layers,
  LogOut,
  Menu,
  Palette,
  Send,
  Settings,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { GeoLocation } from '../types/studio';
import emblemImg from '../assets/images/fin_gold_vault_1798270362585.jpg';

interface StudioLayoutProps {
  children: React.ReactNode;
  selectedDate: string;
  onDateChange: (date: string) => void;
  selectedLocationId: string;
  onLocationChange: (locId: string) => void;
  locations: GeoLocation[];
}

const WORKFLOW_NAV_ITEMS = [
  {
    path: '/mb-rahasya',
    label: '1. Create Video',
    hint: 'Pick story & render MP4',
    icon: Landmark,
    matches: ['/', '/mb-rahasya'],
    prefixes: [] as string[],
    requiresTab: null as string | null,
  },
  {
    path: '/image-queue',
    label: '2. Image Queue',
    hint: 'Batch Kaggle GPU visuals',
    icon: Layers,
    matches: ['/image-queue', '/batch-images'],
    prefixes: [] as string[],
    requiresTab: null as string | null,
  },
  {
    path: '/mb-rahasya?tab=saved',
    label: '3. My Videos & Drafts',
    hint: 'Download or bulk render',
    icon: Film,
    matches: ['/videos'],
    prefixes: [] as string[],
    requiresTab: 'saved' as string | null,
  },
  {
    path: '/mb-rahasya?tab=vault',
    label: '4. Images',
    hint: 'Scene visuals & uploads',
    icon: ImageIcon,
    matches: ['/images'],
    prefixes: [] as string[],
    requiresTab: 'vault' as string | null,
  },
  {
    path: '/designs',
    label: '5. Hooks & Carousels',
    hint: 'Openings & social decks',
    icon: Palette,
    matches: ['/designs', '/carousel-studio', '/phrases'],
    prefixes: [] as string[],
    requiresTab: null as string | null,
  },
];

const MANAGE_NAV_ITEMS = [
  {
    path: '/test-posting',
    label: 'Publish & Accounts',
    hint: 'Connect & test uploads',
    icon: Send,
    matches: ['/test-posting', '/publish'],
    prefixes: [] as string[],
    requiresTab: null as string | null,
  },
  {
    path: '/activity',
    label: 'Activity & Errors',
    hint: 'Check failed jobs',
    icon: Activity,
    matches: ['/activity', '/automation-console', '/automation-preview'],
    prefixes: [] as string[],
    requiresTab: null as string | null,
  },
  {
    path: '/settings',
    label: 'Settings',
    hint: 'Safe mode, voice & tools',
    icon: Settings,
    matches: ['/settings', '/voice', '/data-bank', '/test-lab', '/flux-test'],
    prefixes: [] as string[],
    requiresTab: null as string | null,
  },
];

const ALL_NAV_ITEMS = [...WORKFLOW_NAV_ITEMS, ...MANAGE_NAV_ITEMS];

export const StudioLayout: React.FC<StudioLayoutProps> = ({
  children,
}) => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeQueryTab = new URLSearchParams(location.search).get('tab');

  const isNavItemActive = (item: (typeof ALL_NAV_ITEMS)[number]) => {
    const isStudioRoute = location.pathname === '/' || location.pathname === '/mb-rahasya';
    if (item.requiresTab) {
      return (isStudioRoute && activeQueryTab === item.requiresTab) || item.matches.includes(location.pathname);
    }
    if (isStudioRoute && (activeQueryTab === 'saved' || activeQueryTab === 'vault') && item.path === '/mb-rahasya') {
      return false;
    }
    return (
      item.matches.includes(location.pathname) ||
      item.prefixes.some((p) => location.pathname.startsWith(p))
    );
  };

  const currentNav = ALL_NAV_ITEMS.find(isNavItemActive) || WORKFLOW_NAV_ITEMS[0];

  const renderNavLink = (item: (typeof ALL_NAV_ITEMS)[number]) => {
    const Icon = item.icon;
    const active = isNavItemActive(item);
    return (
      <Link
        key={item.path}
        to={item.path}
        onClick={() => setMobileOpen(false)}
        className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
          active
            ? 'bg-slate-800 text-white font-medium border border-[#B8862D]/40'
            : 'text-slate-300 hover:text-white hover:bg-slate-900'
        }`}
      >
        <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#D4A754]' : 'text-slate-400'}`} />
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[13px]">{item.label}</div>
          <div className={`truncate text-[10px] mt-0.5 ${active ? 'text-[#D4A754]/90' : 'text-slate-500'}`}>
            {item.hint}
          </div>
        </div>
      </Link>
    );
  };

  const SidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-[#090D16] text-slate-200 border-r border-slate-800">
      <div className="overflow-y-auto flex-1">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-slate-800">
          <img
            src={emblemImg}
            alt="Finance ki files"
            className="h-9 w-9 rounded-lg object-cover border border-[#B8862D]/50 shrink-0"
            referrerPolicy="no-referrer"
          />
          <div className="min-w-0">
            <div className="font-display text-sm font-semibold leading-tight tracking-wide text-white truncate">
              Financial Documentary
            </div>
            <div className="text-[11px] text-[#D4A754] truncate">Studio</div>
          </div>
        </div>

        <nav className="p-3 space-y-5">
          <div className="space-y-1">
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
              Video Workflow
            </div>
            {WORKFLOW_NAV_ITEMS.map(renderNavLink)}
          </div>

          <div className="space-y-1 border-t border-slate-800/80 pt-4">
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
              Publishing &amp; Setup
            </div>
            {MANAGE_NAV_ITEMS.map(renderNavLink)}
          </div>
        </nav>
      </div>

      <div className="p-4 border-t border-slate-800 space-y-3 shrink-0">
        <div className="text-xs text-slate-400 space-y-0.5">
          <div className="font-medium text-white truncate">{user?.fullName}</div>
          <div className="text-slate-400 truncate">
            {user?.email} · {user?.role}
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-700 transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F7F9] text-[#0F172A]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full relative z-10">
            <SidebarContent />
          </div>
          <div className="flex-1 bg-slate-950/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Top Header Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 px-4 sm:px-6 py-3.5 bg-white/95 backdrop-blur border-b border-[#E2E6EC]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(!mobileOpen)}
              className="lg:hidden p-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-[#0F172A]"
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <div className="text-sm text-[#64748B] flex items-center gap-2 whitespace-nowrap">
              <span className="hidden sm:inline">Finance ki files</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="text-[#0F172A] font-semibold">{currentNav.label}</span>
            </div>
          </div>

          {!(location.pathname === '/' || location.pathname === '/mb-rahasya') && (
            <Link
              to="/mb-rahasya"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F6F7F9] hover:bg-[#EEF1F5] border border-[#E2E6EC] text-xs font-medium text-[#0F172A] whitespace-nowrap transition-colors"
            >
              <Landmark className="h-3.5 w-3.5 text-[#B8862D]" />
              <span>Back to Create Video</span>
            </Link>
          )}
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
