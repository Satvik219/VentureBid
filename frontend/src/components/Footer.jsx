import { ArrowUpRight, Github, Linkedin, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Brand } from '@/layouts/Brand';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-indigo-900 bg-[#17143e] text-white">
      <div className="site-container grid gap-9 py-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.3fr] lg:py-14">
        <div><Link to="/" aria-label="VentureBid home"><Brand inverse /></Link><p className="mt-4 max-w-xs text-sm leading-6 text-indigo-200">Where ambitious ideas meet the people ready to move them forward.</p><div className="mt-4 flex gap-3 text-indigo-200"><a aria-label="VentureBid on GitHub" href="https://github.com" className="grid size-9 place-items-center rounded-full border border-white/15 hover:bg-white/10"><Github size={16}/></a><a aria-label="VentureBid on LinkedIn" href="https://linkedin.com" className="grid size-9 place-items-center rounded-full border border-white/15 hover:bg-white/10"><Linkedin size={16}/></a></div></div>
        <nav aria-label="Product links" className="grid content-start gap-3 text-sm"><strong>Product</strong><Link to="/explore" className="text-indigo-200 hover:text-white">Explore startups</Link><Link to="/how-it-works" className="text-indigo-200 hover:text-white">How it works</Link><Button asChild variant="white" className="mt-1 justify-self-start"><Link to="/startups/new">List Your Startup</Link></Button></nav>
        <nav aria-label="Company links" className="grid content-start gap-3 text-sm"><strong>Company</strong><Link to="/how-it-works" className="text-indigo-200 hover:text-white">About VentureBid</Link><Link to="/login" className="text-indigo-200 hover:text-white">Sign in</Link><a href="mailto:hello@venturebid.com" className="text-indigo-200 hover:text-white">Contact</a></nav>
        <div><strong className="text-sm">Ideas worth sharing</strong><p className="mt-2 text-sm leading-6 text-indigo-200">Get occasional marketplace updates in your inbox.</p><form className="mt-3 flex gap-2" onSubmit={(event)=>event.preventDefault()}><label className="sr-only" htmlFor="footer-email">Newsletter email</label><input id="footer-email" type="email" placeholder="you@example.com" className="min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-3 py-2.5 text-sm text-white placeholder:text-indigo-200"/><button aria-label="Subscribe to updates" className="grid size-11 shrink-0 place-items-center rounded-xl border border-white bg-white text-deep hover:bg-violet-50"><ArrowUpRight size={18}/></button></form><a href="mailto:hello@venturebid.com" className="mt-3 inline-flex items-center gap-2 text-xs text-indigo-200"><Mail size={13}/>hello@venturebid.com</a></div>
      </div>
      <div className="border-t border-white/10"><div className="site-container py-4 text-xs text-indigo-300">© {new Date().getFullYear()} VentureBid. Offers are non-binding.</div></div>
    </footer>
  );
}
