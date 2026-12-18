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

  const icon = <ArrowLeft size={17} aria-hidden="true" />;
  return (
    <nav aria-label="Back navigation" className="site-container pt-3">
      {canGoBack ? (
        <Button variant="outline" onClick={() => navigate(-1)}>
          {icon} Back
        </Button>
      ) : (
        <Button asChild variant="outline">
          <Link
            to={parentRoute(pathname)}
            state={pathname === '/register' ? location.state : undefined}
            replace
          >
            {icon} Back
          </Link>
        </Button>
      )}
    </nav>
  );
}
