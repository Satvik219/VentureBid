// Campaign pages funding aur partnership dono ke liye shared simple UI use karti hain.
// Amount UI me rupees hai, API/database boundary par integer paise string bheje jaate hain.
import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Clock3 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/MarketStates';
import { StartupDataRoom } from '@/components/StartupDataRoom';
import { StartupCard } from '@/components/StartupCard';
import { WatchButton } from '@/components/Watchlist';
import { DealComparison } from '@/components/DealComparison';
import { rupeesToPaise } from '@/lib/acquisition-money';
import { rupees } from '@/lib/acquisition-marketplace';
import { useAuth } from '@/hooks/use-auth';
import { useResource } from '@/hooks/use-resource';
import { errorMessage, publicRequest } from '@/services/api';
import { clearIdempotencyKey, getIdempotencyKey, requestFingerprint } from '@/lib/idempotency';
import { AcquisitionAuctionPanel } from '@/pages/AcquisitionPages';
import { MarketplaceOffersPanel, ScheduledAuctionReminder } from '@/pages/AcquisitionMarketplace';
import { AcquisitionModeForm } from '@/pages/AcquisitionModeForm';

const campaignKinds = {
  FUNDING: { title: 'Funding Arena', link: '/funding' },
  PARTNERSHIP: { title: 'Partnership Arena', link: '/partnerships' },
  ACQUISITION: { title: 'Acquisition Arena', link: '/acquisitions' },
};
const money = (paise) =>
  paise == null ? 'Not specified' : `₹${(Number(paise) / 100).toLocaleString('en-IN')}`;
const percent = (bps) => `${(bps / 100).toFixed(2)}%`;

export function CampaignDirectoryPage({ type }) {
  const config = campaignKinds[type];
  const [params] = useSearchParams();
  const mode =
    type === 'ACQUISITION' && params.get('mode') === 'OPEN_MARKETPLACE'
      ? '&sellingMode=OPEN_MARKETPLACE'
      : '';
  const { data, error, loading, retry } = useResource(`/campaigns?type=${type}${mode}`);
  return (
    <main className="site-container py-9 sm:py-12">
      <span className="section-kicker">VentureBid marketplace</span>
      <h1 className="mt-2 text-3xl font-semibold">{mode ? 'Open to Offers' : config.title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {
          {
            FUNDING: 'Explore startups seeking funding and submit a proposal for an open campaign.',
            PARTNERSHIP: 'Meet founders looking for complementary skills and experience.',
            ACQUISITION:
              'Explore software and startup assets and place a bid in an open simulated auction.',
          }[type]
        }
      </p>
      <div className="mt-7 scroll-mt-24" id="listing-preview">
        {loading ? (
          <LoadingSkeleton />
        ) : error ? (
          <ErrorState message={errorMessage(error, 'Try again shortly.')} retry={retry} />
        ) : data?.campaigns.length ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {data.campaigns.map((campaign) => (
              <StartupCard key={campaign.id} startup={campaign.startup} campaign={campaign} />
            ))}
          </div>
        ) : (
          <EmptyState title={`No ${type.toLowerCase()} campaigns yet`}>
            Published campaigns will appear here when founders open them.
          </EmptyState>
        )}
      </div>
    </main>
  );
}

export function CampaignDetailPage({ auctionRoom = false }) {
  const { campaignId } = useParams();
  return <CampaignBody key={campaignId} campaignId={campaignId} auctionRoom={auctionRoom} />;
}

