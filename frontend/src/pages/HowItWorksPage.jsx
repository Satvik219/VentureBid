import { ArrowRight, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { opportunityTypes } from '@/lib/marketplace';

export function HowItWorksPage() {
  return (
    <main className="site-container max-w-4xl py-9 sm:py-12">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">How It Works</h1>
      <p className="mt-3 text-base leading-7 text-muted-foreground">
        Founders can publish a startup and visitors can explore public profiles today. The
        marketplace will add campaigns and document tools in later phases.
      </p>
      <div className="mt-7 flex flex-wrap gap-2">
        <Button asChild>
          <Link to="/explore">
            Explore Startups <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/startups/new">List Your Startup</Link>
        </Button>
      </div>
      <div className="mt-8 space-y-4">
        {opportunityTypes.map(({ id, title, explanation, icon: Icon, surface }) => (
          <section key={id} id={id} className="card">
            <h2 className="flex items-center gap-2 text-xl font-semibold">
              <span
                className={`grid size-9 shrink-0 place-items-center rounded-md text-deep ${surface}`}
              >
                <Icon size={20} aria-hidden="true" />
              </span>
              {title}
            </h2>
            <p className="mt-3 text-sm leading-7 text-charcoal">{explanation}</p>
          </section>
        ))}
        <section
          id="ask-this-startup"
          className="rounded-lg border border-border bg-accent-rose p-5 sm:p-6"
        >
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <FileText size={20} className="text-primary" aria-hidden="true" />
            Ask This Startup
          </h2>
          <p className="mt-3 text-sm leading-7 text-charcoal">
            Founders will be able to share documents through a private data room. Approved viewers
            will be able to ask questions and see answers grounded in those materials.
          </p>
        </section>
        <p className="rounded-md bg-muted p-4 text-sm leading-6 text-deep">
          Offers are non-binding. Auctions and settlements are simulations. Payments and ownership
          transfers are outside this portfolio project’s scope.
        </p>
      </div>
    </main>
  );
}
