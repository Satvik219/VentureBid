import { ArrowRight, ArrowUpRight, FileText, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import heroImage from '@/assets/marketplace-hero.webp';
import { CampaignCard } from '@/components/CampaignCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/MarketStates';
import { StartupCard } from '@/components/StartupCard';
import { Button } from '@/components/ui/button';
import { useResource } from '@/hooks/use-resource';
import { opportunityTypes } from '@/lib/marketplace';

export function LandingPage() {
  const navigate = useNavigate();
  const featured = useResource('/startups?limit=3');

  function search(event) {
    event.preventDefault();
    const query = new FormData(event.currentTarget).get('q').trim();
    navigate(
      query ? `/explore?${new URLSearchParams({ q: query, sort: 'relevance' })}` : '/explore',
    );
  }

  return (
    <main>
      <section className="border-b border-border bg-accent-blue">
        <div className="site-container grid items-center gap-8 py-10 md:grid-cols-[1.02fr_1fr] md:py-14 lg:gap-14 lg:py-16">
          <div className="min-w-0">
            <h1 className="max-w-xl text-[2.25rem] font-semibold leading-[1.08] tracking-[-0.06em] sm:text-[2.9rem] lg:text-[3.4rem]">
              Great ideas deserve their <span className="text-primary">next opportunity.</span>
            </h1>
            <p className="mt-5 max-w-md text-[15px] leading-7 text-charcoal sm:text-base">
              Discover startups, learn what their founders are building, and find opportunities in
              funding, partnerships, and acquisitions.
            </p>
            <form
              onSubmit={search}
              role="search"
              aria-label="Startup discovery"
              className="mt-6 flex max-w-md flex-wrap gap-2 sm:flex-nowrap"
            >
              <label className="relative min-w-[10rem] flex-1">
                <span className="sr-only">Search startups</span>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  size={17}
                  aria-hidden="true"
                />
                <input
                  name="q"
                  type="search"
                  maxLength={100}
                  placeholder="Name, industry or idea"
                  className="field !pl-9"
                />
              </label>
              <Button type="submit">Search</Button>
            </form>
            <Button asChild className="mt-3">
              <Link to="/startups/new">
                List Your Startup <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            </Button>
          </div>
          <figure className="min-w-0 rounded-lg border border-white bg-accent-rose p-1.5">
            <img
              src={heroImage}
              alt="Two founders discussing their work at a studio table"
              width="1200"
              height="800"
              fetchPriority="high"
              className="h-[230px] w-full rounded-md object-cover sm:h-[300px] lg:h-[355px]"
            />
          </figure>
        </div>
      </section>

      <section className="site-container py-9 sm:py-11">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[1.65rem] font-semibold tracking-tight">Featured startups</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Recently published founder listings.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link to="/explore">
              Explore all startups <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </Button>
        </div>
        {featured.loading ? (
          <LoadingSkeleton />
        ) : featured.error ? (
          <ErrorState title="Could not load featured startups" retry={featured.retry} />
        ) : featured.data?.startups.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featured.data.startups.map((startup) => (
              <StartupCard key={startup.id} startup={startup} />
            ))}
          </div>
        ) : (
          <EmptyState
            title="The marketplace is open for new listings"
            action={
              <Button asChild variant="lavender">
                <Link to="/startups/new">Create a startup listing</Link>
              </Button>
            }
          >
            New public listings will appear here as founders publish them.
          </EmptyState>
        )}
      </section>

      <section className="border-y border-border bg-white">
        <div className="site-container py-9 sm:py-11">
          <div className="mb-5">
            <h2 className="text-[1.65rem] font-semibold tracking-tight">
              Marketplace opportunities
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Funding, partnership, and acquisition campaigns are planned for later phases.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {opportunityTypes.map((category) => (
              <CampaignCard key={category.id} category={category} />
            ))}
          </div>
        </div>
      </section>

      <section className="site-container grid gap-6 py-9 md:grid-cols-[1.1fr_0.9fr] sm:py-11">
        <div>
          <h2 className="text-[1.65rem] font-semibold tracking-tight">How VentureBid works</h2>
          <dl className="mt-4 space-y-4 text-sm">
            <div>
              <dt className="font-semibold">Founders publish a profile</dt>
              <dd className="mt-1 leading-6 text-muted-foreground">
                Explain the problem, show the product, and share the traction you choose to make
                public.
              </dd>
            </div>
            <div>
              <dt className="font-semibold">Investors and collaborators find relevant teams</dt>
              <dd className="mt-1 leading-6 text-muted-foreground">
                Browse by sector or stage and read the details behind a listing.
              </dd>
            </div>
          </dl>
          <Link
            className="text-link mt-5 inline-flex items-center gap-1.5 text-sm"
            to="/how-it-works"
          >
            Read how it works <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
        <div className="rounded-lg bg-accent-rose p-6 sm:p-7">
          <FileText size={23} className="text-primary" aria-hidden="true" />
          <h2 className="mt-3 text-xl font-semibold">Ask This Startup</h2>
          <p className="mt-2 text-sm leading-6 text-charcoal">
            A planned tool for asking questions about documents a founder has shared with you, such
            as a pitch deck or product brief.
          </p>
          <Link
            to="/how-it-works#ask-this-startup"
            className="text-link mt-4 inline-flex items-center gap-1.5 text-sm"
          >
            See how document access will work <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </main>
  );
}
