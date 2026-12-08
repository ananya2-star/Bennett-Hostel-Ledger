import {
  AlertCircle,
  Briefcase,
  Building2,
  GraduationCap,
  Home,
  Moon,
  Sun,
} from 'lucide-react';
import { useState } from 'react';
import { useTheme } from '../context/ThemeContext';

interface LoginScreenProps {
  onSignIn: () => Promise<void>;
  authError: string | null;
  onClearError: () => void;
}

const AUDIENCE_MODES = [
  {
    icon: GraduationCap,
    title: 'Students',
    desc: 'Pocket money, hostel & campus spends',
    bg: 'bg-[#E7F7EE] dark:bg-[#1B3025]',
    iconColor: 'text-[#1E6B4B] dark:text-[#74C69D]',
  },
  {
    icon: Briefcase,
    title: 'Professionals',
    desc: 'Salary, bills, commute & investments',
    bg: 'bg-[#EAF2FF] dark:bg-[#1C2838]',
    iconColor: 'text-[#2C5E8A] dark:text-[#76B0E0]',
  },
  {
    icon: Home,
    title: 'Households',
    desc: 'Groceries, utilities & family budgets',
    bg: 'bg-[#FFF3D6] dark:bg-[#312918]',
    iconColor: 'text-[#B5651D] dark:text-[#F6C85F]',
  },
  {
    icon: Building2,
    title: 'Businesses',
    desc: 'Revenue, operations & tax tracking',
    bg: 'bg-[#FCEBEF] dark:bg-[#322026]',
    iconColor: 'text-[#B03A5B] dark:text-[#EA91A1]',
  },
];

