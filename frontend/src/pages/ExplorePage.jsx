// URL me search state rehti hai taaki filters share aur back navigation se
// restore ho sakein. Har nayi search previous page se start nahi karti.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/MarketStates';
import { SearchFilters } from '@/components/SearchFilters';
import { StartupCard } from '@/components/StartupCard';
import { Pagination } from '@/components/Pagination';
import { Button } from '@/components/ui/button';
import { useResource } from '@/hooks/use-resource';
import { errorMessage, publicRequest } from '@/services/api';

const requestSemanticSearch = (path, options) =>
  publicRequest(path, { ...options, timeout: 60_000 });

export function ExplorePage() {
  const [params, setParams] = useSearchParams();
  const [reset, setReset] = useState(0);
  const { data, loading, error, retry } = useResource(
    `/startups?${params}`,
    params.get('semantic') === '1' ? requestSemanticSearch : publicRequest,
  );

  function apply(next) {
    setReset((value) => value + 1);
    setParams(next);
  }

  return (
    <main className="site-container py-8 sm:py-12">
      <div className="rounded-[1.5rem] bg-gradient-to-br from-violet-100 via-fuchsia-50 to-cyan-50 px-6 py-8 sm:px-10 sm:py-10">
        <span className="section-kicker">The marketplace</span>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
          Explore <span className="gradient-text">Startups</span>
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Browse public listings and see what founders are building.
        </p>
      </div>
      <div className="mt-6">
        <SearchFilters key={`${params}:${reset}`} params={params} onChange={apply} />
      </div>
      {params.size > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2" aria-label="Active filters">
          {Array.from(params.entries())
            .filter(([key]) => !['page', 'limit'].includes(key))
            .map(([key, value]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.delete(key);
                  next.delete('page');
                  apply(next);
                }}
                className="rounded-full border border-violet-200 bg-white px-3 py-1.5 text-xs font-medium text-deep hover:border-primary"
              >
                {key === 'q' ? `Search: ${value}` : `${key}: ${value}`}{' '}
                <span aria-hidden="true" className="ml-1 text-primary">
                  ×
                </span>
                <span className="sr-only">Remove {key} filter</span>
              </button>
            ))}
          <button
            type="button"
            className="rounded-lg border border-violet-200 bg-white px-2 py-1.5 text-xs font-semibold text-primary hover:bg-violet-50"
            onClick={() => apply(new URLSearchParams())}
          >
            Clear all
          </button>
        </div>
      )}
      <div className="mt-6">
        {loading ? (
          <LoadingSkeleton />
        ) : error ? (
          <ErrorState message={errorMessage(error, 'Try again in a moment.')} retry={retry} />
        ) : (
          data && (
            <>
              {data.startups.length ? (
                <>
                  <p className="mb-3 text-sm font-medium text-muted-foreground" role="status">
                    {data.total} {data.total === 1 ? 'startup' : 'startups'}
                  </p>
                  <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {data.startups.map((startup) => (
                      <StartupCard key={startup.id} startup={startup} />
                    ))}
                  </div>
                </>
              ) : (
                <EmptyState
                  title={params.has('campaign') ? 'No campaigns found' : 'No startups found'}
                  action={
                    params.size > 0 && (
                      <Button variant="outline" onClick={() => apply(new URLSearchParams())}>
                        Clear filters
                      </Button>
                    )
                  }
                >
                  {params.has('campaign')
                    ? 'Try another campaign type or clear the filter to browse all startups.'
                    : 'Try different keywords or clear your filters to see more listings.'}
                </EmptyState>
              )}
              <Pagination path="/explore" params={params} {...data} />
            </>
          )
        )}
      </div>
    </main>
  );
}
