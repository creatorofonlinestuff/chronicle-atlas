import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

/** A styled scroll viewport; native scrolling keeps it dependency-free. */
export function ScrollArea({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('ui-scroll-area', className)} {...props} />;
}
