import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localHybridEngine, subscribeLocalRealtime } from '../src/services/localHybridEngine.ts';

test('Standalone browser hybrid engine executes full Option C workflow for Amplify Hosting', async () => {
  const events: string[] = [];
  const unsub = subscribeLocalRealtime((evt) => events.push(evt.type));

  const passenger = await localHybridEngine.demoLogin('PASSENGER', 'usr-passenger-1');
  const staff1 = await localHybridEngine.demoLogin('STAFF', 'usr-staff-1');
  const staff2 = await localHybridEngine.demoLogin('STAFF', 'usr-staff-2');
  const staff4 = await localHybridEngine.demoLogin('STAFF', 'usr-staff-4');
  const admin = await localHybridEngine.demoLogin('ADMIN', 'usr-admin-1');

  // Verify train status & unavailable handling
  const ts12627 = await localHybridEngine.getTrainStatus('12627', '2026-12-16');
  assert.equal(ts12627.trainStatus.nextStationCode, 'VGLJ');
  assert.equal(ts12627.trainStatus.dataFreshness, 'DEMONSTRATION');

  const tsUnknown = await localHybridEngine.getTrainStatus('99999', '2026-12-16');
  assert.equal(tsUnknown.trainStatus.dataFreshness, 'UNAVAILABLE');
  assert.equal(tsUnknown.trainStatus.nextStation, undefined);

  // Submit complaint for Train 12627 Coach S4 -> offers to Ramesh (usr-staff-1)
  const sub = await localHybridEngine.submitComplaint(
    {
      ticketType: 'RESERVED',
      ticketReference: '4521897630',
      ticketClassLabel: 'Sleeper Class (SL)',
      trainNumber: '12627',
      journeyDate: '2026-12-16',
      coach: 'S4',
      issueCategory: 'UNCLEAN_TOILET',
      description: 'Coach S4 rear washroom requires urgent cleaning.',
    },
    passenger.token
  );
  assert.equal(sub.complaint.status, 'OFFERED_TO_STAFF');
  assert.equal(sub.activeOffer?.staffId, 'usr-staff-1');
  assert.equal(sub.activeOffer?.assignmentType, 'ONBOARD_SAME_COACH');

  // Reject -> advances to Priya Nair (usr-staff-2) nearby coach
  const rej = await localHybridEngine.rejectStaffOffer(
    staff1.token,
    sub.activeOffer!.id,
    'Busy in B2'
  );
  assert.equal(rej.rejected, true);
  assert.equal(rej.nextOffer?.staffId, 'usr-staff-2');
  assert.equal(rej.nextOffer?.assignmentType, 'ONBOARD_NEARBY_COACH');

  // Accept -> ASSIGNED -> Preparing -> Cleaning -> Completion Submitted -> Passenger Confirm -> RESOLVED
  const acc = await localHybridEngine.acceptStaffOffer(staff2.token, rej.nextOffer!.id);
  assert.equal(acc.complaint.status, 'ASSIGNED');

  await localHybridEngine.updateStaffComplaintStatus(staff2.token, sub.complaint.id, {
    status: 'STAFF_PREPARING',
  });
  await localHybridEngine.updateStaffComplaintStatus(staff2.token, sub.complaint.id, {
    status: 'CLEANING_IN_PROGRESS',
  });
  await localHybridEngine.updateStaffComplaintStatus(staff2.token, sub.complaint.id, {
    status: 'COMPLETION_SUBMITTED',
    note: 'Sanitized toilet and mopped floor.',
  });
  const res = await localHybridEngine.confirmResolved(sub.complaint.complaintReference);
  assert.equal(res.complaint.status, 'RESOLVED');

  // Station fallback check when onboard staff offline
  await localHybridEngine.updateAdminStaff(admin.token, 'usr-staff-1', { availability: 'OFFLINE' });
  await localHybridEngine.updateAdminStaff(admin.token, 'usr-staff-2', { availability: 'OFFLINE' });
  await localHybridEngine.updateAdminStaff(admin.token, 'usr-staff-3', { availability: 'OFFLINE' });

  const subStation = await localHybridEngine.submitComplaint(
    {
      ticketType: 'RESERVED',
      ticketReference: '4521897639',
      ticketClassLabel: 'Sleeper Class (SL)',
      trainNumber: '12627',
      journeyDate: '2026-12-16',
      coach: 'S4',
      issueCategory: 'GARBAGE',
      description: 'Garbage bags near coach doorway S4.',
    },
    passenger.token
  );
  assert.equal(subStation.activeOffer?.assignmentType, 'STATION_FALLBACK');
  assert.equal(subStation.activeOffer?.staffId, 'usr-staff-4');
  assert.equal(subStation.activeOffer?.stationCode, 'VGLJ');

  // Reject station offer -> UNASSIGNED
  const rejStn = await localHybridEngine.rejectStaffOffer(
    staff4.token,
    subStation.activeOffer!.id,
    'Occupied'
  );
  assert.equal(rejStn.nextOffer, null);
  const tracked = await localHybridEngine.trackComplaint(subStation.complaint.complaintReference);
  assert.equal(tracked.complaint.status, 'UNASSIGNED');

  unsub();
  assert.ok(events.includes('offer:created'));
  assert.ok(events.includes('complaint:updated'));
});
