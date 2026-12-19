// Auction directory filters URL me rehte hain, aur countdown API clock se sync hota hai.
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Clock3, Gavel, UsersRound } from 'lucide-react';
import { io } from 'socket.io-client';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { ErrorState, EmptyState, LoadingSkeleton } from '@/components/MarketStates';
import { Pagination } from '@/components/Pagination';
import { StartupLogo } from '@/components/StartupCard';
import { WatchButton } from '@/components/Watchlist';
import { useResource } from '@/hooks/use-resource';
import { publicRequest, startupImageUrl } from '@/services/api';
import { money } from '@/lib/acquisition-marketplace';
import { rupeesToPaise } from '@/lib/acquisition-money';
import { ScheduledAuctionReminder } from '@/pages/AcquisitionMarketplace';
import { startupIndustries, startupStages } from '../../../shared/startup-options.js';

const sections = { live: 'Live Now', upcoming: 'Upcoming Auctions', closed: 'Recently Closed' };
const outcomes = {
  PROSPECTIVE_BUYER_SELECTED: 'Prospective buyer selected',
  CANCELLED: 'Cancelled',
  NO_BIDS: 'Closed without bids',
  RESERVE_NOT_MET: 'Reserve price not met',
};
const amounts = {
  startMin: 'Minimum starting price',
  startMax: 'Maximum starting price',
  bidMin: 'Minimum current bid',
  bidMax: 'Maximum current bid',
};