function CampaignBody({ campaignId, auctionRoom }) {
  const { request, status, getAccessToken } = useAuth();
  const { data, error, loading, retry } = useResource(
    `/campaigns/${campaignId}`,
    status === 'authenticated' ? request : publicRequest,
    { keepData: true },
  );
  const auctionResource = useResource(
    auctionRoom ? `/auctions/${campaignId}` : null,
    publicRequest,
    { keepData: true },
  );
  const auction = auctionResource.data?.auction;
  const refreshAuction = auctionResource.retry;
  const [presence, setPresence] = useState(null);
  const [eventVersion, setEventVersion] = useState(0);
  const retryRef = useRef(retry);
  const latestVersion = useRef(data?.campaign?.version ?? 0);
  retryRef.current = retry;
  latestVersion.current = Math.max(data?.campaign?.version ?? 0, latestVersion.current);
  const campaign = data?.campaign;
  const scheduledStart = campaign?.status === 'SCHEDULED' ? campaign.startsAt : null;
  const activeDeadline =
    campaign?.status === 'ACTIVE' && campaign.acquisitionDetails && campaign.endsAt;
  useEffect(() => {
    if (!scheduledStart) return undefined;
    const timer = setTimeout(
      () => retryRef.current(),
      Math.min(2_147_483_647, Math.max(2_000, new Date(scheduledStart).getTime() - Date.now())),
    );
    return () => clearTimeout(timer);
  }, [scheduledStart, data]);
  useEffect(() => {
    if (!auctionRoom) return undefined;
    const timer = setInterval(() => {
      refreshAuction();
      if (
        status !== 'authenticated' ||
        (activeDeadline && Date.now() >= new Date(activeDeadline).getTime())
      )
        retry();
    }, 8000);
    return () => clearInterval(timer);
  }, [auctionRoom, refreshAuction, status, activeDeadline, retry]);
  useEffect(() => {
    const accessToken = getAccessToken();
    if (!accessToken || !campaignId || campaign?.isDemoPreview) return undefined;
    const socket = io(import.meta.env.VITE_SOCKET_URL || window.location.origin, {
      auth: (callback) => callback({ accessToken: getAccessToken() }),
      withCredentials: true,
    });
    const eventNames = [
      'campaign:updated',
      'campaign:activated',
      'campaign:closed',
      'funding:proposal-received',
      'funding:proposal-revised',
      'partnership:proposal-received',
      'partnership:proposal-revised',
      'acquisition:bid-accepted',
      'acquisition:extended',
      'acquisition:result',
    ];
    const refreshIfNewer = (event) => {
      if (event.campaignId !== campaignId) return;
      if ((event.version ?? 0) <= latestVersion.current) return;
      latestVersion.current = event.version;
      setEventVersion((current) => Math.max(current, event.version));
      retryRef.current();
      if (auctionRoom) refreshAuction();
    };
    socket.on('connect', () => {
      socket.emit('campaign:join', { campaignId });
      retryRef.current();
    });
    const updatePresence = (event) => {
      if (event.campaignId === campaignId) setPresence({ campaignId, count: event.count });
    };
    socket.on('auction:participant-joined', updatePresence);
    socket.on('auction:participant-left', updatePresence);
    eventNames.forEach((eventName) => socket.on(eventName, refreshIfNewer));
    return () => {
      socket.emit('campaign:leave', { campaignId });
      eventNames.forEach((eventName) => socket.off(eventName, refreshIfNewer));
      socket.disconnect();
    };
  }, [campaignId, getAccessToken, status, auctionRoom, refreshAuction, campaign?.isDemoPreview]);
  if (loading || (auctionRoom && auctionResource.loading))
    return (
      <main className="site-container py-10">
        <LoadingSkeleton count={1} />
      </main>
    );
  if (error || (auctionRoom && auctionResource.error))
    return (
      <main className="site-container py-10">
        <ErrorState
          title="Campaign unavailable"
          message={errorMessage(error ?? auctionResource.error, 'Try again shortly.')}
          retry={() => {
            retry();
            if (auctionRoom) refreshAuction();
          }}
        />
      </main>
    );
  if (!campaign) return null;
  if (
    auctionRoom &&
    (campaign.type !== 'ACQUISITION' ||
      campaign.sellingMode === 'OPEN_MARKETPLACE' ||
      campaign.status === 'DRAFT')
  )
    return (
      <main className="site-container py-10">
        <EmptyState
          title="Auction room unavailable"
          action={
            <Button asChild>
              <Link to={`/campaigns/${campaign.id}`}>View campaign</Link>
            </Button>
          }
        >
          This campaign does not have a public auction room.
        </EmptyState>
      </main>
    );
  const auctionLink =
    campaign.type === 'ACQUISITION' &&
    campaign.status !== 'DRAFT' &&
    campaign.sellingMode !== 'OPEN_MARKETPLACE';
  const documentsInSidebar = auctionRoom || campaign.type !== 'ACQUISITION';
  const dataRoom = (!campaign.isDemoPreview || campaign.demoDataRoomEnabled) &&
    campaign.startupId && (
      <StartupDataRoom
        startupId={campaign.startupId}
        inSidebar={documentsInSidebar || campaign.isDemoPreview}
      />
    );
  return (
    <main className="site-container py-8 sm:py-10">
      <Link
        to={auctionRoom ? '/auctions' : (campaignKinds[campaign.type]?.link ?? '/explore')}
        className="text-link inline-flex items-center gap-2 text-sm"
      >
        <ArrowLeft size={15} /> {auctionRoom ? 'Back to Live Auctions' : 'Back to campaigns'}
      </Link>
      <section className="mt-5 rounded-2xl border border-border bg-white p-6 sm:p-9">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="section-kicker">
              {campaign.type.toLowerCase()} campaign ·{' '}
              {campaign.type === 'ACQUISITION' && campaign.status === 'ACTIVE'
                ? campaign.sellingMode === 'OPEN_MARKETPLACE'
                  ? 'marketplace'
                  : 'live now'
                : campaign.status.toLowerCase().replaceAll('_', ' ')}
            </span>
            <h1 className="mt-2 text-3xl font-semibold">{campaign.title}</h1>
            {campaign.startup?.isDemo && (
              <p className="mt-2 text-sm font-semibold text-amber-900">
                DEMO · Fictional campaign and example terms
              </p>
            )}
            <p className="mt-2 text-sm text-muted-foreground">
              {campaign.startup?.name ?? 'VentureBid startup'}
            </p>
          </div>
          {campaign.type !== 'ACQUISITION' && <CampaignClock endsAt={campaign.endsAt} />}
          {campaign.status !== 'DRAFT' && !campaign.isDemoPreview && (
            <WatchButton campaignId={campaign.id} />
          )}
        </div>
        <p className="mt-6 max-w-3xl whitespace-pre-wrap text-sm leading-7 text-charcoal">
          {campaign.description}
        </p>
        {campaign.type !== 'ACQUISITION' && <CampaignTerms campaign={campaign} />}
        <p className="mt-5 text-xs text-muted-foreground">
          Proposals are non-binding. No funds or ownership are transferred through VentureBid.
        </p>
        {campaign.isFounder && !campaign.isDemoPreview && (
          <CampaignOwnerActions campaign={campaign} request={request} />
        )}
        {campaign.isFounder &&
          !campaign.isDemoPreview &&
          campaign.type === 'ACQUISITION' &&
          campaign.status === 'DRAFT' && <AcquisitionModeForm campaign={campaign} />}
      </section>
      <p className="mt-3 text-xs text-muted-foreground" aria-live="polite">
        Campaign version {Math.max(campaign.version, eventVersion)} · Updates refresh after
        reconnection.
      </p>
      <div className="mt-7" id="listing-preview">
        {campaign.isDemoPreview && campaign.type !== 'ACQUISITION' ? (
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <ProposalForm
              key={campaign.id}
              campaign={campaign}
              request={request}
              practice
              unavailableReason={
                campaign.status !== 'ACTIVE'
                  ? 'This campaign is closed to proposals.'
                  : status === 'authenticated'
                    ? undefined
                    : 'Sign in to try the practice form.'
              }
            />
            {dataRoom}
          </div>
        ) : campaign.isDemoPreview && campaign.sellingMode === 'OPEN_MARKETPLACE' ? (
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <section className="card">
              <p className="text-sm text-muted-foreground">
                This fictional campaign is available as a read-only demo.
              </p>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt>Assets included</dt>
                  <dd>{campaign.acquisitionDetails?.assetsIncluded?.join(', ')}</dd>
                </div>
                {(campaign.endsAt || campaign.offersCloseAt) && (
                  <div>
                    <dt>Demo deadline</dt>
                    <dd>
                      {new Date(campaign.endsAt ?? campaign.offersCloseAt).toLocaleDateString()}
                    </dd>
                  </div>
                )}
              </dl>
            </section>
            {dataRoom}
          </div>
        ) : campaign.sellingMode === 'OPEN_MARKETPLACE' ? (
          <MarketplaceOffersPanel campaign={campaign} onAccepted={retry} />
        ) : auctionLink && !auctionRoom ? (
          <Button asChild variant="primary">
            <Link to={`/auctions/${campaign.id}`}>
              {campaign.status === 'ACTIVE' ? 'Enter Live Auction' : 'View Auction'}
            </Link>
          </Button>
        ) : campaign.type === 'ACQUISITION' ? (
          <div className="space-y-4">
            {campaign.status === 'SCHEDULED' && !campaign.isDemoPreview && (
              <ScheduledAuctionReminder campaign={campaign} />
            )}
            <AcquisitionAuctionPanel
              key={campaign.id}
              campaign={auction ? { ...campaign, startup: auction.startup } : campaign}
              serverTime={campaign.serverTime}
              version={eventVersion}
              room={auctionRoom}
              participants={
                presence?.campaignId === campaign.id ? presence.count : auction?.participants
              }
              onDeadline={retry}
              result={auction}
              dataRoom={auctionRoom ? dataRoom : null}
            />
          </div>
        ) : campaign.isFounder ? (
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <FounderPanel
              key={`${campaign.id}:${eventVersion}`}
              campaign={campaign}
              request={request}
            />
            {dataRoom}
          </div>
        ) : (
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <PublicUpdates
              key={`${campaign.id}:${eventVersion}`}
              campaign={campaign}
              request={status === 'authenticated' ? request : publicRequest}
              canSubmit={status === 'authenticated'}
            />
            {dataRoom}
          </div>
        )}
      </div>
      {!documentsInSidebar && !campaign.isDemoPreview && dataRoom}
    </main>
  );
}

