import React, { useState } from 'react';
import {
  Activity,
  Archive,
  Award,
  BarChart3,
  Clock,
  FileText,
  History,
  LayoutTemplate,
  Link2,
  LogOut,
  Menu,
  Pin,
  Radio,
  Settings,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import type { DashboardModuleId } from '../types';
import { OverviewModule } from './modules/OverviewModule';
import { QueueModule } from './modules/QueueModule';
import { DestinationsModule } from './modules/DestinationsModule';
import { TemplateBuilderModule } from './modules/TemplateBuilderModule';
import { MainPostModule } from './modules/MainPostModule';
import { MiniAppConfigModule } from './modules/MiniAppConfigModule';
import { MonetagModule } from './modules/MonetagModule';
import { AdHistoryModule } from './modules/AdHistoryModule';
import { AccessLinksModule } from './modules/AccessLinksModule';
import { VisitorsReferralsModule } from './modules/VisitorsReferralsModule';
import { PostingHistoryModule } from './modules/PostingHistoryModule';
import { AuditSettingsModule } from './modules/AuditSettingsModule';
import { BackupRestoreModule } from './modules/BackupRestoreModule';

interface DashboardShellProps {
  username: string;
  onLogout: () => void;
  onOpenMiniAppPreview: () => void;
  onOpenSetupWizard?: () => void;
}

const NAV_ITEMS: Array<{ id: DashboardModuleId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview & Analytics', icon: BarChart3 },
  { id: 'queue', label: 'Auto Posting & Queue', icon: Clock },
  { id: 'destinations', label: 'Groups & Channels', icon: Radio },
  { id: 'templates', label: 'Template Builder', icon: LayoutTemplate },
  { id: 'main_posts', label: 'Main Post Management', icon: Pin },
  { id: 'miniapp', label: 'Mini App Management', icon: Smartphone },
  { id: 'monetag', label: 'Monetag Configuration', icon: Award },
  { id: 'ad_history', label: 'Ad Verification History', icon: Activity },
  { id: 'access_links', label: 'Access Link Management', icon: Link2 },
  { id: 'visitors', label: 'Visitors & Referrals', icon: Users },
  { id: 'history', label: 'Posting History', icon: History },
  { id: 'audit_settings', label: 'Audit Logs & Settings', icon: Settings },
  { id: 'backup', label: 'Backup & Restore', icon: Archive },
];

export const DashboardShell: React.FC<DashboardShellProps> = ({
  username,
  onLogout,
  onOpenMiniAppPreview,
  onOpenSetupWizard,
}) => {
  const [activeModule, setActiveModule] = useState<DashboardModuleId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentItem = NAV_ITEMS.find((i) => i.id === activeModule) || NAV_ITEMS[0];

  const renderModule = () => {
    switch (activeModule) {
      case 'overview':
        return (
          <OverviewModule
            onNavigate={setActiveModule}
            onOpenMiniAppPreview={onOpenMiniAppPreview}
          />
        );
      case 'queue':
        return <QueueModule />;
      case 'destinations':
        return <DestinationsModule />;
      case 'templates':
        return <TemplateBuilderModule />;
      case 'main_posts':
        return <MainPostModule />;
      case 'miniapp':
        return <MiniAppConfigModule onOpenMiniAppPreview={onOpenMiniAppPreview} />;
      case 'monetag':
        return <MonetagModule />;
      case 'ad_history':
        return <AdHistoryModule />;
      case 'access_links':
        return <AccessLinksModule />;
      case 'visitors':
        return <VisitorsReferralsModule />;
      case 'history':
        return <PostingHistoryModule />;
      case 'audit_settings':
        return <AuditSettingsModule onOpenSetupWizard={onOpenSetupWizard} />;
      case 'backup':
        return <BackupRestoreModule />;
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-[#050811] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-800/80 bg-[#070B16] shrink-0">
        <div className="h-16 px-6 border-b border-slate-800/80 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400">
            <FileText className="w-4 h-4" />
          </div>
          <span className="font-display font-semibold text-base tracking-tight text-white whitespace-nowrap">
            TelePulse
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeModule;
            return (
              <button
                key={item.id}
                onClick={() => setActiveModule(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-sky-500/15 text-sky-300 border border-sky-400/25'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/60 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-medium text-white truncate">{username}</div>
            <div className="text-[11px] text-slate-500">Single Owner</div>
          </div>
          <button
            onClick={onLogout}
            className="p-2 rounded-lg border border-slate-800 text-slate-400 hover:text-rose-300 hover:border-rose-500/30 cursor-pointer"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#070B16] border-r border-slate-800 flex flex-col z-10">
            <div className="h-16 px-5 border-b border-slate-800 flex items-center justify-between">
              <span className="font-display font-semibold text-base text-white">TelePulse</span>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = item.id === activeModule;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveModule(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium cursor-pointer ${
                      active
                        ? 'bg-sky-500/15 text-sky-300 border border-sky-400/25'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 sm:px-8 border-b border-slate-800/80 bg-[#050811]/90 backdrop-blur-md sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-800 text-slate-300"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-xs text-slate-400 truncate">
              <span>Admin</span>
              <span className="mx-2 text-slate-600">/</span>
              <span className="text-white font-medium">{currentItem.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={onOpenMiniAppPreview}
              className="px-3.5 py-2 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Mini App Preview</span>
            </button>
            <button
              onClick={onLogout}
              className="lg:hidden p-2 rounded-lg border border-slate-800 text-slate-300"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1400px] w-full mx-auto">
          {renderModule()}
        </main>
      </div>
    </div>
  );
};
