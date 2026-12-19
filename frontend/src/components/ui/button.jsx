import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const variants = cva(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60',
  {
    variants: {
      variant: {
        default: 'border border-border bg-card text-deep hover:bg-accent-blue',
        primary:
          'border-0 bg-linear-to-r from-primary via-secondary to-brand-pink text-white hover:from-primary-hover hover:via-primary hover:to-secondary',
        solid: 'border-0 bg-primary text-white hover:bg-primary-hover',
        search:
          'border border-deep bg-deep text-white hover:border-primary-hover hover:bg-primary-hover',
        white: 'border border-border bg-card text-deep hover:bg-accent-blue',
        outline: 'border border-border bg-card text-deep hover:bg-accent-blue',
        lavender: 'border border-border bg-muted text-deep hover:bg-accent-rose',
        black: 'border border-charcoal bg-charcoal text-white hover:bg-foreground',
        secondary: 'border border-border bg-card text-deep hover:bg-accent-blue',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export function Button({ className, variant, asChild, type = 'button', ...props }) {
  const Component = asChild ? Slot : 'button';
  return (
    <Component
      className={cn(variants({ variant }), className)}
      {...(!asChild && { type })}
      {...props}
    />
  );
}
