import React from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Footprints,
  MapPin,
  Minus,
  Radio,
  Search,
  UserCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import type {
  ComplaintStatus,
  PriorityLevel,
  TrainRunningStatus,
} from '../types/smartrail';
import {
  getLocationTypeLabel,
  getPriorityLabel,
  getStatusLabel,
} from '../types/smartrail';

export function StatusIndicator({ status }: { status: ComplaintStatus }) {
  const config: Record<
    ComplaintStatus,
    { text: string; icon: React.ReactNode; colorClass: string }
  > = {
    SUBMITTED: {
      text: getStatusLabel('SUBMITTED'),
      icon: <Clock className="w-3.5 h-3.5 shrink-0" />,
      colorClass: 'text-[#8A5A00] bg-[#FEF6E6] border-[#F0B44C]/40',
    },
    SEARCHING_FOR_STAFF: {
      text: getStatusLabel('SEARCHING_FOR_STAFF'),
      icon: <Search className="w-3.5 h-3.5 shrink-0" />,
      colorClass: 'text-[#8A5A00] bg-[#FEF6E6] border-[#F0B44C]/50',
    },
    OFFERED_TO_STAFF: {
      text: getStatusLabel('OFFERED_TO_STAFF'),
      icon: <BellRing className="w-3.5 h-3.5 shrink-0" />,
      colorClass: 'text-[#0B3D2E] bg-[#DDF3E9] border-[#116B50]/30',
    },
    ASSIGNED: {
      text: getStatusLabel('ASSIGNED'),
      icon: <UserCheck className="w-3.5 h-3.5 shrink-0" />,
      colorClass: 'text-[#0B3D2E] bg-[#DDF3E9] border-[#116B50]/40',
    },
    STAFF_PREPARING: {
      text: getStatusLabel('STAFF_PREPARING'),
      icon: <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />,
      colorClass: 'text-[#0B3D2E] bg-[#DDF3E9] border-[#116B50]/40',
    },
    STAFF_APPROACHING: {
      text: getStatusLabel('STAFF_APPROACHING'),
      icon: <Footprints className="w-3.5 h-3.5 shrink-0" />,
      colorClass: 'text-[#116B50] bg-[#DDF3E9] border-[#116B50]/50',
    },
    CLEANING_IN_PROGRESS: {
      text: getStatusLabel('CLEANING_IN_PROGRESS'),
      icon: <Wrench className="w-3.5 h-3.5 shrink-0" />,
      colorClass: 'text-[#116B50] bg-[#DDF3E9] border-[#116B50]/60',
    },
    COMPLETION_SUBMITTED: {
      text: getStatusLabel('COMPLETION_SUBMITTED'),
      icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
      colorClass: 'text-[#0B3D2E] bg-[#ECF8F2] border-[#116B50]/40',
    },
    RESOLVED: {
      text: getStatusLabel('RESOLVED'),
      icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
      colorClass: 'text-white bg-[#116B50] border-[#116B50]',
    },
    REJECTED: {
      text: getStatusLabel('REJECTED'),
      icon: <XCircle className="w-3.5 h-3.5 shrink-0" />,
      colorClass: 'text-[#925800] bg-[#FFFBEB] border-[#FDE68A]',
    },
    UNASSIGNED: {
      text: getStatusLabel('UNASSIGNED'),
      icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
      colorClass: 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]',
    },
    ESCALATED: {
      text: getStatusLabel('ESCALATED'),
      icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
      colorClass: 'text-[#DC4545] bg-[#FEF2F2] border-[#FECACA]',
    },
    CANCELLED: {
      text: getStatusLabel('CANCELLED'),
      icon: <Minus className="w-3.5 h-3.5 shrink-0" />,
      colorClass: 'text-[#4A6057] bg-[#EEF2EF] border-[#CBD5CF]',
    },
  };

  const current = config[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap ${current.colorClass}`}
    >
      {current.icon}
      <span>{current.text}</span>
    </span>
  );
}

export function PriorityIndicator({
  priority,
  overridden,
}: {
  priority: PriorityLevel;
  overridden?: boolean;
}) {
  const map: Record<PriorityLevel, { icon: React.ReactNode; className: string }> = {
    HIGH: {
      icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
      className: 'text-[#DC4545] bg-[#FEF2F2] border-[#FECACA]',
    },
    MEDIUM: {
      icon: <Clock className="w-3.5 h-3.5 shrink-0" />,
      className: 'text-[#925800] bg-[#FFFBEB] border-[#FDE68A]',
    },
    LOW: {
      icon: <Minus className="w-3.5 h-3.5 shrink-0" />,
      className: 'text-[#3F524B] bg-[#F1F5F3] border-[#D7E0DC]',
    },
  };

  const item = map[priority];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap ${item.className}`}
      title={overridden ? 'Manually overridden by administrator' : 'Auto-classified workflow priority'}
    >
      {item.icon}
      <span>{getPriorityLabel(priority)}</span>
    </span>
  );
}

