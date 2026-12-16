import {
  ArrowRight,
  Camera,
  CheckCircle2,
  ClipboardList,
  Droplets,
  Play,
  QrCode,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Utensils,
} from 'lucide-react';
import { useState } from 'react';

interface LandingPageProps {
  navigate: (path: string) => void;
}

export function LandingPage({ navigate }: LandingPageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [coachImgFailed, setCoachImgFailed] = useState(false);
  const [quickRef, setQuickRef] = useState('');

  const handleQuickTrack = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickRef.trim().toUpperCase();
    if (cleaned) {
      navigate(`/track/${encodeURIComponent(cleaned)}`);
    } else {
      navigate('/track');
    }
  };

  const issueCards = [
    {
      code: 'UNCLEAN_TOILET',
      title: 'Unclean Toilet',
      detail: 'Blocked drainage, soiled surfaces, or broken flush systems.',
      icon: <Droplets className="w-5 h-5 text-[#116B50]" />,
    },
    {
      code: 'OVERFLOWING_DUSTBIN',
      title: 'Overflowing Dustbin',
      detail: 'Full vestibule or compartment bins spilling onto walkways.',
      icon: <Trash2 className="w-5 h-5 text-[#116B50]" />,
    },
    {
      code: 'DIRTY_FLOOR',
      title: 'Dirty Coach Floor & Garbage',
      detail: 'Mud, footprints, litter, or accumulated wrappers in aisles.',
      icon: <ClipboardList className="w-5 h-5 text-[#116B50]" />,
    },
    {
      code: 'SPILLED_FOOD_LIQUID',
      title: 'Spilled Food or Liquid',
      detail: 'Tea, beverage, or meal spills near berths and doorways.',
      icon: <Utensils className="w-5 h-5 text-[#116B50]" />,
    },
  ];

  return (
    <div>
      {/* Hero Section */}
      <section className="bg-white border-b border-[#DCE5DF]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="text-xs font-medium text-[#116B50] tracking-wide">
                On-Demand Railway Cleanliness Platform · Train Tracking + Hybrid Dispatch
              </div>
              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[#172B24] leading-[1.1] text-balance">
                Clean India. Swachh Bharat.
              </h1>
              <p className="text-base sm:text-lg text-[#455B52] leading-relaxed max-w-xl">
                Report cleanliness issues during your journey. SmartRail Clean combines train
                running-status context, next-station prediction, and sequential onboard or
                station-team dispatch.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => navigate('/report')}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#116B50] hover:bg-[#0B3D2E] rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  <span>Report a Problem</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/demo')}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-[#0B3D2E] bg-[#DDF3E9] hover:bg-[#CBEBD9] rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  <Play className="w-4 h-4" />
                  <span>Side-by-Side Live Demo</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/track')}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-[#172B24] bg-[#F7F9F7] hover:bg-[#E6ECE8] border border-[#CBD5CF] rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  <Search className="w-4 h-4 text-[#116B50]" />
                  <span>Track Request</span>
                </button>
              </div>

              <form onSubmit={handleQuickTrack} className="pt-4 border-t border-[#E6ECE8] max-w-md">
                <label
                  htmlFor="hero-track-input"
                  className="block text-xs font-medium text-[#4A6057] mb-2"
                >
                  Already have a reference number? Check live dispatch status
                </label>
                <div className="flex gap-2">
                  <input
                    id="hero-track-input"
                    type="text"
                    value={quickRef}
                    onChange={(e) => setQuickRef(e.target.value)}
                    placeholder="e.g. SRC-20261216-10421"
                    className="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg text-[#172B24] placeholder:text-[#7B8E86] focus:outline-none focus:ring-2 focus:ring-[#116B50]"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2.5 text-sm font-medium text-[#116B50] bg-[#DDF3E9] hover:bg-[#CBEBD9] rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Lookup
                  </button>
                </div>
              </form>
            </div>

            <div className="lg:col-span-6 flex">
              {heroImgFailed ? (
                <div className="w-full min-h-[300px] lg:h-full rounded-xl border border-[#DCE5DF] bg-gradient-to-br from-[#DDF3E9] via-[#F7F9F7] to-[#E6EFEA] flex flex-col items-center justify-center p-8 text-center">
                  <ShieldCheck className="w-10 h-10 text-[#116B50] mb-3" />
                  <p className="text-base font-semibold text-[#172B24]">
                    SmartRail Clean Operations
                  </p>
                  <p className="text-sm text-[#4A6057] mt-1 max-w-sm">
                    Connecting passengers across AC, Sleeper, and General coaches with onboard and
                    next-station cleaning teams.
                  </p>
                </div>
              ) : (
                <div className="w-full rounded-xl overflow-hidden border border-[#DCE5DF] bg-[#EEF3EF]">
                  <img
                    src="/src/assets/images/hero_indian_railway_1797404916956.jpg"
                    alt="Modern Indian passenger express train at a sunlit railway platform"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-64 sm:h-80 lg:h-full object-cover"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Travel Classes Supported Strip */}
          <div className="mt-10 pt-8 border-t border-[#E6ECE8] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-6">
            {[
              { title: 'AC First Class', code: '1AC · H1, H2' },
              { title: 'AC Two Tier', code: '2AC · A1, A2' },
              { title: 'AC Three Tier', code: '3AC · B1–B15, M1' },
              { title: 'Sleeper Class', code: 'SL · S1–S15' },
              { title: 'General / Unreserved', code: 'GEN · UR, D1, UTS' },
            ].map((cls) => (
              <div key={cls.title} className="space-y-1">
                <div className="text-sm font-semibold text-[#172B24]">{cls.title}</div>
                <div className="text-xs font-mono text-[#5B7068]">{cls.code}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How Hybrid Dispatch Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="max-w-2xl mb-10">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#172B24] text-balance">
            Hybrid onboard + next-station assignment workflow
          </h2>
          <p className="text-sm sm:text-base text-[#4A6057] mt-2">
            Every request combines train running-status context, sequential staff offers with
            backend timers, and station-team fallback.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            {
              num: '01. Train & Coach Context',
              text: 'Identify the train, reported current station, and next scheduled stop while validating ticket format without storing raw PNRs.',
              icon: <QrCode className="w-5 h-5 text-[#116B50]" />,
            },
            {
              num: '02. Sequential Onboard Offers',
              text: 'Prioritizes online staff on the same train and coach, then nearby coaches, with configurable 30-second backend offer timers.',
              icon: <UserCheck className="w-5 h-5 text-[#116B50]" />,
            },
            {
              num: '03. Station Team Fallback',
              text: 'If onboard personnel reject or time out, requests route to eligible cleaning teams waiting at the next scheduled station.',
              icon: <Camera className="w-5 h-5 text-[#116B50]" />,
            },
            {
              num: '04. Verified Completion',
              text: 'Staff progress through Preparing, Approaching, Cleaning, and Completion Submission before passenger/admin resolution.',
              icon: <CheckCircle2 className="w-5 h-5 text-[#116B50]" />,
            },
          ].map((step) => (
            <div
              key={step.num}
              className="bg-white border border-[#DCE5DF] rounded-xl p-6 flex flex-col justify-between space-y-4"
            >
              <div className="w-10 h-10 rounded-lg bg-[#DDF3E9] flex items-center justify-center">
                {step.icon}
              </div>
              <div className="space-y-2">
                <h3 className="text-base font-semibold text-[#172B24]">{step.num}</h3>
                <p className="text-sm text-[#4A6057] leading-relaxed">{step.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Passenger Benefits & Categories */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-5 bg-white border border-[#DCE5DF] rounded-xl overflow-hidden flex flex-col">
            {coachImgFailed ? (
              <div className="h-56 bg-[#DDF3E9] flex items-center justify-center text-[#116B50] font-semibold">
                Clean Coach Standard
              </div>
            ) : (
              <img
                src="/src/assets/images/coach_interior_clean_1797404921127.jpg"
                alt="Clean air-conditioned Indian railway coach corridor"
                referrerPolicy="no-referrer"
                onError={() => setCoachImgFailed(true)}
                className="w-full h-56 object-cover"
              />
            )}
            <div className="p-6 space-y-3 flex-1 flex flex-col justify-between">
              <div className="space-y-2">
                <h3 className="text-lg font-semibold text-[#172B24]">
                  Atomic assignment & real-time transparency
                </h3>
                <p className="text-sm text-[#4A6057] leading-relaxed">
                  Backend locks guarantee two staff members can never claim the same request, while
                  WebSocket updates stream status changes live to passengers and operations control.
                </p>
              </div>
              <div className="pt-2 flex items-center gap-4 text-xs text-[#5B7068]">
                <span>Atomic offer claims</span>
                <span aria-hidden="true">·</span>
                <span>Backend timers</span>
                <span aria-hidden="true">·</span>
                <span>Consent-based location</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
            {issueCards.map((card) => (
              <button
                key={card.code}
                type="button"
                onClick={() => navigate(`/report?category=${card.code}`)}
                className="text-left bg-white border border-[#DCE5DF] hover:border-[#116B50] rounded-xl p-6 transition-colors flex flex-col justify-between space-y-4 group"
              >
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-lg bg-[#F7F9F7] border border-[#DCE5DF] flex items-center justify-center group-hover:bg-[#DDF3E9] transition-colors">
                    {card.icon}
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#647A71] group-hover:text-[#116B50] transition-colors" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base font-semibold text-[#172B24]">{card.title}</h3>
                  <p className="text-sm text-[#4A6057] leading-relaxed">{card.detail}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
