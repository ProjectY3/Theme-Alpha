'use client';

import { useState } from 'react';

interface GlassSidebarProps {
  items?: string[];
  active?: string;
  onSelect?: (item: string) => void;
}

const DEFAULT_SIDEBAR_ITEMS = ['引言', 'UI 审美观', '借鉴小技巧'];

export function GlassSidebar({
  items = DEFAULT_SIDEBAR_ITEMS,
  active,
  onSelect,
}: GlassSidebarProps) {
  const [internalActive, setInternalActive] = useState<string>(items[0] ?? '');
  const currentActive = active ?? internalActive;

  const handleSelect = (item: string) => {
    if (active === undefined) {
      setInternalActive(item);
    }
    onSelect?.(item);
  };

  return (
    <nav
      aria-label="Section navigation"
      className="fixed left-4 top-1/2 z-40 -translate-y-1/2 rounded-2xl border border-white/10 bg-white/5 px-2 py-4 ring-1 ring-white/10 backdrop-blur-xl"
      style={{ width: 48 }}
    >
      <ul className="flex flex-col items-center gap-5">
        {items.map((item) => {
          const isActive = item === currentActive;
          return (
            <li key={item} className="flex flex-col items-center gap-2">
              <span
                aria-hidden
                className={`block h-px w-4 transition-colors duration-300 ${
                  isActive ? 'bg-white' : 'bg-transparent'
                }`}
              />
              <button
                type="button"
                onClick={() => handleSelect(item)}
                aria-current={isActive ? 'true' : undefined}
                className={`text-xs transition-colors duration-300 focus:outline-none focus-visible:ring-1 focus-visible:ring-white/40 ${
                  isActive ? 'text-white' : 'text-white/40 hover:text-white/80'
                }`}
                style={{
                  writingMode: 'vertical-rl',
                  letterSpacing: '0.2em',
                }}
              >
                {item}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

interface CapsuleBarProps {
  items?: string[];
  active?: string;
  onSelect?: (item: string) => void;
}

const DEFAULT_CAPSULE_ITEMS = ['重置', '故事', '产品', '宇宙'];

export function CapsuleBar({
  items = DEFAULT_CAPSULE_ITEMS,
  active,
  onSelect,
}: CapsuleBarProps) {
  const [internalActive, setInternalActive] = useState<string>(items[0] ?? '');
  const currentActive = active ?? internalActive;

  const handleSelect = (item: string) => {
    if (active === undefined) {
      setInternalActive(item);
    }
    onSelect?.(item);
  };

  return (
    <div
      role="toolbar"
      aria-label="View modes"
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-40 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full bg-white/5 px-2 py-1.5 ring-1 ring-white/15 backdrop-blur-xl sm:py-2"
    >
      <div className="flex items-center gap-1">
        {items.map((item) => {
          const isActive = item === currentActive;
          return (
            <button
              key={item}
              type="button"
              onClick={() => handleSelect(item)}
              aria-pressed={isActive}
              className={`min-h-11 touch-manipulation rounded-full px-3 py-1.5 text-xs uppercase tracking-wider transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white/60 sm:px-4 sm:tracking-widest ${
                isActive
                  ? 'bg-white/15 text-white'
                  : 'text-white/50 hover:bg-white/5 hover:text-white/80'
              }`}
            >
              {item}
            </button>
          );
        })}
      </div>
    </div>
  );
}
