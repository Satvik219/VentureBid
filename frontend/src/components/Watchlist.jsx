// Shared watchlist state ek hi authenticated API read se card aur dashboard ko sync karti hai.
import { useContext, useState } from 'react';
import { Bookmark } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { WatchlistContext } from '@/context/WatchlistContext';
import { useAuth } from '@/hooks/use-auth';
import { useResource } from '@/hooks/use-resource';
import { errorMessage } from '@/services/api';

export function WatchlistProvider({ children }) {
  const { status, request, user } = useAuth();
  const resource = useResource(status === 'authenticated' ? '/watchlist' : null, request, {
    sessionKey: user?.id,
  });
  return <WatchlistContext.Provider value={resource}>{children}</WatchlistContext.Provider>;
}

export function WatchButton({ startupId, campaignId, compact = false }) {
  const { status, request } = useAuth();
  const { pathname } = useLocation();
  const resource = useContext(WatchlistContext);
  const [busy, setBusy] = useState(false);
  const saved = resource?.data?.items.find((item) =>
    campaignId ? item.campaignId === campaignId : item.startupId === startupId,
  );
  const label = saved ? 'Remove from watchlist' : 'Save to watchlist';
  if (status !== 'authenticated')
    return (
      <Button asChild variant="outline" size="sm" aria-label={label}>
        <Link to="/login" state={{ from: pathname }}>
          <Bookmark size={16} />
          {!compact && 'Save'}
        </Link>
      </Button>
    );
  async function toggle() {
    setBusy(true);
    try {
      if (saved) await request(`/watchlist/${saved.id}`, { method: 'DELETE' });
      else
        await request('/watchlist', {
          method: 'POST',
          data: campaignId ? { campaignId } : { startupId },
        });
      resource?.retry();
    } catch (error) {
      toast.error(errorMessage(error, 'Could not update the watchlist.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={toggle}
      disabled={busy || resource?.loading}
      aria-label={label}
      aria-pressed={Boolean(saved)}
    >
      <Bookmark size={16} fill={saved ? 'currentColor' : 'none'} />
      {!compact && (saved ? 'Saved' : 'Save')}
    </Button>
  );
}

export function WatchlistSection() {
  const { data, error, loading, retry } = useContext(WatchlistContext);
  return (
    <section id="watchlist" className="card mt-6 scroll-mt-24">
      <h2 className="text-xl font-semibold">Watchlist</h2>
      {loading && <p role="status">Loading saved opportunities…</p>}
      {error && (
        <Button variant="outline" onClick={retry}>
          Retry watchlist
        </Button>
      )}
      {data && !data.items.length && (
        <p className="mt-2 text-sm text-muted-foreground">
          Save startups and campaigns to find them here.
        </p>
      )}
      <ul className="mt-3 divide-y divide-border">
        {data?.items.map((item) => {
          const campaign = item.campaign;
          const auction =
            campaign?.type === 'ACQUISITION' && campaign.sellingMode !== 'OPEN_MARKETPLACE';
          const href = campaign
            ? `/${auction ? 'auctions' : 'campaigns'}/${campaign.id}`
            : `/startups/${item.startup.id}`;
          return (
            <li key={item.id} className="flex items-center justify-between gap-3 py-2">
              <div>
                <Link className="text-link font-semibold" to={href}>
                  {campaign?.title ?? item.startup.name}
                </Link>
                {campaign && (
                  <p className="text-xs text-muted-foreground capitalize">
                    {campaign.status.toLowerCase().replaceAll('_', ' ')}
                  </p>
                )}
              </div>
              <WatchButton campaignId={item.campaignId} startupId={item.startupId} compact />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
