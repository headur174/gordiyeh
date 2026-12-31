import React, { useId } from "react";
import { AlertTriangle } from "lucide-react";
import { useModalAccessibility } from "../../hooks/useModalAccessibility";

export interface ConfirmActionDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  confirmTone?: "primary" | "danger";
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export const ConfirmActionDialog: React.FC<ConfirmActionDialogProps> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "انصراف",
  confirmTone = "primary",
  busy = false,
  onConfirm,
  onCancel,
}) => {
  const dialogRef = useModalAccessibility<HTMLDivElement>(open, onCancel);
  const titleId = useId();
  const descriptionId = useId();

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="w-full max-w-lg space-y-4 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 text-right text-[var(--text-main)] shadow-2xl sm:p-6"
        dir="rtl"
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-700 dark:text-amber-300">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-sm font-black leading-7">{title}</h2>
            <p id={descriptionId} className="mt-2 whitespace-pre-line text-xs leading-7 text-[var(--text-secondary)]">
              {description}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-color)] pt-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-11 rounded-xl border border-[var(--border-color)] px-4 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => void onConfirm()}
            disabled={busy}
            className={`min-h-11 rounded-xl px-4 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50 ${confirmTone === "danger" ? "bg-rose-700 hover:bg-rose-800" : "bg-[var(--accent-primary)] hover:opacity-90"}`}
          >
            {busy ? "در حال انجام..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
