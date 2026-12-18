import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const variants = cva(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60',
  {
    variants: {
      variant: {
        default:
          'border-0 bg-[linear-gradient(110deg,#6d28d9,#a21caf_55%,#ec4899)] text-white shadow-md shadow-violet-900/15 hover:shadow-lg',
        outline: 'border border-border bg-card text-foreground hover:bg-muted',
        lavender: 'border border-muted bg-muted text-deep hover:border-primary',
        black: 'border border-charcoal bg-charcoal text-white hover:bg-foreground',
        secondary: 'border border-white/25 bg-white text-deep hover:bg-violet-50',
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
