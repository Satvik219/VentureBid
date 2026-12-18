import { Link } from 'react-router-dom';
import { Brand } from '@/layouts/Brand';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-border bg-white">
      <div className="site-container flex flex-wrap items-center justify-between gap-5 py-7">
        <Link to="/" aria-label="VentureBid home">
          <Brand />
        </Link>
        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-muted-foreground"
        >
          <Link to="/explore" className="hover:text-primary">
            Explore Startups
          </Link>
          <Link to="/how-it-works" className="hover:text-primary">
            How It Works
          </Link>
          <Link to="/startups/new" className="hover:text-primary">
            List Your Startup
          </Link>
        </nav>
      </div>
    </footer>
  );
}
