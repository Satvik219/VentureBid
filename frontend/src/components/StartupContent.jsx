import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StartupLogo } from '@/components/StartupCard';
import { Button } from '@/components/ui/button';
import { startupImageUrl } from '@/services/api';
import {
  campaignTypes,
  startupIndustries,
  startupStages,
} from '../../../shared/startup-options.js';

const fields = [
  ['problem', 'Problem'],
  ['solution', 'Solution'],
  ['description', 'Product'],
  ['businessModel', 'Business model'],
  ['targetCustomers', 'Target customers'],
];

export function StartupContent({ startup }) {
  const cover = startup.images?.find((image) => image.kind === 'COVER')?.url;
  const screenshots =
    startup.images?.filter((image) => image.kind === 'SCREENSHOT' && image.url) ?? [];
  return (
    <article className="min-w-0">
      <header className="overflow-hidden rounded-lg border border-border bg-white">
        {cover && (
          <img
            src={startupImageUrl(cover)}
            alt={`${startup.name} cover`}
            className="max-h-[310px] w-full object-cover"
          />
        )}
        <div className="p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-4">
            <StartupLogo startup={startup} className="size-14 text-xl" />
            <div className="min-w-0 max-w-full">
              <h1 className="break-words text-2xl font-semibold tracking-tight sm:text-4xl">
                {startup.name || 'Untitled startup'}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {[
                  startupIndustries[startup.industry],
                  startupStages[startup.stage],
                  startup.isDemo && 'DEMO · Fictional startup',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>
          {startup.tagline && (
            <p className="mt-4 break-words text-base leading-7 text-charcoal">{startup.tagline}</p>
          )}
          {(startup.demoUrl || startup.websiteUrl) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {safeLink(startup.demoUrl) && (
                <Button asChild>
                  <a href={startup.demoUrl} target="_blank" rel="noreferrer">
                    Product demo <ArrowUpRight size={15} aria-hidden="true" />
                  </a>
                </Button>
              )}
              {safeLink(startup.websiteUrl) && (
                <Button asChild variant="outline">
                  <a href={startup.websiteUrl} target="_blank" rel="noreferrer">
                    Website or GitHub <ArrowUpRight size={15} aria-hidden="true" />
                  </a>
                </Button>
              )}
            </div>
          )}
        </div>
      </header>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_310px]">
        <div className="min-w-0 space-y-5">
          {(fields.some(([key]) => startup[key]) || screenshots.length > 0) && (
            <section className="card space-y-5">
              {fields.map(
                ([key, title]) =>
                  startup[key] && (
                    <div key={key}>
                      <h2 className="text-lg font-semibold">{title}</h2>
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-charcoal">
                        {startup[key]}
                      </p>
                    </div>
                  ),
              )}
              {screenshots.length > 0 && (
                <div>
                  <h2 className="text-lg font-semibold">Product screenshots</h2>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {screenshots.map((image, index) => (
                      <a
                        key={image.id}
                        href={startupImageUrl(image.url)}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open screenshot ${index + 1}`}
                        className="overflow-hidden rounded-md border border-border"
                      >
                        <img
                          src={startupImageUrl(image.url)}
                          loading="lazy"
                          alt={`${startup.name} product screenshot ${index + 1}`}
                          className="h-36 w-full object-contain"
                        />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
          {(startup.traction || startup.revenue) && (
            <section className="card">
              <h2 className="text-lg font-semibold">Reported traction</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Information supplied by the founder. Independent verification is unavailable.
              </p>
              {startup.traction && (
                <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7">
                  {startup.traction}
                </p>
              )}
              {startup.revenue && (
                <div className="mt-4">
                  <h3 className="text-sm font-semibold">Reported revenue</h3>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-7">
                    {startup.revenue}
                  </p>
                </div>
              )}
            </section>
          )}
        </div>
        <aside className="min-w-0 space-y-4">
          <section className="card">
            <h2 className="text-lg font-semibold">Founder and team</h2>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">
              {startup.founderInfo || 'Founder details will appear here when added.'}
            </p>
            {startup.teamSize && (
              <p className="mt-2 text-sm text-muted-foreground">Team size {startup.teamSize}</p>
            )}
            {startup.techStack?.length > 0 && (
              <>
                <h3 className="mt-4 text-sm font-semibold">Technology stack</h3>
                <p className="mt-1 break-words text-sm text-muted-foreground">
                  {startup.techStack.join(', ')}
                </p>
              </>
            )}
          </section>
          {startup.campaign && (
            <section className="card">
              <h2 className="text-lg font-semibold">Campaigns</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {startup.isDemo && 'Demo · '}
                {campaignTypes[startup.campaign.type]}
              </p>
              {startup.campaign.type === 'ACQUISITION' && (
                <p
                  className={`text-sm font-semibold ${['CLOSED', 'SELECTED', 'NO_DEAL'].includes(startup.campaign.status) ? 'text-red-700' : 'text-deep'}`}
                >
                  {['CLOSED', 'SELECTED', 'NO_DEAL'].includes(startup.campaign.status)
                    ? 'Closed'
                    : startup.campaign.status === 'SCHEDULED'
                      ? 'Upcoming auction'
                      : startup.campaign.sellingMode === 'OPEN_MARKETPLACE'
                        ? startup.campaign.offersCloseAt &&
                          new Date(startup.campaign.offersCloseAt) <= new Date()
                          ? 'Offer submissions closed'
                          : 'Open to offers'
                        : 'Live now'}
                </p>
              )}
              {startup.campaign.amountPaise && (
                <p className="text-sm font-semibold">
                  {startup.campaign.type === 'FUNDING' ? 'Target ' : 'Starting price '}
                  {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(
                    Number(startup.campaign.amountPaise) / 100,
                  )}
                </p>
              )}
              <Link
                to={'/campaigns/' + startup.campaign.id}
                className="text-link mt-3 inline-block text-sm"
              >
                View campaign
              </Link>
            </section>
          )}
        </aside>
      </div>
    </article>
  );
}

function safeLink(value) {
  // Unsaved preview values abhi backend validation se nahi guzre hote.
  if (!value) return false;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}
