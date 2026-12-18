import ventureBidMark from '@/assets/venturebid-mark.svg';

export function Brand() {
  return (
    <span className="inline-flex shrink-0 items-center gap-2 text-lg font-bold tracking-[-0.045em] text-foreground">
      <img src={ventureBidMark} alt="" width="36" height="36" className="size-9 shrink-0" />
      <span>
        Venture<span className="text-deep">Bid</span>
      </span>
    </span>
  );
}
