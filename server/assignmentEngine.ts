import crypto from 'node:crypto';
import {
  getStatusLabel,
  type Assignment,
  type AssignmentType,
  type Complaint,
  type ComplaintStatus,
  type StaffProfile,
  type TrainRunningStatus,
} from '../src/types/smartrail.ts';
import { store } from './store.ts';
import { computeNextStationFromRoute } from './trainProvider.ts';

export type RealtimeEventType =
  | 'complaint:created'
  | 'complaint:updated'
  | 'offer:created'
  | 'offer:updated'
  | 'notification:created';

export type RealtimeBroadcastFn = (event: {
  type: RealtimeEventType;
  complaintId?: string;
  staffId?: string;
  userId?: string;
  payload: unknown;
}) => void;

interface CandidateStaff {
  profile: StaffProfile;
  assignmentType: AssignmentType;
  stationCode?: string;
  rankScore: number;
}

/**
 * Parse coach number into a comparable deck/position for nearby-coach matching (e.g. S4 -> prefix 'S', num 4).
 */
function parseCoachCode(coach: string): { prefix: string; num: number | null } {
  const clean = coach.trim().toUpperCase();
  const match = clean.match(/^([A-Z]+)-?(\d+)$/);
  if (!match) return { prefix: clean, num: null };
  return { prefix: match[1], num: Number(match[2]) };
}

function nearbyCoachDistance(targetCoach: string, candidateCoaches: string[]): number | null {
  const target = parseCoachCode(targetCoach);
  if (target.num === null) return null;
  let minDistance: number | null = null;
  for (const c of candidateCoaches) {
    const cand = parseCoachCode(c);
    if (cand.prefix === target.prefix && cand.num !== null) {
      const dist = Math.abs(cand.num - target.num);
      if (dist <= 2 && (minDistance === null || dist < minDistance)) {
        minDistance = dist;
      }
    }
  }
  return minDistance;
}

export class HybridAssignmentEngine {
  private activeTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private claimMutex = new Set<string>();
  private broadcast: RealtimeBroadcastFn = () => {};

  public setBroadcast(fn: RealtimeBroadcastFn) {
    this.broadcast = fn;
  }

  public clearAllTimers() {
    for (const timer of this.activeTimers.values()) {
      clearTimeout(timer);
    }
    this.activeTimers.clear();
  }

  private clearComplaintTimer(complaintId: string) {
    const existing = this.activeTimers.get(complaintId);
    if (existing) {
      clearTimeout(existing);
      this.activeTimers.delete(complaintId);
    }
  }

