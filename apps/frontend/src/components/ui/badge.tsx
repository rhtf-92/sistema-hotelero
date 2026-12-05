import * as React from 'react';
import { cn } from '../../lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'success' | 'warning' | 'destructive' | 'outline' | 'gold' | 'info';
}

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  const variants = {
    default: 'bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary border border-primary/25',
    success: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25',
    warning: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25',
    destructive: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/25',
    outline: 'border border-border text-foreground bg-card/60',
    gold: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/35',
    info: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border border-sky-500/25',
  };

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors',
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
