import { ArrowUpRight, CheckCircle2 } from 'lucide-react';

export function AuthLayout({ children }) {
  return (
    <main className="auth-layout">
      <aside className="brand-panel">
        <span className="mb-7 grid size-12 place-items-center rounded-2xl border border-white/25 bg-white/10"><ArrowUpRight size={25} strokeWidth={1.7} aria-hidden="true" /></span>
        <p className="max-w-lg text-3xl font-semibold leading-tight tracking-tight lg:text-4xl">
          Where innovation meets opportunity.
        </p>
        <p className="mt-4 max-w-sm text-sm leading-6 text-white">
          Explore startups or manage your own listing from one VentureBid account.
        </p>
        <ul className="mt-8 grid gap-4 text-sm text-indigo-100">{['Build a profile people remember','Discover relevant opportunities','Connect with ambitious teams'].map((benefit)=><li key={benefit} className="flex items-center gap-3"><CheckCircle2 size={18} className="text-emerald-300"/>{benefit}</li>)}</ul>
        <blockquote className="mt-10 max-w-sm border-l-2 border-fuchsia-300 pl-4 text-sm italic leading-6 text-indigo-100">“The best opportunities start with being seen by the right people.”</blockquote>
      </aside>
      <section className="auth-content">{children}</section>
    </main>
  );
}
