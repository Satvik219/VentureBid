import { ArrowUpRight } from 'lucide-react';

export function AuthLayout({ children }) {
  return (
    <main className="auth-layout">
      <aside className="brand-panel">
        <ArrowUpRight className="mb-5" size={26} strokeWidth={1.7} aria-hidden="true" />
        <p className="max-w-lg text-3xl font-semibold leading-tight tracking-tight lg:text-4xl">
          Where innovation meets opportunity.
        </p>
        <p className="mt-4 max-w-sm text-sm leading-6 text-white">
          Explore startups or manage your own listing from one VentureBid account.
        </p>
      </aside>
      <section className="auth-content">{children}</section>
    </main>
  );
}
