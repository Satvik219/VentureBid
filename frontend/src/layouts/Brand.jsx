import { MoveUpRight } from 'lucide-react';

export function Brand() {
  return (
    <span className="inline-flex items-center gap-2.5 font-bold tracking-tight">
      <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
        <MoveUpRight size={21} aria-hidden="true" />
      </span>
      VentureBid
    </span>
  );
}
