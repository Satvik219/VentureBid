// Native modal keyboard focus trap aur Escape handle karta hai. Close par focus
// caller ke control par return hota hai, aur pending request duplicate submit rokta hai.
import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function ConfirmationDialog({
  title,
  children,
  onClose,
  confirm,
  confirmLabel = 'Confirm',
  pending = false,
  wide = false,
}) {
  const dialog = useRef(null);
  const label = useId();
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={label}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className={`fixed inset-0 m-auto max-h-[88dvh] w-[calc(100%-2rem)] overflow-auto rounded-lg border border-border bg-white p-0 text-foreground shadow-lg backdrop:bg-black/55 ${wide ? 'max-w-4xl' : 'max-w-md'}`}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-white px-5 py-3">
        <h2 id={label} className="text-lg font-semibold">
          {title}
        </h2>
        <Button
          variant="outline"
          onClick={onClose}
          disabled={pending}
          aria-label="Close dialog"
          className="!px-2.5"
        >
          <X size={17} aria-hidden="true" />
        </Button>
      </div>
      <div className="p-5">{children}</div>
      {confirm && (
        <div className="flex justify-end gap-2 border-t border-border px-5 py-4">
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={confirm} disabled={pending}>
            {pending ? 'Please wait…' : confirmLabel}
          </Button>
        </div>
      )}
    </dialog>
  );
}
