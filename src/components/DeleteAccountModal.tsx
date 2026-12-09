import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';

interface DeleteAccountModalProps {
  open: boolean;
  userEmail?: string | null;
  transactionCount: number;
  onConfirmDelete: () => Promise<void>;
  onClose: () => void;
}

export function DeleteAccountModal({
  open,
  userEmail,
  transactionCount,
  onConfirmDelete,
  onClose,
}: DeleteAccountModalProps) {
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setConfirmText('');
    setDeleting(false);
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!open || deleting) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, deleting, onClose]);

  if (!open) return null;

  const isConfirmed = confirmText.trim().toUpperCase() === 'DELETE';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isConfirmed || deleting) return;

    setError(null);
    setDeleting(true);
    try {
      await onConfirmDelete();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not delete your account. Please try again.',
      );
      setDeleting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-account-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        onClick={() => {
          if (!deleting) onClose();
        }}
        className="absolute inset-0 bg-black/50 backdrop-blur-xs"
      />

      <div className="cartoon-card relative z-10 w-full max-w-md rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border-2 border-[#9E3434] bg-[#FCEAEA] text-[#9E3434] dark:bg-[#381E1E] dark:text-[#EE9B9B]">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="delete-account-title"
                className="font-display text-lg font-bold text-[#232925] dark:text-[#EDEBE4]"
              >
                Delete Account
              </h2>
              {userEmail && (
                <p className="text-xs font-medium text-[#525B56] dark:text-[#9CA8A0] truncate max-w-[260px]">
                  {userEmail}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            aria-label="Close delete account dialog"
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="rounded-2xl border-2 border-[#9E3434]/40 bg-[#FCEAEA]/70 dark:bg-[#381E1E]/60 p-3.5 text-xs space-y-2 text-[#7D2828] dark:text-[#F0B4B4]">
          <p className="font-bold">
            This permanently deletes your Personal Ledger account and cannot be
            undone.
          </p>
          <ul className="list-disc pl-4 space-y-1 font-medium">
            <li>
              All {transactionCount}{' '}
              {transactionCount === 1 ? 'transaction' : 'transactions'} across
              Student, Professional, Household &amp; Business modes
            </li>
            <li>All Contri balances, settlements, and account transfers</li>
            <li>All budgets, recurring bills, auto-tags, and custom categories</li>
          </ul>
          <p className="text-[11px] opacity-90">
            For security, Google may ask you to quickly confirm your sign-in
            before deletion finishes.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div>
            <label
              htmlFor="delete-confirm-input"
              className="block text-xs font-bold text-[#232925] dark:text-[#EDEBE4] mb-1.5"
            >
              Type <span className="font-mono-num text-[#9E3434] dark:text-[#EE9B9B]">DELETE</span> to confirm
            </label>
            <input
              id="delete-confirm-input"
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              disabled={deleting}
              placeholder="DELETE"
              autoComplete="off"
              className="w-full min-h-[42px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#161B19] px-3 py-2 text-sm font-bold text-[#232925] dark:text-[#EDEBE4] focus:outline-none focus-visible:border-[#9E3434]"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[#9E3434] bg-[#FCEAEA] dark:bg-[#381E1E] px-3 py-2 text-xs font-semibold text-[#7D2828] dark:text-[#F0B4B4]"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={deleting}
              onClick={onClose}
              className="cartoon-btn min-h-[42px] rounded-xl bg-[#FFFBF2] dark:bg-[#161B19] px-4 py-2 text-xs font-bold text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isConfirmed || deleting}
              className="cartoon-btn inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#9E3434] hover:bg-[#7D2828] px-4 py-2 text-xs font-bold text-[#FFFDF9] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {deleting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Deleting...</span>
                </>
              ) : (
                <>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delete Account</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
