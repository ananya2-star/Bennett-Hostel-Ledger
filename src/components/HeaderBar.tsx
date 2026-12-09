import { LogOut, Menu, Moon, Sun } from 'lucide-react';
import type { User } from 'firebase/auth';
import { useTheme } from '../context/ThemeContext';

interface HeaderBarProps {
  user: User;
  navOpen: boolean;
  onToggleNav: () => void;
  onSignOut: () => Promise<void>;
}

export function HeaderBar({
  user,
  navOpen,
  onToggleNav,
  onSignOut,
}: HeaderBarProps) {
  const { theme, toggleTheme } = useTheme();
  const displayName = user.displayName || user.email?.split('@')[0] || 'Member';

  return (
    <header className="sticky top-0 z-30 h-14 sm:h-16 border-b-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2]/95 dark:bg-[#161B19]/95 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleNav}
            aria-label={navOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={navOpen}
            className="cartoon-btn inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FFFDF9] dark:bg-[#1E2623] px-3 py-1.5 text-sm font-bold text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#27322E] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E6B4B]"
          >
            <Menu className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Menu</span>
          </button>

          <span className="font-display text-lg sm:text-2xl font-bold tracking-tight text-[#1E6B4B] dark:text-[#74C69D] whitespace-nowrap truncate">
            Personal Ledger
          </span>
        </div>

        <div className="hidden md:flex items-center gap-2 text-sm text-[#525B56] dark:text-[#9AA8A0] truncate max-w-xs">
          <span className="font-semibold text-[#232925] dark:text-[#EDEBE4] truncate">
            {displayName}
          </span>
          {user.email && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate">{user.email}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
            }
            title={
              theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
            }
            className="cartoon-btn inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[#FFFDF9] dark:bg-[#1E2623] text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#27322E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E6B4B]"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-[#F6C85F]" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="cartoon-btn inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FFFDF9] dark:bg-[#1E2623] px-3.5 py-2 text-sm font-semibold text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFEBE6] dark:hover:bg-[#2D2220] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E6B4B]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
