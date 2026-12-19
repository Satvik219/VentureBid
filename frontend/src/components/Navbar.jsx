// Mobile menu disclosure hai, modal nahi. Route badalne ya Escape press karne
// par menu close hota hai, aur keyboard focus trigger par laut sakta hai.
import { useEffect, useRef, useState } from 'react';
import { Bell, Bookmark, Menu, Plus, Search, UserRound, X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { BackNavigation } from '@/components/BackNavigation';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { Brand } from '@/layouts/Brand';
import { errorMessage } from '@/services/api';

const links = [
  ['Explore Startups', '/explore'],
  ['Funding', '/funding'],
  ['Partnerships', '/partnerships'],
  ['Acquisitions', '/acquisitions'],
  ['Live Auctions', '/auctions'],
  ['How It Works', '/how-it-works'],
];
const authButtonClass = 'min-h-9 rounded-lg px-2.5 text-xs whitespace-nowrap';

function IconLink({ to, label, className = '', children }) {
  return (
    <Button variant="outline" asChild className={`group relative !px-2.5 ${className}`}>
      <Link to={to} aria-label={label}>
        {children}
        <span
          aria-hidden="true"
          className="pointer-events-none invisible absolute left-1/2 top-full z-10 mt-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-charcoal px-2 py-1 text-xs text-white opacity-0 transition-opacity group-hover:visible group-hover:opacity-100 group-focus-visible:visible group-focus-visible:opacity-100"
        >
          {label}
        </span>
      </Link>
    </Button>
  );
}

export function Navbar() {
  const { user, signOut, status } = useAuth();
  const location = useLocation();
  const [openFor, setOpenFor] = useState(null);
  const [signingOut, setSigningOut] = useState(false);
  const trigger = useRef(null);
  const open = openFor === location.key;
  const currentPage = (to) => location.pathname === to;

  async function logout() {
    setSigningOut(true);
    try {
      await signOut();
    } catch (error) {
      toast.error(errorMessage(error, 'Sign-out could not be completed.'));
    } finally {
      setSigningOut(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    const close = (event) => {
      if (event.key === 'Escape') {
        setOpenFor(null);
        trigger.current?.focus();
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background shadow-sm">
      <div className="flex min-h-[68px]">
        <BackNavigation />
        <div className="site-container flex min-w-0 flex-1 items-center justify-between gap-2 max-[374px]:px-2 sm:gap-4">
          <Link
            to="/"
            aria-label="VentureBid home"
            className="shrink-0 max-[399px]:[&>span>span]:sr-only"
          >
            <Brand />
          </Link>
          <nav aria-label="Main navigation" className="hidden items-center gap-3 xl:flex 2xl:gap-5">
            {links.map(([label, to]) => (
              <Link
                key={label}
                to={to}
                aria-current={currentPage(to) ? 'page' : undefined}
                className="nav-link whitespace-nowrap text-sm font-medium text-charcoal hover:text-primary aria-[current=page]:text-primary"
              >
                {to === '/auctions' && !currentPage(to) ? (
                  <span className="live-auctions-highlight font-semibold">{label}</span>
                ) : (
                  label
                )}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <IconLink
              to="/explore#startup-search"
              label="Search startups"
              className="hidden sm:inline-flex"
            >
              <Search size={17} aria-hidden="true" />
            </IconLink>
            {user && (
              <div className="hidden gap-1.5 xl:flex">
                <IconLink to="/dashboard#watchlist" label="Watchlist">
                  <Bookmark size={16} aria-hidden="true" />
                </IconLink>
                <IconLink to="/dashboard#notifications" label="Notifications">
                  <Bell size={17} aria-hidden="true" />
                </IconLink>
              </div>
            )}
            <Button
              asChild
              variant="primary"
              className="hidden shrink-0 whitespace-nowrap md:inline-flex"
            >
              <Link to="/startups/new">
                <Plus size={16} className="shrink-0" aria-hidden="true" />
                List Your Startup
              </Link>
            </Button>
            {user ? (
              <div className="relative flex shrink-0 items-center gap-2 sm:gap-3">
                <Button asChild variant="outline" className="size-11 shrink-0 !p-0">
                  <Link to="/dashboard" aria-label="Your dashboard">
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt=""
                        className="size-7 rounded-full object-cover"
                      />
                    ) : (
                      <UserRound size={17} aria-hidden="true" />
                    )}
                  </Link>
                </Button>
                <Button
                  variant="solid"
                  className={`${authButtonClass} min-[90rem]:absolute min-[90rem]:left-full min-[90rem]:top-1/2 min-[90rem]:ml-3 min-[90rem]:w-max min-[90rem]:-translate-y-1/2`}
                  onClick={logout}
                  disabled={signingOut}
                  aria-busy={signingOut}
                >
                  Sign out
                </Button>
              </div>
            ) : (
              status !== 'loading' && (
                <>
                  <Button asChild variant="solid" className={authButtonClass}>
                    <Link to="/login">Log in</Link>
                  </Button>
                  <Button asChild variant="solid" className={authButtonClass}>
                    <Link to="/register">Sign up</Link>
                  </Button>
                </>
              )
            )}
            <button
              ref={trigger}
              type="button"
              aria-expanded={open}
              aria-controls="mobile-nav"
              aria-label={open ? 'Close navigation' : 'Open navigation'}
              onClick={() => setOpenFor(open ? null : location.key)}
              className="grid size-11 shrink-0 place-items-center rounded-md border border-border bg-white xl:hidden"
            >
              {open ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </div>
      {open && (
        <nav
          id="mobile-nav"
          aria-label="Mobile navigation"
          className="site-container max-h-[70dvh] overflow-auto border-t border-border bg-background py-4 xl:hidden"
        >
          <div className="grid gap-1">
            {links.map(([label, to]) => (
              <Link
                key={label}
                to={to}
                aria-current={currentPage(to) ? 'page' : undefined}
                className="rounded-md px-3 py-2.5 text-sm font-medium hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:text-primary"
              >
                {to === '/auctions' && !currentPage(to) ? (
                  <span className="live-auctions-highlight font-semibold">{label}</span>
                ) : (
                  label
                )}
              </Link>
            ))}
            <Link to="/explore#startup-search" className="px-3 py-2.5 text-sm font-medium">
              Search startups
            </Link>
            {user && (
              <>
                <Link to="/dashboard#watchlist" className="px-3 py-2.5 text-sm font-medium">
                  Watchlist
                </Link>
                <Link to="/dashboard#notifications" className="px-3 py-2.5 text-sm font-medium">
                  Notifications
                </Link>
              </>
            )}
            <Button asChild variant="primary" className="mt-2 justify-self-start whitespace-nowrap">
              <Link to="/startups/new">
                <Plus size={16} aria-hidden="true" />
                List Your Startup
              </Link>
            </Button>
          </div>
        </nav>
      )}
    </header>
  );
}
