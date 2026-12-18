import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const variants = cva(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60',
  {
    variants: {
      variant: {
        default:
          'border-0 bg-[linear-gradient(110deg,#6d28d9,#a21caf_55%,#ec4899)] text-white shadow-sm shadow-violet-900/15 hover:shadow-md',
        primary:
          'border-0 bg-[linear-gradient(110deg,#6d28d9,#a21caf_55%,#ec4899)] text-white shadow-sm shadow-violet-900/15 hover:shadow-md',
        search: 'border border-[#5b21b6] bg-[#5b21b6] text-white hover:border-[#4c1d95] hover:bg-[#4c1d95]',
        white: 'border border-violet-200 bg-white text-deep hover:bg-violet-50',
        outline:
          'border-0 bg-[linear-gradient(110deg,#6d28d9,#a21caf_55%,#ec4899)] text-white shadow-sm shadow-violet-900/15 hover:shadow-md',
        lavender:
          'border-0 bg-[linear-gradient(110deg,#6d28d9,#a21caf_55%,#ec4899)] text-white shadow-sm shadow-violet-900/15 hover:shadow-md',
        black:
          'border-0 bg-[linear-gradient(110deg,#6d28d9,#a21caf_55%,#ec4899)] text-white shadow-sm shadow-violet-900/15 hover:shadow-md',
        secondary:
          'border-0 bg-[linear-gradient(110deg,#6d28d9,#a21caf_55%,#ec4899)] text-white shadow-sm shadow-violet-900/15 hover:shadow-md',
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
