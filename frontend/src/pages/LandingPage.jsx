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
      <section className="hero-surface relative overflow-hidden border-b border-border">
        <div className="site-container grid items-center gap-8 py-12 md:grid-cols-[1.02fr_1fr] md:py-16 lg:gap-14 lg:py-20">
          <div className="min-w-0">
            <span className="section-kicker">Startup marketplace</span>
            <h1 className="mt-4 max-w-xl text-[2.6rem] font-semibold leading-[1.04] tracking-[-0.06em] sm:text-[3.4rem] lg:text-[4rem]">
              Great ideas deserve their <span className="gradient-text">next opportunity.</span>
            </h1>
            <p className="mt-5 max-w-md text-[15px] leading-7 text-charcoal sm:text-base">
              Discover startups, learn what their founders are building, and find opportunities in
              funding, partnerships, and acquisitions.
            </p>
            <form
              onSubmit={search}
              role="search"
              aria-label="Startup discovery"
              className="mt-7 flex max-w-xl flex-wrap gap-2 rounded-2xl border border-violet-200 bg-white/80 p-2 shadow-xl shadow-violet-900/10 backdrop-blur sm:flex-nowrap"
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
                  className="field !border-transparent !bg-transparent !pl-9 !text-base"
                />
              </label>
              <Button type="submit" variant="search">
                Search
              </Button>
            </form>
            <Button asChild variant="primary" className="mt-3">
              <Link to="/startups/new">
                List Your Startup <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            </Button>
            <div className="mt-4 flex flex-wrap gap-2" aria-label="Popular categories">
              {[
                ['Fintech', 'FINTECH'],
                ['EdTech', 'EDUCATION'],
                ['Climate', 'CLIMATE'],
                ['SaaS', 'SOFTWARE'],
                ['Health', 'HEALTH'],
              ].map(([category, industry]) => (
                <Link
                  key={category}
                  to={`/explore?industry=${industry}`}
                  className="rounded-full border border-violet-200 bg-white/75 px-3 py-1.5 text-xs font-semibold text-deep transition hover:border-primary hover:text-primary"
                >
                  {category}
                </Link>
              ))}
            </div>
          </div>
          <figure className="relative min-w-0 overflow-hidden rounded-2xl">
            <img
              src={heroImage}
              alt="Two founders discussing their work at a studio table"
              width="1200"
              height="800"
              fetchPriority="high"
              className="h-[260px] w-full rounded-2xl object-cover sm:h-[340px] lg:h-[410px]"
            />
          </figure>
        </div>
      </section>

      <section className="border-b border-border bg-white">
        <div className="site-container flex flex-wrap items-center justify-center gap-x-12 gap-y-3 py-6 text-sm font-medium text-muted-foreground sm:py-8">
          <span>Funding opportunities</span>
          <span>Strategic partnerships</span>
          <span>Startup acquisitions</span>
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

      <section className="border-y border-border bg-gradient-to-br from-fuchsia-50 via-white to-cyan-50">
        <div className="site-container py-12 sm:py-16">
          <div className="mb-5">
            <h2 className="text-[1.65rem] font-semibold tracking-tight">
              Marketplace opportunities
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Explore live funding, partnership, and acquisition campaigns.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {opportunityTypes.map((category) => (
              <CampaignCard key={category.id} category={category} />
            ))}
          </div>
        </div>
      </section>

      <section className="site-container grid gap-6 py-12 md:grid-cols-[1.1fr_0.9fr] sm:py-16">
        <div>
          <h2 className="text-[1.65rem] font-semibold tracking-tight">How VentureBid works</h2>
          <dl className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="flex items-center gap-2 font-semibold">
                <span className="grid size-8 place-items-center rounded-xl bg-violet-100 text-primary">
                  1
                </span>
                Founders publish a profile
              </dt>
              <dd className="mt-1 leading-6 text-muted-foreground">
                Explain the problem, show the product, and share the traction you choose to make
                public.
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-2 font-semibold">
                <span className="grid size-8 place-items-center rounded-xl bg-cyan-100 text-cyan-800">
                  2
                </span>
                People find relevant teams
              </dt>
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
        <div className="rounded-2xl border border-fuchsia-100 bg-gradient-to-br from-fuchsia-50 to-violet-100 p-6 sm:p-7">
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
      <section className="relative overflow-hidden bg-gradient-to-br from-deep via-[#312e81] to-[#6d28d9] py-12 text-white sm:py-16">
        <div className="site-container flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.18em] text-fuchsia-200">
              Your next chapter starts here
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight">
              Bring your big idea into view.
            </h2>
            <p className="mt-2 text-sm text-violet-100">
              Create a profile and meet the people who can help it grow.
            </p>
          </div>
          <Button asChild variant="white">
            <Link to="/startups/new">
              List Your Startup <ArrowRight size={16} />
            </Link>
          </Button>
        </div>
      </section>
    </main>
  );
}
