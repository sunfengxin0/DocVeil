import { AlertTriangle } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './alert-dialog';
import { buttonVariants } from './button';
import { cn } from '../../lib/utils';
import { getActiveEdition, getEditionMessages } from '../../edition/context';
import { useAppStore } from '../../store/useAppStore';

function useOptionalCancelLabel(): string {
  const locale = useAppStore((s) => s.locale);
  try {
    return getEditionMessages(getActiveEdition(), locale).cancel;
  } catch {
    return 'Cancel';
  }
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'default' | 'warning' | 'danger';
  hideCancel?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  variant = 'default',
  hideCancel = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const fallbackCancelLabel = useOptionalCancelLabel();
  const resolvedCancelLabel = cancelLabel ?? fallbackCancelLabel;

  const iconColor =
    variant === 'danger'
      ? 'text-destructive'
      : variant === 'warning'
        ? 'text-warning'
        : 'text-primary';

  const confirmVariant = variant === 'danger' ? 'destructive' : 'default';

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          if (hideCancel) onConfirm();
          else onCancel();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertTriangle className={cn('h-4 w-4 shrink-0', iconColor)} />
            <span>{title}</span>
          </AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="pt-1">
          {!hideCancel && (
            <AlertDialogCancel onClick={onCancel}>{resolvedCancelLabel}</AlertDialogCancel>
          )}
          <AlertDialogAction
            onClick={onConfirm}
            className={buttonVariants({ variant: confirmVariant, size: 'sm' })}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
