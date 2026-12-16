import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';

const TEST_DB_REL = `data/test-smartrail-${Date.now()}.json`;
const TEST_DB_ABS = path.resolve(process.cwd(), TEST_DB_REL);
process.env.SMARTRAIL_DB_FILE = TEST_DB_REL;

const { createSmartRailServer } = await import('../server.ts');
const { assignmentEngine } = await import('../server/assignmentEngine.ts');

let baseUrl = '';
let wsBaseUrl = '';
let serverHandle: Awaited<ReturnType<typeof createSmartRailServer>>;

let passengerToken = '';
let staff1Token = '';
let staff2Token = '';
let staff3Token = '';
let staff4Token = '';
let adminToken = '';

async function apiFetch<T>(
  pathname: string,
  options: RequestInit = {},
  token?: string
): Promise<{ status: number; data: T }> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(`${baseUrl}${pathname}`, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

before(async () => {
  serverHandle = await createSmartRailServer({ attachVite: false });
  await new Promise<void>((resolve) => {
    serverHandle.httpServer.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = serverHandle.httpServer.address();
  assert.ok(addr && typeof addr === 'object');
  baseUrl = `http://127.0.0.1:${addr.port}`;
  wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws`;

  const [p, s1, s2, s3, s4, adm] = await Promise.all([
    apiFetch<{ token: string }>('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ role: 'PASSENGER', userId: 'usr-passenger-1' }),
    }),
    apiFetch<{ token: string }>('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ role: 'STAFF', userId: 'usr-staff-1' }),
    }),
    apiFetch<{ token: string }>('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ role: 'STAFF', userId: 'usr-staff-2' }),
    }),
    apiFetch<{ token: string }>('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ role: 'STAFF', userId: 'usr-staff-3' }),
    }),
    apiFetch<{ token: string }>('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ role: 'STAFF', userId: 'usr-staff-4' }),
    }),
    apiFetch<{ token: string }>('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ role: 'ADMIN', userId: 'usr-admin-1' }),
    }),
  ]);

  passengerToken = p.data.token;
  staff1Token = s1.data.token;
  staff2Token = s2.data.token;
  staff3Token = s3.data.token;
  staff4Token = s4.data.token;
  adminToken = adm.data.token;
});

after(async () => {
  assignmentEngine.clearAllTimers();
  for (const client of serverHandle.wss.clients) {
    client.terminate();
  }
  await new Promise<void>((resolve) => serverHandle.wss.close(() => resolve()));
  await new Promise<void>((resolve) => serverHandle.httpServer.close(() => resolve()));
  if (fs.existsSync(TEST_DB_ABS)) {
    fs.unlinkSync(TEST_DB_ABS);
  }
});

test('1-4 & 13: Demonstration labels, request submission, same-coach offer, atomic accept, passenger tracking & WebSocket updates', async () => {
  const sysRes = await apiFetch<{ mode: string; demoModeNotice: string }>('/api/system/status');
  assert.equal(sysRes.status, 200);
  assert.equal(sysRes.data.mode, 'demonstration');
  assert.match(sysRes.data.demoModeNotice, /Demonstration Mode/i);

  const trainRes = await apiFetch<{
    trainStatus: { dataFreshness: string; nextStationCode: string; locationType: string };
  }>('/api/trains/status?trainNumber=12627&journeyDate=2026-12-16');
  assert.equal(trainRes.status, 200);
  assert.equal(trainRes.data.trainStatus.dataFreshness, 'DEMONSTRATION');
  assert.equal(trainRes.data.trainStatus.locationType, 'DEMONSTRATION');
  assert.equal(trainRes.data.trainStatus.nextStationCode, 'VGLJ');

  // Connect WebSocket for passenger before submitting & accepting
  const wsEvents: string[] = [];
  const ws = new WebSocket(`${wsBaseUrl}?token=${encodeURIComponent(passengerToken)}`);
  await new Promise<void>((resolve) => ws.on('open', () => resolve()));
  ws.on('message', (raw) => {
    const parsed = JSON.parse(raw.toString()) as { type: string };
    wsEvents.push(parsed.type);
  });

  const submitRes = await apiFetch<{
    complaint: { id: string; complaintReference: string; status: string };
    activeOffer: { id: string; staffId: string; assignmentType: string };
  }>(
    '/api/complaints',
    {
      method: 'POST',
      body: JSON.stringify({
        ticketType: 'RESERVED',
        ticketReference: '4521897630',
        ticketClassLabel: 'Sleeper Class (SL)',
        trainNumber: '12627',
        journeyDate: '2026-12-16',
        coach: 'S4',
        issueCategory: 'UNCLEAN_TOILET',
        description: 'Coach S4 rear toilet has water leakage on the floor.',
      }),
    },
    passengerToken
  );

  assert.equal(submitRes.status, 201);
  assert.equal(submitRes.data.complaint.status, 'OFFERED_TO_STAFF');
  assert.equal(submitRes.data.activeOffer.staffId, 'usr-staff-1');
  assert.equal(submitRes.data.activeOffer.assignmentType, 'ONBOARD_SAME_COACH');

  const acceptRes = await apiFetch<{
    complaint: { status: string; assignedStaffId: string };
  }>(`/api/staff/offers/${submitRes.data.activeOffer.id}/accept`, { method: 'POST' }, staff1Token);

  assert.equal(acceptRes.status, 200);
  assert.equal(acceptRes.data.complaint.status, 'ASSIGNED');
  assert.equal(acceptRes.data.complaint.assignedStaffId, 'usr-staff-1');

  const trackRes = await apiFetch<{
    complaint: { status: string; assignedStaffName: string };
    updates: Array<{ status: string }>;
  }>(`/api/complaints/track/${submitRes.data.complaint.complaintReference}`);
  assert.equal(trackRes.status, 200);
  assert.equal(trackRes.data.complaint.status, 'ASSIGNED');
  assert.equal(trackRes.data.complaint.assignedStaffName, 'Ramesh Kumar');

  const notifRes = await apiFetch<{ notifications: Array<{ complaintReference: string }> }>(
    '/api/notifications',
    {},
    passengerToken
  );
  assert.equal(notifRes.status, 200);
  assert.ok(
    notifRes.data.notifications.some(
      (n) => n.complaintReference === submitRes.data.complaint.complaintReference
    )
  );

  await new Promise((r) => setTimeout(r, 80));
  ws.close();
  assert.ok(wsEvents.includes('complaint:updated'));
});

test('5 & 9: Rejection forwards offer to nearby coach staff; double-accept and rejected-offer re-claim fail cleanly', async () => {
  const submitRes = await apiFetch<{
    complaint: { id: string; complaintReference: string };
    activeOffer: { id: string; staffId: string };
  }>(
    '/api/complaints',
    {
      method: 'POST',
      body: JSON.stringify({
        ticketType: 'RESERVED',
        ticketReference: '4521897631',
        ticketClassLabel: 'Sleeper Class (SL)',
        trainNumber: '12627',
        journeyDate: '2026-12-16',
        coach: 'S4',
        issueCategory: 'OVERFLOWING_DUSTBIN',
        description: 'Dustbin near berth 40 in coach S4 is completely full.',
      }),
    },
    passengerToken
  );
  assert.equal(submitRes.status, 201);
  const firstOfferId = submitRes.data.activeOffer.id;

  // Staff 1 rejects
  const rejectRes = await apiFetch<{
    rejected: boolean;
    nextOffer: { id: string; staffId: string; assignmentType: string };
  }>(
    `/api/staff/offers/${firstOfferId}/reject`,
    { method: 'POST', body: JSON.stringify({ reason: 'Busy with emergency' }) },
    staff1Token
  );
  assert.equal(rejectRes.status, 200);
  assert.equal(rejectRes.data.rejected, true);
  assert.equal(rejectRes.data.nextOffer.staffId, 'usr-staff-2');
  assert.equal(rejectRes.data.nextOffer.assignmentType, 'ONBOARD_NEARBY_COACH');

  // Staff 1 cannot re-claim a rejected offer
  const reclaimRes = await apiFetch<{ error: string }>(
    `/api/staff/offers/${firstOfferId}/accept`,
    { method: 'POST' },
    staff1Token
  );
  assert.equal(reclaimRes.status, 409);

  // Double assignment race on second offer
  const secondOfferId = rejectRes.data.nextOffer.id;
  const [claimA, claimB] = await Promise.all([
    apiFetch(`/api/staff/offers/${secondOfferId}/accept`, { method: 'POST' }, staff2Token),
    apiFetch(`/api/staff/offers/${secondOfferId}/accept`, { method: 'POST' }, staff2Token),
  ]);
  const statuses = [claimA.status, claimB.status].sort();
  assert.deepEqual(statuses, [200, 409]);
});

test('6: Backend offer timeout expires unanswered offer and advances to next eligible staff', async () => {
  // Set minimum 5-second timeout via admin API
  const cfgRes = await apiFetch<{ config: { offerTimeoutSeconds: number } }>(
    '/api/admin/config',
    { method: 'PATCH', body: JSON.stringify({ offerTimeoutSeconds: 5 }) },
    adminToken
  );
  assert.equal(cfgRes.status, 200);
  assert.equal(cfgRes.data.config.offerTimeoutSeconds, 5);

  const submitRes = await apiFetch<{
    complaint: { id: string; complaintReference: string };
    activeOffer: { id: string; staffId: string };
  }>(
    '/api/complaints',
    {
      method: 'POST',
      body: JSON.stringify({
        ticketType: 'RESERVED',
        ticketReference: '4521897632',
        ticketClassLabel: 'Sleeper Class (SL)',
        trainNumber: '12627',
        journeyDate: '2026-12-16',
        coach: 'S4',
        issueCategory: 'DIRTY_FLOOR',
        description: 'Muddy corridor floor near S4 washbasin requires mopping.',
      }),
    },
    passengerToken
  );
  assert.equal(submitRes.status, 201);
  const firstOfferId = submitRes.data.activeOffer.id;
  assert.equal(submitRes.data.activeOffer.staffId, 'usr-staff-1');

  // Wait for 5s backend timer to expire offer 1 and offer to staff 2
  await new Promise((r) => setTimeout(r, 5350));

  // Expired offer cannot be accepted
  const lateAccept = await apiFetch<{ error: string }>(
    `/api/staff/offers/${firstOfferId}/accept`,
    { method: 'POST' },
    staff1Token
  );
  assert.equal(lateAccept.status, 409);

  const trackRes = await apiFetch<{
    assignments: Array<{ id: string; staffId: string; offerStatus: string }>;
    assignmentHistory: Array<{ eventType: string }>;
  }>(`/api/complaints/track/${submitRes.data.complaint.complaintReference}`);
  assert.equal(trackRes.status, 200);
  assert.ok(trackRes.data.assignmentHistory.some((h) => h.eventType === 'OFFER_EXPIRED'));
  assert.ok(
    trackRes.data.assignments.some(
      (a) =>
        (a.staffId === 'usr-staff-2' || a.staffId === 'usr-staff-3') &&
        a.offerStatus === 'PENDING'
    )
  );

  // Restore timeout to 30s
  await apiFetch(
    '/api/admin/config',
    { method: 'PATCH', body: JSON.stringify({ offerTimeoutSeconds: 30 }) },
    adminToken
  );
});

test('7 & 8: Station-based fallback when onboard staff unavailable, and Unassigned + Admin escalation when all exhausted', async () => {
  // Put onboard staff 1, 2, 3 OFFLINE
  await Promise.all([
    apiFetch('/api/staff/profile', { method: 'PATCH', body: JSON.stringify({ availability: 'OFFLINE' }) }, staff1Token),
    apiFetch('/api/staff/profile', { method: 'PATCH', body: JSON.stringify({ availability: 'OFFLINE' }) }, staff2Token),
    apiFetch('/api/staff/profile', { method: 'PATCH', body: JSON.stringify({ availability: 'OFFLINE' }) }, staff3Token),
  ]);

  const fallbackSubmit = await apiFetch<{
    complaint: { id: string; complaintReference: string; status: string };
    activeOffer: { id: string; staffId: string; assignmentType: string; stationCode: string };
  }>(
    '/api/complaints',
    {
      method: 'POST',
      body: JSON.stringify({
        ticketType: 'RESERVED',
        ticketReference: '4521897633',
        ticketClassLabel: 'Sleeper Class (SL)',
        trainNumber: '12627',
        journeyDate: '2026-12-16',
        coach: 'S4',
        issueCategory: 'GARBAGE',
        description: 'Food wrappers piled under seat 22 in coach S4.',
      }),
    },
    passengerToken
  );

  assert.equal(fallbackSubmit.status, 201);
  assert.equal(fallbackSubmit.data.activeOffer.assignmentType, 'STATION_FALLBACK');
  assert.equal(fallbackSubmit.data.activeOffer.staffId, 'usr-staff-4');
  assert.equal(fallbackSubmit.data.activeOffer.stationCode, 'VGLJ');

  // Reject station offer -> all eligible candidates exhausted -> UNASSIGNED + Admin alert
  const rejectStation = await apiFetch<{ rejected: boolean; nextOffer: null }>(
    `/api/staff/offers/${fallbackSubmit.data.activeOffer.id}/reject`,
    { method: 'POST', body: JSON.stringify({ reason: 'Platform crew occupied' }) },
    staff4Token
  );
  assert.equal(rejectStation.status, 200);
  assert.equal(rejectStation.data.nextOffer, null);

  const trackAfterExhausted = await apiFetch<{
    complaint: { status: string };
    assignmentHistory: Array<{ eventType: string }>;
  }>(`/api/complaints/track/${fallbackSubmit.data.complaint.complaintReference}`);
  assert.equal(trackAfterExhausted.status, 200);
  assert.equal(trackAfterExhausted.data.complaint.status, 'UNASSIGNED');
  assert.ok(
    trackAfterExhausted.data.assignmentHistory.some(
      (h) => h.eventType === 'UNASSIGNED_AND_ESCALATED'
    )
  );

  const adminNotifs = await apiFetch<{ notifications: Array<{ complaintReference: string }> }>(
    '/api/notifications',
    {},
    adminToken
  );
  assert.ok(
    adminNotifs.data.notifications.some(
      (n) => n.complaintReference === fallbackSubmit.data.complaint.complaintReference
    )
  );

  // Restore onboard staff ONLINE
  await Promise.all([
    apiFetch('/api/staff/profile', { method: 'PATCH', body: JSON.stringify({ availability: 'ONLINE' }) }, staff1Token),
    apiFetch('/api/staff/profile', { method: 'PATCH', body: JSON.stringify({ availability: 'ONLINE' }) }, staff2Token),
    apiFetch('/api/staff/profile', { method: 'PATCH', body: JSON.stringify({ availability: 'ONLINE' }) }, staff3Token),
  ]);
});

test('10: Strict status state machine blocks invalid jumps and supports valid completion -> passenger confirm -> RESOLVED', async () => {
  const submitRes = await apiFetch<{
    complaint: { id: string; complaintReference: string };
    activeOffer: { id: string };
  }>(
    '/api/complaints',
    {
      method: 'POST',
      body: JSON.stringify({
        ticketType: 'GENERAL',
        ticketReference: 'UTS991122',
        ticketClassLabel: 'General / Unreserved',
        trainNumber: '12627',
        journeyDate: '2026-12-16',
        coach: 'S4',
        issueCategory: 'SPILLED_FOOD_LIQUID',
        description: 'Tea spilled across coach aisle near door 2.',
      }),
    },
    passengerToken
  );
  const cmpId = submitRes.data.complaint.id;
  const cmpRef = submitRes.data.complaint.complaintReference;

  await apiFetch(`/api/staff/offers/${submitRes.data.activeOffer.id}/accept`, { method: 'POST' }, staff1Token);

  // Invalid: Staff jumps straight to RESOLVED
  const invalidResolved = await apiFetch<{ error: string }>(
    `/api/staff/complaints/${cmpId}/status`,
    { method: 'PATCH', body: JSON.stringify({ status: 'RESOLVED', note: 'Done' }) },
    staff1Token
  );
  assert.equal(invalidResolved.status, 400);

  // Invalid: Staff submits completion before CLEANING_IN_PROGRESS
  const invalidCompletion = await apiFetch<{ error: string }>(
    `/api/staff/complaints/${cmpId}/status`,
    { method: 'PATCH', body: JSON.stringify({ status: 'COMPLETION_SUBMITTED', note: 'Cleaned' }) },
    staff1Token
  );
  assert.equal(invalidCompletion.status, 400);

  // Valid lifecycle progression
  const prep = await apiFetch(
    `/api/staff/complaints/${cmpId}/status`,
    { method: 'PATCH', body: JSON.stringify({ status: 'STAFF_PREPARING' }) },
    staff1Token
  );
  assert.equal(prep.status, 200);

  const cleaning = await apiFetch(
    `/api/staff/complaints/${cmpId}/status`,
    { method: 'PATCH', body: JSON.stringify({ status: 'CLEANING_IN_PROGRESS' }) },
    staff1Token
  );
  assert.equal(cleaning.status, 200);

  const comp = await apiFetch<{ complaint: { status: string } }>(
    `/api/staff/complaints/${cmpId}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        status: 'COMPLETION_SUBMITTED',
        note: 'Mopped and disinfected the aisle.',
      }),
    },
    staff1Token
  );
  assert.equal(comp.status, 200);
  assert.equal(comp.data.complaint.status, 'COMPLETION_SUBMITTED');

  const confirm = await apiFetch<{ complaint: { status: string } }>(
    `/api/complaints/track/${cmpRef}/confirm-resolved`,
    { method: 'POST' }
  );
  assert.equal(confirm.status, 200);
  assert.equal(confirm.data.complaint.status, 'RESOLVED');
});