  /**
   * Build ordered list of eligible staff candidates for a complaint:
   * 1. Onboard same train + same coach
   * 2. Onboard same train + nearby coaches
   * 3. Onboard same train (remaining eligible staff)
   * 4. Station-based fallback at eligible upcoming stations
   */
  public findEligibleCandidates(
    complaint: Complaint,
    trainStatus?: TrainRunningStatus
  ): CandidateStaff[] {
    const config = store.getOperationalConfig();
    const allUsers = store.listUsers();
    const allStaff = store.listStaffProfiles();
    const priorAssignments = store.listAssignments(complaint.id);
    const alreadyTriedStaffIds = new Set(
      priorAssignments
        .filter((a) => a.offerStatus === 'REJECTED' || a.offerStatus === 'EXPIRED')
        .map((a) => a.staffId)
    );

    const eligibleProfiles = allStaff.filter((sp) => {
      const u = allUsers.find((usr) => usr.id === sp.userId);
      if (!u || !u.active) return false;
      if (sp.availability !== 'ONLINE') return false;
      if (sp.currentActiveJobs >= sp.maximumActiveJobs) return false;
      if (alreadyTriedStaffIds.has(sp.userId)) return false;
      return true;
    });

    const candidates: CandidateStaff[] = [];
    const seenStaff = new Set<string>();

    // Stage 1: Onboard staff on the same train
    const onboard = eligibleProfiles.filter(
      (sp) =>
        sp.staffType === 'ONBOARD' &&
        sp.assignedTrainNumbers.includes(complaint.trainNumber)
    );

    if (config.prioritizeSameCoach) {
      for (const sp of onboard) {
        if (sp.assignedCoaches.some((c) => c.toUpperCase() === complaint.coach.toUpperCase())) {
          candidates.push({
            profile: sp,
            assignmentType: 'ONBOARD_SAME_COACH',
            rankScore: 100 - sp.currentActiveJobs * 5,
          });
          seenStaff.add(sp.userId);
        }
      }
    }

    for (const sp of onboard) {
      if (seenStaff.has(sp.userId)) continue;
      const dist = nearbyCoachDistance(complaint.coach, sp.assignedCoaches);
      if (dist !== null) {
        candidates.push({
          profile: sp,
          assignmentType: 'ONBOARD_NEARBY_COACH',
          rankScore: 80 - dist * 5 - sp.currentActiveJobs * 3,
        });
        seenStaff.add(sp.userId);
      }
    }

    for (const sp of onboard) {
      if (seenStaff.has(sp.userId)) continue;
      candidates.push({
        profile: sp,
        assignmentType: 'ONBOARD_TRAIN',
        rankScore: 50 - sp.currentActiveJobs * 5,
      });
      seenStaff.add(sp.userId);
    }

    // Stage 3: Station-based fallback from next eligible station onward
    if (config.enableStationFallback && trainStatus && trainStatus.routeStops.length > 0) {
      const nextCalc = computeNextStationFromRoute(
        trainStatus.routeStops,
        trainStatus.reportedCurrentStationCode
      );
      const upcomingCodes = nextCalc.upcomingStopCodes;

      for (let i = 0; i < upcomingCodes.length; i++) {
        const stopCode = upcomingCodes[i];
        const stopInfo = trainStatus.routeStops.find((s) => s.stationCode === stopCode);
        const station = store.getStationByCode(stopCode);
        if (!station || !station.stationTeamAvailability || !station.eligibleForCleaningHalt) {
          continue;
        }
        // Operational rule: require minimum halt duration at intermediate stations (terminal stop has halt 0)
        const isTerminal = i === upcomingCodes.length - 1;
        if (!isTerminal && stopInfo && stopInfo.haltMinutes < config.minimumStationHaltMinutes) {
          continue;
        }

        const stationTeams = eligibleProfiles.filter(
          (sp) =>
            sp.staffType === 'STATION' &&
            sp.assignedStationCode?.toUpperCase() === stopCode.toUpperCase()
        );
        for (const sp of stationTeams) {
          if (seenStaff.has(sp.userId)) continue;
          candidates.push({
            profile: sp,
            assignmentType: 'STATION_FALLBACK',
            stationCode: stopCode,
            rankScore: 30 - i * 5 - sp.currentActiveJobs * 3,
          });
          seenStaff.add(sp.userId);
        }
      }
    }

    return candidates.sort((a, b) => b.rankScore - a.rankScore);
  }

  /**
   * Kick off hybrid assignment search for a newly submitted complaint.
   */
  public startAssignmentWorkflow(
    complaintId: string,
    trainStatus?: TrainRunningStatus
  ): Assignment | null {
    const complaint = store.getComplaintById(complaintId);
    if (!complaint) return null;

    const now = new Date().toISOString();
    store.updateComplaint(
      complaintId,
      { status: 'SEARCHING_FOR_STAFF', updatedAt: now },
      {
        id: `upd-${crypto.randomUUID()}`,
        complaintId,
        status: 'SEARCHING_FOR_STAFF',
        message: 'Searching onboard coach staff and next eligible station cleaning teams.',
        updatedBy: 'Hybrid Assignment Engine',
        updatedByRole: 'SYSTEM',
        createdAt: now,
      }
    );

    store.addAssignmentHistory({
      id: `hist-${crypto.randomUUID()}`,
      complaintId,
      eventType: 'SEARCH_STARTED',
      timestamp: now,
      remarks: `Searching onboard staff for Train ${complaint.trainNumber} Coach ${complaint.coach}${
        trainStatus?.nextStation ? ` (Next station: ${trainStatus.nextStation})` : ''
      }.`,
    });

    const offer = this.offerNextCandidate(complaintId, trainStatus);
    return offer;
  }

