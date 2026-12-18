// Router ka history index app ke andar ki entries batata hai. Direct URL aur
// auth redirects ke liye parent route use karte hain, taaki Back redirect loop me na jaye.
import { ArrowLeft } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';

function parentRoute(pathname) {
  if (pathname === '/register') return '/login';
  if (pathname === '/profile' || pathname === '/dashboard/startups') return '/dashboard';
  if (pathname === '/startups/new' || pathname.startsWith('/dashboard/startups/'))
    return '/dashboard/startups';
  if (pathname.startsWith('/startups/')) return '/explore';
  return '/';
}

export function BackNavigation() {
  const location = useLocation();
  const navigate = useNavigate();
  const pathname = location.pathname.replace(/\/+$/, '') || '/';
  const authRedirect = ['/login', '/register'].includes(pathname) && Boolean(location.state?.from);
  const canGoBack = window.history.state?.idx > 0 && !authRedirect;

  if (pathname === '/' && !canGoBack) return null;

  const label = (
    <>
      <ArrowLeft size={17} aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">Back</span>
    </>
  );
  const size = 'shrink-0 max-sm:size-11 max-sm:!p-0';
  return (
    <nav aria-label="Back navigation" className="shrink-0">
      {canGoBack ? (
        <Button className={size} variant="outline" onClick={() => navigate(-1)}>
          {label}
        </Button>
      ) : (
        <Button asChild className={size} variant="outline">
          <Link
            to={parentRoute(pathname)}
            state={pathname === '/register' ? location.state : undefined}
            replace
          >
            {label}
          </Link>
        </Button>
      )}
    </nav>
  );
}