function CampaignOwnerActions({ campaign, request }) {
  const [busy, setBusy] = useState(false);
  const transition = async (action) => {
    setBusy(true);
    try {
      const result = await request(`/campaigns/${campaign.id}/${action}`, { method: 'POST' });
      toast.success(
        action === 'publish'
          ? `Campaign ${result.campaign.status.toLowerCase()}`
          : action === 'no-deal'
            ? 'Listing closed'
            : 'Campaign cancelled',
      );
      window.location.reload();
    } catch (error) {
      toast.error(errorMessage(error, 'Could not update this campaign.'));
    } finally {
      setBusy(false);
    }
  };
  const canCancel =
    campaign.type === 'ACQUISITION'
      ? campaign.status === 'DRAFT' ||
        (campaign.status === 'SCHEDULED' &&
          campaign.activeProposalCount === 0 &&
          new Date(campaign.startsAt) > new Date())
      : ['DRAFT', 'SCHEDULED', 'ACTIVE'].includes(campaign.status);
  return (
    <div className="mt-6 flex flex-wrap gap-2">
      {campaign.sellingMode === 'OPEN_MARKETPLACE' && campaign.status === 'ACTIVE' && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            if (window.confirm('Close this listing and end the remaining negotiations?'))
              void transition('no-deal');
          }}
        >
          Close listing
        </Button>
      )}
      {campaign.status === 'DRAFT' && (
        <>
          {campaign.type === 'ACQUISITION' && (
            <Button asChild variant="outline">
              <a href="#listing-preview">Preview listing</a>
            </Button>
          )}
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              if (
                campaign.type !== 'ACQUISITION' ||
                window.confirm(
                  campaign.sellingMode === 'LIVE_NOW'
                    ? 'Publish this listing and open the auction for bids?'
                    : 'Publish this acquisition listing?',
                )
              )
                void transition('publish');
            }}
          >
            {campaign.type === 'ACQUISITION' ? 'Publish listing' : 'Publish campaign'}
          </Button>
        </>
      )}
      {canCancel && (
        <Button disabled={busy} variant="outline" onClick={() => transition('cancel')}>
          Cancel campaign
        </Button>
      )}
      {campaign.type !== 'ACQUISITION' && campaign.status === 'CLOSED' && (
        <Button disabled={busy} variant="outline" onClick={() => transition('no-deal')}>
          Close without a deal
        </Button>
      )}
    </div>
  );
}

