/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { ConceptDisclaimerBanner } from './components/StatusVisuals';
import { AuthProvider } from './context/AuthContext';
import { AdminAnalyticsPage } from './pages/AdminAnalyticsPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AdminNetworkPage } from './pages/AdminNetworkPage';
import { AdminStaffPage } from './pages/AdminStaffPage';
import { AuthPage } from './pages/AuthPage';
import { ComplaintSuccessPage } from './pages/ComplaintSuccessPage';
import { LandingPage } from './pages/LandingPage';
import { PassengerHistoryPage } from './pages/PassengerHistoryPage';
import { ProfileSettingsPage } from './pages/ProfileSettingsPage';
import { ReportComplaintPage } from './pages/ReportComplaintPage';
import { SideBySideDemoPage } from './pages/SideBySideDemoPage';
import { StaffComplaintDetailPage } from './pages/StaffComplaintDetailPage';
import { StaffDashboardPage } from './pages/StaffDashboardPage';
import { TrackComplaintPage } from './pages/TrackComplaintPage';

function AppShell() {
  const [locationUrl, setLocationUrl] = useState(
    () => window.location.pathname + window.location.search
  );

  useEffect(() => {
    const onPopState = () => {
      setLocationUrl(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((path: string) => {
    window.history.pushState({}, '', path);
    setLocationUrl(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const [pathname, search = ''] = locationUrl.split('?');
  const searchParams = new URLSearchParams(search);

  const renderPage = () => {
    if (pathname === '/' || pathname === '') {
      return <LandingPage navigate={navigate} />;
    }
    if (pathname === '/demo') {
      return <SideBySideDemoPage navigate={navigate} />;
    }
    if (pathname === '/report') {
      return (
        <ReportComplaintPage
          navigate={navigate}
          initialCategory={searchParams.get('category') || undefined}
        />
      );
    }
    if (pathname.startsWith('/report/success/')) {
      const ref = decodeURIComponent(pathname.replace('/report/success/', ''));
      return <ComplaintSuccessPage reference={ref} navigate={navigate} />;
    }
    if (pathname === '/track') {
      return <TrackComplaintPage navigate={navigate} />;
    }
    if (pathname.startsWith('/track/')) {
      const ref = decodeURIComponent(pathname.replace('/track/', ''));
      return <TrackComplaintPage initialReference={ref} navigate={navigate} />;
    }
    if (pathname === '/history') {
      return <PassengerHistoryPage navigate={navigate} />;
    }
    if (pathname === '/auth') {
      return <AuthPage navigate={navigate} />;
    }
    if (pathname === '/profile') {
      return <ProfileSettingsPage navigate={navigate} />;
    }
    if (pathname === '/staff') {
      return <StaffDashboardPage navigate={navigate} />;
    }
    if (pathname.startsWith('/staff/complaints/')) {
      const id = decodeURIComponent(pathname.replace('/staff/complaints/', ''));
      return <StaffComplaintDetailPage complaintId={id} navigate={navigate} />;
    }
    if (pathname === '/admin') {
      return <AdminDashboardPage navigate={navigate} />;
    }
    if (pathname === '/admin/staff') {
      return <AdminStaffPage navigate={navigate} />;
    }
    if (pathname === '/admin/network') {
      return <AdminNetworkPage navigate={navigate} />;
    }
    if (pathname === '/admin/analytics') {
      return <AdminAnalyticsPage navigate={navigate} />;
    }
    return <LandingPage navigate={navigate} />;
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F9F7] text-[#172B24]">
      <Navbar currentPath={pathname} navigate={navigate} />
      <ConceptDisclaimerBanner />
      <main className="flex-1">{renderPage()}</main>
      <Footer navigate={navigate} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
