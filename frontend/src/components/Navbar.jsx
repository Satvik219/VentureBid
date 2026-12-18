// Mobile menu disclosure hai, modal nahi. Route badalne ya Escape press karne
// par menu close hota hai, aur keyboard focus trigger par laut sakta hai.
import { useEffect, useRef, useState } from 'react';
import { Bell, Bookmark, LogIn, Menu, Plus, Search, UserRound, X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { BackNavigation } from '@/components/BackNavigation';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { Brand } from '@/layouts/Brand';

const links = [
  ['Explore Startups', '/explore'],
  ['Funding', '/funding'],
  ['Partnerships', '/partnerships'],
  ['Acquisitions', '/acquisitions'],
  ['Live Auctions', '/auctions'],
  ['How It Works', '/how-it-works'],
];

export function Navbar() {
  const { user } = useAuth();
  const location = useLocation();
  const [openFor, setOpenFor] = useState(null);
  const trigger = useRef(null);
  const open = openFor === location.key;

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
    <header className="sticky top-0 z-30 border-b border-border bg-white shadow-sm">
      <div className="flex min-h-[68px]">
        <BackNavigation />
        <div className="site-container flex min-w-0 flex-1 items-center justify-between gap-2 max-[374px]:px-2 sm:gap-4">
          <Link to="/" aria-label="VentureBid home">
            <Brand />
          </Link>
          <nav aria-label="Main navigation" className="hidden items-center gap-3 xl:flex 2xl:gap-5">
            {links.map(([label, to]) => (
              <Link
                key={label}
                to={to}
                aria-current={location.pathname + location.hash === to ? 'page' : undefined}
                className={`nav-link whitespace-nowrap text-sm hover:text-primary aria-[current=page]:text-primary ${to === '/auctions' ? 'font-bold text-primary' : 'font-medium text-charcoal'}`}
              >
                {label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Button variant="outline" asChild className="hidden !px-2.5 sm:inline-flex">
              <Link to="/explore#startup-search" aria-label="Search startups">
                <Search size={17} aria-hidden="true" />
              </Link>
            </Button>
            {user && (
              <div className="hidden gap-1.5 xl:flex">
                <Button variant="outline" asChild className="!px-2.5">
                  <Link to="/dashboard#watchlist" aria-label="Watchlist">
                    <Bookmark size={16} aria-hidden="true" />
                  </Link>
                </Button>
                <Button variant="outline" asChild className="!px-2.5">
                  <Link to="/dashboard#notifications" aria-label="Notifications">
                    <Bell size={17} aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            )}
            <Button asChild variant="primary" className="hidden md:inline-flex">
              <Link to="/startups/new">
                <Plus size={16} aria-hidden="true" />
                List Your Startup
              </Link>
            </Button>
            {user ? (
              <Button asChild variant="outline" className="size-11 !p-0">
                <Link to="/dashboard" aria-label="Your dashboard">
                  {user.avatarUrl ? (
                    <img src={user.avatarUrl} alt="" className="size-7 rounded-full object-cover" />
                  ) : (
                    <UserRound size={17} aria-hidden="true" />
                  )}
                </Link>
              </Button>
            ) : (
              <Button asChild variant="outline" className="max-[374px]:size-11 max-[374px]:!p-0">
                <Link to="/login">
                  <LogIn size={17} className="hidden max-[374px]:block" aria-hidden="true" />
                  <span className="max-[374px]:sr-only">Sign in</span>
                </Link>
              </Button>
            )}
            <button
              ref={trigger}
              type="button"
              aria-expanded={open}
              aria-controls="mobile-nav"
              aria-label={open ? 'Close navigation' : 'Open navigation'}
              onClick={() => setOpenFor(open ? null : location.key)}
              className="grid size-11 place-items-center rounded-md border border-border bg-white xl:hidden"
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
          className="site-container max-h-[70dvh] overflow-auto border-t border-border bg-white py-4 xl:hidden"
        >
          <div className="grid gap-1">
            {links.map(([label, to]) => (
              <Link
                key={label}
                to={to}
                className="rounded-md px-3 py-2.5 text-sm font-medium hover:bg-muted"
              >
                {label}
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
            <Button asChild variant="primary" className="mt-2 justify-self-start">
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
