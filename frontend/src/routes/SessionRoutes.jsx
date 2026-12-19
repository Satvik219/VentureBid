// Public discovery auth restore se independent hai. Owner pages par guard
// pehle session resolve karta hai aur phir authenticated content mount hota hai.
import { useEffect } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Footer } from '@/components/Footer';
import { Navbar } from '@/components/Navbar';
import { WatchlistProvider } from '@/components/Watchlist';
import { LiveAuctionsPage } from '@/pages/LiveAuctionsPage';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { AuthPage } from '@/pages/AuthPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { AcquisitionOfferDashboard } from '@/pages/AcquisitionMarketplace';
import { ExplorePage } from '@/pages/ExplorePage';
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage';
import { HowItWorksPage } from '@/pages/HowItWorksPage';
import { LandingPage } from '@/pages/LandingPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { StartupDetailsPage } from '@/pages/StartupDetailsPage';
import { StartupEditorPage } from '@/pages/StartupEditorPage';
import {
  CampaignDetailPage,
  CampaignDirectoryPage,
  CreateCampaignPage,
} from '@/pages/CampaignPages';

function GuestRoute({ signUp = false }) {
  const { status } = useAuth();
  const { state } = useLocation();
  const from = state?.from;
  if (status === 'authenticated') {
    const requestedPage = typeof from === 'string' && /^\/(?!\/)/.test(from) ? from : '/';
    const destination = /^\/dashboard\/?(?:[?#]|$)/.test(requestedPage) ? '/' : requestedPage;
    return <Navigate to={destination} replace />;
  }
  return <AuthPage key={signUp ? 'register' : 'login'} signUp={signUp} />;
}

function ProfileRoute() {
  const { user } = useAuth();
  return <ProfilePage key={user.id} />;
}

function RouteScroll() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const frame = requestAnimationFrame(() =>
        document.getElementById(hash.slice(1))?.scrollIntoView(),
      );
      return () => cancelAnimationFrame(frame);
    }
    if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

export function SessionRoutes() {
  return (
    <WatchlistProvider>
      <div className="flex min-h-dvh flex-col">
        <RouteScroll />
        <Navbar />
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/explore" element={<ExplorePage />} />
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/funding" element={<CampaignDirectoryPage type="FUNDING" />} />
          <Route path="/partnerships" element={<CampaignDirectoryPage type="PARTNERSHIP" />} />
          <Route path="/acquisitions" element={<CampaignDirectoryPage type="ACQUISITION" />} />
          <Route path="/auctions" element={<LiveAuctionsPage />} />
          <Route path="/auctions/:campaignId" element={<CampaignDetailPage auctionRoom />} />
          <Route path="/campaigns/:campaignId" element={<CampaignDetailPage />} />
          <Route
            path="/startups/:startupId/campaigns/new"
            element={
              <ProtectedRoute>
                <CreateCampaignPage />
              </ProtectedRoute>
            }
          />
          <Route path="/login" element={<GuestRoute />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/register" element={<GuestRoute signUp />} />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfileRoute />
              </ProtectedRoute>
            }
          />
          <Route
            path="/startups/new"
            element={
              <ProtectedRoute>
                <StartupEditorPage />
              </ProtectedRoute>
            }
          />
          <Route path="/startups/:startupId" element={<StartupDetailsPage />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <DashboardPage key="overview" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/startups"
            element={
              <ProtectedRoute>
                <DashboardPage key="list" list />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/acquisition-offers"
            element={
              <ProtectedRoute>
                <AcquisitionOfferDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/startups/:startupId/preview"
            element={
              <ProtectedRoute>
                <StartupDetailsPage preview />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/startups/:startupId/edit"
            element={
              <ProtectedRoute>
                <StartupEditorPage editing />
              </ProtectedRoute>
            }
          />
          <Route
            path="*"
            element={
              <main className="site-container py-12">
                <h1 className="text-2xl font-semibold">Page not found</h1>
                <Button asChild className="mt-4">
                  <Link to="/explore">Explore Startups</Link>
                </Button>
              </main>
            }
          />
        </Routes>
        <Footer />
      </div>
    </WatchlistProvider>
  );
}