function AuctionCard({ auction, section }) {
  const { startup } = auction;
  const cover = startup.images.find(({ kind }) => kind === 'COVER');
  const [offset, setOffset] = useState(() => Date.now() - new Date(auction.serverTime).getTime());
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (section !== 'live') return undefined;
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(clock);
  }, [section]);
  useEffect(
    () => setOffset(Date.now() - new Date(auction.serverTime).getTime()),
    [auction.serverTime],
  );
  const left = Math.max(0, Math.ceil((new Date(auction.endsAt).getTime() - now + offset) / 1000));
  const duration =
    left >= 86_400
      ? `${Math.floor(left / 86_400)}d ${Math.floor(left / 3600) % 24}h`
      : `${Math.floor(left / 3600)}h ${Math.floor(left / 60) % 60}m ${left % 60}s`;
  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-white shadow-sm">
      {cover?.url && (
        <img
          src={startupImageUrl(cover.url)}
          alt=""
          className="h-32 w-full object-cover"
          loading="lazy"
        />
      )}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <header className="flex items-start gap-3">
          <StartupLogo startup={startup} className="size-11 shrink-0" />
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-lg font-semibold">{startup.name}</h2>
            {startup.isDemo && (
              <span className="text-xs font-semibold text-amber-900">DEMO · Fictional auction</span>
            )}
            <p className="text-xs text-muted-foreground">
              {[startupIndustries[startup.industry], startupStages[startup.stage]]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          {!auction.isDemoPreview && <WatchButton campaignId={auction.id} compact />}
        </header>
        <p className="line-clamp-2 text-sm text-muted-foreground">{startup.tagline}</p>
        <span
          className={`text-xs font-semibold ${section === 'closed' ? 'text-red-700' : 'text-primary'}`}
        >
          {section === 'closed'
            ? outcomes[auction.outcome]
            : section === 'upcoming'
              ? 'Upcoming auction'
              : left
                ? 'Live now'
                : 'Awaiting final result'}
        </span>
        <dl className="grid grid-cols-2 gap-2 rounded-lg bg-violet-50 p-3 text-sm">
          <div>
            <dt className="text-muted-foreground">Starting price</dt>
            <dd className="font-semibold">{money(auction.startingPricePaise)}</dd>
          </div>
          {section !== 'upcoming' && (
            <div>
              <dt className="text-muted-foreground">
                {startup.isDemo
                  ? 'Example bid'
                  : section === 'closed'
                    ? 'Final bid'
                    : 'Current bid'}
              </dt>
              <dd className="font-semibold">
                {auction.currentBidPaise ? money(auction.currentBidPaise) : 'No bids'}
              </dd>
            </div>
          )}
          {section === 'live' && (
            <>
              {!auction.isDemoPreview && (
                <div>
                  <dt className="text-muted-foreground">Next minimum</dt>
                  <dd className="font-semibold">{money(auction.minimumNextBidPaise)}</dd>
                </div>
              )}
              <div>
                <dt className="text-muted-foreground">Time left</dt>
                <dd className="font-semibold tabular-nums">{duration}</dd>
              </div>
            </>
          )}
          {section === 'upcoming' && (
            <div>
              <dt className="text-muted-foreground">Duration</dt>
              <dd className="font-semibold">{auction.durationMinutes} min</dd>
            </div>
          )}
        </dl>
        {section === 'upcoming' ? (
          <>
            <p className="flex items-center gap-2 text-sm">
              <Clock3 size={16} />
              {new Date(auction.startsAt).toLocaleString(undefined, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </p>
            {!auction.isDemoPreview && <ScheduledAuctionReminder campaign={auction} compact />}
          </>
        ) : (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>{auction.reserveMet ? 'Reserve met' : 'Reserve not met'}</span>
            <span>
              {auction.bidCount} {startup.isDemo ? 'demo bids' : 'accepted bids'}
            </span>
            {section === 'live' ? (
              <span className="inline-flex items-center gap-1">
                <UsersRound size={14} />
                {auction.participants} watching
              </span>
            ) : (
              <span>{new Date(auction.updatedAt).toLocaleDateString()}</span>
            )}
            {auction.prospectiveBuyer && (
              <p className="text-sm font-semibold">Prospective buyer: {auction.prospectiveBuyer}</p>
            )}
          </p>
        )}
        <Button variant="primary" className="mt-auto" asChild>
          <Link to={`/auctions/${auction.id}`}>
            {startup.isDemo
              ? 'View Demo Auction'
              : section === 'live' && left
                ? 'Enter Live Auction'
                : 'View Auction'}
          </Link>
        </Button>
      </div>
    </article>
  );
}

export function LiveAuctionsPage() {
  const [params, setParams] = useSearchParams();
  const { status, getAccessToken } = useAuth();
  const section = Object.hasOwn(sections, params.get('section')) ? params.get('section') : 'live';
  const query = new URLSearchParams(params);
  query.delete('section');
  const { data, loading, error, retry } = useResource(
    `/auctions/${section}?${query}`,
    publicRequest,
    { keepData: true },
  );
  const [invalid, setInvalid] = useState('');
  const joined = data?.auctions.map(({ id }) => id).join(',') ?? '';
  const currentVersions = useRef(new Map());
  currentVersions.current = new Map(data?.auctions.map(({ id, version }) => [id, version]));
  useEffect(() => {
    if (!joined || status !== 'authenticated') return undefined;
    const socket = io(import.meta.env.VITE_SOCKET_URL || window.location.origin, {
      auth: (callback) => callback({ accessToken: getAccessToken() }),
      withCredentials: true,
    });
    let timer;
    function schedule(event) {
      if (
        !currentVersions.current.has(event.campaignId) ||
        event.version < currentVersions.current.get(event.campaignId)
      )
        return;
      clearTimeout(timer);
      timer = setTimeout(retry, 250);
    }
    socket.on('connect', () => {
      for (const campaignId of joined.split(','))
        socket.emit('campaign:join', { campaignId, trackPresence: false });
    });
    for (const event of [
      'auction:bid-accepted',
      'auction:extended',
      'auction:closed',
      'auction:activated',
      'auction:participant-joined',
      'auction:participant-left',
    ])
      socket.on(event, schedule);
    return () => {
      clearTimeout(timer);
      socket.disconnect();
    };
  }, [joined, status, getAccessToken, retry]);
  useEffect(() => {
    const timer = setInterval(retry, section === 'closed' ? 45_000 : 15_000);
    return () => clearInterval(timer);
  }, [retry, section]);
  function filter(event) {
    event.preventDefault();
    const next = new URLSearchParams({ section });
    try {
      for (const [field, value] of new FormData(event.currentTarget))
        if (value) next.set(field, Object.hasOwn(amounts, field) ? rupeesToPaise(value) : value);
      setInvalid('');
      setParams(next);
    } catch (error) {
      setInvalid(error.message);
    }
  }
  return (
    <main className="site-container space-y-5 py-8">
      <header className="rounded-2xl bg-deep p-6 text-white sm:p-9">
        <div className="flex items-center gap-3">
          <Gavel aria-hidden="true" size={27} />
          <h1 className="text-3xl font-semibold sm:text-4xl">Live Auctions</h1>
        </div>
        <p className="mt-2 text-sm text-violet-100">
          Bid on transferable startup assets and follow upcoming auctions.
        </p>
      </header>
      <nav aria-label="Auction sections" className="flex flex-wrap gap-2">
        {Object.entries(sections).map(([value, label]) => (
          <Button asChild key={value} variant={value === section ? 'primary' : 'outline'}>
            <Link
              to={`/auctions?${new URLSearchParams({ ...Object.fromEntries(query), section: value, page: '1' })}`}
              aria-current={section === value ? 'page' : undefined}
            >
              {label}
            </Link>
          </Button>
        ))}
        <Button asChild variant="outline">
          <Link to="/acquisitions?mode=OPEN_MARKETPLACE">Open to Offers</Link>
        </Button>
      </nav>
      <form
        onSubmit={filter}
        key={query.toString()}
        className="card grid gap-3 sm:grid-cols-3 lg:grid-cols-4"
      >
        <label className="text-sm">
          Search auctions
          <input
            name="q"
            className="field mt-1"
            type="search"
            maxLength={100}
            defaultValue={query.get('q') ?? ''}
          />
        </label>
        {[
          ['industry', 'Industry', startupIndustries],
          ['stage', 'Stage', startupStages],
          [
            'sort',
            'Sort',
            {
              time: 'Auction time',
              recent: 'Recently listed',
              price: 'Lowest starting price',
              bid: 'Highest current bid',
            },
          ],
          [
            'status',
            'Status',
            {
              ACTIVE: 'Active',
              SCHEDULED: 'Scheduled',
              SELECTED: 'Prospective buyer selected',
              NO_DEAL: 'No deal',
              CLOSED: 'Closed',
              CANCELLED: 'Cancelled',
            },
          ],
        ].map(([name, label, options]) => (
          <label className="text-sm" key={name}>
            {label}
            <select
              className="field mt-1"
              name={name}
              defaultValue={query.get(name) ?? (name === 'sort' ? 'time' : '')}
            >
              {name !== 'sort' && <option value="">All</option>}
              {Object.entries(options).map(([key, text]) => (
                <option value={key} key={key}>
                  {text}
                </option>
              ))}
            </select>
          </label>
        ))}
        {Object.entries(amounts).map(([name, label]) => (
          <label className="text-sm" key={name}>
            {label} (₹)
            <input
              className="field mt-1"
              inputMode="decimal"
              name={name}
              defaultValue={query.has(name) ? money(query.get(name)).replace(/[₹,]/g, '') : ''}
            />
          </label>
        ))}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="recent"
            value="true"
            defaultChecked={query.get('recent') === 'true'}
          />{' '}
          Listed in the last 30 days
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="endingSoon"
            value="true"
            defaultChecked={query.get('endingSoon') === 'true'}
          />{' '}
          Ending within 24 hours
        </label>
        <div className="flex gap-2">
          <Button type="submit" variant="primary">
            Apply filters
          </Button>
          <Button asChild variant="outline">
            <Link to={`/auctions?section=${section}`}>Clear</Link>
          </Button>
        </div>
        {invalid && (
          <p role="alert" className="text-sm text-red-700">
            {invalid}
          </p>
        )}
      </form>
      <section aria-label={sections[section]} className="space-y-4">
        <h2 className="text-xl font-semibold">{sections[section]}</h2>
        {loading && <LoadingSkeleton />}
        {error && <ErrorState message="Could not load auctions." retry={retry} />}
        {data?.auctions.length === 0 && (
          <EmptyState title="No auctions match these filters">
            Try another section or clear the filters.
          </EmptyState>
        )}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data?.auctions.map((auction) => (
            <AuctionCard key={auction.id} auction={auction} section={section} />
          ))}
        </div>
        {data && <Pagination path="/auctions" params={params} {...data} />}
      </section>
    </main>
  );
}
