import ventureBidLogo from '@/assets/venturebid-logo.svg';

export function Brand({ inverse = false }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-2 text-lg font-bold tracking-[-0.045em] ${inverse ? 'text-white' : 'text-foreground'}`}
    >
      <img src={ventureBidLogo} alt="" width="36" height="36" className="size-9 shrink-0" />
      <span>
        Venture<span className={inverse ? 'text-violet-500' : 'text-violet-700'}>Bid</span>
      </span>
    </span>
  );
}