function CampaignClock({ endsAt }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(interval);
  }, []);
  const remaining = Math.max(0, new Date(endsAt).getTime() - now);
  const days = Math.floor(remaining / 86_400_000);
  const hours = Math.floor((remaining % 86_400_000) / 3_600_000);
  return (
    <div className="flex items-center gap-2 rounded-xl bg-violet-50 px-4 py-3 text-sm font-semibold text-deep">
      <Clock3 size={17} />
      {remaining ? `${days}d ${hours}h remaining` : 'Deadline passed'}
    </div>
  );
}

function CampaignTerms({ campaign }) {
  const items =
    campaign.type === 'FUNDING'
      ? [
          ['Funding target', money(campaign.fundingDetails?.targetPaise)],
          ['Minimum investment', money(campaign.fundingDetails?.minimumPaise)],
          ['Maximum equity', percent(campaign.fundingDetails?.maxEquityBps)],
          ['Use of funds', campaign.fundingDetails?.purpose],
        ]
      : campaign.type === 'PARTNERSHIP'
        ? [
            ['Required skills', campaign.partnershipDetails?.requiredSkills?.join(', ') || 'Open'],
            ['Responsibilities', campaign.partnershipDetails?.responsibilities],
            [
              'Ownership range',
              `${percent(campaign.partnershipDetails?.minOwnershipBps ?? 0)} – ${percent(campaign.partnershipDetails?.maxOwnershipBps ?? 10000)}`,
            ],
            ['Location', campaign.partnershipDetails?.locationPreference],
          ]
        : [
            ['Assets included', campaign.acquisitionDetails?.assetsIncluded?.join(', ')],
            [
              'Assets excluded',
              campaign.acquisitionDetails?.assetsExcluded?.join(', ') || 'None specified',
            ],
            ['Starting price', money(campaign.acquisitionDetails?.startingPricePaise)],
            ['Minimum increment', money(campaign.acquisitionDetails?.minimumBidIncrementPaise)],
            ['Transfer conditions', campaign.acquisitionDetails?.transferConditions],
            ['startingPrice', 'Starting price (₹)', 'number'],
            ['reservePrice', 'Reserve price (₹)', 'number'],
            ['minimumIncrement', 'Minimum bid increment (₹)', 'number'],
          ];
  return (
    <dl className="mt-6 grid gap-3 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-xl bg-background p-4">
          <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
          <dd className="mt-1 text-sm font-semibold text-deep">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ProposalForm({ campaign, request, existing, onSuccess, practice, unavailableReason }) {
  const [busy, setBusy] = useState(false);
  const funding = campaign.type === 'FUNDING';
  const room = useResource(
    funding && !practice && !unavailableReason ? `/startups/${campaign.startupId}/data-room` : null,
    request,
  );
  const sheets = room.data?.documents.filter(({ type }) => type === 'TERM_SHEET') ?? [];
  const submit = async (event) => {
    event.preventDefault();
    if (unavailableReason) return;
    setBusy(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const asNumber = (key) => Number(form.get(key) || 0);
    const asPaise = (key) => rupeesToPaise(String(form.get(key) || '0'));
    try {
      const payload =
        campaign.type === 'FUNDING'
          ? {
              investmentPaise: asPaise('amount'),
              equityBps: Number(asPaise('equity')),
              mentorship: form.get('mentorship'),
              industryConnections: form.get('connections'),
              marketingSupport: form.get('marketing'),
              operationalSupport: form.get('operations'),
              conditions: form.get('conditions'),
              ...(form.has('termSheetId') && { termSheetId: form.get('termSheetId') || null }),
            }
          : {
              skills: String(form.get('skills'))
                .split(',')
                .map((value) => value.trim())
                .filter(Boolean),
              experience: form.get('experience'),
              responsibilities: form.get('responsibilities'),
              weeklyHours: asNumber('hours'),
              locationPreference: form.get('location'),
              requestedOwnershipBps: Number(asPaise('ownership')),
              motivation: form.get('motivation'),
              capitalContributionPaise: asPaise('capital'),
              portfolioLinks: String(form.get('portfolio'))
                .split('\n')
                .map((value) => value.trim())
                .filter(Boolean),
            };
      if (practice) {
        formElement.reset();
        toast.success('Practice proposal checked in your browser.');
        return;
      }
      const scope = `${campaign.id}:${existing?.id ?? 'new'}`;
      const fingerprint = await requestFingerprint(payload);
      const key = getIdempotencyKey(scope, fingerprint);
      await request(
        existing
          ? `/${campaign.type.toLowerCase()}-proposals/${existing.id}`
          : `/campaigns/${campaign.id}/${campaign.type.toLowerCase()}-proposals`,
        { method: existing ? 'PATCH' : 'POST', data: payload, headers: { 'Idempotency-Key': key } },
      );
      clearIdempotencyKey(scope, fingerprint);
      toast.success(existing ? 'Proposal revised' : 'Proposal submitted');
      formElement.reset();
      onSuccess?.();
    } catch (error) {
      toast.error(
        errorMessage(error, error.response ? 'Could not submit the proposal.' : error.message),
      );
    } finally {
      setBusy(false);
    }
  };
  const fields = funding
    ? [
        ['amount', 'Investment (₹)', 'number'],
        ['equity', 'Equity requested (%)', 'number'],
        ['mentorship', 'Mentorship offered', 'text'],
        ['connections', 'Industry connections', 'text'],
        ['marketing', 'Marketing support', 'text'],
        ['operations', 'Operational support', 'text'],
        ['conditions', 'Additional conditions', 'text'],
      ]
    : [
        ['skills', 'Skills (comma separated)', 'text'],
        ['experience', 'Relevant experience', 'text'],
        ['responsibilities', 'Proposed responsibilities', 'text'],
        ['hours', 'Weekly hours', 'number'],
        ['location', 'Location or remote preference', 'text'],
        ['ownership', 'Ownership requested (%)', 'number'],
        ['capital', 'Capital contribution (₹)', 'number'],
        ['motivation', 'Why do you want to partner?', 'text'],
        ['portfolio', 'Portfolio links (one per line)', 'text'],
      ];
  const defaultValues = existing
    ? funding
      ? {
          amount: rupees(existing.investmentPaise),
          equity: existing.equityBps / 100,
          mentorship: existing.mentorship,
          connections: existing.industryConnections,
          marketing: existing.marketingSupport,
          operations: existing.operationalSupport,
          conditions: existing.conditions,
        }
      : {
          skills: existing.skills?.join(', '),
          experience: existing.experience,
          responsibilities: existing.responsibilities,
          hours: existing.weeklyHours,
          location: existing.locationPreference,
          capital: rupees(existing.capitalContributionPaise),
          ownership: existing.requestedOwnershipBps / 100,
          motivation: existing.motivation,
          portfolio: existing.portfolioLinks?.join('\n'),
        }
    : {};
  return (
    <section className="card">
      <h2 className="text-xl font-semibold">
        {existing ? 'Revise your proposal' : 'Submit a proposal'}
      </h2>
      {practice && (
        <p className="mt-2 text-sm text-amber-900">
          DEMO · Practice proposals stay in your browser.
        </p>
      )}
      {unavailableReason && (
        <p className="mt-2 text-sm text-muted-foreground">{unavailableReason}</p>
      )}
      <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
        {funding && sheets.length > 0 && (
          <label className="sm:col-span-2 text-sm font-medium">
            Attach a shared term sheet
            <select
              className="field mt-1"
              name="termSheetId"
              defaultValue={existing?.termSheetId ?? ''}
            >
              <option value="">No term sheet attached</option>
              {sheets.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        {fields.map(([name, label, type]) => (
          <label
            key={name}
            className={
              ['conditions', 'responsibilities', 'motivation', 'portfolio'].includes(name)
                ? 'sm:col-span-2'
                : ''
            }
          >
            <span className="mb-1.5 block text-sm font-medium">{label}</span>
            <input
              name={name}
              type={type}
              disabled={Boolean(unavailableReason)}
              min={type === 'number' ? '0' : undefined}
              step={type === 'number' ? 'any' : undefined}
              defaultValue={defaultValues[name] ?? ''}
              required={[
                'amount',
                'equity',
                'skills',
                'responsibilities',
                'hours',
                'ownership',
                'motivation',
              ].includes(name)}
              className="field"
            />
          </label>
        ))}
        <Button
          type="submit"
          variant="primary"
          disabled={busy || Boolean(unavailableReason)}
          className="sm:col-span-2"
        >
          {busy ? 'Saving…' : existing ? 'Save revision' : 'Submit proposal'}{' '}
          <ArrowRight size={16} />
        </Button>
      </form>
      {existing?.revisions?.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-semibold">
            Revision history ({existing.revisions.length})
          </summary>
          <ol className="mt-3 grid gap-2">
            {existing.revisions.map((revision) => (
              <li key={revision.id} className="rounded-lg bg-background p-3">
                Revision {revision.revision} · {new Date(revision.createdAt).toLocaleString()}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

function FounderPanel({ campaign, request }) {
  const { data, error, loading, retry } = useResource(
    `/campaigns/${campaign.id}/${campaign.type.toLowerCase()}-proposals`,
    request,
  );
  const proposals = data?.proposals ?? [];
  const selectProposal = async (proposalId) => {
    try {
      await request(`/${campaign.type.toLowerCase()}-proposals/${proposalId}/select`, {
        method: 'POST',
      });
      toast.success('Proposal selected. This is non-binding.');
      window.location.reload();
    } catch (failure) {
      toast.error(errorMessage(failure, 'Could not select this proposal.'));
    }
  };
  return (
    <section className="card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Proposal comparison</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {proposals.length} proposals · review the terms before selecting.
          </p>
        </div>
        {loading && <span className="text-sm text-muted-foreground">Loading…</span>}
      </div>
      {error && (
        <ErrorState message={errorMessage(error, 'Could not load proposals.')} retry={retry} />
      )}
      {proposals.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                {(campaign.type === 'FUNDING'
                  ? ['Investment', 'Equity', 'Mentorship', 'Connections']
                  : ['Skills', 'Experience', 'Responsibilities', 'Ownership']
                ).map((heading) => (
                  <th key={heading} className="px-3 py-2">
                    {heading}
                  </th>
                ))}
                <th className="px-3 py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {proposals.map((proposal) => (
                <tr key={proposal.id} className="border-b border-border align-top">
                  <td className="px-3 py-3">
                    {campaign.type === 'FUNDING'
                      ? money(proposal.investmentPaise)
                      : proposal.skills?.join(', ')}
                  </td>
                  <td className="px-3 py-3">
                    {campaign.type === 'FUNDING'
                      ? percent(proposal.equityBps)
                      : proposal.experience}
                  </td>
                  <td className="px-3 py-3">
                    {campaign.type === 'FUNDING' ? proposal.mentorship : proposal.responsibilities}
                  </td>
                  <td className="px-3 py-3">
                    {campaign.type === 'FUNDING'
                      ? proposal.industryConnections
                      : percent(proposal.requestedOwnershipBps)}
                  </td>
                  <td className="px-3 py-3">
                    {campaign.status === 'CLOSED' && (
                      <Button onClick={() => selectProposal(proposal.id)}>Select</Button>
                    )}
                    {proposal.status === 'SELECTED' && 'Selected'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!loading && proposals.length === 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          Proposals will appear here as candidates submit them. Proposal terms are private to you
          and each participant unless you chose public disclosure.
        </p>
      )}
      <DealComparison campaign={campaign} proposals={proposals} request={request} />
    </section>
  );
}

function PublicUpdates({ campaign, request, canSubmit }) {
  const path = `/campaigns/${campaign.id}/${campaign.type.toLowerCase()}-proposals`;
  const { data, error, loading, retry } = useResource(path, request);
  const proposals = data?.proposals ?? [];
  const offers = proposals.filter((proposal) => proposal.investmentPaise || proposal.skills);
  const ownProposal = proposals.find((proposal) => proposal.isOwn);
  const activity = (
    <section className="card">
      <h2 className="text-xl font-semibold">Campaign activity</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {campaign.activeProposalCount} active proposals received
      </p>
      {loading && <p className="mt-4 text-sm text-muted-foreground">Loading permitted updates…</p>}
      {error && (
        <p className="mt-4 text-sm text-muted-foreground">
          Live activity is temporarily unavailable.
        </p>
      )}
      {offers.length > 0 && (
        <ul className="mt-4 divide-y divide-border">
          {offers.map((offer) => (
            <li key={offer.id} className="py-3 text-sm">
              {offer.investmentPaise
                ? `${money(offer.investmentPaise)} for ${percent(offer.equityBps)} equity`
                : `${offer.skills?.join(', ')} · ${offer.weeklyHours} hours per week`}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
  return (
    <>
      <div className="lg:col-span-2">{activity}</div>
      <ProposalForm
        campaign={campaign}
        request={request}
        existing={ownProposal}
        onSuccess={retry}
        unavailableReason={
          campaign.status !== 'ACTIVE'
            ? 'This campaign is closed to proposals.'
            : canSubmit
              ? undefined
              : 'Sign in to submit a proposal.'
        }
      />
    </>
  );
}

export function CreateCampaignPage() {
  const { startupId } = useParams();
  const [params] = useSearchParams();
  const requestedType = params.get('type');
  const [type, setType] = useState(
    ['FUNDING', 'PARTNERSHIP', 'ACQUISITION'].includes(requestedType) ? requestedType : 'FUNDING',
  );
  const [busy, setBusy] = useState(false);
  const { request } = useAuth();
  const navigate = useNavigate();
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const form = new FormData(event.currentTarget);
      const value = (name) => String(form.get(name) || '').trim();
      const date = (name) => new Date(value(name)).toISOString();
      const details =
        type === 'FUNDING'
          ? {
              targetPaise: String(Math.round(Number(value('target')) * 100)),
              minimumPaise: String(Math.round(Number(value('minimum')) * 100)),
              maxEquityBps: Math.round(Number(value('maxEquity')) * 100),
              purpose: value('purpose'),
              investorRequirements: value('requirements'),
            }
          : {
              requiredSkills: value('skills')
                .split(',')
                .map((skill) => skill.trim())
                .filter(Boolean),
              desiredExperience: value('experience'),
              responsibilities: value('responsibilities'),
              weeklyHours: Number(value('hours')) || null,
              capitalContributionPaise: null,
              minOwnershipBps: Math.round(Number(value('minOwnership') || 0) * 100),
              maxOwnershipBps: Math.round(Number(value('maxOwnership') || 100) * 100),
              locationPreference: value('location') || 'REMOTE',
            };
      const payload = {
        type,
        title: value('title'),
        description: value('description'),
        startsAt: date('startsAt'),
        endsAt: date('endsAt'),
        visibility: 'PUBLIC',
        offerVisibility: value('visibility') || 'PRIVATE',
        details,
      };
      const result = await request(`/startups/${startupId}/campaigns`, {
        method: 'POST',
        data: payload,
      });
      toast.success('Campaign draft created');
      navigate(`/campaigns/${result.campaign.id}`);
    } catch (error) {
      toast.error(errorMessage(error, 'Could not create the campaign.'));
    } finally {
      setBusy(false);
    }
  };
  const fields =
    type === 'FUNDING'
      ? [
          ['target', 'Funding target (₹)', 'number'],
          ['minimum', 'Minimum investment (₹)', 'number'],
          ['maxEquity', 'Maximum equity (%)', 'number'],
          ['purpose', 'Funding purpose', 'text'],
          ['requirements', 'Investor requirements', 'text'],
        ]
      : [
          ['skills', 'Required skills (comma separated)', 'text'],
          ['experience', 'Desired experience', 'text'],
          ['responsibilities', 'Responsibilities', 'text'],
          ['hours', 'Expected hours per week', 'number'],
          ['minOwnership', 'Minimum ownership (%)', 'number'],
          ['maxOwnership', 'Maximum ownership (%)', 'number'],
          ['location', 'Location or remote preference', 'text'],
        ];
  return (
    <main className="site-container max-w-3xl py-8 sm:py-10">
      <Link to="/dashboard/startups" className="text-link inline-flex items-center gap-2 text-sm">
        <ArrowLeft size={15} /> My startups
      </Link>
      <h1 className="mt-4 text-3xl font-semibold">Create a campaign</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Seek funding, find a partner, or sell an existing startup asset through an auction or
        private offers.
      </p>
      <div className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {Object.entries(campaignKinds).map(([kind, item]) => (
          <button
            key={kind}
            type="button"
            onClick={() => setType(kind)}
            className={`min-h-11 rounded-xl border bg-white px-4 text-sm font-semibold ${kind === type ? 'border-primary text-primary' : 'border-border text-charcoal'}`}
          >
            {item.title}
          </button>
        ))}
      </div>
      {type === 'ACQUISITION' ? (
        <AcquisitionModeForm startupId={startupId} />
      ) : (
        <form onSubmit={submit} className="card mt-5 grid gap-4 sm:grid-cols-2">
          <label className="sm:col-span-2">
            <span className="mb-1.5 block text-sm font-medium">Campaign title</span>
            <input name="title" required minLength="5" maxLength="140" className="field" />
          </label>
          <label className="sm:col-span-2">
            <span className="mb-1.5 block text-sm font-medium">Description</span>
            <textarea name="description" required minLength="20" rows="4" className="field" />
          </label>
          {fields.map(([name, label, inputType]) => (
            <label
              key={name}
              className={
                ['purpose', 'requirements', 'responsibilities'].includes(name)
                  ? 'sm:col-span-2'
                  : ''
              }
            >
              <span className="mb-1.5 block text-sm font-medium">{label}</span>
              {inputType === 'textarea' ? (
                <textarea name={name} rows="3" required className="field" />
              ) : (
                <input
                  name={name}
                  type={inputType}
                  min={inputType === 'number' ? '0' : undefined}
                  required
                  className="field"
                />
              )}
            </label>
          ))}
          <label>
            <span className="mb-1.5 block text-sm font-medium">Starts (your local time)</span>
            <input name="startsAt" type="datetime-local" required className="field" />
          </label>
          <label>
            <span className="mb-1.5 block text-sm font-medium">Deadline (your local time)</span>
            <input name="endsAt" type="datetime-local" required className="field" />
          </label>
          <label className="sm:col-span-2">
            <span className="mb-1.5 block text-sm font-medium">Offer visibility</span>
            <select name="visibility" className="field">
              <option value="PRIVATE">Private to founder and proposal owner</option>
              <option value="COUNT_ONLY">Show proposal count</option>
              <option value="PUBLIC_TERMS">Show offer terms publicly</option>
            </select>
          </label>
          <p className="sm:col-span-2 text-xs leading-5 text-muted-foreground">
            Your campaign is saved as a draft first. Publish from the campaign page after reviewing
            its details.
          </p>
          <Button type="submit" variant="primary" disabled={busy} className="sm:col-span-2">
            {busy ? 'Saving…' : 'Create draft'}
          </Button>
        </form>
      )}
    </main>
  );
}
