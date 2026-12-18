// Router provider ki session state resolve hone ke baad hi protected profile
// render karta hai. Temporary API outage par retry diya jaata hai.
import { Navigate, Route, Routes } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { AuthLayout } from '@/layouts/AuthLayout';
import { AuthPage } from '@/pages/AuthPage';
import { ProfilePage } from '@/pages/ProfilePage';

export function SessionRoutes() {
  const { status, restore, user } = useAuth();
  if (status === 'loading')
    return (
      <AuthLayout>
        <p role="status">Checking your session…</p>
      </AuthLayout>
    );
  if (status === 'unavailable')
    return (
      <AuthLayout>
        <div>
          <h1 className="text-2xl font-semibold">VentureBid is temporarily unavailable</h1>
          <Button className="mt-4" onClick={restore}>
            Try again
          </Button>
        </div>
      </AuthLayout>
    );

  const signedIn = status === 'authenticated';
  return (
    <Routes>
      <Route
        path="/login"
        element={signedIn ? <Navigate to="/profile" replace /> : <AuthPage key="login" />}
      />
      <Route
        path="/register"
        element={signedIn ? <Navigate to="/profile" replace /> : <AuthPage key="register" signUp />}
      />
      <Route
        path="/profile"
        element={signedIn ? <ProfilePage key={user.id} /> : <Navigate to="/login" replace />}
      />
      <Route path="*" element={<Navigate to={signedIn ? '/profile' : '/login'} replace />} />
    </Routes>
  );
}
