import type { ComponentProps, ReactNode } from 'react';
import * as SheetPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';

export const Sheet = SheetPrimitive.Root;
export const SheetTrigger = SheetPrimitive.Trigger;
export const SheetClose = SheetPrimitive.Close;

interface SheetContentProps extends Omit<ComponentProps<typeof SheetPrimitive.Content>, 'title'> {
  side?: 'right' | 'left' | 'bottom';
  header?: ReactNode;
  kicker?: ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  hideHeader?: boolean;
}

export function SheetContent({
  className,
  children,
  side = 'right',
  header,
  kicker,
  title,
  description,
  hideHeader,
  ...props
}: SheetContentProps) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay className="ui-sheet-overlay" />
      <SheetPrimitive.Content className={cn('ui-sheet', `ui-sheet-${side}`, className)} {...props}>
        {hideHeader && (
          <>
            <SheetPrimitive.Title className="sr-only">{title}</SheetPrimitive.Title>
            <SheetPrimitive.Description className="sr-only">
              {description ?? String(title ?? '')}
            </SheetPrimitive.Description>
          </>
        )}
        {!hideHeader && (header || title) && (
          <div className="ui-sheet-head">
            <div className="ui-sheet-head-copy">
              {kicker && <p className="kicker">{kicker}</p>}
              {title && <SheetPrimitive.Title className="ui-sheet-title">{title}</SheetPrimitive.Title>}
              {description && (
                <SheetPrimitive.Description className="ui-sheet-description">
                  {description}
                </SheetPrimitive.Description>
              )}
              {header}
            </div>
            <SheetPrimitive.Close className="icon-button" aria-label="Close panel">
              <X size={13} strokeWidth={1.8} />
            </SheetPrimitive.Close>
          </div>
        )}
        {children}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
}