  public offerNextCandidate(
    complaintId: string,
    trainStatus?: TrainRunningStatus
  ): Assignment | null {
    this.clearComplaintTimer(complaintId);
    const complaint = store.getComplaintById(complaintId);
    if (!complaint) return null;
    if (
      complaint.status === 'ASSIGNED' ||
      complaint.status === 'RESOLVED' ||
      complaint.status === 'CANCELLED'
    ) {
      return null;
    }

    const candidates = this.findEligibleCandidates(complaint, trainStatus);
    if (candidates.length === 0) {
      return this.handleNoEligibleStaff(complaint);
    }

    const chosen = candidates[0];
    const config = store.getOperationalConfig();
    const timeoutMs = Math.max(5, config.offerTimeoutSeconds) * 1000;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresIso = new Date(nowMs + timeoutMs).toISOString();

    const assignment: Assignment = {
      id: `asg-${crypto.randomUUID()}`,
      complaintId: complaint.id,
      staffId: chosen.profile.userId,
      staffName: chosen.profile.name,
      assignmentType: chosen.assignmentType,
      stationCode: chosen.stationCode,
      offerStatus: 'PENDING',
      offerCreatedAt: nowIso,
      offerExpiresAt: expiresIso,
    };

    store.addAssignment(assignment);

    const updated = store.updateComplaint(
      complaint.id,
      {
        status: 'OFFERED_TO_STAFF',
        currentAssignmentId: assignment.id,
        updatedAt: nowIso,
      },
      {
        id: `upd-${crypto.randomUUID()}`,
        complaintId: complaint.id,
        status: 'OFFERED_TO_STAFF',
        message: `Cleaning offer sent to ${chosen.profile.name} (${chosen.assignmentType.replace(/_/g, ' ')}).`,
        updatedBy: 'Hybrid Assignment Engine',
        updatedByRole: 'SYSTEM',
        createdAt: nowIso,
      }
    );

    store.addAssignmentHistory({
      id: `hist-${crypto.randomUUID()}`,
      complaintId: complaint.id,
      assignmentId: assignment.id,
      staffId: chosen.profile.userId,
      staffName: chosen.profile.name,
      eventType: 'OFFER_SENT',
      timestamp: nowIso,
      remarks: `Offer sent (${chosen.assignmentType}${chosen.stationCode ? ` @ ${chosen.stationCode}` : ''}), expires in ${config.offerTimeoutSeconds}s.`,
    });

    const staffNotification = store.addNotification({
      id: `ntf-${crypto.randomUUID()}`,
      userId: chosen.profile.userId,
      complaintId: complaint.id,
      complaintReference: complaint.complaintReference,
      message: `New cleaning request ${complaint.complaintReference} for Train ${complaint.trainNumber} Coach ${complaint.coach}.`,
      notificationType: 'OFFER',
      read: false,
      channel: 'IN_APP',
      createdAt: nowIso,
    });

    this.broadcast({
      type: 'offer:created',
      complaintId: complaint.id,
      staffId: chosen.profile.userId,
      payload: { assignment, complaint: updated },
    });
    this.broadcast({
      type: 'complaint:updated',
      complaintId: complaint.id,
      payload: { complaint: updated },
    });
    this.broadcast({
      type: 'notification:created',
      userId: chosen.profile.userId,
      payload: { notification: staffNotification },
    });

    // Backend-authoritative timer for offer expiration
    const timer = setTimeout(() => {
      this.handleOfferTimeout(complaint.id, assignment.id, trainStatus);
    }, timeoutMs);
    this.activeTimers.set(complaint.id, timer);

    return assignment;
  }