export function TrainStatusCard({ trainStatus }: { trainStatus: TrainRunningStatus }) {
  const isDemo = trainStatus.dataFreshness === 'DEMONSTRATION';
  const isUnavailable = trainStatus.dataFreshness === 'UNAVAILABLE';

  return (
    <div className="bg-white border border-[#DCE5DF] rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#5B7068]">
            <Radio className="w-3.5 h-3.5 text-[#116B50]" />
            <span>{getLocationTypeLabel(trainStatus.locationType)}</span>
          </div>
          <h3 className="text-base font-bold text-[#172B24] mt-0.5">
            <span className="font-mono">{trainStatus.trainNumber}</span> · {trainStatus.trainName}
          </h3>
        </div>
        <span
          className={`px-2 py-0.5 text-[11px] font-semibold rounded border whitespace-nowrap ${
            isDemo
              ? 'text-[#8A5A00] bg-[#FEF6E6] border-[#F0B44C]/50'
              : isUnavailable
                ? 'text-[#4A6057] bg-[#EEF2EF] border-[#CBD5CF]'
                : 'text-[#116B50] bg-[#DDF3E9] border-[#116B50]/30'
          }`}
        >
          {isDemo ? 'DEMO DATA' : trainStatus.dataFreshness}
        </span>
      </div>

      {isUnavailable ? (
        <div className="rounded-lg bg-[#F7F9F7] border border-[#DCE5DF] p-3.5 text-xs text-[#4A6057] space-y-1">
          <p className="font-semibold text-[#172B24]">Train location unavailable</p>
          <p>{trainStatus.accuracyNote}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#F7F9F7] border border-[#DCE5DF] rounded-lg p-3.5 text-xs">
          <div>
            <div className="text-[#5B7068]">Reported Current Station</div>
            <div className="font-semibold text-[#172B24] mt-0.5 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#116B50] shrink-0" />
              <span>{trainStatus.reportedCurrentStation || 'Not reported'}</span>
            </div>
          </div>
          <div>
            <div className="text-[#5B7068]">Next Scheduled Station</div>
            <div className="font-semibold text-[#116B50] mt-0.5">
              {trainStatus.nextStation || 'Terminal / Unavailable'}
            </div>
          </div>
          <div>
            <div className="text-[#5B7068]">Provider Arrival Estimate</div>
            <div className="font-mono font-semibold text-[#172B24] mt-0.5 tabular-nums">
              {trainStatus.expectedArrival || trainStatus.scheduledArrival || 'Not supplied'}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5B7068] pt-1 border-t border-[#E6ECE8]">
        <span>Source: {trainStatus.source}</span>
        <span className="font-mono tabular-nums">
          Updated: {formatDateTime(trainStatus.lastUpdatedAt)}
        </span>
      </div>
    </div>
  );
}

export function EvidencePhotoFrame({
  src,
  alt,
  className = 'h-48 w-full',
}: {
  src: string | null;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${className} rounded-lg border border-[#DCE5DF] bg-[#EEF3EF] flex flex-col items-center justify-center p-4 text-center text-[#4B6158]`}
      >
        <ClipboardCheck className="w-6 h-6 mb-2 text-[#116B50]" />
        <span className="text-xs font-medium">No photograph attached</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover rounded-lg border border-[#DCE5DF] bg-[#EEF3EF]`}
    />
  );
}

export function IssueCategoryLabel({ code }: { code: string }) {
  const labels: Record<string, string> = {
    UNCLEAN_TOILET: 'Unclean Toilet',
    DIRTY_FLOOR: 'Dirty Coach Floor',
    GARBAGE: 'Garbage Inside Coach',
    UNCLEAN_SEAT_BERTH: 'Unclean Seat or Berth',
    OVERFLOWING_DUSTBIN: 'Overflowing Dustbin',
    SPILLED_FOOD_LIQUID: 'Spilled Food or Liquid',
    UNCLEAN_WASHBASIN: 'Unclean Washbasin',
    BAD_SMELL: 'Bad Smell',
    WASTE_NEAR_SEATS: 'Waste Near Seats',
    OTHER_CLEANLINESS: 'Other Cleanliness Issue',
  };
  return <span>{labels[code] ?? code.replace(/_/g, ' ')}</span>;
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ConceptDisclaimerBanner() {
  return (
    <div className="bg-[#DDF3E9]/70 border-b border-[#116B50]/15 text-[#172B24]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-center text-center text-xs text-[#2D443B]">
        <span>
          Independent concept · Not an official Indian Railways or IRCTC portal
        </span>
      </div>
    </div>
  );
}
