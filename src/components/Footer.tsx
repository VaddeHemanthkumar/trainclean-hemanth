import { useState } from 'react';

interface FooterProps {
  navigate: (path: string) => void;
}

export function Footer({ navigate }: FooterProps) {
  const [logoError, setLogoError] = useState(false);

  return (
    <footer className="bg-white border-t border-[#DCE5DF] mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="md:col-span-2 space-y-3">
            <button
              type="button"
              onClick={() => navigate('/')}
              aria-label="SmartRail Clean home"
              className="inline-flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#116B50] rounded"
            >
              {logoError ? (
                <span className="text-base font-bold text-[#172B24]">
                  SmartRail Clean · Clean India. Swachh Bharat.
                </span>
              ) : (
                <img
                  src="/assets/aistudio/SmartRail_Clean__Swachh_Bharat_c7f21646.png"
                  alt="SmartRail Clean — Clean India. Swachh Bharat."
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="h-20 sm:h-24 w-auto object-contain"
                />
              )}
            </button>
            <p className="text-sm text-[#4A6057] max-w-md leading-relaxed">
              SmartRail Clean is an independent prototype developed to improve railway cleanliness
              reporting. It is not an official Indian Railways application.
            </p>
            <p className="text-xs text-[#647A71]">
              Built for the AWS Amplify Your Ideas Competition (Social Good Category) · Apache
              License 2.0
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="text-sm font-semibold text-[#172B24]">Passenger Services</div>
            <ul className="space-y-2 text-sm text-[#4A6057]">
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/report')}
                  className="hover:text-[#116B50] transition-colors"
                >
                  Report a Problem
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/track')}
                  className="hover:text-[#116B50] transition-colors"
                >
                  Track Complaint
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/history')}
                  className="hover:text-[#116B50] transition-colors"
                >
                  Complaint History
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <div className="text-sm font-semibold text-[#172B24]">Operations & Access</div>
            <ul className="space-y-2 text-sm text-[#4A6057]">
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/demo')}
                  className="hover:text-[#116B50] transition-colors"
                >
                  Side-by-Side Live Demo
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/auth')}
                  className="hover:text-[#116B50] transition-colors"
                >
                  Staff & Admin Sign In
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/staff')}
                  className="hover:text-[#116B50] transition-colors"
                >
                  Cleaning Staff Desk
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/admin')}
                  className="hover:text-[#116B50] transition-colors"
                >
                  Administration Console
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-[#E6ECE8] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#647A71]">
          <span>
            Privacy notice: Raw PNR and UTS ticket numbers are validated for format only and are
            never stored in the database.
          </span>
          <span>© 2026 SmartRail Clean Contributors · Apache-2.0</span>
        </div>
      </div>
    </footer>
  );
}
