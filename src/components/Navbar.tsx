import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';

interface NavbarProps {
  currentPath: string;
  navigate: (path: string) => void;
}

export function Navbar({ currentPath, navigate }: NavbarProps) {
  const { user, unreadCount } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const linkClass = (active: boolean) =>
    `text-sm font-medium whitespace-nowrap shrink-0 transition-colors border-b-2 py-1 ${
      active
        ? 'text-[#116B50] border-[#116B50]'
        : 'text-[#394D45] border-transparent hover:text-[#116B50] hover:border-[#116B50]/40'
    }`;

  const go = (path: string) => {
    setMobileOpen(false);
    navigate(path);
  };

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-[#DCE5DF]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[72px] flex items-center justify-between gap-6 lg:gap-8">
        {/* Zone 1: Full SmartRail Clean brand logo */}
        <button
          type="button"
          onClick={() => go('/')}
          aria-label="SmartRail Clean — Clean India. Swachh Bharat."
          className="inline-flex items-center whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#116B50] rounded"
        >
          {logoError ? (
            <span className="text-lg font-bold tracking-tight text-[#172B24]">
              SmartRail Clean
            </span>
          ) : (
            <img
              src="/assets/aistudio/SmartRail_Clean__Swachh_Bharat_c7f21646.png"
              alt="SmartRail Clean — Clean India. Swachh Bharat."
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="h-12 sm:h-14 w-auto object-contain"
            />
          )}
        </button>

        {/* Zone 2: 5 concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-6" aria-label="Main navigation">
          <button
            type="button"
            onClick={() => go('/demo')}
            className={linkClass(currentPath.startsWith('/demo'))}
          >
            Live Demo
          </button>
          <button
            type="button"
            onClick={() => go('/report')}
            className={linkClass(currentPath.startsWith('/report'))}
          >
            Report Issue
          </button>
          <button
            type="button"
            onClick={() => go('/track')}
            className={linkClass(currentPath.startsWith('/track'))}
          >
            Track Request
          </button>
          {user && (user.role === 'STAFF' || user.role === 'ADMIN') ? (
            <button
              type="button"
              onClick={() => go(user.role === 'ADMIN' ? '/admin' : '/staff')}
              className={linkClass(
                currentPath.startsWith('/staff') || currentPath.startsWith('/admin')
              )}
            >
              {user.role === 'ADMIN' ? 'Admin Console' : 'Staff Desk'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => go(user ? '/history' : '/auth')}
              className={linkClass(currentPath === '/history')}
            >
              {user && unreadCount > 0 ? `My History (${unreadCount})` : 'My History'}
            </button>
          )}
          <button
            type="button"
            onClick={() => go(user ? '/profile' : '/auth')}
            className={linkClass(currentPath === '/auth' || currentPath === '/profile')}
          >
            {user ? user.name.split(' ')[0] : 'Sign In'}
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => go(currentPath === '/report' ? '/demo' : '/report')}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-[#116B50] hover:bg-[#0B3D2E] rounded-lg transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#116B50] focus-visible:ring-offset-2"
          >
            {currentPath === '/report' ? 'Side-by-Side Demo' : 'Report a Problem'}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden p-2 rounded-lg text-[#172B24] hover:bg-[#EEF3EF] min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#DCE5DF] bg-white px-4 py-3 space-y-1">
          <button
            type="button"
            onClick={() => go('/demo')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#116B50] bg-[#DDF3E9]/40"
          >
            Side-by-Side / Role Demo
          </button>
          <button
            type="button"
            onClick={() => go('/report')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#172B24] hover:bg-[#F7F9F7]"
          >
            Report Issue
          </button>
          <button
            type="button"
            onClick={() => go('/track')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#172B24] hover:bg-[#F7F9F7]"
          >
            Track Request
          </button>
          <button
            type="button"
            onClick={() => go(user ? '/history' : '/auth')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#172B24] hover:bg-[#F7F9F7]"
          >
            My History
          </button>
          {user && (user.role === 'STAFF' || user.role === 'ADMIN') && (
            <button
              type="button"
              onClick={() => go('/staff')}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#172B24] hover:bg-[#F7F9F7]"
            >
              Staff Desk
            </button>
          )}
          {user && user.role === 'ADMIN' && (
            <button
              type="button"
              onClick={() => go('/admin')}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#172B24] hover:bg-[#F7F9F7]"
            >
              Admin Console
            </button>
          )}
          <button
            type="button"
            onClick={() => go(user ? '/profile' : '/auth')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#116B50] hover:bg-[#DDF3E9]/50"
          >
            {user ? `Account (${user.name})` : 'Sign In / Register'}
          </button>
        </div>
      )}
    </header>
  );
}
