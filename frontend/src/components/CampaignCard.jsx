import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';

export function CampaignCard({ category }) {
  const Icon = category.icon;
  return (
    <article className="border-t-2 border-primary bg-white p-5 ring-1 ring-border sm:p-6">
      <Icon size={21} className="text-primary" aria-hidden="true" />
      <h3 className="mt-4 text-lg font-semibold">{category.title}</h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{category.summary}</p>
      <Link
        className="text-link mt-4 inline-flex items-center gap-1 text-sm"
        to={`/how-it-works#${category.id}`}
      >
        How {category.label} works <ArrowUpRight size={14} aria-hidden="true" />
      </Link>
    </article>
  );
}
