import { MoveUpRight } from 'lucide-react';

export function Brand() {
  return (
    <span className="inline-flex shrink-0 items-center gap-2.5 text-lg font-bold tracking-[-0.055em] text-foreground">
      <span className="grid size-8 place-items-center rounded-[7px] bg-primary text-white">
        <MoveUpRight size={17} aria-hidden="true" />
      </span>
      VentureBid
    </span>
  );
}