test('11 & 12: Role authorization boundaries, passenger isolation, & honest UNAVAILABLE handling for unconfigured train', async () => {
  const staffAsAdmin = await apiFetch('/api/admin/overview', {}, staff1Token);
  assert.equal(staffAsAdmin.status, 403);

  const passengerAsStaff = await apiFetch('/api/staff/complaints', {}, passengerToken);
  assert.equal(passengerAsStaff.status, 403);

  const unauthStaff = await apiFetch('/api/staff/offers');
  assert.equal(unauthStaff.status, 401);

  // Newly registered passenger cannot see usr-passenger-1's complaints in /api/complaints/my
  const regRes = await apiFetch<{ token: string }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Other Passenger',
      email: `other.${Date.now()}@example.com`,
      password: 'Password123!',
    }),
  });
  assert.equal(regRes.status, 201);
  const otherMy = await apiFetch<{ complaints: Array<{ passengerId?: string }> }>(
    '/api/complaints/my',
    {},
    regRes.data.token
  );
  assert.equal(otherMy.status, 200);
  assert.equal(otherMy.data.complaints.length, 0);

  // Staff 2 cannot view or modify a complaint assigned to Staff 1
  const crossStaff = await apiFetch('/api/staff/complaints/cmp-demo-101', {}, staff2Token);
  assert.equal(crossStaff.status, 403);

  const unknownTrain = await apiFetch<{
    trainStatus: { dataFreshness: string; locationType: string; nextStation?: string };
  }>('/api/trains/status?trainNumber=99999&journeyDate=2026-12-16');
  assert.equal(unknownTrain.status, 200);
  assert.equal(unknownTrain.data.trainStatus.dataFreshness, 'UNAVAILABLE');
  assert.equal(unknownTrain.data.trainStatus.locationType, 'UNAVAILABLE');
  assert.equal(unknownTrain.data.trainStatus.nextStation, undefined);
});

