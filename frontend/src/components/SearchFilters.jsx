import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  campaignTypes,
  startupIndustries,
  startupStages,
} from '../../../shared/startup-options.js';

const filters = [
  ['industry', 'Industry', startupIndustries, 'All industries'],
  ['stage', 'Startup stage', startupStages, 'All stages'],
  ['campaign', 'Campaign type', campaignTypes, 'All campaign types'],
  ['sort', 'Sort by', { recent: 'Newest first', relevance: 'Relevance', name: 'Name A–Z' }],
];

export function SearchFilters({ params, onChange }) {
  function submit(event) {
    event.preventDefault();
    const next = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (value.trim() && !(key === 'sort' && value === 'recent')) next.set(key, value.trim());
    }
    onChange(next);
  }

  return (
    <form
      id="startup-search"
      role="search"
      aria-label="Filter startups"
      onSubmit={submit}
      className="rounded-2xl border border-white bg-gradient-to-br from-violet-50 to-cyan-50 p-4 shadow-sm shadow-violet-900/5 sm:p-5"
    >
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 basis-48">
          <span className="mb-1.5 block text-sm font-medium">Search startups</span>
          <span className="relative block">
            <Search
              size={17}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              name="q"
              defaultValue={params.get('q') ?? ''}
              maxLength={100}
              placeholder="Name, industry or idea"
              className="field !pl-9"
            />
          </span>
        </label>
        <Button type="submit">Search</Button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {filters.map(([key, label, values, all]) => (
          <div key={key} className="min-w-0 text-sm font-medium">
            <label htmlFor={`filter-${key}`}>{label}</label>
            <select
              id={`filter-${key}`}
              name={key}
              defaultValue={params.get(key) ?? (all ? '' : 'recent')}
              className="field mt-1.5"
            >
              {all && <option value="">{all}</option>}
              {Object.entries(values).map(([value, title]) => (
                <option key={value} value={value}>
                  {title}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-2 text-sm">
          <input
            className="size-4 accent-primary"
            type="checkbox"
            name="recent"
            value="1"
            defaultChecked={params.get('recent') === '1'}
          />
          Listed in the last 30 days
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => onChange(new URLSearchParams())}>
            Clear filters
          </Button>
          <Button type="submit" variant="black">
            Apply filters
          </Button>
        </div>
      </div>
    </form>
  );
}
