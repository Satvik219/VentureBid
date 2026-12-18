import { ArrowUpRight, Layers3 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { startupIndustries, startupStages } from '../../../shared/startup-options.js';

export function StartupLogo({ startup, className = '' }) {
  const logo = startup.images?.find((image) => image.kind === 'LOGO')?.url;
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-muted text-primary ${className}`}
    >
      {logo ? (
        <img src={logo} alt="" loading="lazy" className="size-full object-contain" />
      ) : (
        <span className="font-bold" aria-hidden="true">
          {startup.name?.trim().charAt(0).toUpperCase() || 'V'}
        </span>
      )}
    </span>
  );
}

export function StartupCard({ startup }) {
  const cover = startup.images?.find((image) => image.kind === 'COVER')?.url;
  const stageStyle = {
    EARLY_STAGE: 'bg-amber-50 text-amber-800',
    PROTOTYPE: 'bg-cyan-50 text-cyan-800',
    MVP: 'bg-emerald-50 text-emerald-800',
    REVENUE_GENERATING: 'bg-violet-50 text-violet-800',
    IDEA: 'bg-rose-50 text-rose-800',
  }[startup.stage] ?? 'bg-violet-50 text-violet-800';
  return (
    <article className="startup-card flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-white">
      {cover && (
        <img src={cover} alt="" loading="lazy" className="h-32 w-full rounded-t-lg object-cover" />
      )}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex min-w-0 items-center gap-3">
          <StartupLogo startup={startup} className="size-12 !rounded-2xl !border-violet-100 !bg-gradient-to-br !from-violet-100 !to-fuchsia-100" />
          <div className="min-w-0">
            <h3 className="break-words text-base font-semibold">{startup.name}</h3>
            <p className="text-xs font-medium text-muted-foreground">{startupIndustries[startup.industry]}</p>
          </div>
        </div>
        <p className="mt-3 line-clamp-2 text-sm leading-6 text-charcoal">{startup.tagline}</p>
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ${stageStyle}`}>
            <Layers3 size={13} aria-hidden="true" />
            {startupStages[startup.stage]}
          </span>
          {startup.isDemo && <span>Demo listing</span>}
        </div>
        <div className="mt-auto pt-5">
          <Button asChild variant="primary" className="w-full">
            <Link to={`/startups/${startup.id}`}>
              View Startup <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>
    </article>
  );
}