  public handleOfferTimeout(
    complaintId: string,
    assignmentId: string,
    trainStatus?: TrainRunningStatus
  ) {
    this.activeTimers.delete(complaintId);
    const assignment = store.getAssignmentById(assignmentId);
    const complaint = store.getComplaintById(complaintId);
    if (!assignment || !complaint) return;
    if (assignment.offerStatus !== 'PENDING') return;
    if (complaint.status !== 'OFFERED_TO_STAFF') return;

    const nowIso = new Date().toISOString();
    store.updateAssignment(assignment.id, {
      offerStatus: 'EXPIRED',
      rejectionReason: 'Timed out before acceptance',
    });

    store.addAssignmentHistory({
      id: `hist-${crypto.randomUUID()}`,
      complaintId,
      assignmentId: assignment.id,
      staffId: assignment.staffId,
      staffName: assignment.staffName,
      eventType: 'OFFER_EXPIRED',
      timestamp: nowIso,
      remarks: `${assignment.staffName} did not respond within timeout window. Advancing to next eligible staff.`,
    });

    this.broadcast({
      type: 'offer:updated',
      complaintId,
      staffId: assignment.staffId,
      payload: { assignmentId: assignment.id, offerStatus: 'EXPIRED' },
    });

    // Advance sequentially to next candidate (onboard or station fallback)
    this.offerNextCandidate(complaintId, trainStatus);
  }

  /**
   * Atomic offer acceptance: prevents double assignment across concurrent staff requests,
   * expired offers, or already-rejected offers.
   */
  public acceptOfferAtomically(
    assignmentId: string,
    staffUserId: string
  ): { ok: true; complaint: Complaint; assignment: Assignment } | { ok: false; status: number; error: string } {
    const assignment = store.getAssignmentById(assignmentId);
    if (!assignment) {
      return { ok: false, status: 404, error: 'Offer not found.' };
    }
    if (assignment.staffId !== staffUserId) {
      return { ok: false, status: 403, error: 'This offer is not assigned to your account.' };
    }

    // Synchronous atomic critical-section lock per complaintId
    if (this.claimMutex.has(assignment.complaintId)) {
      return { ok: false, status: 409, error: 'Assignment claim already in progress.' };
    }
    this.claimMutex.add(assignment.complaintId);

    try {
      const freshAssignment = store.getAssignmentById(assignmentId)!;
      const complaint = store.getComplaintById(freshAssignment.complaintId);
      if (!complaint) {
        return { ok: false, status: 404, error: 'Complaint not found.' };
      }
      if (freshAssignment.offerStatus === 'REJECTED') {
        return { ok: false, status: 409, error: 'Rejected offers cannot be accepted later.' };
      }
      if (freshAssignment.offerStatus === 'EXPIRED') {
        return { ok: false, status: 409, error: 'This offer has expired.' };
      }
      if (freshAssignment.offerStatus !== 'PENDING') {
        return { ok: false, status: 409, error: 'This offer is no longer active.' };
      }
      if (Date.now() > new Date(freshAssignment.offerExpiresAt).getTime()) {
        store.updateAssignment(freshAssignment.id, {
          offerStatus: 'EXPIRED',
          rejectionReason: 'Offer expired before acceptance',
        });
        return { ok: false, status: 409, error: 'Offer expired before acceptance.' };
      }
      if (complaint.assignedStaffId || complaint.status !== 'OFFERED_TO_STAFF') {
        return {
          ok: false,
          status: 409,
          error: 'Another staff member has already claimed this request.',
        };
      }

      const staffProfile = store.getStaffProfileByUserId(staffUserId);
      if (staffProfile && staffProfile.currentActiveJobs >= staffProfile.maximumActiveJobs) {
        return {
          ok: false,
          status: 409,
          error: 'Maximum active jobs limit reached for your staff profile.',
        };
      }

      this.clearComplaintTimer(complaint.id);
      const nowIso = new Date().toISOString();

      const updatedAssignment = store.updateAssignment(freshAssignment.id, {
        offerStatus: 'ACCEPTED',
        acceptedAt: nowIso,
      })!;

      if (staffProfile) {
        store.updateStaffProfileByUserId(staffUserId, {
          currentActiveJobs: staffProfile.currentActiveJobs + 1,
        });
      }

      const updatedComplaint = store.updateComplaint(
        complaint.id,
        {
          status: 'ASSIGNED',
          currentAssignmentId: updatedAssignment.id,
          assignedStaffId: freshAssignment.staffId,
          assignedStaffName: freshAssignment.staffName,
          assignmentType: freshAssignment.assignmentType,
          updatedAt: nowIso,
        },
        {
          id: `upd-${crypto.randomUUID()}`,
          complaintId: complaint.id,
          status: 'ASSIGNED',
          message: `Accepted by ${freshAssignment.staffName} (${freshAssignment.assignmentType.replace(/_/g, ' ')}).`,
          updatedBy: freshAssignment.staffName,
          updatedByRole: 'STAFF',
          createdAt: nowIso,
        },
        complaint.passengerId
          ? {
              id: `ntf-${crypto.randomUUID()}`,
              userId: complaint.passengerId,
              complaintId: complaint.id,
              complaintReference: complaint.complaintReference,
              message: `${complaint.complaintReference}: Assigned to ${freshAssignment.staffName}.`,
              notificationType: 'ASSIGNMENT',
              read: false,
              channel: 'IN_APP',
              createdAt: nowIso,
            }
          : undefined
      )!;

      store.addAssignmentHistory({
        id: `hist-${crypto.randomUUID()}`,
        complaintId: complaint.id,
        assignmentId: updatedAssignment.id,
        staffId: freshAssignment.staffId,
        staffName: freshAssignment.staffName,
        eventType: 'OFFER_ACCEPTED',
        timestamp: nowIso,
        remarks: `Accepted atomically by ${freshAssignment.staffName}.`,
      });

      this.broadcast({
        type: 'offer:updated',
        complaintId: complaint.id,
        staffId: freshAssignment.staffId,
        payload: { assignment: updatedAssignment },
      });
      this.broadcast({
        type: 'complaint:updated',
        complaintId: complaint.id,
        payload: { complaint: updatedComplaint },
      });

      return { ok: true, complaint: updatedComplaint, assignment: updatedAssignment };
    } finally {
      this.claimMutex.delete(assignment.complaintId);
    }
  }

