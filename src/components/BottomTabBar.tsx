import React from 'react';
import { BarChart3, Building2, Calculator, CheckSquare } from 'lucide-react';

export type AppTabId = 'briefing' | 'listings' | 'simulator' | 'execution';

interface BottomTabBarProps {
  activeTab: AppTabId;
  onSelectTab: (tab: AppTabId) => void;
}

const TABS: Array<{ id: AppTabId; label: string; icon: React.ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean }> }> = [
  { id: 'briefing', label: '현황', icon: BarChart3 },
  { id: 'listings', label: '매물', icon: Building2 },
  { id: 'simulator', label: '자금·세금', icon: Calculator },
  { id: 'execution', label: '실행', icon: CheckSquare },
];

export function BottomTabBar({ activeTab, onSelectTab }: BottomTabBarProps) {
  return (
    <nav
      className="apple-tab-bar no-print fixed bottom-0 left-0 right-0 z-30"
      aria-label="주요 화면 이동"
    >
      <div className="mx-auto grid w-full max-w-[680px] grid-cols-4 px-1 pt-1">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className="apple-pressable flex flex-col items-center justify-center gap-0.5 border-0 bg-transparent px-1 py-1.5"
              style={{
                minHeight: 'var(--touch-min)',
                color: isActive ? 'var(--apple-blue-text)' : 'var(--apple-label-secondary)',
              }}
            >
              <Icon size={20} strokeWidth={1.5} aria-hidden={true} />
              <span
                className={isActive ? 'font-semibold' : 'font-medium'}
                style={{
                  fontSize: 'var(--text-caption)',
                  lineHeight: 1.2,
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
