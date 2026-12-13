import { useEffect, useId, useRef, type ReactNode } from "react";

export interface DialogProps {
  open: boolean;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  closeLabel: string;
  onOpenChange: (open: boolean) => void;
  dismissible?: boolean;
  className?: string;
}

export function Dialog({
  open,
  title,
  children,
  actions,
  closeLabel,
  onOpenChange,
  dismissible = true,
  className = "",
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const contentId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className={`ui-dialog ${className}`.trim()}
      aria-labelledby={titleId}
      aria-describedby={contentId}
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) {
          onOpenChange(false);
        }
      }}
    >
      <div className="ui-dialog__surface">
        <header className="ui-dialog__header">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="ui-dialog__close"
            aria-label={closeLabel}
            disabled={!dismissible}
            onClick={() => {
              if (dismissible) {
                onOpenChange(false);
              }
            }}
          >
            <span aria-hidden="true">×</span>
          </button>
        </header>
        <div className="ui-dialog__body" id={contentId}>{children}</div>
        {actions && <footer className="ui-dialog__actions">{actions}</footer>}
      </div>
    </dialog>
  );
}