  public rejectOffer(
    assignmentId: string,
    staffUserId: string,
    reason?: string,
    trainStatus?: TrainRunningStatus
  ): { ok: true; nextOffer: Assignment | null } | { ok: false; status: number; error: string } {
    const assignment = store.getAssignmentById(assignmentId);
    if (!assignment) {
      return { ok: false, status: 404, error: 'Offer not found.' };
    }
    if (assignment.staffId !== staffUserId) {
      return { ok: false, status: 403, error: 'This offer does not belong to you.' };
    }
    if (assignment.offerStatus !== 'PENDING') {
      return { ok: false, status: 409, error: `Cannot reject offer in status ${assignment.offerStatus}.` };
    }

    this.clearComplaintTimer(assignment.complaintId);
    const nowIso = new Date().toISOString();
    const cleanReason = reason?.trim() || 'Declined by staff member';

    store.updateAssignment(assignment.id, {
      offerStatus: 'REJECTED',
      rejectionReason: cleanReason,
    });

    store.updateComplaint(
      assignment.complaintId,
      { status: 'REJECTED', updatedAt: nowIso },
      {
        id: `upd-${crypto.randomUUID()}`,
        complaintId: assignment.complaintId,
        status: 'REJECTED',
        message: `${assignment.staffName} declined the offer (${cleanReason}). Searching next eligible staff.`,
        updatedBy: assignment.staffName,
        updatedByRole: 'STAFF',
        createdAt: nowIso,
      }
    );

    store.addAssignmentHistory({
      id: `hist-${crypto.randomUUID()}`,
      complaintId: assignment.complaintId,
      assignmentId: assignment.id,
      staffId: assignment.staffId,
      staffName: assignment.staffName,
      eventType: 'OFFER_REJECTED',
      timestamp: nowIso,
      remarks: cleanReason,
    });

    this.broadcast({
      type: 'offer:updated',
      complaintId: assignment.complaintId,
      staffId: assignment.staffId,
      payload: { assignmentId: assignment.id, offerStatus: 'REJECTED' },
    });

    const nextOffer = this.offerNextCandidate(assignment.complaintId, trainStatus);
    return { ok: true, nextOffer };
  }

