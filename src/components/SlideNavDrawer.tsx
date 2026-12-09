import {
  ArrowLeftRight,
  Briefcase,
  Building2,
  GraduationCap,
  Home,
  LayoutDashboard,
  PieChart,
  PlusCircle,
  ReceiptText,
  Repeat,
  SlidersHorizontal,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect } from 'react';
import {
  LEDGER_PROFILES,
  LEDGER_PROFILE_META,
  type LedgerProfile,
  type NavSection,
} from '../types/expense';

interface SlideNavDrawerProps {
  open: boolean;
  activeSection: NavSection;
  ledgerProfile: LedgerProfile;
  periodLabel: string;
  transactionCount: number;
  contriOpenCount: number;
  recurringCount: number;
  ruleCount: number;
  userEmail?: string | null;
  onSelectSection: (section: NavSection) => void;
  onChangeProfile: (profile: LedgerProfile) => void;
  onOpenCustomizeCategories: () => void;
  onOpenDeleteAccount: () => void;
  onClose: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
}> = [
  {
    id: 'overview',
    label: 'Overview',
    subtitle: 'Balances & quick actions',
    icon: LayoutDashboard,
  },
  {
    id: 'add',
    label: 'Add Entry',
    subtitle: 'Log expense, income or contri',
    icon: PlusCircle,
  },
  {
    id: 'contri',
    label: 'Contri & Settlements',
    subtitle: 'Paid by others & split accounts',
    icon: ArrowLeftRight,
  },
  {
    id: 'history',
    label: 'History & CSV',
    subtitle: 'Search, import & export CSV',
    icon: ReceiptText,
  },
  {
    id: 'analysis',
    label: 'Analysis & Vendors',
    subtitle: 'Categories & where you spent',
    icon: PieChart,
  },
  {
    id: 'recurring',
    label: 'Recurring Bills',
    subtitle: 'Weekly & monthly schedules',
    icon: Repeat,
  },
  {
    id: 'rules',
    label: 'UPI & Auto-Tags',
    subtitle: 'Permanent vendor & account tags',
    icon: Tag,
  },
];

const PROFILE_ICONS = {
  student: GraduationCap,
  professional: Briefcase,
  household: Home,
  business: Building2,
} as const;

export function SlideNavDrawer({
  open,
  activeSection,
  ledgerProfile,
  periodLabel,
  transactionCount,
  contriOpenCount,
  recurringCount,
  ruleCount,
  userEmail,
  onSelectSection,
  onChangeProfile,
  onOpenCustomizeCategories,
  onOpenDeleteAccount,
  onClose,
}: SlideNavDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const getCountHint = (id: NavSection): number | null => {
    if (id === 'contri') return contriOpenCount > 0 ? contriOpenCount : null;
    if (id === 'history') return transactionCount;
    if (id === 'recurring') return recurringCount;
    if (id === 'rules') return ruleCount;
    return null;
  };

  return (
    <div
      aria-hidden={!open}
      className={`fixed inset-0 z-50 transition-opacity duration-200 ${
        open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/45 backdrop-blur-xs"
      />

      {/* Slide Panel */}
      <aside
        aria-label="Personal Ledger navigation"
        className={`relative flex h-full w-80 max-w-[86vw] flex-col border-r-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#161B19] shadow-2xl transition-transform duration-200 ease-out ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b-2 border-[#EDE7DB] dark:border-[#2C3631] px-5 py-4">
          <div className="min-w-0">
            <p className="font-display text-lg font-bold text-[#1E6B4B] dark:text-[#74C69D] truncate">
              Personal Ledger
            </p>
            <p className="text-xs font-medium text-[#525B56] dark:text-[#9CA8A0] truncate">
              {LEDGER_PROFILE_META[ledgerProfile].label} · {periodLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3.5 py-4 space-y-1.5">
          <p className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#6C726E] dark:text-[#849289]">
            Features
          </p>

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            const count = getCountHint(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onClose();
                }}
                className={`flex w-full min-h-[50px] items-center justify-between gap-3 rounded-2xl border-2 px-3.5 py-2.5 text-left transition-all ${
                  active
                    ? 'border-[#232925] dark:border-[#74C69D] bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B] shadow-[2px_2px_0px_#232925] dark:shadow-[2px_2px_0px_#080B0A]'
                    : 'border-transparent hover:border-[#DFD7C8] dark:hover:border-[#2F3A35] hover:bg-[#FFF3D6]/70 dark:hover:bg-[#1E2623] text-[#232925] dark:text-[#EDEBE4]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-4.5 w-4.5 shrink-0 ${
                      active
                        ? 'text-[#FFFDF9]'
                        : 'text-[#1E6B4B] dark:text-[#74C69D]'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{item.label}</p>
                    <p
                      className={`text-[11px] truncate ${
                        active
                          ? 'text-[#D6F5E4]'
                          : 'text-[#525B56] dark:text-[#9CA8A0]'
                      }`}
                    >
                      {item.subtitle}
                    </p>
                  </div>
                </div>

                {count !== null && (
                  <span
                    className={`font-mono-num text-xs font-bold shrink-0 ${
                      active
                        ? 'text-[#D6F5E4]'
                        : 'text-[#525B56] dark:text-[#9CA8A0]'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t-2 border-dashed border-[#DFD7C8] dark:border-[#2F3A35]">
            <p className="px-2 pb-2 text-[11px] font-bold uppercase tracking-wider text-[#6C726E] dark:text-[#849289]">
              Switch Ledger Mode
            </p>
            <div className="grid grid-cols-2 gap-1.5 px-1">
              {LEDGER_PROFILES.map((pid) => {
                const meta = LEDGER_PROFILE_META[pid];
                const Icon = PROFILE_ICONS[pid];
                const selected = ledgerProfile === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => onChangeProfile(pid)}
                    className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 px-2.5 py-1.5 text-xs font-bold transition-colors ${
                      selected
                        ? 'border-[#232925] dark:border-[#74C69D] bg-[#E7F7EE] text-[#1E6B4B] dark:bg-[#1B3529] dark:text-[#8EE0B4]'
                        : 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#222B27]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{meta.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 px-1">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCustomizeCategories();
                }}
                className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] hover:bg-[#FFF3D6] dark:hover:bg-[#222B27] px-3 py-2 text-xs font-bold text-[#232925] dark:text-[#EDEBE4]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#1E6B4B] dark:text-[#74C69D]" aria-hidden="true" />
                <span>Customize Categories</span>
              </button>
            </div>
          </div>
        </nav>

        <div className="border-t-2 border-[#EDE7DB] dark:border-[#2C3631] px-4 py-3 space-y-2">
          {userEmail && (
            <p className="text-[11px] font-medium text-[#525B56] dark:text-[#9CA8A0] truncate px-1">
              Signed in as {userEmail}
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenDeleteAccount();
            }}
            className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-xl border-2 border-[#9E3434]/40 bg-[#FCEAEA]/60 dark:bg-[#381E1E]/50 hover:bg-[#FCEAEA] dark:hover:bg-[#381E1E] px-3 py-1.5 text-xs font-bold text-[#9E3434] dark:text-[#EE9B9B] transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Delete Account</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
