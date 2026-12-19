import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const variants = cva(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60',
  {
    variants: {
      variant: {
        default: 'border border-violet-200 bg-white text-deep hover:bg-violet-50',
        primary: 'border-0 bg-primary text-white hover:bg-primary-hover',
        solid: 'border-0 bg-primary text-white hover:bg-primary-hover',
        search:
          'border border-primary bg-primary text-white hover:border-primary-hover hover:bg-primary-hover',
        white: 'border border-violet-200 bg-white text-deep hover:bg-violet-50',
        outline: 'border border-violet-200 bg-white text-deep hover:bg-violet-50',
        lavender: 'border border-violet-200 bg-muted text-deep hover:bg-violet-200',
        black: 'border border-charcoal bg-charcoal text-white hover:bg-foreground',
        secondary: 'border border-violet-200 bg-white text-deep hover:bg-violet-50',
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
