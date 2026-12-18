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
import { errorMessage } from '@/services/api';

export function ExplorePage() {
  const [params, setParams] = useSearchParams();
  const [reset, setReset] = useState(0);
  const { data, loading, error, retry } = useResource(`/startups?${params}`);

  function apply(next) {
    setReset((value) => value + 1);
    setParams(next);
  }

  return (
    <main className="site-container py-8 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Explore Startups</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Browse public listings and see what founders are building.
      </p>
      <div className="mt-6">
        <SearchFilters key={`${params}:${reset}`} params={params} onChange={apply} />
      </div>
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
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {data.startups.map((startup) => (
                      <StartupCard key={startup.id} startup={startup} />
                    ))}
                  </div>
                </>
              ) : (
                <EmptyState
                  title={
                    params.has('campaign') ? 'Campaign listings are planned' : 'No startups found'
                  }
                  action={
                    params.size > 0 && (
                      <Button variant="outline" onClick={() => apply(new URLSearchParams())}>
                        Clear filters
                      </Button>
                    )
                  }
                >
                  {params.has('campaign')
                    ? 'Funding, partnership, and acquisition campaigns will appear here once they launch.'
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
