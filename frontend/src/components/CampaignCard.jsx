import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';

export function CampaignCard({ category }) {
  const Icon = category.icon;
  return (
    <article
      className={`flex flex-col items-start rounded-lg border border-border border-t-2 border-t-primary p-5 sm:p-6 ${category.surface}`}
    >
      <Icon size={21} className="text-primary" aria-hidden="true" />
      <h3 className="mt-4 text-lg font-semibold">{category.title}</h3>
      <p className="mt-2 text-sm leading-6 text-charcoal">{category.summary}</p>
      <Link
        className="text-link mt-auto inline-flex items-center gap-1 pt-4 text-sm"
        to={
          category.id === 'funding'
            ? '/funding'
            : category.id === 'partnerships'
              ? '/partnerships'
              : '/acquisitions'
        }
      >
        How {category.label} works <ArrowUpRight size={14} aria-hidden="true" />
      </Link>
    </article>
  );
}
