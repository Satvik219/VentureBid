import { Github, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Brand } from '@/layouts/Brand';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-charcoal bg-charcoal text-white">
      <div className="site-container grid gap-9 py-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.3fr] lg:py-14">
        <div>
          <Link to="/" aria-label="VentureBid home">
            <Brand inverse />
          </Link>
          <p className="mt-4 max-w-xs text-sm leading-6 text-indigo-200">
            Where ambitious ideas meet the people ready to move them forward.
          </p>
          <div className="mt-4 flex gap-3 text-indigo-200">
            <a
              aria-label="VentureBid on GitHub"
              href="https://github.com/Satvik219/VentureBid"
              className="grid size-9 place-items-center rounded-full bg-white text-charcoal hover:bg-muted"
            >
              <Github size={16} />
            </a>
          </div>
        </div>
        <nav aria-label="Product links" className="grid content-start gap-3 text-sm">
          <strong>Product</strong>
          <Link to="/explore" className="text-indigo-200 hover:text-white">
            Explore startups
          </Link>
          <Link to="/how-it-works" className="text-indigo-200 hover:text-white">
            How it works
          </Link>
          <Link to="/startups/new" className="text-indigo-200 hover:text-white">
            List a startup
          </Link>
        </nav>
        <nav aria-label="Company links" className="grid content-start gap-3 text-sm">
          <strong>Company</strong>
          <Link to="/how-it-works" className="text-indigo-200 hover:text-white">
            About VentureBid
          </Link>
          <Link to="/login" className="text-indigo-200 hover:text-white">
            Sign in
          </Link>
          <div className="mt-1 grid gap-1 border-t border-white/10 pt-3">
            <strong>Founder and Creator</strong>
            <span className="text-indigo-200">Satvik Kumar Nayak</span>
          </div>
        </nav>
        <div className="flex flex-col items-start gap-y-2">
          <strong className="text-sm">Contact</strong>
          <a
            href="mailto:venturebid@gmail.com"
            className="inline-flex items-center gap-2 text-xs text-indigo-200"
          >
            <Mail size={13} />
            venturebid@gmail.com
          </a>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="site-container py-4 text-xs text-indigo-300">
          © {new Date().getFullYear()} VentureBid. Offers are non-binding.
        </div>
      </div>
    </footer>
  );
}