export function LoginScreen({
  onSignIn,
  authError,
  onClearError,
}: LoginScreenProps) {
  const { theme, toggleTheme } = useTheme();
  const [signingIn, setSigningIn] = useState(false);

  const handleClick = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFBF2] dark:bg-[#131716] text-[#232925] dark:text-[#EDEBE4] flex flex-col">
      <header className="h-16 border-b-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2]/95 dark:bg-[#161B19]/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <span className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#1E6B4B] dark:text-[#74C69D] whitespace-nowrap shrink-0">
            Personal Ledger
          </span>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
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
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-3">
              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#232925] dark:text-[#EDEBE4] [text-wrap:balance] leading-[1.12]">
                A friendly money ledger built for everyone.
              </h1>
              <p className="text-base leading-relaxed text-[#525B56] dark:text-[#B4BEB7] max-w-xl">
                Whether you are managing hostel life, a monthly salary, household bills, or a small business — log cash, multiple online accounts, and bank CSVs in seconds.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {AUDIENCE_MODES.map((mode) => {
                const Icon = mode.icon;
                return (
                  <div
                    key={mode.title}
                    className={`rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] ${mode.bg} p-3.5 shadow-[3px_3px_0px_#232925] dark:shadow-[3px_3px_0px_#080B0A] flex items-start gap-3`}
                  >
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFFFF] dark:bg-[#19201E]">
                      <Icon className={`h-4 w-4 ${mode.iconColor}`} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-display text-sm font-bold text-[#232925] dark:text-[#EDEBE4]">
                        {mode.title}
                      </p>
                      <p className="text-xs text-[#525B56] dark:text-[#A3B0A8]">
                        {mode.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="cartoon-card rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-6 sm:p-8 space-y-5">
              {/* Playful cartoonic notebook & coin spot illustration (not a brand logo) */}
              <div className="flex justify-center" aria-hidden="true">
                <svg
                  viewBox="0 0 220 120"
                  className="h-28 w-52"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  {/* Soft backdrop blob */}
                  <ellipse
                    cx="110"
                    cy="98"
                    rx="78"
                    ry="12"
                    className="fill-[#EFE6D2] dark:fill-[#131716]"
                  />
                  {/* Notebook back */}
                  <rect
                    x="44"
                    y="18"
                    width="96"
                    height="78"
                    rx="14"
                    className="fill-[#E7F7EE] dark:fill-[#1F3A2E] stroke-[#232925] dark:stroke-[#8EE0B4]"
                    strokeWidth="3.5"
                  />
                  {/* Notebook spine rings */}
                  <rect
                    x="38"
                    y="30"
                    width="12"
                    height="7"
                    rx="3.5"
                    className="fill-[#F6C85F] stroke-[#232925] dark:stroke-[#131716]"
                    strokeWidth="2.5"
                  />
                  <rect
                    x="38"
                    y="52"
                    width="12"
                    height="7"
                    rx="3.5"
                    className="fill-[#F6C85F] stroke-[#232925] dark:stroke-[#131716]"
                    strokeWidth="2.5"
                  />
                  <rect
                    x="38"
                    y="74"
                    width="12"
                    height="7"
                    rx="3.5"
                    className="fill-[#F6C85F] stroke-[#232925] dark:stroke-[#131716]"
                    strokeWidth="2.5"
                  />
                  {/* Mini bar chart lines inside ledger */}
                  <rect
                    x="62"
                    y="56"
                    width="12"
                    height="24"
                    rx="4"
                    className="fill-[#74C69D] stroke-[#232925]"
                    strokeWidth="2.5"
                  />
                  <rect
                    x="80"
                    y="44"
                    width="12"
                    height="36"
                    rx="4"
                    className="fill-[#F6C85F] stroke-[#232925]"
                    strokeWidth="2.5"
                  />
                  <rect
                    x="98"
                    y="34"
                    width="12"
                    height="46"
                    rx="4"
                    className="fill-[#1E6B4B] stroke-[#232925]"
                    strokeWidth="2.5"
                  />
                  {/* Happy cartoon Rupee coin */}
                  <circle
                    cx="154"
                    cy="62"
                    r="28"
                    className="fill-[#F6C85F] stroke-[#232925] dark:stroke-[#EDEBE4]"
                    strokeWidth="3.5"
                  />
                  <circle
                    cx="154"
                    cy="62"
                    r="20"
                    className="fill-[#FFE08A] stroke-[#232925]"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                  />
                  {/* Coin eyes & smile */}
                  <circle cx="147" cy="57" r="2.6" className="fill-[#232925]" />
                  <circle cx="161" cy="57" r="2.6" className="fill-[#232925]" />
                  <path
                    d="M148 67C150 70.5 158 70.5 160 67"
                    stroke="#232925"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                  />
                  {/* Little sparkle stars */}
                  <path
                    d="M178 24L180.5 30L186.5 32.5L180.5 35L178 41L175.5 35L169.5 32.5L175.5 30L178 24Z"
                    className="fill-[#F6C85F] stroke-[#232925]"
                    strokeWidth="1.8"
                  />
                </svg>
              </div>

              <div className="text-center">
                <h2 className="font-display text-2xl font-bold text-[#232925] dark:text-[#EDEBE4]">
                  Open your ledger
                </h2>
                <p className="mt-1.5 text-sm text-[#525B56] dark:text-[#9CA8A0]">
                  Sign in with Google to save your mode, online accounts, and every entry automatically.
                </p>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-2xl border-2 border-[#9E3434] bg-[#FCEAEA] dark:bg-[#381E1E] p-3 text-sm text-[#7D2828] dark:text-[#F0B4B4]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="flex-1">
                    <p>{authError}</p>
                    <button
                      type="button"
                      onClick={onClearError}
                      className="mt-1 text-xs font-semibold underline underline-offset-2"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleClick()}
                className="cartoon-btn flex w-full min-h-[50px] items-center justify-center gap-3 rounded-2xl bg-[#1E6B4B] hover:bg-[#165239] dark:bg-[#2E7D5B] dark:hover:bg-[#38946D] disabled:opacity-60 px-5 py-3 text-base font-bold text-[#FFFDF9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E6B4B]"
              >
                <svg
                  className="h-5 w-5 shrink-0 rounded-full bg-white p-0.5 border border-[#232925]"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.37 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
