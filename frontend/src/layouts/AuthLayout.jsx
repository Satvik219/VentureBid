import { ArrowUpRight } from 'lucide-react';
import { Brand } from './Brand';

export function AuthLayout({ children }) {
  return (
    <main className="auth-layout">
      <aside className="brand-panel">
        <Brand />
        <div className="brand-copy">
          <ArrowUpRight
            className="mb-6 text-primary"
            size={35}
            strokeWidth={1.3}
            aria-hidden="true"
          />
          <p className="text-4xl font-semibold leading-[1.05] tracking-tight md:text-5xl xl:text-6xl">
            Where innovation
            <br />
            meets opportunity.
          </p>
          <p className="mt-5 max-w-xs text-base text-muted-foreground">
            A marketplace for startup funding, partnerships, and acquisitions.
          </p>
        </div>
      </aside>
      <section className="auth-content">{children}</section>
    </main>
  );
}
