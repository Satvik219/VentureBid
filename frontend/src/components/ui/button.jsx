import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const variants = cva(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60',
  {
    variants: {
      variant: {
        default:
          'border border-[#e3daf8] bg-[#f0ebfb] text-[#4b347c] hover:border-[#d3c5f1] hover:bg-[#e9e1f8]',
        primary: 'border border-[#6d28d9] bg-[#6d28d9] text-white hover:border-[#5b21b6] hover:bg-[#5b21b6]',
        search: 'border border-[#5b21b6] bg-[#5b21b6] text-white hover:border-[#4c1d95] hover:bg-[#4c1d95]',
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
