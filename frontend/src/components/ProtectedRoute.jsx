// Session restore complete hone tak private page mount nahi hota. Login ke
// baad router user ko usi app route par lauta sakta hai.
import { Navigate, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';

export function ProtectedRoute({ children }) {
  const { status, restore } = useAuth();
  const location = useLocation();
  if (status === 'loading')
    return (
      <main className="site-container py-12">
        <p role="status">Checking your session…</p>
      </main>
    );
  if (status === 'unavailable')
    return (
      <main className="site-container py-12">
        <h1 className="text-2xl font-semibold">VentureBid is temporarily unavailable</h1>
        <Button onClick={restore} className="mt-4">
          Try again
        </Button>
      </main>
    );
  if (status !== 'authenticated')
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  return children;
}
