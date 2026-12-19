import { Pencil } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { ErrorState, LoadingSkeleton } from '@/components/MarketStates';
import { StartupContent } from '@/components/StartupContent';
import { StartupDataRoom } from '@/components/StartupDataRoom';
import { WatchButton } from '@/components/Watchlist';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { useResource } from '@/hooks/use-resource';
import { publicRequest } from '@/services/api';

export function StartupDetailsPage({ preview = false }) {
  const { startupId } = useParams();
  const { request } = useAuth();
  const { data, error, loading, retry } = useResource(
    `/startups/${startupId}${preview ? '/preview' : ''}`,
    preview ? request : publicRequest,
  );
  return (
    <main className="site-container py-7 sm:py-9">
      {preview && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-muted p-3 text-deep">
          <p className="text-sm">Founder preview · Only you can open this preview link.</p>
          {data?.startup && data.startup.status !== 'ARCHIVED' && (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link to={`/dashboard/startups/${startupId}/edit`}>
                  <Pencil size={15} aria-hidden="true" />
                  Edit startup
                </Link>
              </Button>
              {data.startup.status === 'PUBLISHED' && (
                <Button asChild>
                  <Link to={`/startups/${startupId}/campaigns/new`}>Create a campaign</Link>
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {loading ? (
        <LoadingSkeleton count={1} />
      ) : error ? (
        <ErrorState
          title={
            error.response?.status === 404 ? 'Startup not found' : 'Could not load this startup'
          }
          message={
            error.response?.status === 404
              ? 'This listing is unavailable or private.'
              : 'Try again in a moment.'
          }
          retry={error.response?.status !== 404 ? retry : undefined}
        />
      ) : (
        data && (
          <>
            {!preview && (
              <div className="mb-3 flex justify-end">
                <WatchButton startupId={data.startup.id} />
              </div>
            )}
            <StartupContent startup={data.startup} />
            {(!data.startup.isDemoPreview || data.startup.demoDataRoomEnabled) && (
              <StartupDataRoom startupId={data.startup.id} />
            )}
          </>
        )
      )}
    </main>
  );
}
