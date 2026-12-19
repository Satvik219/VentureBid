// Auction UI sirf server-confirmed campaign aur bid responses dikhati hai.
// Public view me bidder alias, reserve status aur committed amount milta hai; proxy cap private rehta hai.
import { useEffect, useState } from 'react';
import { Gavel, LockKeyhole, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ErrorState, LoadingSkeleton } from '@/components/MarketStates';
import { useAuth } from '@/hooks/use-auth';
import { useResource } from '@/hooks/use-resource';
import { getIdempotencyKey, clearIdempotencyKey, requestFingerprint } from '@/lib/idempotency';
import { errorMessage, publicRequest, startupImageUrl } from '@/services/api';
import { rupeesToPaise } from '@/lib/acquisition-money';
import { rupees } from '@/lib/acquisition-marketplace';
import { StartupLogo } from '@/components/StartupCard';

const formatPaise = (amount) => {
  if (amount == null) return '—';
  const value = BigInt(amount);
  return `₹${(value / 100n).toLocaleString('en-IN')}.${String(value % 100n).padStart(2, '0')}`;
};

async function operationKey(scope, payload) {
  const fingerprint = await requestFingerprint(payload);
  return { fingerprint, key: getIdempotencyKey(scope, fingerprint) };
}

export function AcquisitionAuctionPanel({
  campaign,
  serverTime,
  version,
  room,
  participants,
  onDeadline,
  result,
  dataRoom,
}) {
  const { request, status } = useAuth();
  const bidsResource = useResource(
    `/campaigns/${campaign.id}/bids`,
    status === 'authenticated' ? request : publicRequest,
  );
  const refreshBids = bidsResource.retry;
  const [proxy, setProxy] = useState(null);
  const [leading, setLeading] = useState(false);
  const [privateVersion, refreshPrivate] = useState(0);
  const [proxyLoading, setProxyLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [tick, setTick] = useState(Date.now());
  const [serverOffset, setServerOffset] = useState(0);
  const practice = campaign.isDemoPreview;
  const details = campaign.acquisitionDetails;
  const currentBid = bidsResource.data?.currentBidPaise ?? details.currentBidPaise;
  const minimumNext =
    bidsResource.data?.minimumNextBidPaise ??
    (details.hasHighestBid
      ? (BigInt(details.currentBidPaise) + BigInt(details.minimumBidIncrementPaise)).toString()
      : details.startingPricePaise);
  const owner = campaign.isFounder && !practice;
  const remaining = Math.max(0, new Date(campaign.endsAt).getTime() - (tick - serverOffset));
  const active = campaign.status === 'ACTIVE' && remaining > 0;
  const expired = campaign.status === 'ACTIVE' && remaining === 0;

  useEffect(() => {
    const timer = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (serverTime) setServerOffset(Date.now() - new Date(serverTime).getTime());
  }, [serverTime]);
  useEffect(() => {
    if (expired) onDeadline?.();
  }, [expired, onDeadline]);
  useEffect(() => {
    refreshBids();
  }, [version, refreshBids]);

  useEffect(() => {
    if (practice || status !== 'authenticated' || owner) return undefined;
    let current = true;
    setProxyLoading(true);
    request(`/campaigns/${campaign.id}/proxy-bid`)
      .then((response) => {
        if (current) {
          setProxy(response.proxyBid);
          setLeading(response.isLeading);
        }
      })
      .catch(() => {
        if (current) setProxy(null);
      })
      .finally(() => {
        if (current) setProxyLoading(false);
      });
    return () => {
      current = false;
    };
  }, [campaign.id, request, status, owner, practice, version, privateVersion]);

  const submit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const field = new FormData(form).get('bid');
    let amountPaise;
    try {
      amountPaise = rupeesToPaise(String(field ?? ''));
    } catch (error) {
      toast.error(error.message);
      return;
    }
    if (BigInt(amountPaise) < BigInt(minimumNext)) {
      toast.error(`Minimum next bid is ${formatPaise(minimumNext)}.`);
      return;
    }
    if (practice) {
      form.reset();
      toast.success('Practice bid checked. No bid was submitted.');
      return;
    }
    setPending(true);
    const payload = { amountPaise };
    const scope = `acquisition:${campaign.id}:manual-bid`;
    const { fingerprint, key } = await operationKey(scope, payload);
    try {
      const result = await request(`/campaigns/${campaign.id}/bids`, {
        method: 'POST',
        data: payload,
        headers: { 'Idempotency-Key': key },
      });
      clearIdempotencyKey(scope, fingerprint);
      form.reset();
      toast.success(`Your bid of ${formatPaise(result.amountPaise)} was accepted.`);
      bidsResource.retry();
      refreshPrivate((value) => value + 1);
    } catch (error) {
      toast.error(errorMessage(error, 'Bid was not accepted. Refresh and try again.'));
    } finally {
      setPending(false);
    }
  };

  const saveProxy = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    let maximumPaise, incrementPaise;
    try {
      maximumPaise = rupeesToPaise(String(new FormData(form).get('maximum') ?? ''));
      incrementPaise = rupeesToPaise(String(new FormData(form).get('increment') ?? ''));
    } catch (error) {
      toast.error(error.message);
      return;
    }
    const floor = proxy?.isLeading ? currentBid : minimumNext;
    if (
      BigInt(maximumPaise) < BigInt(floor) ||
      BigInt(incrementPaise) < BigInt(details.minimumBidIncrementPaise)
    ) {
      toast.error(
        `Enter at least ${formatPaise(floor)} for the maximum and ${formatPaise(details.minimumBidIncrementPaise)} for the increment.`,
      );
      return;
    }
    if (practice) {
      toast.success('Practice limit checked. No automatic bidding was enabled.');
      return;
    }
    if (
      (!proxy?.active || BigInt(maximumPaise) > BigInt(proxy.maximumPaise)) &&
      !window.confirm(`Allow automatic bids up to ${formatPaise(maximumPaise)}?`)
    )
      return;
    setPending(true);
    const payload = { maximumPaise, incrementPaise };
    const scope = `acquisition:${campaign.id}:proxy-update`;
    const { fingerprint, key } = await operationKey(scope, payload);
    try {
      const result = await request(`/campaigns/${campaign.id}/proxy-bid`, {
        method: 'PUT',
        data: payload,
        headers: { 'Idempotency-Key': key },
      });
      clearIdempotencyKey(scope, fingerprint);
      setProxy(result.proxyBid);
      refreshPrivate((value) => value + 1);
      bidsResource.retry();
      toast.success('Automatic bid limit saved. Your maximum remains private.');
    } catch (error) {
      toast.error(errorMessage(error, 'Could not save the automatic bid limit.'));
    } finally {
      setPending(false);
    }
  };

  const cancelProxy = async () => {
    setPending(true);
    const payload = { action: 'cancel-proxy' };
    const scope = `acquisition:${campaign.id}:proxy-cancel`;
    const { fingerprint, key } = await operationKey(scope, payload);
    try {
      await request(`/campaigns/${campaign.id}/proxy-bid`, {
        method: 'DELETE',
        headers: { 'Idempotency-Key': key },
      });
      clearIdempotencyKey(scope, fingerprint);
      setProxy(null);
      toast.success('Automatic bidding cancelled. Existing public bids remain.');
    } catch (error) {
      toast.error(errorMessage(error, 'Could not cancel automatic bidding.'));
    } finally {
      setPending(false);
    }
  };

  const totalSeconds = Math.floor(remaining / 1000);
  const reserveLabel =
    details.reservePricePaise == null
      ? details.reserveMet
        ? 'Reserve met'
        : 'Reserve not met'
      : `Reserve ${formatPaise(details.reservePricePaise)} · ${details.reserveMet ? 'met' : 'not met'}`;

  return (
    <div
      className={`grid items-start gap-6 ${room ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]' : ''}`}
    >
      <div className="grid min-w-0 gap-5">
        <section className="card">
          <div className="flex items-center gap-2">
            <Gavel size={20} className="text-primary" />
            <h2 className="text-xl font-semibold">Auction details</h2>
          </div>
          <div className="mt-4 rounded-xl border border-border bg-white p-4">
            <h3 className="text-sm font-semibold">Startup overview</h3>
            <p className="mt-1 text-sm font-medium text-deep">{campaign.startup?.name}</p>
            {room && campaign.startup && (
              <>
                <div className="mt-2 flex items-center gap-2">
                  <StartupLogo startup={campaign.startup} className="size-10" />
                  <span className="text-sm">{campaign.startup.owner?.name}</span>
                </div>
                {campaign.startup.images?.find(({ kind }) => kind === 'COVER')?.url && (
                  <img
                    className="mt-3 h-32 w-full rounded-lg object-cover"
                    src={startupImageUrl(
                      campaign.startup.images.find(({ kind }) => kind === 'COVER').url,
                    )}
                    alt=""
                  />
                )}
                <dl className="mt-3 grid gap-2 text-sm">
                  {[
                    ['Problem', campaign.startup.problem],
                    ['Solution', campaign.startup.solution],
                    ['Business model', campaign.startup.businessModel],
                    ['Technology', campaign.startup.techStack?.join(', ')],
                    ['Founder', campaign.startup.founderInfo],
                  ]
                    .filter(([, value]) => value)
                    .map(([label, value]) => (
                      <div key={label}>
                        <dt className="font-semibold">{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                </dl>
                <Link
                  to={`/startups/${campaign.startup.id}`}
                  className="text-link mt-2 inline-block text-sm"
                >
                  View full startup profile
                </Link>
              </>
            )}
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {campaign.startup?.tagline || 'Existing product offered by its startup owner.'}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              {[
                campaign.startup?.industry,
                campaign.startup?.stage?.replaceAll('_', ' ').toLowerCase(),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          {room && (
            <p className="mt-3 text-sm font-semibold">
              {participants ?? 0} watching
              {result?.bidCount != null ? ` · ${result.bidCount} accepted bids` : ''}
            </p>
          )}
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <AuctionFact label="Starting price" value={formatPaise(details.startingPricePaise)} />
            <AuctionFact label="Current highest bid" value={formatPaise(currentBid)} />
            <AuctionFact label="Minimum next bid" value={formatPaise(minimumNext)} />
            <AuctionFact
              label="Minimum increment"
              value={formatPaise(details.minimumBidIncrementPaise)}
            />
            <AuctionFact label="Reserve" value={reserveLabel} />
            <AuctionFact
              label="Auction clock"
              value={
                active
                  ? `${Math.floor(totalSeconds / 86400)}d ${Math.floor((totalSeconds % 86400) / 3600)}h ${Math.floor((totalSeconds % 3600) / 60)}m ${totalSeconds % 60}s`
                  : campaign.status.toLowerCase()
              }
            />
          </dl>
          {details.assetsIncluded?.length > 0 && (
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <AssetList title="Assets included" items={details.assetsIncluded} />
              <AssetList title="Assets excluded" items={details.assetsExcluded} />
            </div>
          )}
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <AuctionFact label="Seller-reported rights" value={details.sellerOwnershipRights} />
            <AuctionFact label="Software licensing" value={details.licenseInformation} />
            <AuctionFact
              label="Source code"
              value={details.sourceCodeAvailability?.replaceAll('_', ' ').toLowerCase()}
            />
            <AuctionFact label="Business model" value={details.businessModel} />
            <AuctionFact label="Market research" value={details.marketResearch} />
            <AuctionFact label="Transfer conditions" value={details.transferConditions} />
          </dl>
          {campaign.startup?.images?.filter((image) => image.kind === 'SCREENSHOT').length > 0 && (
            <div className="mt-5">
              <h3 className="text-sm font-semibold">Product screenshots</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {campaign.startup.images
                  .filter((image) => image.kind === 'SCREENSHOT')
                  .map((image) => (
                    <img
                      key={image.id}
                      src={image.url}
                      alt={`${campaign.startup.name} product screenshot`}
                      className="aspect-video w-full rounded-xl border border-border object-cover"
                      loading="lazy"
                    />
                  ))}
              </div>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-3 text-sm">
            {details.demoUrl && (
              <a className="text-link" href={details.demoUrl} target="_blank" rel="noreferrer">
                Open working demo
              </a>
            )}
            {details.technicalDocumentationUrl && (
              <a
                className="text-link"
                href={details.technicalDocumentationUrl}
                target="_blank"
                rel="noreferrer"
              >
                Technical documentation
              </a>
            )}
          </div>
          <div className="mt-5 flex items-start gap-2 rounded-xl bg-violet-50 p-3 text-xs leading-5 text-deep">
            <ShieldCheck size={17} className="mt-0.5 shrink-0" />
            <p>
              The seller reports these rights and assets; VentureBid does not independently verify
              ownership. Do not list stolen code, employer-owned confidential work, or assets you
              cannot transfer.
            </p>
          </div>
        </section>

        {['SELECTED', 'NO_DEAL', 'CANCELLED'].includes(campaign.status) && (
          <section className="card">
            <h2 className="text-xl font-semibold">Final auction result</h2>
            <p className="mt-2 text-sm leading-6 text-charcoal">
              {campaign.status === 'SELECTED'
                ? 'A prospective acquisition buyer was selected because the reserve was met. Any transfer still requires due diligence and formal agreements.'
                : campaign.status === 'NO_DEAL'
                  ? result?.outcome === 'NO_BIDS'
                    ? 'The auction closed without any accepted bids.'
                    : 'The auction closed below the seller’s reserve.'
                  : 'The seller cancelled this auction before bidding began.'}
            </p>
            {result?.prospectiveBuyer && (
              <p className="mt-2 text-sm font-semibold">
                Prospective buyer: {result.prospectiveBuyer}
              </p>
            )}
          </section>
        )}
      </div>
      <div className="grid min-w-0 gap-5">
        {!owner && (
          <section className="card">
            <h2 className="text-xl font-semibold">Place a bid</h2>
            {practice && (
              <p className="mt-2 text-sm font-semibold text-warning">
                DEMO · Practice amounts are checked in your browser only.
              </p>
            )}
            {status === 'authenticated' && active && leading && (
              <p className="mt-1 text-sm font-semibold text-emerald-700">
                You’re leading this auction.
              </p>
            )}
            {active && (
              <p className="mt-2 text-sm">
                Current bid{' '}
                {details.hasHighestBid || bidsResource.data?.bids.length
                  ? formatPaise(currentBid)
                  : '—'}{' '}
                · Next minimum {formatPaise(minimumNext)}
              </p>
            )}
            {status !== 'authenticated' ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Sign in to place a bid.{' '}
                <Link className="text-link" to="/login">
                  Sign in
                </Link>
              </p>
            ) : !active ? (
              <p className="mt-3 text-sm text-muted-foreground">
                This auction is not open for bids.
              </p>
            ) : (
              <>
                <form onSubmit={submit} className="mt-4 flex flex-wrap gap-2">
                  <label className="min-w-[12rem] flex-1">
                    <span className="sr-only">Bid amount in rupees</span>
                    <input
                      name="bid"
                      type="text"
                      inputMode="decimal"
                      placeholder="Amount in ₹"
                      className="field"
                      required
                    />
                  </label>
                  <Button variant="solid" type="submit" disabled={pending}>
                    Place Manual Bid
                  </Button>
                </form>
                <div className="mt-5 border-t border-border pt-5">
                  <div className="flex items-center gap-2">
                    <LockKeyhole size={16} className="text-primary" />
                    <h3 className="font-semibold">Automatic bidding</h3>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {practice
                      ? 'Try a maximum and increment using the example auction rules.'
                      : 'Set a private maximum. The auction raises your public bid only enough to compete, without exceeding it.'}
                  </p>
                  <form onSubmit={saveProxy} className="mt-3 flex flex-wrap gap-2">
                    <label className="min-w-[12rem] flex-1">
                      <span className="sr-only">Private maximum amount in rupees</span>
                      <input
                        key={proxy?.maximumPaise ?? 'empty'}
                        name="maximum"
                        type="text"
                        inputMode="decimal"
                        defaultValue={rupees(proxy?.maximumPaise)}
                        placeholder="Private maximum in ₹"
                        className="field"
                        required
                      />
                    </label>
                    <label className="min-w-[10rem] flex-1">
                      <span className="sr-only">Automatic increment in rupees</span>
                      <input
                        key={proxy?.incrementPaise ?? details.minimumBidIncrementPaise}
                        name="increment"
                        inputMode="decimal"
                        defaultValue={rupees(
                          proxy?.incrementPaise ?? details.minimumBidIncrementPaise,
                        )}
                        placeholder="Automatic increment in ₹"
                        className="field"
                        required
                      />
                    </label>
                    <Button variant="primary" type="submit" disabled={pending || proxyLoading}>
                      {proxy?.active ? 'Update automatic bidding' : 'Enable automatic bidding'}
                    </Button>
                  </form>
                  {proxy?.active && (
                    <div className="mt-2 flex items-center justify-between gap-3 text-xs">
                      <span className="text-muted-foreground">
                        Your current private maximum: {formatPaise(proxy.maximumPaise)}
                        {proxy.isLeading
                          ? ' · You’re leading'
                          : proxy.limitReached
                            ? ' · Limit reached'
                            : ''}
                      </span>
                      <button
                        type="button"
                        onClick={cancelProxy}
                        disabled={pending}
                        className="rounded-lg border border-violet-200 bg-white px-3 py-2 font-semibold text-deep hover:bg-violet-50"
                      >
                        Cancel automatic bidding
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
            <p className="mt-4 text-xs leading-5 text-muted-foreground">
              Acquisition is simulated. A selected prospective buyer must complete independent due
              diligence and formal agreements. No money or asset changes hands here.
            </p>
          </section>
        )}
        {dataRoom}
        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold">Live bidding history</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Only committed bids appear here. Bidder names and automatic maximums stay private.
              </p>
            </div>
            {bidsResource.loading && (
              <span className="text-xs text-muted-foreground">Refreshing…</span>
            )}
          </div>
          {bidsResource.error && !(practice && !details.hasHighestBid) ? (
            <ErrorState
              message="Bid history is temporarily unavailable."
              retry={bidsResource.retry}
            />
          ) : bidsResource.data?.bids.length ? (
            <ol className="mt-4 divide-y divide-border">
              {[...bidsResource.data.bids].reverse().map((bid) => (
                <li
                  key={bid.sequence}
                  className="flex items-center justify-between gap-3 py-3 text-sm"
                >
                  <span>
                    {bid.bidder}
                    {bid.isLeading ? ' · current leader' : ''}
                    <span className="ml-2 rounded-full bg-background px-2 py-1 text-[10px] font-semibold uppercase text-muted-foreground">
                      {bid.source === 'PROXY' ? 'Automatic' : 'Manual'}
                    </span>
                    <time
                      className="mt-1 block text-xs text-muted-foreground"
                      dateTime={bid.createdAt}
                    >
                      {new Date(bid.createdAt).toLocaleString()}
                    </time>
                  </span>
                  <span className="font-semibold">{formatPaise(bid.amountPaise)}</span>
                </li>
              ))}
            </ol>
          ) : !bidsResource.loading ? (
            <p className="mt-4 text-sm text-muted-foreground">
              No bids yet. The first accepted bid can meet the starting price.
            </p>
          ) : (
            <LoadingSkeleton count={1} />
          )}
        </section>
      </div>
    </div>
  );
}

function AuctionFact({ label, value }) {
  return (
    <div className="rounded-xl bg-background p-3">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap break-words text-sm font-medium text-deep">
        {value || 'Not provided'}
      </dd>
    </div>
  );
}

function AssetList({ title, items = [] }) {
  return (
    <div className="rounded-xl bg-background p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-2 grid gap-1 text-sm text-charcoal">
        {items.length ? (
          items.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)
        ) : (
          <li>None specified</li>
        )}
      </ul>
    </div>
  );
}
