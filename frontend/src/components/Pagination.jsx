import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export function Pagination({ page, total, limit, path, params }) {
  const lastPage = Math.min(1000, Math.max(1, Math.ceil(total / limit)));
  if (lastPage === 1 && page === 1) return null;
  function pageUrl(value) {
    const next = new URLSearchParams(params);
    if (value > 1) next.set('page', value);
    else next.delete('page');
    return `${path}${next.size ? '?' + next : ''}`;
  }

  return (
    <nav aria-label="Pagination" className="mt-6 flex flex-wrap items-center justify-between gap-2">
      {page > 1 && (
        <Button asChild variant="outline">
          <Link to={pageUrl(Math.min(lastPage, page - 1))}>
            <ChevronLeft size={16} aria-hidden="true" />
            Previous
          </Link>
        </Button>
      )}
      <span className="text-sm text-muted-foreground">
        Page {page} of {lastPage}
      </span>
      {page < lastPage && (
        <Button asChild variant="outline">
          <Link to={pageUrl(page + 1)}>
            Next <ChevronRight size={16} aria-hidden="true" />
          </Link>
        </Button>
      )}
    </nav>
  );
}