  private handleNoEligibleStaff(complaint: Complaint): null {
    const config = store.getOperationalConfig();
    const nowIso = new Date().toISOString();
    const finalStatus: ComplaintStatus = config.autoEscalateOnNoStaff
      ? 'UNASSIGNED'
      : 'UNASSIGNED';

    const updated = store.updateComplaint(
      complaint.id,
      {
        status: finalStatus,
        currentAssignmentId: undefined,
        updatedAt: nowIso,
      },
      {
        id: `upd-${crypto.randomUUID()}`,
        complaintId: complaint.id,
        status: finalStatus,
        message:
          'No onboard or next-station cleaning staff accepted. Marked Unassigned and escalated to operations administrator for manual dispatch.',
        updatedBy: 'Hybrid Assignment Engine',
        updatedByRole: 'SYSTEM',
        createdAt: nowIso,
      },
      complaint.passengerId
        ? {
            id: `ntf-${crypto.randomUUID()}`,
            userId: complaint.passengerId,
            complaintId: complaint.id,
            complaintReference: complaint.complaintReference,
            message: `${complaint.complaintReference}: No cleaning staff is currently available. Your request has been routed to the operations administrator for manual assignment.`,
            notificationType: 'ESCALATION',
            read: false,
            channel: 'IN_APP',
            createdAt: nowIso,
          }
        : undefined
    );

    store.addAssignmentHistory({
      id: `hist-${crypto.randomUUID()}`,
      complaintId: complaint.id,
      eventType: config.autoEscalateOnNoStaff ? 'UNASSIGNED_AND_ESCALATED' : 'NO_STAFF_AVAILABLE',
      timestamp: nowIso,
      remarks: 'All onboard and eligible station teams exhausted or unavailable. Admin notified.',
    });

    // Notify all active Admins
    const admins = store.listUsers().filter((u) => u.role === 'ADMIN' && u.active);
    for (const admin of admins) {
      const adminNotif = store.addNotification({
        id: `ntf-${crypto.randomUUID()}`,
        userId: admin.id,
        complaintId: complaint.id,
        complaintReference: complaint.complaintReference,
        message: `Unassigned alert: ${complaint.complaintReference} (Train ${complaint.trainNumber}, Coach ${complaint.coach}) needs manual assignment.`,
        notificationType: 'ESCALATION',
        read: false,
        channel: 'IN_APP',
        createdAt: nowIso,
      });
      this.broadcast({
        type: 'notification:created',
        userId: admin.id,
        payload: { notification: adminNotif },
      });
    }

    this.broadcast({
      type: 'complaint:updated',
      complaintId: complaint.id,
      payload: { complaint: updated },
    });

    return null;
  }

  public releaseStaffWorkload(staffUserId?: string) {
    if (!staffUserId) return;
    const sp = store.getStaffProfileByUserId(staffUserId);
    if (sp && sp.currentActiveJobs > 0) {
      store.updateStaffProfileByUserId(staffUserId, {
        currentActiveJobs: sp.currentActiveJobs - 1,
      });
    }
  }
}

export const assignmentEngine = new HybridAssignmentEngine();

export function formatTransitionSummary(status: ComplaintStatus): string {
  return getStatusLabel(status);
}
