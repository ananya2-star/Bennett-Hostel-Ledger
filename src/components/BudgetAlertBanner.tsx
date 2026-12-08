import { AlertTriangle, BellRing, X } from 'lucide-react';
import { formatINR } from '../lib/formatters';

interface BudgetAlertBannerProps {
  totalExpenses: number;
  budgetAmount: number;
  alertThresholdPct: number;
  dismissedLevel: 'warning' | 'exceeded' | null;
  onDismiss: (level: 'warning' | 'exceeded') => void;
}

export function BudgetAlertBanner({
  totalExpenses,
  budgetAmount,
  alertThresholdPct,
  dismissedLevel,
  onDismiss,
}: BudgetAlertBannerProps) {
  if (budgetAmount <= 0) return null;

  const pctUsed = Math.round((totalExpenses / budgetAmount) * 100);
  const isExceeded = totalExpenses >= budgetAmount;
  const isWarning = !isExceeded && pctUsed >= alertThresholdPct;

  if (!isExceeded && !isWarning) return null;

  const level: 'warning' | 'exceeded' = isExceeded ? 'exceeded' : 'warning';
  if (dismissedLevel === level) return null;

  const overage = Math.max(0, totalExpenses - budgetAmount);
  const remaining = Math.max(0, budgetAmount - totalExpenses);

  return (
    <div
      role="alert"
      className={`cartoon-card flex items-start justify-between gap-3 rounded-2xl px-4 py-3.5 ${
        isExceeded
          ? 'bg-[#FCEAEA] dark:bg-[#2E1A1A] text-[#7D2828] dark:text-[#F0B4B4]'
          : 'bg-[#FFF3D6] dark:bg-[#2B2214] text-[#6E4B1F] dark:text-[#ECCB99]'
      }`}
    >
      <div className="flex items-start gap-3 min-w-0">
        {isExceeded ? (
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-[#9E4747] dark:text-[#E29A9A]"
            aria-hidden="true"
          />
        ) : (
          <BellRing
            className="mt-0.5 h-5 w-5 shrink-0 text-[#9C6644] dark:text-[#DFAC7B]"
            aria-hidden="true"
          />
        )}

        <div className="min-w-0 text-sm">
          <p className="font-semibold">
            {isExceeded
              ? `Monthly budget exceeded (${pctUsed}% used)`
              : `Budget alert: ${pctUsed}% of monthly budget used`}
          </p>
          <p className="mt-0.5 text-xs opacity-90 tabular-nums">
            {isExceeded
              ? `You have spent ${formatINR(totalExpenses)} against your ${formatINR(budgetAmount)} cap (${formatINR(overage)} over budget).`
              : `You have spent ${formatINR(totalExpenses)} of ${formatINR(budgetAmount)} (${formatINR(remaining)} remaining before hitting your cap).`}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onDismiss(level)}
        aria-label="Dismiss budget alert"
        className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
