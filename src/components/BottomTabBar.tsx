import React from 'react';
import { BarChart3, Building2, Calculator, CheckSquare, TrendingUp } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';

export type AppTabId = 'briefing' | 'listings' | 'trends' | 'simulator' | 'execution';

export interface TabBadges {
  briefingUnread?: boolean;
  trendsHasSignals?: boolean;
  simulatorDirty?: boolean;
  executionUrgentCount?: number;
}

interface BottomTabBarProps {
  activeTab: AppTabId;
  badges?: TabBadges;
  onSelectTab: (tab: AppTabId) => void;
}

const TABS: Array<{
  id: AppTabId;
  label: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean }>;
}> = [
  { id: 'briefing', label: '현황', icon: BarChart3 },
  { id: 'listings', label: '매물', icon: Building2 },
  { id: 'trends', label: '동향', icon: TrendingUp },
  { id: 'simulator', label: '자금', icon: Calculator },
  { id: 'execution', label: '실행', icon: CheckSquare },
];

export function BottomTabBar({ activeTab, badges, onSelectTab }: BottomTabBarProps) {
  return (
    <nav className="apple-floating-tab-wrap" aria-label="주요 화면 이동">
      <div className="apple-floating-tab-scrim" aria-hidden="true" />
      <div className="apple-floating-tab-dock grid grid-cols-5 gap-1">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const showDot =
            (tab.id === 'briefing' && badges?.briefingUnread) ||
            (tab.id === 'trends' && badges?.trendsHasSignals) ||
            (tab.id === 'simulator' && badges?.simulatorDirty);
          const dotColor =
            tab.id === 'simulator'
              ? 'var(--apple-orange-graphic)'
              : tab.id === 'trends'
                ? 'var(--apple-green-graphic)'
                : 'var(--apple-blue)';
          const urgentCount = tab.id === 'execution' ? (badges?.executionUrgentCount ?? 0) : 0;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onSelectTab(tab.id);
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`apple-pressable apple-floating-tab-item px-1 py-1.5 ${isActive ? 'is-active' : ''}`}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon size={20} strokeWidth={isActive ? 2.25 : 1.7} aria-hidden={true} />
                {showDot && (
                  <span
                    className="absolute -top-0.5 -right-1.5 h-2 w-2 rounded-full"
                    style={{ background: dotColor }}
                    aria-hidden="true"
                  />
                )}
                {urgentCount > 0 && (
                  <span
                    className="numeric absolute -top-1.5 -right-3 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-bold text-white"
                    style={{
                      background: 'var(--apple-red-graphic)',
                      fontSize: '0.625rem',
                      lineHeight: 1,
                    }}
                  >
                    {urgentCount > 9 ? '9+' : urgentCount}
                  </span>
                )}
              </span>
              <span
                className={isActive ? 'font-semibold' : 'font-medium'}
                style={{
                  fontSize: '0.6875rem',
                  lineHeight: 1.15,
                  letterSpacing: '-0.01em',
                  whiteSpace: 'nowrap',
                }}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
