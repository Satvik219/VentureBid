import ventureBidMark from '@/assets/venturebid-mark.svg';

export function Brand() {
  return (
    <span className="inline-flex shrink-0 items-center gap-2.5 text-lg font-bold tracking-[-0.055em] text-foreground">
      <img src={ventureBidMark} alt="" width="32" height="32" className="size-8 shrink-0" />
      <span>
        Venture<span className="text-deep">Bid</span>
      </span>
    </span>
  );
}
