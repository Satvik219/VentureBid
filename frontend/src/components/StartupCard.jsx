import { ArrowUpRight, Layers3 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { WatchButton } from '@/components/Watchlist';
import { startupImageUrl } from '@/services/api';
import { startupIndustries, startupStages } from '../../../shared/startup-options.js';

const requirements = {
  FUNDING: 'Requires Funding',
  PARTNERSHIP: 'Requires Partnership',
  ACQUISITION: 'Requires Acquisition',
};
const statusStyles = {
  ACTIVE: 'font-semibold text-emerald-700',
  CLOSED: 'font-semibold text-red-700',
};
const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

function AuctionTimeLeft({ endsAt }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);
  const minutes = Math.max(0, Math.ceil((new Date(endsAt) - now) / 60_000));
  if (!minutes) return <span>Auction ending</span>;
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const duration = days
    ? `${days}d ${hours}h`
    : hours
      ? `${hours}h ${minutes % 60}m`
      : `${minutes}m`;
  return <span>{duration} remaining</span>;
}

export function StartupLogo({ startup, className = '' }) {
  const logo = startup.images?.find((image) => image.kind === 'LOGO')?.url;
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-muted text-primary ${className}`}
    >
      {logo ? (
        <img
          src={startupImageUrl(logo)}
          alt=""
          loading="lazy"
          className="size-full object-contain"
        />
      ) : (
        <span className="font-bold" aria-hidden="true">
          {startup.name?.trim().charAt(0).toUpperCase() || 'V'}
        </span>
      )}
    </span>
  );
}

export function StartupCard({ startup, campaign }) {
  const demoPreview = startup.isDemoPreview || campaign?.isDemoPreview;
  const cover = startup.images?.find((image) => image.kind === 'COVER')?.url;
  const productPreview = startup.images?.find((image) => image.kind === 'SCREENSHOT')?.url;
  const opportunity = campaign ?? startup.campaign;
  const acquisition = campaign?.acquisitionDetails;
  const marketplace = opportunity?.sellingMode === 'OPEN_MARKETPLACE';
  const auction = opportunity?.type === 'ACQUISITION' && !marketplace;
  const hasHighestBid = acquisition?.hasHighestBid ?? opportunity?.hasHighestBid;
  const amount = marketplace
    ? opportunity.expectedPricePaise
    : (campaign?.fundingDetails?.targetPaise ??
      acquisition?.currentBidPaise ??
      opportunity?.currentBidPaise ??
      opportunity?.amountPaise);
  const role = campaign?.partnershipDetails?.requiredSkills?.[0];
  const campaignStatus = opportunity?.status;
  const closed = ['CLOSED', 'SELECTED', 'CANCELLED', 'NO_DEAL'].includes(campaignStatus);
  const offersClosed =
    marketplace && opportunity.offersCloseAt && new Date(opportunity.offersCloseAt) <= new Date();
  const activity = closed
    ? 'Closed'
    : campaignStatus === 'SCHEDULED'
      ? opportunity.type === 'ACQUISITION'
        ? 'Upcoming auction'
        : 'Scheduled'
      : campaignStatus === 'ACTIVE'
        ? marketplace
          ? offersClosed
            ? 'Offer submissions closed'
            : 'Open to offers'
          : opportunity.type === 'ACQUISITION'
            ? 'Live now'
            : 'Open for proposals'
        : campaignStatus?.toLowerCase().replaceAll('_', ' ');
  const stageStyle =
    {
      EARLY_STAGE: 'bg-amber-50 text-amber-800',
      PROTOTYPE: 'bg-cyan-50 text-cyan-800',
      MVP: 'bg-emerald-50 text-emerald-800',
      REVENUE_GENERATING: 'bg-violet-50 text-violet-800',
      IDEA: 'bg-rose-50 text-rose-800',
    }[startup.stage] ?? 'bg-violet-50 text-violet-800';
  return (
    <article className="startup-card flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-white">
      {cover && (
        <img
          src={startupImageUrl(cover)}
          alt=""
          loading="lazy"
          className="h-32 w-full rounded-t-lg object-cover"
        />
      )}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex min-w-0 items-center gap-3">
          <StartupLogo
            startup={startup}
            className="size-12 !rounded-2xl !border-violet-100 !bg-gradient-to-br !from-violet-100 !to-fuchsia-100"
          />
          <div className="min-w-0">
            <h3 className="break-words text-base font-semibold">{startup.name}</h3>
            <p className="text-xs font-medium text-muted-foreground">
              {startupIndustries[startup.industry]}
            </p>
          </div>
        </div>
        <p className="mt-3 line-clamp-2 text-sm leading-6 text-charcoal">{startup.tagline}</p>
        {productPreview && (
          <img
            src={startupImageUrl(productPreview)}
            alt={startup.name + ' product preview'}
            loading="lazy"
            className="mt-3 h-24 w-full rounded-lg border border-border object-cover object-top"
          />
        )}
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ${stageStyle}`}
          >
            <Layers3 size={13} aria-hidden="true" />
            {startupStages[startup.stage]}
          </span>
          {startup.isDemo && (
            <span className="rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-900">
              DEMO
            </span>
          )}
          {opportunity && (
            <span className="rounded-full bg-violet-100 px-2.5 py-1 font-semibold text-violet-900">
              {requirements[opportunity.type]}
            </span>
          )}
          {campaignStatus && (
            <span className={statusStyles[closed || offersClosed ? 'CLOSED' : campaignStatus]}>
              {activity}
            </span>
          )}
        </div>
        {opportunity && (campaign || opportunity.type === 'ACQUISITION') && (
          <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
            {amount != null && (
              <span>
                {marketplace
                  ? 'Expected price '
                  : auction
                    ? hasHighestBid
                      ? 'Current bid '
                      : 'Starting price '
                    : 'Funding target '}
                {rupees.format(Number(amount) / 100)}
              </span>
            )}
            {marketplace && opportunity.minimumOfferPaise && (
              <span>
                Minimum offer {rupees.format(Number(opportunity.minimumOfferPaise) / 100)}
              </span>
            )}
            {role && <span>{role}</span>}
            {campaign && !marketplace && (
              <span>
                {campaign.activeProposalCount} {acquisition ? 'bids' : 'proposals'}
              </span>
            )}
            {campaignStatus === 'SCHEDULED' && opportunity.type === 'ACQUISITION' && (
              <span>
                Starts{' '}
                {new Date(opportunity.startsAt).toLocaleString(undefined, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </span>
            )}
            {auction && campaignStatus === 'ACTIVE' && opportunity.endsAt && (
              <AuctionTimeLeft endsAt={opportunity.endsAt} />
            )}
            {!auction &&
              !marketplace &&
              campaign?.endsAt &&
              ['ACTIVE', 'SCHEDULED'].includes(campaignStatus) && (
                <span>Closes {new Date(opportunity.endsAt).toLocaleDateString()}</span>
              )}
          </div>
        )}
        <div className="mt-auto flex items-center gap-2 pt-5">
          <Button asChild variant="solid" className="flex-1">
            <Link
              to={
                campaign || opportunity?.type === 'ACQUISITION'
                  ? `/${auction ? 'auctions' : 'campaigns'}/${opportunity.id}${marketplace && !closed && !offersClosed && !demoPreview ? '#acquisition-offers' : ''}`
                  : `/startups/${startup.id}`
              }
            >
              {campaign || opportunity?.type === 'ACQUISITION'
                ? demoPreview
                  ? 'View demo campaign'
                  : marketplace
                    ? closed || offersClosed
                      ? 'View listing'
                      : 'Submit acquisition offer'
                    : auction
                      ? campaignStatus === 'ACTIVE'
                        ? 'Enter live auction'
                        : 'View auction'
                      : 'View campaign'
                : 'View Startup'}{' '}
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </Button>
          {!demoPreview && <WatchButton startupId={startup.id} campaignId={campaign?.id} compact />}
        </div>
      </div>
    </article>
  );
}
