// Dashboard lists current user's records only. All navigation reuses canonical campaign and auction URLs.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/MarketStates';
import { WatchlistSection } from '@/components/Watchlist';
import { useAuth } from '@/hooks/use-auth';
import { useResource } from '@/hooks/use-resource';
import { money } from '@/lib/acquisition-marketplace';

const stats = {
  startups: 'Startups created',
  activeCampaigns: 'Active campaigns',
  fundingReceived: 'Funding proposals received',
  partnershipReceived: 'Partnership proposals received',
  offersReceived: 'Acquisition offers received',
  activeBids: 'Bids in active auctions',
  proxySettings: 'Active proxy settings',
  selectedCampaigns: 'Founder selections',
  saved: 'Saved opportunities',
};
const sections = [
  ['my-campaigns', 'My Campaigns'],
  ['my-proposals', 'My Proposals'],
  ['my-bids', 'My Acquisition Bids'],
  ['my-active-auctions', 'My Active Auctions'],
  ['my-proxy-bids', 'My Automatic Bids'],
  ['selected-deals', 'Selected Deals'],
];
const text = (status) => status?.toLowerCase().replaceAll('_', ' ');
const href = (campaign) =>
  `/${campaign.sellingMode && campaign.sellingMode !== 'OPEN_MARKETPLACE' && campaign.status !== 'DRAFT' ? 'auctions' : 'campaigns'}/${campaign.id}`;

export function DashboardActivity() {
  const { request } = useAuth();
  const [section, setSection] = useState('my-campaigns');
  const [mode, setMode] = useState('');
  const overview = useResource('/dashboard/overview', request);
  const activity = useResource(`/dashboard/${section}`, request);
  const discovered = useResource('/startups?limit=3');
  const refreshOverview = overview.retry;
  const refreshActivity = activity.retry;
  useEffect(() => {
    const refresh = () => {
      refreshOverview();
      refreshActivity();
    };
    window.addEventListener('venturebid:activity', refresh);
    return () => window.removeEventListener('venturebid:activity', refresh);
  }, [refreshOverview, refreshActivity]);
  const data = activity.data?.data;
  const listings =
    section === 'my-campaigns' && Array.isArray(data) && mode
      ? data.filter((row) => row.sellingMode === mode || row.type === mode)
      : data;
  return (
    <>
      <section className="mt-8">
        <h2 className="text-xl font-semibold">Marketplace activity</h2>
        {overview.loading && <p role="status">Loading activity…</p>}
        {overview.error && (
          <ErrorState message="Could not load dashboard statistics." retry={overview.retry} />
        )}
        {overview.data && (
          <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {Object.entries(stats).map(([key, label]) => (
              <div key={key} className="rounded-lg border border-border bg-white p-3">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-xl font-semibold tabular-nums">
                  {overview.data.data.counts[key]}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>
      <section className="card mt-6">
        <div aria-label="Marketplace activity sections" className="flex flex-wrap gap-2">
          {sections.map(([id, label]) => (
            <Button
              key={id}
              variant={id === section ? 'primary' : 'outline'}
              size="sm"
              aria-pressed={id === section}
              onClick={() => setSection(id)}
            >
              {label}
            </Button>
          ))}
          <Button variant="outline" size="sm" asChild>
            <Link to="/dashboard/acquisition-offers">My Acquisition Offers</Link>
          </Button>
        </div>
        {section === 'my-campaigns' && (
          <label className="mt-4 block text-sm">
            Campaign type or selling mode
            <select
              className="field mt-1 max-w-xs"
              value={mode}
              onChange={(event) => setMode(event.target.value)}
            >
              {[
                ['', 'All campaigns'],
                ['FUNDING', 'Funding'],
                ['PARTNERSHIP', 'Partnerships'],
                ['LIVE_NOW', 'Live Now'],
                ['SCHEDULED_AUCTION', 'Scheduled Auction'],
                ['OPEN_MARKETPLACE', 'Open Marketplace'],
              ].map(([id, label]) => (
                <option key={label} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {activity.loading && (
          <p className="mt-2 text-sm" role="status">
            Loading activity…
          </p>
        )}
        {activity.error && (
          <ErrorState message="Could not load dashboard activity." retry={activity.retry} />
        )}
        {data && section === 'my-proposals' && (
          <>
            <h3 className="mt-4 font-semibold">My Funding Proposals</h3>
            <Rows items={data.funding} />
            <h3 className="mt-4 font-semibold">My Partnership Proposals</h3>
            <Rows items={data.partnerships} />
          </>
        )}
        {Array.isArray(listings) && <Rows items={listings} />}
        {section === 'selected-deals' && (
          <p className="mt-2 text-sm text-muted-foreground">
            Selections are non-binding. Acquisition results represent prospective buyers.
          </p>
        )}
      </section>
      {overview.data && (
        <section className="card mt-6">
          <h2 className="text-xl font-semibold">Data Room activity</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            {[
              [overview.data.data.accessRequests, 'Requests received'],
              [overview.data.data.myAccess, 'Your requests'],
              [overview.data.data.documents, 'Documents'],
            ].map(([rows, label]) => (
              <div key={label}>
                <h3 className="text-sm font-semibold">{label}</h3>
                {rows.length ? (
                  <ul className="mt-1 space-y-2">
                    {rows.map((row) => (
                      <li key={row.id} className="text-sm">
                        <Link className="text-link" to={`/startups/${row.startup.id}`}>
                          {row.name ?? row.user?.name ?? row.startup.name}
                        </Link>
                        <span className="ml-1 capitalize text-muted-foreground">
                          {text(row.status)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">Nothing to show yet.</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
      <WatchlistSection />
      {discovered.data?.startups.length > 0 && (
        <section className="card mt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">Recently published startups</h2>
            <Link className="text-link text-sm" to="/explore">
              Explore all startups
            </Link>
          </div>
          <ul className="mt-2 divide-y divide-border">
            {discovered.data.startups.map((startup) => (
              <li key={startup.id} className="py-2">
                <Link className="text-link font-semibold" to={`/startups/${startup.id}`}>
                  {startup.name}
                </Link>
                <p className="text-sm text-muted-foreground">{startup.tagline}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Rows({ items }) {
  if (!items.length)
    return <p className="mt-2 text-sm text-muted-foreground">Nothing to show yet.</p>;
  return (
    <ul className="mt-2 divide-y divide-border">
      {items.map((row) => {
        const campaign = row.campaign ?? row;
        return (
          <li
            key={row.id}
            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm"
          >
            <Link className="text-link" to={href(campaign)}>
              {campaign.title}
            </Link>
            <span className="capitalize text-muted-foreground">
              {row.maximumPaise
                ? `Private maximum ${money(row.maximumPaise)}${row.incrementPaise ? ` · Increment ${money(row.incrementPaise)}` : ''}${row.isLeading ? ' · Leading' : row.limitReached ? ' · Limit reached' : ''}`
                : row.amountPaise
                  ? `${money(row.amountPaise)} · ${row.source === 'PROXY' ? 'Automatic' : 'Manual'}`
                  : row.investmentPaise
                    ? `${money(row.investmentPaise)} proposed · ${text(row.status)}`
                    : text(row.status)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
