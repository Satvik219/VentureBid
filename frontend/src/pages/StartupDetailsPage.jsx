import { ArrowLeft, Pencil } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { ErrorState, LoadingSkeleton } from '@/components/MarketStates';
import { StartupContent } from '@/components/StartupContent';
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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          to={preview ? '/dashboard/startups' : '/explore'}
          className="text-link inline-flex items-center gap-1.5 text-sm"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          {preview ? 'My Startups' : 'Explore Startups'}
        </Link>
        {preview && data?.startup.status !== 'ARCHIVED' && data?.startup && (
          <Button asChild variant="outline">
            <Link to={`/dashboard/startups/${startupId}/edit`}>
              <Pencil size={15} aria-hidden="true" />
              Edit startup
            </Link>
          </Button>
        )}
      </div>
      {preview && (
        <p className="mb-4 rounded-md bg-muted p-3 text-sm text-deep">
          Founder preview · Only you can open this preview link.
        </p>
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
        data && <StartupContent startup={data.startup} />
      )}
    </main>
  );
}
