import { SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function LoadingSkeleton({ count = 3 }) {
  return (
    <div
      role="status"
      aria-label="Loading startups"
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="rounded-lg border border-border bg-white p-4"
        >
          <div className="h-24 rounded bg-muted" />
          <div className="mt-4 h-4 w-2/3 rounded bg-muted" />
          <div className="mt-3 h-3 w-full rounded bg-background" />
          <div className="mt-2 h-3 w-4/5 rounded bg-background" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <section className="rounded-lg border border-border bg-white p-7">
      <SearchX size={22} className="mb-3 text-primary" aria-hidden="true" />
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{children}</p>
      {action && <div className="mt-4">{action}</div>}
    </section>
  );
}

export function ErrorState({ title = 'Could not load this page', message, retry }) {
  return (
    <section role="alert" className="rounded-lg border border-border bg-white p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      {message && <p className="mt-1 text-sm text-muted-foreground">{message}</p>}
      {retry && (
        <Button className="mt-4" onClick={retry}>
          Try again
        </Button>
      )}
    </section>
  );
}
