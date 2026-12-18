// Dashboard metrics founder ki actual listings se aate hain. Pending features
// ka status plain text hai, taaki empty data ko live analytics na samjha jaye.
import { useState } from 'react';
import { LayoutGrid, LayoutList, LogOut, Plus, UserRound } from 'lucide-react';
import { Link, NavLink, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ConfirmationDialog } from '@/components/ConfirmationDialog';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/MarketStates';
import { Pagination } from '@/components/Pagination';
import { StartupLogo } from '@/components/StartupCard';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { useResource } from '@/hooks/use-resource';
import { errorMessage } from '@/services/api';
import { startupStages, startupStatuses } from '../../../shared/startup-options.js';
import { CampaignNotifications } from '@/pages/AcquisitionMarketplace';

const pendingFeatures = [
  [
    'my-campaigns',
    'My Campaigns',
    'Create a campaign once funding, partnership, and acquisition tools are available.',
  ],
  [
    'my-funding',
    'My Funding Proposals',
    'Funding proposals will appear here when funding campaigns launch.',
  ],
  [
    'my-partnerships',
    'My Partnership Proposals',
    'Partnership proposals will appear here when partner campaigns launch.',
  ],
  ['my-bids', 'My Acquisition Bids', 'Track bids here once simulated auctions are available.'],
  [
    'selected-deals',
    'Selected Deals',
    'Selected offers will be available when campaigns can receive proposals.',
  ],
  ['watchlist', 'Watchlist', 'Saving startups to a watchlist is planned for a later phase.'],
];

export function DashboardPage({ list = false }) {
  const { user, request, signOut } = useAuth();
  const [params] = useSearchParams();
  const page = params.get('page') ?? '1';
  const { data, loading, error, retry } = useResource(
    list ? `/startups/mine?limit=10&page=${encodeURIComponent(page)}` : '/startups/mine?limit=4',
    request,
  );
  const [archive, setArchive] = useState(null);
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function confirmArchive() {
    setBusy(true);
    try {
      await request(`/startups/${archive.id}/archive`, { method: 'POST' });
      setArchive(null);
      retry();
      toast.success('Startup archived.');
    } catch (failure) {
      toast.error(errorMessage(failure, 'Could not archive the startup.'));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setSigningOut(true);
    try {
      await signOut();
    } catch (failure) {
      toast.error(errorMessage(failure, 'Could not sign out.'));
      setSigningOut(false);
    }
  }

  return (
    <main className="site-container grid gap-6 py-8 md:grid-cols-[12rem_minmax(0,1fr)] lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="self-start rounded-lg border border-border bg-white p-3">
        <p className="px-2 py-2 text-sm font-semibold break-words">{user.name}</p>
        <nav aria-label="Dashboard navigation" className="grid gap-1 sm:grid-cols-3 md:grid-cols-1">
          {[
            ['Overview', '/dashboard', LayoutGrid],
            ['My Startups', '/dashboard/startups', LayoutList],
            ['Acquisition Offers', '/dashboard/acquisition-offers', LayoutList],
            ['Profile settings', '/profile', UserRound],
          ].map(([label, to, Icon]) => (
            <NavLink
              key={to}
              to={to}
              end
              className={({ isActive }) =>
                `flex items-center gap-2 rounded-md px-2 py-2.5 text-sm font-medium ${isActive ? 'bg-muted text-deep' : 'bg-white hover:bg-background'}`
              }
            >
              <Icon size={16} aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
        <Button
          variant="outline"
          disabled={signingOut}
          onClick={logout}
          className="mt-3 w-full justify-start"
        >
          <LogOut size={15} aria-hidden="true" />
          {signingOut ? 'Signing out…' : 'Sign out'}
        </Button>
      </aside>
      <div className="min-w-0">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">
              {list ? 'My Startups' : 'Dashboard'}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {list
                ? 'Manage your drafts and published listings.'
                : 'Keep track of the startups you’ve listed.'}
            </p>
          </div>
          <Button asChild variant="primary">
            <Link to="/startups/new">
              <Plus size={16} aria-hidden="true" />
              List Your Startup
            </Link>
          </Button>
        </header>
        {loading ? (
          <LoadingSkeleton />
        ) : error ? (
          <ErrorState message={errorMessage(error, 'Try again in a moment.')} retry={retry} />
        ) : (
          data && (
            <>
              {!list && (
                <dl className="mb-5 grid grid-cols-3 gap-2 sm:gap-4">
                  {Object.entries(data.counts).map(([status, count]) => (
                    <div
                      key={status}
                      className="rounded-lg border border-border bg-white p-3 sm:p-4"
                    >
                      <dt className="text-xs text-muted-foreground sm:text-sm">
                        {startupStatuses[status]}
                      </dt>
                      <dd className="mt-1 text-2xl font-semibold tabular-nums">{count}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {!list && (
                <div className="mb-3 flex flex-wrap justify-between gap-2">
                  <h2 className="text-xl font-semibold">Your startups</h2>
                  <Link className="text-link text-sm" to="/dashboard/startups">
                    See all
                  </Link>
                </div>
              )}
              {data.startups.length ? (
                <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-white">
                  {data.startups.map((startup) => (
                    <li
                      key={startup.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-4"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <StartupLogo startup={startup} className="size-10" />
                        <div className="min-w-0">
                          <h3 className="break-words text-sm font-semibold">{startup.name}</h3>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {[
                              startupStatuses[startup.status],
                              startupStages[startup.stage],
                              startup.isDemo && 'Demo listing',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="outline" asChild>
                          <Link
                            to={
                              startup.status === 'PUBLISHED'
                                ? `/startups/${startup.id}`
                                : `/dashboard/startups/${startup.id}/preview`
                            }
                          >
                            {startup.status === 'PUBLISHED' ? 'View listing' : 'Preview'}
                          </Link>
                        </Button>
                        {startup.status !== 'ARCHIVED' && (
                          <Button variant="lavender" asChild>
                            <Link to={`/dashboard/startups/${startup.id}/edit`}>Edit</Link>
                          </Button>
                        )}
                        {startup.status === 'PUBLISHED' && (
                          <Button variant="outline" onClick={() => setArchive(startup)}>
                            Archive
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  title={
                    data.total ? 'No listings on this page' : 'You haven’t listed a startup yet'
                  }
                  action={
                    <Button asChild variant="primary">
                      <Link to="/startups/new">Create a startup listing</Link>
                    </Button>
                  }
                >
                  Draft a profile for a startup or software project and publish when it’s ready.
                </EmptyState>
              )}
              {list && <Pagination path="/dashboard/startups" params={params} {...data} />}
            </>
          )
        )}
        {!list && <CampaignNotifications />}
        {!list && (
          <section className="mt-8">
            <h2 className="text-xl font-semibold">Marketplace activity</h2>
            <dl className="mt-3 divide-y divide-border overflow-hidden rounded-lg border border-border bg-white">
              {pendingFeatures.map(([id, label, content]) => (
                <div id={id} key={id} className="px-4 py-3">
                  <dt className="text-sm font-semibold">{label}</dt>
                  <dd className="mt-1 text-sm text-muted-foreground">{content}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
      {archive && (
        <ConfirmationDialog
          title="Archive startup?"
          pending={busy}
          onClose={() => setArchive(null)}
          confirm={confirmArchive}
          confirmLabel="Archive listing"
        >
          <p className="text-sm leading-6">
            {archive.name} will disappear from the public marketplace. You can still preview the
            archived listing in your dashboard.
          </p>
        </ConfirmationDialog>
      )}
    </main>
  );
}
