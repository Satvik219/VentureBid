import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const variants = cva(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60',
  {
    variants: {
      variant: {
        default:
          'border border-primary bg-primary text-white hover:border-primary-hover hover:bg-primary-hover',
        outline: 'border border-border bg-card text-foreground hover:bg-muted',
        lavender: 'border border-muted bg-muted text-deep hover:border-primary',
        black: 'border border-charcoal bg-charcoal text-white hover:bg-foreground',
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
