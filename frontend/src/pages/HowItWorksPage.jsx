import {
  ArrowRight,
  CircleHelp,
  FileText,
  Handshake,
  Search,
  ShieldCheck,
  UserRoundPlus,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { opportunityTypes } from '@/lib/marketplace';

// Explains today's marketplace and how funding and partnership campaigns work.
export function HowItWorksPage() {
  const journey = [
    [
      '01',
      'Create your profile',
      UserRoundPlus,
      'Share your startup, what you are building and where you want to go.',
    ],
    [
      '02',
      'Explore the marketplace',
      Search,
      'Find teams by industry, stage and the opportunity they are seeking.',
    ],
    [
      '03',
      'Start a conversation',
      Handshake,
      'Connect around funding, partnerships or an acquisition.',
    ],
  ];

  return (
    <main className="site-container py-9 sm:py-12">
      <section className="rounded-[1.5rem] bg-gradient-to-br from-deep via-primary-hover to-primary px-6 py-10 text-white sm:px-10 sm:py-14">
        <span className="text-xs font-bold uppercase tracking-[.18em] text-fuchsia-200">
          From idea to opportunity
        </span>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl">
          A clearer path to <span className="text-fuchsia-200">what’s next.</span>
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-7 text-indigo-100">
          Founders publish a startup profile and open funding or partnership campaigns. Visitors can
          explore public listings and submit proposals to active campaigns.
        </p>
        <div className="mt-7 flex flex-wrap gap-2">
          <Button asChild>
            <Link to="/explore">
              Explore Startups <ArrowRight size={16} />
            </Link>
          </Button>
          <Button asChild variant="primary">
            <Link to="/startups/new">List Your Startup</Link>
          </Button>
        </div>
      </section>

      <section className="mt-12">
        <div className="mb-6">
          <span className="section-kicker">A simple journey</span>
          <h2 className="mt-2 text-2xl font-semibold">Make your next move</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {journey.map(([step, title, Icon, description]) => (
            <article key={step} className="card">
              <div className="flex items-center justify-between">
                <span className="text-3xl font-bold text-violet-200">{step}</span>
                <span className="grid size-11 place-items-center rounded-2xl bg-violet-100 text-primary">
                  <Icon size={21} />
                </span>
              </div>
              <h3 className="mt-4 text-lg font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-12">
        <div className="mb-6">
          <span className="section-kicker">Ways to connect</span>
          <h2 className="mt-2 text-2xl font-semibold">Explore each opportunity</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {opportunityTypes.map(({ id, title, explanation, icon: Icon, surface }) => (
            <article key={id} id={id} className="card">
              <h3 className="flex items-center gap-3 text-xl font-semibold">
                <span
                  className={`grid size-11 shrink-0 place-items-center rounded-2xl text-deep ${surface}`}
                >
                  <Icon size={21} />
                </span>
                {title}
              </h3>
              <p className="mt-3 text-sm leading-7 text-charcoal">{explanation}</p>
            </article>
          ))}
          <article
            id="ask-this-startup"
            className="rounded-2xl border border-border bg-gradient-to-br from-accent-rose to-muted p-6"
          >
            <h3 className="flex items-center gap-3 text-xl font-semibold">
              <span className="grid size-11 place-items-center rounded-2xl bg-white text-primary">
                <FileText size={20} />
              </span>
              Ask This Startup
            </h3>
            <p className="mt-3 text-sm leading-7 text-charcoal">
              Founders share PDFs through a data room. Approved viewers can ask questions and open
              page-level citations from documents they can access.
            </p>
          </article>
        </div>
      </section>
      <p className="mt-4 flex items-start gap-3 rounded-xl bg-accent-blue p-4 text-sm leading-6 text-foreground">
        <ShieldCheck className="mt-0.5 shrink-0 text-cyan-700" size={19} />
        Offers are non-binding. Auctions and settlements are simulations. Payments and ownership
        transfers are outside this portfolio project’s scope.
      </p>

      <section className="mt-12 rounded-2xl border border-border bg-white p-6 sm:p-8">
        <h2 className="flex items-center gap-2 text-2xl font-semibold">
          <CircleHelp className="text-primary" />
          Frequently asked questions
        </h2>
        <div className="mt-5 divide-y divide-border">
          {[
            [
              'Can I browse without an account?',
              'Yes. Public startup profiles are available to explore without signing in.',
            ],
            [
              'Are offers binding?',
              'No. Offers are non-binding, and transactions remain outside the current platform.',
            ],
            [
              'What can founders publish?',
              'Founders can create a profile with the startup details they choose to make public.',
            ],
          ].map(([question, answer]) => (
            <details key={question} className="group py-4">
              <summary className="cursor-pointer font-semibold">{question}</summary>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{answer}</p>
            </details>
          ))}
        </div>
      </section>
      <section className="mt-8 rounded-2xl bg-gradient-to-r from-deep to-primary p-7 text-white sm:p-9">
        <h2 className="text-2xl font-semibold">Ready to explore what’s possible?</h2>
        <p className="mt-2 text-sm text-indigo-100">
          Find a startup that speaks to your next move.
        </p>
        <Button asChild variant="secondary" className="mt-5">
          <Link to="/explore">
            Explore Startups <ArrowRight size={16} />
          </Link>
        </Button>
      </section>
    </main>
  );
}
