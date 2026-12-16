import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Droplets,
  Info,
  Loader2,
  QrCode,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  Utensils,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { PriorityIndicator, TrainStatusCard } from '../components/StatusVisuals';
import { VoiceToTextButton } from '../components/VoiceToTextButton';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import {
  classifyComplaintPriority,
  COACH_PRESETS,
  parseCoachQrPayload,
  TRAIN_PRESETS,
  validateCoachIdentifier,
  validateTicketReferenceFormat,
  type CategoryConfig,
  type TicketType,
  type TrainRunningStatus,
} from '../types/smartrail';

interface ReportComplaintPageProps {
  navigate: (path: string) => void;
  initialCategory?: string;
}

const STEPS = [
  'Ticket Type',
  'Journey & Train Status',
  'Cleanliness Issue',
  'Description & Photo',
  'Review & Submit',
];

export function ReportComplaintPage({
  navigate,
  initialCategory,
}: ReportComplaintPageProps) {
  const { user, token, systemStatus, refreshNotifications } = useAuth();
  const [step, setStep] = useState(1);
  const [categories, setCategories] = useState<CategoryConfig[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Step 1
  const [ticketType, setTicketType] = useState<TicketType>('RESERVED');
  const [ticketReference, setTicketReference] = useState('');
  const [ticketClassLabel, setTicketClassLabel] = useState('Sleeper Class (SL)');

  // Step 2
  const [trainNumber, setTrainNumber] = useState('12627');
  const [journeyDate, setJourneyDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [coach, setCoach] = useState('S4');
  const [seatNumber, setSeatNumber] = useState('');
  const [currentStation, setCurrentStation] = useState('');
  const [trainStatus, setTrainStatus] = useState<TrainRunningStatus | null>(null);
  const [loadingTrainStatus, setLoadingTrainStatus] = useState(false);

  const [showQrModal, setShowQrModal] = useState(false);
  const [qrInput, setQrInput] = useState('SMARTRAIL:12627:S4:24');
  const [qrFeedback, setQrFeedback] = useState<string | null>(null);

  // Step 3
  const [issueCategory, setIssueCategory] = useState(initialCategory || 'UNCLEAN_TOILET');

  // Step 4
  const [description, setDescription] = useState('');
  const [passengerName, setPassengerName] = useState(user?.name || '');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoKey, setPhotoKey] = useState<string | undefined>(undefined);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  useEffect(() => {
    api
      .getCategories()
      .then((res) => {
        setCategories(res.categories);
        if (initialCategory && res.categories.some((c) => c.code === initialCategory)) {
          setIssueCategory(initialCategory);
        } else if (
          res.categories.length > 0 &&
          !res.categories.some((c) => c.code === issueCategory)
        ) {
          setIssueCategory(res.categories[0].code);
        }
      })
      .catch(() => {});
  }, [initialCategory]);

  useEffect(() => {
    if (user?.name && !passengerName) {
      setPassengerName(user.name);
    }
  }, [user, passengerName]);

  // Fetch train running status & next-station context when train number is 4-5 digits
  useEffect(() => {
    const clean = trainNumber.trim();
    if (!/^\d{4,5}$/.test(clean) || !journeyDate) {
      setTrainStatus(null);
      return;
    }
    let cancelled = false;
    setLoadingTrainStatus(true);
    api
      .getTrainStatus(clean, journeyDate)
      .then((res) => {
        if (!cancelled) setTrainStatus(res.trainStatus);
      })
      .catch(() => {
        if (!cancelled) setTrainStatus(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingTrainStatus(false);
      });
    return () => {
      cancelled = true;
    };
  }, [trainNumber, journeyDate]);

  const computedPriority = classifyComplaintPriority(issueCategory, description, categories);

  const handleApplyQr = () => {
    const parsed = parseCoachQrPayload(qrInput);
    if (!parsed || !parsed.trainNumber || !parsed.coach) {
      setQrFeedback('Could not parse QR payload. Expected: SMARTRAIL:<TrainNo>:<Coach>[:Seat]');
      return;
    }
    setTrainNumber(parsed.trainNumber);
    setCoach(parsed.coach);
    if (parsed.seatNumber) setSeatNumber(parsed.seatNumber);
    setQrFeedback(
      `Applied Train ${parsed.trainNumber} · Coach ${parsed.coach}${
        parsed.seatNumber ? ` · Seat ${parsed.seatNumber}` : ''
      }`
    );
    setTimeout(() => {
      setShowQrModal(false);
      setQrFeedback(null);
    }, 700);
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setError('Please select a JPEG, PNG, or WebP photograph.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Photograph must be 5 MB or smaller.');
      return;
    }
    setUploadingPhoto(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      setPhotoPreview(dataUrl);
      const uploaded = await api.uploadPhoto(dataUrl, file.type);
      setPhotoKey(uploaded.photoKey);
    } catch (err) {
      setPhotoPreview(null);
      setPhotoKey(undefined);
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const validateCurrentStep = (): boolean => {
    setError(null);
    if (step === 1) {
      const check = validateTicketReferenceFormat(ticketType, ticketReference);
      if (!check.valid) {
        setError(check.reason || 'Invalid ticket reference format.');
        return false;
      }
      return true;
    }
    if (step === 2) {
      if (!/^\d{4,5}$/.test(trainNumber.trim())) {
        setError('Enter a valid 4 or 5-digit train number.');
        return false;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(journeyDate)) {
        setError('Select a valid journey date.');
        return false;
      }
      if (!validateCoachIdentifier(coach)) {
        setError('Enter a valid coach code (e.g., S4, B2, A1, D1, GEN-1).');
        return false;
      }
      return true;
    }
    if (step === 3 && !issueCategory) {
      setError('Select a cleanliness issue category.');
      return false;
    }
    if (step === 4) {
      if (description.trim().length < 10) {
        setError('Please describe the cleanliness issue (at least 10 characters).');
        return false;
      }
      if (uploadingPhoto) {
        setError('Please wait for the photograph upload to finish.');
        return false;
      }
    }
    return true;
  };

  const nextStep = () => {
    if (validateCurrentStep()) setStep((s) => Math.min(5, s + 1));
  };

  const handleSubmit = async () => {
    if (!validateCurrentStep()) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.submitComplaint(
        {
          ticketType,
          ticketReference,
          ticketClassLabel: ticketType === 'GENERAL' ? 'General / Unreserved' : ticketClassLabel,
          trainNumber: trainNumber.trim(),
          journeyDate,
          coach: coach.trim().toUpperCase(),
          seatNumber: seatNumber.trim() || undefined,
          currentStation: currentStation.trim() || undefined,
          issueCategory,
          description: description.trim(),
          photoKey,
          passengerName: passengerName.trim() || undefined,
        },
        token
      );
      if (token) await refreshNotifications();
      navigate(`/report/success/${encodeURIComponent(res.complaint.complaintReference)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  const getCategoryIcon = (code: string) => {
    switch (code) {
      case 'UNCLEAN_TOILET':
      case 'UNCLEAN_WASHBASIN':
        return <Droplets className="w-5 h-5 text-[#116B50]" />;
      case 'OVERFLOWING_DUSTBIN':
      case 'GARBAGE':
        return <Trash2 className="w-5 h-5 text-[#116B50]" />;
      case 'SPILLED_FOOD_LIQUID':
        return <Utensils className="w-5 h-5 text-[#116B50]" />;
      default:
        return <Sparkles className="w-5 h-5 text-[#116B50]" />;
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="mb-8 space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#172B24]">
          Request Coach Cleaning
        </h1>
        <p className="text-sm text-[#4A6057]">
          Submit your coach issue to match onboard cleaning staff or the next eligible station team.
        </p>
      </div>

      <nav aria-label="Complaint submission steps" className="mb-8">
        <ol className="grid grid-cols-5 gap-2">
          {STEPS.map((label, index) => {
            const stepNum = index + 1;
            const active = step === stepNum;
            const completed = step > stepNum;
            return (
              <li
                key={label}
                className={`rounded-lg border px-2.5 py-2.5 transition-colors ${
                  active
                    ? 'bg-[#DDF3E9] border-[#116B50] text-[#0B3D2E]'
                    : completed
                      ? 'bg-white border-[#116B50]/40 text-[#116B50]'
                      : 'bg-white border-[#DCE5DF] text-[#647A71]'
                }`}
              >
                <div className="text-xs font-mono tabular-nums font-semibold">0{stepNum}</div>
                <div className="text-xs font-medium truncate hidden sm:block mt-0.5">{label}</div>
              </li>
            );
          })}
        </ol>
      </nav>

      {error && (
        <div
          role="alert"
          className="mb-6 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="bg-white border border-[#DCE5DF] rounded-xl p-6 sm:p-8 space-y-6">
        {step === 1 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-[#172B24]">Step 1: Select Ticket Type</h2>
              <p className="text-sm text-[#4A6057] mt-1">
                Both reserved and general/unreserved passengers can submit cleaning requests.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => {
                  setTicketType('RESERVED');
                  setTicketReference('');
                  setError(null);
                }}
                className={`text-left p-5 rounded-xl border transition-colors ${
                  ticketType === 'RESERVED'
                    ? 'border-[#116B50] bg-[#DDF3E9]/50'
                    : 'border-[#DCE5DF] hover:border-[#116B50]/50'
                }`}
              >
                <div className="text-base font-semibold text-[#172B24]">Reserved Ticket</div>
                <p className="text-xs text-[#4A6057] mt-1 leading-relaxed">
                  For 1AC, 2AC, 3AC, Chair Car, or Sleeper tickets with a 10-digit PNR number.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTicketType('GENERAL');
                  setTicketReference('');
                  setError(null);
                }}
                className={`text-left p-5 rounded-xl border transition-colors ${
                  ticketType === 'GENERAL'
                    ? 'border-[#116B50] bg-[#DDF3E9]/50'
                    : 'border-[#DCE5DF] hover:border-[#116B50]/50'
                }`}
              >
                <div className="text-base font-semibold text-[#172B24]">
                  General / Unreserved Ticket
                </div>
                <p className="text-xs text-[#4A6057] mt-1 leading-relaxed">
                  For UTS, RailOne, or unreserved counter tickets. No PNR required.
                </p>
              </button>
            </div>

            {ticketType === 'RESERVED' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="pnr-input" className="block text-sm font-medium text-[#172B24] mb-1.5">
                    10-Digit PNR Number (Format Check Only)
                  </label>
                  <input
                    id="pnr-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    value={ticketReference}
                    onChange={(e) => setTicketReference(e.target.value.replace(/\D/g, ''))}
                    placeholder="e.g. 2418903412"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="class-select" className="block text-sm font-medium text-[#172B24] mb-1.5">
                    Travel Class
                  </label>
                  <select
                    id="class-select"
                    value={ticketClassLabel}
                    onChange={(e) => setTicketClassLabel(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                  >
                    <option value="AC First Class (1AC)">AC First Class (1AC)</option>
                    <option value="2AC (Two Tier AC)">2AC (Two Tier AC)</option>
                    <option value="3AC (Three Tier AC)">3AC (Three Tier AC)</option>
                    <option value="Sleeper Class (SL)">Sleeper Class (SL)</option>
                    <option value="AC Chair Car (CC/EC)">AC Chair Car (CC/EC)</option>
                  </select>
                </div>
              </div>
            ) : (
              <div>
                <label htmlFor="uts-input" className="block text-sm font-medium text-[#172B24] mb-1.5">
                  UTS / RailOne / Unreserved Ticket Reference
                </label>
                <input
                  id="uts-input"
                  type="text"
                  maxLength={24}
                  value={ticketReference}
                  onChange={(e) => setTicketReference(e.target.value.toUpperCase())}
                  placeholder="e.g. UTS-8941203"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
              </div>
            )}

            <div className="rounded-lg bg-[#F7F9F7] border border-[#DCE5DF] p-4 flex items-start gap-3 text-xs text-[#4A6057]">
              <Info className="w-4 h-4 text-[#116B50] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-medium text-[#172B24]">Privacy & Verification Notice</p>
                <p className="leading-relaxed">
                  Format checks do not verify an official railway ticket. Raw PNR or UTS ticket
                  references are never stored in the database or shown to cleaning staff.
                </p>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-[#172B24]">
                  Step 2: Journey & Live Train Context
                </h2>
                <p className="text-sm text-[#4A6057] mt-1">
                  Train route and running status help identify onboard staff or the next eligible
                  station team.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowQrModal(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#116B50] bg-[#DDF3E9] hover:bg-[#CBEBD9] rounded-lg"
              >
                <QrCode className="w-4 h-4" />
                <span>Scan Coach QR</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="train-number" className="block text-sm font-medium text-[#172B24] mb-1.5">
                  Train Number
                </label>
                <input
                  id="train-number"
                  type="text"
                  list="train-presets"
                  maxLength={5}
                  value={trainNumber}
                  onChange={(e) => setTrainNumber(e.target.value.replace(/\D/g, ''))}
                  placeholder="e.g. 12627"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
                <datalist id="train-presets">
                  {TRAIN_PRESETS.map((t) => (
                    <option key={t.number} value={t.number}>
                      {t.name}
                    </option>
                  ))}
                </datalist>
              </div>

              <div>
                <label htmlFor="journey-date" className="block text-sm font-medium text-[#172B24] mb-1.5">
                  Journey Date
                </label>
                <input
                  id="journey-date"
                  type="date"
                  value={journeyDate}
                  onChange={(e) => setJourneyDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
              </div>
            </div>

            {loadingTrainStatus ? (
              <div className="text-xs text-[#5B7068] flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#116B50]" />
                <span>Checking train running status & next station...</span>
              </div>
            ) : (
              trainStatus && <TrainStatusCard trainStatus={trainStatus} />
            )}

            <div>
              <label htmlFor="coach-input" className="block text-sm font-medium text-[#172B24] mb-1.5">
                Coach Number (e.g., S4, B2, A1, D1, GEN-1)
              </label>
              <input
                id="coach-input"
                type="text"
                maxLength={8}
                value={coach}
                onChange={(e) => setCoach(e.target.value.toUpperCase())}
                placeholder="S4"
                className="w-full sm:w-48 px-3.5 py-2.5 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
              />
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {COACH_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCoach(preset)}
                    className={`px-2.5 py-1 text-xs font-mono rounded border transition-colors ${
                      coach === preset
                        ? 'bg-[#116B50] text-white border-[#116B50]'
                        : 'bg-[#F7F9F7] text-[#394D45] border-[#DCE5DF] hover:border-[#116B50]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="seat-number" className="block text-sm font-medium text-[#172B24] mb-1.5">
                  Seat / Berth Number <span className="text-[#647A71] font-normal">(Optional)</span>
                </label>
                <input
                  id="seat-number"
                  type="text"
                  maxLength={10}
                  value={seatNumber}
                  onChange={(e) => setSeatNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. 24 LB"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="current-station" className="block text-sm font-medium text-[#172B24] mb-1.5">
                  Observed Station <span className="text-[#647A71] font-normal">(Optional)</span>
                </label>
                <input
                  id="current-station"
                  type="text"
                  maxLength={60}
                  value={currentStation}
                  onChange={(e) => setCurrentStation(e.target.value)}
                  placeholder="Optional if train status unavailable"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-[#172B24]">
                Step 3: Select Cleanliness Issue
              </h2>
              <p className="text-sm text-[#4A6057] mt-1">
                Choose the category that best describes the problem in coach {coach}.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {categories.map((cat) => {
                const selected = issueCategory === cat.code;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setIssueCategory(cat.code)}
                    className={`text-left p-4 rounded-xl border transition-colors flex items-start gap-3.5 ${
                      selected
                        ? 'border-[#116B50] bg-[#DDF3E9]/50'
                        : 'border-[#DCE5DF] hover:border-[#116B50]/60 bg-white'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-lg bg-[#F7F9F7] border border-[#DCE5DF] flex items-center justify-center shrink-0">
                      {getCategoryIcon(cat.code)}
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#172B24]">{cat.label}</span>
                        <span className="text-xs text-[#5B7068]">{cat.defaultPriority}</span>
                      </div>
                      <p className="text-xs text-[#4A6057] leading-relaxed">{cat.description}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-[#172B24]">
                Step 4: Description & Photograph Evidence
              </h2>
              <p className="text-sm text-[#4A6057] mt-1">
                Describe the exact location so onboard or station staff can find it quickly.
              </p>
            </div>

            {!user && (
              <div>
                <label htmlFor="passenger-name" className="block text-sm font-medium text-[#172B24] mb-1.5">
                  Your Name <span className="text-[#647A71] font-normal">(Optional)</span>
                </label>
                <input
                  id="passenger-name"
                  type="text"
                  maxLength={60}
                  value={passengerName}
                  onChange={(e) => setPassengerName(e.target.value)}
                  placeholder="Passenger"
                  className="w-full sm:w-80 px-3.5 py-2.5 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
              </div>
            )}

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label htmlFor="issue-description" className="block text-sm font-medium text-[#172B24]">
                  Describe the Issue
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <VoiceToTextButton
                    currentValue={description}
                    onTranscript={setDescription}
                    roleContext="passenger cleanliness complaint description"
                    maxLength={1000}
                  />
                  <PriorityIndicator priority={computedPriority} />
                </div>
              </div>
              <textarea
                id="issue-description"
                rows={4}
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Example: Rear western toilet in coach S4 is blocked and needs immediate cleaning."
                className="w-full px-3.5 py-2.5 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
              />
              <div className="mt-1.5 flex items-center justify-between text-xs text-[#647A71]">
                <span>Priority classification is an operational workflow aid.</span>
                <span className="tabular-nums">{description.length}/1000</span>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-sm font-medium text-[#172B24]">
                Photograph Upload{' '}
                <span className="text-[#647A71] font-normal">(JPEG, PNG, or WebP · Max 5 MB)</span>
              </div>

              {!photoPreview ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="cursor-pointer rounded-xl border border-dashed border-[#9DB3A8] bg-[#F7F9F7] hover:bg-[#DDF3E9]/40 p-5 flex items-center gap-3 transition-colors">
                    <Upload className="w-5 h-5 text-[#116B50] shrink-0" />
                    <div>
                      <div className="text-sm font-medium text-[#172B24]">Choose Image File</div>
                      <div className="text-xs text-[#5B7068]">
                        {systemStatus?.awsConfigured ? 'Private Amazon S3 storage' : 'Private local storage'}
                      </div>
                    </div>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePhotoSelect}
                      className="sr-only"
                    />
                  </label>

                  <label className="cursor-pointer rounded-xl border border-dashed border-[#9DB3A8] bg-[#F7F9F7] hover:bg-[#DDF3E9]/40 p-5 flex items-center gap-3 transition-colors">
                    <Camera className="w-5 h-5 text-[#116B50] shrink-0" />
                    <div>
                      <div className="text-sm font-medium text-[#172B24]">Capture with Camera</div>
                      <div className="text-xs text-[#5B7068]">Opens rear camera on mobile</div>
                    </div>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      onChange={handlePhotoSelect}
                      className="sr-only"
                    />
                  </label>
                </div>
              ) : (
                <div className="rounded-xl border border-[#DCE5DF] p-4 bg-[#F7F9F7] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#116B50] flex items-center gap-1.5">
                      {uploadingPhoto ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Validating & uploading...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Photograph stored privately ({photoKey})</span>
                        </>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoPreview(null);
                        setPhotoKey(undefined);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#DC4545] hover:underline"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                  <img
                    src={photoPreview}
                    alt="Uploaded complaint evidence preview"
                    className="max-h-64 rounded-lg object-cover border border-[#DCE5DF]"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-[#172B24]">
                Step 5: Review & Dispatch Request
              </h2>
              <p className="text-sm text-[#4A6057] mt-1">
                Submitting will trigger the hybrid onboard and next-station assignment engine.
              </p>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#F7F9F7] border border-[#DCE5DF] rounded-xl p-5 text-sm">
              <div>
                <dt className="text-xs text-[#5B7068]">Train & Journey Date</dt>
                <dd className="font-mono font-medium text-[#172B24] mt-0.5 tabular-nums">
                  {trainNumber} · {journeyDate}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#5B7068]">Coach & Seat</dt>
                <dd className="font-mono font-medium text-[#172B24] mt-0.5">
                  {coach}
                  {seatNumber ? ` · Seat ${seatNumber}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#5B7068]">Reported Station / Next Station</dt>
                <dd className="text-[#172B24] mt-0.5">
                  {trainStatus?.reportedCurrentStation || currentStation || 'Unavailable'} →{' '}
                  <span className="font-medium text-[#116B50]">
                    {trainStatus?.nextStation || 'Manual Dispatch'}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#5B7068]">Priority Aid</dt>
                <dd className="mt-1">
                  <PriorityIndicator priority={computedPriority} />
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[#5B7068]">Description</dt>
                <dd className="text-[#172B24] mt-1 leading-relaxed">{description}</dd>
              </div>
            </dl>

            <div className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] p-3.5 text-xs text-[#784A00] flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Raw ticket numbers are discarded immediately. Cleaning offers are sent sequentially
                to onboard coach staff first, followed by eligible next-station teams if needed.
              </span>
            </div>
          </div>
        )}

        <div className="pt-6 border-t border-[#E6ECE8] flex items-center justify-between gap-4">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep((s) => s - 1);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#172B24] bg-[#F7F9F7] hover:bg-[#E6ECE8] border border-[#CBD5CF] rounded-lg"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          ) : (
            <div />
          )}

          {step < 5 ? (
            <button
              type="button"
              onClick={nextStep}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#116B50] hover:bg-[#0B3D2E] rounded-lg"
            >
              <span>Continue</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#116B50] hover:bg-[#0B3D2E] disabled:opacity-60 rounded-lg"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{submitting ? 'Dispatching...' : 'Submit & Find Cleaning Staff'}</span>
            </button>
          )}
        </div>
      </div>

      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCE5DF] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#172B24]">Coach QR Code Prefill</h3>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                aria-label="Close QR modal"
                className="p-1.5 rounded-lg hover:bg-[#F7F9F7]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#4A6057] leading-relaxed">
              Enter or pick a sample coach QR payload to prefill train, coach, and seat details.
            </p>
            <input
              type="text"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setQrInput('SMARTRAIL:12627:S4:24')}
                className="text-xs px-2.5 py-1 rounded bg-[#F7F9F7] border border-[#DCE5DF] font-mono"
              >
                12627 / S4
              </button>
              <button
                type="button"
                onClick={() => setQrInput('SMARTRAIL:12951:B2:42')}
                className="text-xs px-2.5 py-1 rounded bg-[#F7F9F7] border border-[#DCE5DF] font-mono"
              >
                12951 / B2
              </button>
              <button
                type="button"
                onClick={() => setQrInput('SMARTRAIL:22436:A1:18')}
                className="text-xs px-2.5 py-1 rounded bg-[#F7F9F7] border border-[#DCE5DF] font-mono"
              >
                22436 / A1
              </button>
            </div>
            {qrFeedback && <div className="text-xs text-[#116B50] font-medium">{qrFeedback}</div>}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="px-4 py-2 text-xs font-medium text-[#394D45] rounded-lg border border-[#CBD5CF]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplyQr}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#116B50] rounded-lg"
              >
                Apply Coach Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