test('14: Voice-to-text endpoint validates MIME/payload and handles unconfigured GEMINI_API_KEY honestly', async () => {
  const missingPayload = await apiFetch<{ error: string }>('/api/voice/transcribe', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  assert.equal(missingPayload.status, 400);

  const badMime = await apiFetch<{ error: string }>('/api/voice/transcribe', {
    method: 'POST',
    body: JSON.stringify({
      audioBase64: Buffer.alloc(256, 1).toString('base64'),
      mimeType: 'text/plain',
    }),
  });
  assert.equal(badMime.status, 400);
  assert.match(badMime.data.error, /Unsupported audio format/i);

  const tooShort = await apiFetch<{ error: string }>('/api/voice/transcribe', {
    method: 'POST',
    body: JSON.stringify({
      audioBase64: Buffer.from('tiny').toString('base64'),
      mimeType: 'audio/webm',
    }),
  });
  assert.equal(tooShort.status, 400);

  if (!process.env.GEMINI_API_KEY) {
    const validFormatNoKey = await apiFetch<{ error: string }>('/api/voice/transcribe', {
      method: 'POST',
      body: JSON.stringify({
        audioBase64: Buffer.alloc(512, 7).toString('base64'),
        mimeType: 'audio/webm;codecs=opus',
        languageHint: 'en-IN',
        roleContext: 'passenger cleanliness complaint description',
      }),
    });
    assert.equal(validFormatNoKey.status, 503);
    assert.match(validFormatNoKey.data.error, /GEMINI_API_KEY/i);
  }
});
