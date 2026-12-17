import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { assignmentEngine } from './server/assignmentEngine.ts';
import {
  createAuthMiddleware,
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { getUploadsDir, store } from './server/store.ts';
import { getProviderConfigStatus, getTrainRunningStatus } from './server/trainProvider.ts';
import {
  classifyComplaintPriority,
  getStatusLabel,
  isValidStatusTransition,
  validateCoachIdentifier,
  validateTicketReferenceFormat,
  type AdminOverview,
  type Complaint,
  type ComplaintStatus,
  type PriorityLevel,
  type StaffAvailability,
  type StaffProfile,
  type TicketType,
  type UserRole,
} from './src/types/smartrail.ts';

dotenv.config();

const PORT = 3000;

let cachedAudioAi: GoogleGenAI | null = null;
function getAudioAi(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!cachedAudioAi) {
    // Audio transcription requires v1beta with aistudio-build User-Agent
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAudioAi;
}

function isAwsAmplifyConfigured(): boolean {
  return Boolean(
    process.env.VITE_APPSYNC_ENDPOINT &&
      process.env.VITE_COGNITO_USER_POOL_ID &&
      process.env.VITE_COGNITO_CLIENT_ID
  );
}

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function detectImageExtension(buffer: Buffer, declaredMime: string): 'jpg' | 'png' | 'webp' | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff && declaredMime === 'image/jpeg') {
    return 'jpg';
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    declaredMime === 'image/png'
  ) {
    return 'png';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP' &&
    declaredMime === 'image/webp'
  ) {
    return 'webp';
  }
  return null;
}

export interface SmartRailServerHandle {
  app: express.Express;
  httpServer: http.Server;
  wss: WebSocketServer;
}

export async function createSmartRailServer(options?: { attachVite?: boolean }): Promise<SmartRailServerHandle> {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  interface ClientMeta {
    userId?: string;
    role?: UserRole;
  }
  const clientMeta = new Map<WebSocket, ClientMeta>();

  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url || '/ws', 'http://localhost');
    const token = reqUrl.searchParams.get('token');
    const meta: ClientMeta = {};
    if (token) {
      const payload = verifySessionToken(token);
      if (payload) {
        meta.userId = payload.sub;
        meta.role = payload.role;
      }
    }
    clientMeta.set(ws, meta);
    ws.send(JSON.stringify({ type: 'connected', timestamp: new Date().toISOString() }));

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
        if (msg.type === 'auth' && typeof msg.token === 'string') {
          const payload = verifySessionToken(msg.token);
          if (payload) {
            clientMeta.set(ws, { userId: payload.sub, role: payload.role });
          } else {
            clientMeta.set(ws, {});
          }
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      clientMeta.delete(ws);
    });
  });

  assignmentEngine.setBroadcast((event) => {
    const data = JSON.stringify({
      type: event.type,
      complaintId: event.complaintId,
      staffId: event.staffId,
      userId: event.userId,
      payload: event.payload,
      timestamp: new Date().toISOString(),
    });
    for (const client of wss.clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      // Target private notifications strictly to their recipient (or admin)
      if (event.type === 'notification:created' && event.userId) {
        const meta = clientMeta.get(client);
        if (meta?.userId !== event.userId && meta?.role !== 'ADMIN') continue;
      }
      client.send(data);
    }
  });

  const { authenticateOptional, requireAuth, requireRole } = createAuthMiddleware((id) =>
    store.getUserById(id)
  );

  // System mode & provider transparency
  app.get('/api/system/status', (_req, res) => {
    const awsConfigured = isAwsAmplifyConfigured();
    const providerStatus = getProviderConfigStatus();
    res.json({
      mode: awsConfigured ? 'amplify' : 'demonstration',
      awsConfigured,
      demoModeNotice: awsConfigured
        ? 'Connected to configured AWS Amplify Gen 2 backend.'
        : 'Demonstration Mode: AWS Amplify credentials are not configured in this preview environment. Requests, offers, and timelines run on the local Express + WebSocket engine.',
      providerStatus,
      notificationChannels: {
        inApp: true,
        email: false,
        sms: false,
      },
    });
  });

  // Train Running Status & Next-Station Prediction Endpoint
  app.get('/api/trains/status', async (req, res) => {
    const trainNumber = String(req.query.trainNumber || '').trim();
    const journeyDate =
      String(req.query.journeyDate || '').trim() || new Date().toISOString().slice(0, 10);
    if (!/^\d{4,5}$/.test(trainNumber)) {
      res.status(400).json({ error: 'Enter a valid 4 or 5-digit train number.' });
      return;
    }
    const status = await getTrainRunningStatus(trainNumber, journeyDate);
    res.json({ trainStatus: status });
  });

  // Live Train Tracking Endpoint — cached, polling-backed
  // Uses TrainTrackingService to avoid redundant provider calls.
  app.get('/api/trains/:trainNumber/live', async (req, res) => {
    const trainNumber = String(req.params.trainNumber || '').trim();
    const journeyDate =
      String(req.query.date || '').trim() || new Date().toISOString().slice(0, 10);
    if (!/^\d{4,6}$/.test(trainNumber)) {
      res.status(400).json({ error: 'Enter a valid train number.' });
      return;
    }
    const status = await trackingService.getOrFetchTrainStatus(trainNumber, journeyDate);
    // Start background polling so subsequent requests are served from cache
    trackingService.startPolling(trainNumber, journeyDate);
    res.json({ trainStatus: status });
  });

  app.get('/api/trains', (_req, res) => {
    res.json({
      trains: store.listTrains(),
      routes: store.listRoutes(),
      stations: store.listStations(),
    });
  });

  // Authentication
  app.post('/api/auth/register', (req, res) => {
    const { name, email, password } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
      res.status(400).json({ error: 'Please enter your full name (2–80 characters).' });
      return;
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }
    if (store.getStoredUserByEmail(email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const user = store.createUser({
      id: `usr-${crypto.randomUUID()}`,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      role: 'PASSENGER',
      active: true,
      notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false },
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword(password),
    });

    const token = signSessionToken(user);
    res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const stored = store.getStoredUserByEmail(email);
    if (!stored || !stored.active || !verifyPassword(password, stored.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const user = store.sanitizeUser(stored);
    const token = signSessionToken(user);
    res.json({ token, user });
  });

  app.post('/api/auth/demo-login', (req, res) => {
    if (isAwsAmplifyConfigured()) {
      res.status(403).json({ error: 'Demonstration sign-in is disabled when AWS Cognito is active.' });
      return;
    }
    const { role, userId } = req.body ?? {};
    if (typeof userId === 'string' && userId) {
      const target = store.getUserById(userId);
      if (!target || !target.active) {
        res.status(404).json({ error: 'Selected demonstration account not found.' });
        return;
      }
      const token = signSessionToken(target);
      res.json({ token, user: target });
      return;
    }
    if (role !== 'PASSENGER' && role !== 'STAFF' && role !== 'ADMIN') {
      res.status(400).json({ error: 'Invalid demonstration role.' });
      return;
    }
    const user = store.getDemoUserByRole(role);
    if (!user) {
      res.status(404).json({ error: 'No active demonstration account found for this role.' });
      return;
    }
    const token = signSessionToken(user);
    res.json({ token, user });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const { name, notificationPrefs } = req.body ?? {};
    const patch: Record<string, unknown> = {};
    if (typeof name === 'string') {
      if (name.trim().length < 2 || name.trim().length > 80) {
        res.status(400).json({ error: 'Name must be 2–80 characters.' });
        return;
      }
      patch.name = name.trim();
    }
    if (notificationPrefs && typeof notificationPrefs === 'object') {
      patch.notificationPrefs = {
        inApp: Boolean((notificationPrefs as Record<string, unknown>).inApp),
        emailArchitectureReady: false,
        smsArchitectureReady: false,
      };
    }
    const updated = store.updateUser(user.id, patch);
    res.json({ user: updated });
  });

  // Categories
  app.get('/api/categories', authenticateOptional, (req: AuthenticatedRequest, res) => {
    const includeDisabled = req.authUser?.role === 'ADMIN' && req.query.all === 'true';
    res.json({ categories: store.listCategories(includeDisabled) });
  });

  app.post('/api/categories', requireAuth, requireRole(['ADMIN']), (req, res) => {
    const { label, description, defaultPriority } = req.body ?? {};
    if (typeof label !== 'string' || label.trim().length < 3 || label.trim().length > 60) {
      res.status(400).json({ error: 'Category label must be 3–60 characters.' });
      return;
    }
    if (typeof description !== 'string' || description.trim().length < 5) {
      res.status(400).json({ error: 'Category description is required.' });
      return;
    }
    const prio: PriorityLevel =
      defaultPriority === 'HIGH' || defaultPriority === 'LOW' ? defaultPriority : 'MEDIUM';
    const code = label
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const created = store.addCategory({
      id: `cat-${crypto.randomBytes(4).toString('hex')}`,
      code,
      label: label.trim(),
      description: description.trim(),
      defaultPriority: prio,
      enabled: true,
    });
    res.status(201).json({ category: created });
  });

  app.patch('/api/categories/:id', requireAuth, requireRole(['ADMIN']), (req, res) => {
    const id = String(req.params.id);
    const { enabled, defaultPriority, label, description } = req.body ?? {};
    const patch: Record<string, unknown> = {};
    if (typeof enabled === 'boolean') patch.enabled = enabled;
    if (defaultPriority === 'HIGH' || defaultPriority === 'MEDIUM' || defaultPriority === 'LOW') {
      patch.defaultPriority = defaultPriority;
    }
    if (typeof label === 'string' && label.trim().length >= 3) patch.label = label.trim();
    if (typeof description === 'string' && description.trim().length >= 5) {
      patch.description = description.trim();
    }
    const updated = store.updateCategory(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    res.json({ category: updated });
  });

  // Image Uploads (private API served securely, path-confined)
  app.post('/api/uploads', (req, res) => {
    const { dataUrl, mimeType } = req.body ?? {};
    if (typeof dataUrl !== 'string' || typeof mimeType !== 'string') {
      res.status(400).json({ error: 'Invalid upload payload.' });
      return;
    }
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedMimes.includes(mimeType)) {
      res.status(400).json({ error: 'Only JPEG, PNG, and WebP images are supported.' });
      return;
    }
    const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match || match[1] !== mimeType) {
      res.status(400).json({ error: 'Malformed image encoding.' });
      return;
    }
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 5 * 1024 * 1024) {
      res.status(413).json({ error: 'Image size exceeds the 5 MB upload limit.' });
      return;
    }
    const ext = detectImageExtension(buffer, mimeType);
    if (!ext) {
      res.status(400).json({ error: 'File content does not match the declared image format.' });
      return;
    }

    const uploadsDir = getUploadsDir();
    const filename = `cmp-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const targetPath = path.resolve(uploadsDir, filename);
    if (!targetPath.startsWith(uploadsDir + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }
    fs.writeFileSync(targetPath, buffer);
    res.status(201).json({ photoKey: filename });
  });

  app.get('/api/uploads/:key', (req, res) => {
    const key = String(req.params.key || '');
    if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(key)) {
      res.status(400).json({ error: 'Invalid image key.' });
      return;
    }
    const uploadsDir = getUploadsDir();
    const filePath = path.resolve(uploadsDir, key);
    if (!filePath.startsWith(uploadsDir + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Photograph not found.' });
      return;
    }
    res.sendFile(filePath);
  });

  // Voice-to-Text Transcription (Gemini Audio Transcription Model)
  app.post('/api/voice/transcribe', authenticateOptional, async (req: AuthenticatedRequest, res) => {
    const { audioBase64, mimeType, languageHint, roleContext } = req.body ?? {};
    if (typeof audioBase64 !== 'string' || typeof mimeType !== 'string') {
      res.status(400).json({ error: 'Audio recording payload and MIME type are required.' });
      return;
    }

    const baseMime = mimeType.split(';')[0].trim().toLowerCase();
    const mimeMap: Record<string, string> = {
      'audio/webm': 'audio/webm',
      'audio/mp4': 'audio/mp4',
      'audio/mpeg': 'audio/mp3',
      'audio/mp3': 'audio/mp3',
      'audio/ogg': 'audio/ogg',
      'audio/wav': 'audio/wav',
    };
    const normalizedMime = mimeMap[baseMime];
    if (!normalizedMime) {
      res.status(400).json({
        error: 'Unsupported audio format. Allowed formats: WebM, MP4, MP3, OGG, and WAV.',
      });
      return;
    }

    const strippedBase64 = audioBase64.replace(/^data:audio\/[a-z0-9.+-]+(?:;[^,]+)?,/i, '').trim();
    if (!strippedBase64 || !/^[A-Za-z0-9+/=]+$/.test(strippedBase64)) {
      res.status(400).json({ error: 'Malformed base64 audio payload.' });
      return;
    }

    const buffer = Buffer.from(strippedBase64, 'base64');
    if (buffer.length < 128) {
      res.status(400).json({ error: 'Audio recording is too short to transcribe.' });
      return;
    }
    if (buffer.length > 6 * 1024 * 1024) {
      res.status(413).json({ error: 'Audio recording exceeds the 6 MB upload limit.' });
      return;
    }

    const audioAi = getAudioAi();
    if (!audioAi) {
      res.status(503).json({
        error:
          'Server AI Voice-to-Text requires GEMINI_API_KEY to be configured. Switch to Browser Mic mode or configure GEMINI_API_KEY.',
      });
      return;
    }

    const safeLang = typeof languageHint === 'string' && languageHint.trim() ? languageHint.trim().slice(0, 20) : 'en-IN';
    const safeContext =
      typeof roleContext === 'string' && roleContext.trim()
        ? roleContext.trim().slice(0, 100)
        : 'railway cleanliness note';

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: strippedBase64,
            mime_type: normalizedMime,
          },
          {
            type: 'text',
            text: `Transcribe this spoken audio accurately into clean plain text for a ${safeContext}. Language hint: ${safeLang}. Preserve railway coach or station identifiers accurately. Output only the transcribed text with punctuation, no commentary.`,
          },
        ],
        store: false,
      });

      const text = (interaction.output_text ?? '').trim();
      if (!text) {
        res.status(422).json({
          error: 'No clear speech was detected in the recording. Please speak closer to the microphone.',
        });
        return;
      }

      res.json({
        text,
        model: 'gemini-3.5-transcribe',
        languageHint: safeLang,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Transcription service failed.';
      res.status(502).json({
        error: `AI voice transcription failed: ${message}`,
      });
    }
  });

  // Passenger: Submit Request -> Triggers Train Tracking + Hybrid Staff Assignment Engine
  app.post('/api/complaints', authenticateOptional, async (req: AuthenticatedRequest, res) => {
    const {
      ticketType,
      ticketReference,
      ticketClassLabel,
      trainNumber,
      journeyDate,
      coach,
      seatNumber,
      currentStation,
      issueCategory,
      description,
      photoKey,
      passengerName,
    } = req.body ?? {};

    if (ticketType !== 'RESERVED' && ticketType !== 'GENERAL') {
      res.status(400).json({ error: 'Select either Reserved or General / Unreserved ticket.' });
      return;
    }
    if (typeof ticketReference !== 'string') {
      res.status(400).json({ error: 'Ticket reference or PNR is required for format verification.' });
      return;
    }
    const ticketCheck = validateTicketReferenceFormat(ticketType as TicketType, ticketReference);
    if (!ticketCheck.valid) {
      res.status(400).json({ error: ticketCheck.reason });
      return;
    }

    const cleanTrain = typeof trainNumber === 'string' ? trainNumber.trim() : '';
    if (!/^\d{4,5}$/.test(cleanTrain)) {
      res.status(400).json({ error: 'Enter a valid 4 or 5-digit train number.' });
      return;
    }
    if (typeof journeyDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(journeyDate)) {
      res.status(400).json({ error: 'Enter a valid journey date (YYYY-MM-DD).' });
      return;
    }
    const cleanCoach = typeof coach === 'string' ? coach.trim().toUpperCase() : '';
    if (!validateCoachIdentifier(cleanCoach)) {
      res.status(400).json({ error: 'Enter a valid coach identifier (e.g., S4, B2, A1, D1, GEN-1).' });
      return;
    }

    const enabledCategories = store.listCategories(false);
    const matchedCat = enabledCategories.find((c) => c.code === issueCategory);
    if (!matchedCat) {
      res.status(400).json({ error: 'Please select a valid cleanliness issue category.' });
      return;
    }
    if (typeof description !== 'string' || description.trim().length < 10 || description.trim().length > 1000) {
      res.status(400).json({ error: 'Description must be between 10 and 1000 characters.' });
      return;
    }

    let safePhotoKey: string | undefined;
    if (typeof photoKey === 'string' && photoKey.trim().length > 0) {
      if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(photoKey.trim())) {
        res.status(400).json({ error: 'Invalid uploaded photograph reference.' });
        return;
      }
      safePhotoKey = photoKey.trim();
    }

    // Fetch Train Running Status & Next Station Prediction
    const trainStatus = await getTrainRunningStatus(cleanTrain, journeyDate);
    const now = new Date().toISOString();
    const complaintId = `cmp-${crypto.randomUUID()}`;
    const reference = store.generateUniqueReference();
    const priority = classifyComplaintPriority(matchedCat.code, description, enabledCategories);
    const reporterName =
      req.authUser?.name ||
      (typeof passengerName === 'string' && passengerName.trim()) ||
      'Passenger';

    const complaint: Complaint = {
      id: complaintId,
      complaintReference: reference,
      passengerId: req.authUser?.id,
      passengerName: reporterName,
      ticketType: ticketType as TicketType,
      ticketFormatValid: true,
      ticketClassLabel:
        typeof ticketClassLabel === 'string' && ticketClassLabel.trim()
          ? ticketClassLabel.trim().slice(0, 50)
          : ticketType === 'GENERAL'
            ? 'General / Unreserved'
            : 'Reserved Class',
      trainNumber: cleanTrain,
      trainName: trainStatus.trainName,
      journeyDate,
      coach: cleanCoach,
      seatNumber:
        typeof seatNumber === 'string' && seatNumber.trim()
          ? seatNumber.trim().slice(0, 12)
          : undefined,
      currentStation:
        trainStatus.reportedCurrentStation ||
        (typeof currentStation === 'string' && currentStation.trim()
          ? currentStation.trim().slice(0, 60)
          : undefined),
      nextStation: trainStatus.nextStation,
      nextStationCode: trainStatus.nextStationCode,
      expectedArrival: trainStatus.expectedArrival,
      trainStatusSource: trainStatus.source,
      trainLocationType: trainStatus.locationType,
      trainDataFreshness: trainStatus.dataFreshness,
      issueCategory: matchedCat.code,
      description: description.trim(),
      photoKey: safePhotoKey,
      priority,
      priorityOverridden: false,
      status: 'SUBMITTED',
      isDemoData: false,
      createdAt: now,
      updatedAt: now,
    };

    const initialUpdate = {
      id: `upd-${crypto.randomUUID()}`,
      complaintId,
      status: 'SUBMITTED' as ComplaintStatus,
      message: `Complaint submitted for Train ${cleanTrain}, Coach ${cleanCoach}.${
        trainStatus.nextStation ? ` Next scheduled station: ${trainStatus.nextStation}.` : ''
      }`,
      updatedBy: reporterName,
      updatedByRole: (req.authUser?.role ?? 'PASSENGER') as UserRole,
      createdAt: now,
    };

    const notification = req.authUser
      ? {
          id: `ntf-${crypto.randomUUID()}`,
          userId: req.authUser.id,
          complaintId,
          complaintReference: reference,
          message: `Request ${reference} submitted for Train ${cleanTrain} (${cleanCoach}). Searching for cleaning staff.`,
          notificationType: 'STATUS' as const,
          read: false,
          channel: 'IN_APP' as const,
          createdAt: now,
        }
      : undefined;

    store.createComplaint(complaint, initialUpdate, notification);

    // Kick off Hybrid Assignment Engine (Onboard -> Sequential Offers -> Station Fallback -> Escalation)
    const activeOffer = assignmentEngine.startAssignmentWorkflow(complaint.id, trainStatus);
    const latestComplaint = store.getComplaintById(complaint.id)!;

    res.status(201).json({
      complaint: latestComplaint,
      updates: store.getComplaintUpdates(complaint.id),
      assignments: store.listAssignments(complaint.id),
      assignmentHistory: store.listAssignmentHistory(complaint.id),
      trainStatus,
      activeOffer,
    });
  });

  // Public Complaint Tracking strictly by SRC Reference
  app.get('/api/complaints/track/:reference', async (req, res) => {
    const ref = String(req.params.reference || '').trim().toUpperCase();
    if (!/^SRC-\d{8}-\d{5}$/.test(ref)) {
      res.status(400).json({
        error: 'Enter a valid complaint reference number (e.g., SRC-20261216-10421).',
      });
      return;
    }
    const complaint = store.getComplaintByReference(ref);
    if (!complaint) {
      res.status(404).json({ error: `No complaint found for reference ${ref}.` });
      return;
    }
    const updates = store.getComplaintUpdates(complaint.id);
    const assignments = store.listAssignments(complaint.id);
    const assignmentHistory = store.listAssignmentHistory(complaint.id);
    const trainStatus = await getTrainRunningStatus(complaint.trainNumber, complaint.journeyDate);

    const { passengerId: _pid, ...publicComplaint } = complaint;
    res.json({
      complaint: {
        ...publicComplaint,
        passengerName: 'Verified Reporter',
      },
      updates,
      assignments,
      assignmentHistory,
      trainStatus,
    });
  });

  // Passenger confirms completion -> RESOLVED
  app.post('/api/complaints/track/:reference/confirm-resolved', (req, res) => {
    const ref = String(req.params.reference || '').trim().toUpperCase();
    const complaint = store.getComplaintByReference(ref);
    if (!complaint) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    if (complaint.status !== 'COMPLETION_SUBMITTED') {
      res.status(400).json({
        error: 'Complaint can only be marked Resolved after cleaning completion has been submitted.',
      });
      return;
    }
    const now = new Date().toISOString();
    const updated = store.updateComplaint(
      complaint.id,
      { status: 'RESOLVED', resolvedAt: now, updatedAt: now },
      {
        id: `upd-${crypto.randomUUID()}`,
        complaintId: complaint.id,
        status: 'RESOLVED',
        message: 'Passenger confirmed cleanliness completion. Case resolved.',
        updatedBy: 'Passenger',
        updatedByRole: 'PASSENGER',
        createdAt: now,
      }
    );
    store.addAssignmentHistory({
      id: `hist-${crypto.randomUUID()}`,
      complaintId: complaint.id,
      assignmentId: complaint.currentAssignmentId,
      staffId: complaint.assignedStaffId,
      staffName: complaint.assignedStaffName,
      eventType: 'RESOLVED_CONFIRMED',
      timestamp: now,
      remarks: 'Confirmed resolved by passenger.',
    });
    res.json({
      complaint: updated,
      updates: store.getComplaintUpdates(complaint.id),
    });
  });

  // Passenger cancels an open complaint
  app.post('/api/complaints/track/:reference/cancel', (req, res) => {
    const ref = String(req.params.reference || '').trim().toUpperCase();
    const complaint = store.getComplaintByReference(ref);
    if (!complaint) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    if (!isValidStatusTransition(complaint.status, 'CANCELLED')) {
      res.status(400).json({ error: `Cannot cancel complaint in status ${complaint.status}.` });
      return;
    }
    const now = new Date().toISOString();
    if (complaint.assignedStaffId) {
      assignmentEngine.releaseStaffWorkload(complaint.assignedStaffId);
    }
    const updated = store.updateComplaint(
      complaint.id,
      { status: 'CANCELLED', updatedAt: now },
      {
        id: `upd-${crypto.randomUUID()}`,
        complaintId: complaint.id,
        status: 'CANCELLED',
        message: 'Request cancelled by passenger.',
        updatedBy: 'Passenger',
        updatedByRole: 'PASSENGER',
        createdAt: now,
      }
    );
    res.json({
      complaint: updated,
      updates: store.getComplaintUpdates(complaint.id),
    });
  });

  // Passenger Feedback
  app.post('/api/complaints/track/:reference/feedback', (req, res) => {
    const ref = String(req.params.reference || '').trim().toUpperCase();
    const complaint = store.getComplaintByReference(ref);
    if (!complaint) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    if (complaint.status !== 'RESOLVED' && complaint.status !== 'COMPLETION_SUBMITTED') {
      res.status(400).json({ error: 'Feedback can only be submitted after cleaning completion.' });
      return;
    }
    const { rating, comment } = req.body ?? {};
    const numRating = Number(rating);
    if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
      res.status(400).json({ error: 'Select a rating between 1 and 5.' });
      return;
    }
    const safeComment = typeof comment === 'string' ? comment.trim().slice(0, 400) : '';
    const updated = store.updateComplaint(complaint.id, {
      feedbackRating: numRating,
      feedbackComment: safeComment,
      updatedAt: new Date().toISOString(),
    });
    res.json({ complaint: updated });
  });

  // Passenger: My Complaint History
  app.get('/api/complaints/my', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const list = store.listComplaints().filter((c) => c.passengerId === userId);
    res.json({ complaints: list });
  });

  // Notifications
  app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const list = store.listNotificationsForUser(req.authUser!.id);
    res.json({ notifications: list });
  });

  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const updated = store.markNotificationRead(String(req.params.id), req.authUser!.id);
    if (!updated) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json({ notification: updated });
  });

  // Staff Profile & Availability / Consent-Based Location Sharing
  app.get('/api/staff/profile', requireAuth, requireRole(['STAFF', 'ADMIN']), (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    let profile = store.getStaffProfileByUserId(user.id);
    if (!profile) {
      profile = store.upsertStaffProfile({
        id: `stf-${crypto.randomBytes(4).toString('hex')}`,
        userId: user.id,
        name: user.name,
        email: user.email,
        staffType: 'ONBOARD',
        availability: 'ONLINE',
        assignedTrainNumbers: [],
        assignedCoaches: [],
        maximumActiveJobs: 3,
        currentActiveJobs: 0,
        locationSharingEnabled: false,
      });
    }
    res.json({ profile });
  });

  app.patch('/api/staff/profile', requireAuth, requireRole(['STAFF', 'ADMIN']), (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const { availability, locationSharingEnabled } = req.body ?? {};
    const patch: Partial<StaffProfile> = {};
    if (availability === 'ONLINE' || availability === 'OFFLINE' || availability === 'BUSY') {
      patch.availability = availability as StaffAvailability;
    }
    if (typeof locationSharingEnabled === 'boolean') {
      patch.locationSharingEnabled = locationSharingEnabled;
      patch.consentUpdatedAt = new Date().toISOString();
      patch.lastConsentNote = locationSharingEnabled
        ? 'Consent enabled by staff member'
        : 'Location sharing stopped by staff member';
    }
    const updated = store.updateStaffProfileByUserId(user.id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Staff profile not found.' });
      return;
    }
    res.json({ profile: updated });
  });

  // Staff Incoming Offers & Atomic Accept / Reject
  app.get('/api/staff/offers', requireAuth, requireRole(['STAFF', 'ADMIN']), (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const allAssignments = store.listAssignments();
    const myAssignments =
      user.role === 'ADMIN'
        ? allAssignments
        : allAssignments.filter((a) => a.staffId === user.id);

    const now = Date.now();
    const pending = myAssignments
      .filter((a) => a.offerStatus === 'PENDING' && new Date(a.offerExpiresAt).getTime() > now)
      .map((a) => ({
        assignment: a,
        complaint: store.getComplaintById(a.complaintId) ?? null,
      }))
      .filter((item) => item.complaint !== null);

    const rejectedOrExpired = myAssignments
      .filter((a) => a.offerStatus === 'REJECTED' || a.offerStatus === 'EXPIRED')
      .map((a) => ({
        assignment: a,
        complaint: store.getComplaintById(a.complaintId) ?? null,
      }));

    res.json({ pendingOffers: pending, rejectedOrExpired });
  });

  app.post(
    '/api/staff/offers/:assignmentId/accept',
    requireAuth,
    requireRole(['STAFF', 'ADMIN']),
    (req: AuthenticatedRequest, res) => {
      const result = assignmentEngine.acceptOfferAtomically(
        String(req.params.assignmentId),
        req.authUser!.id
      );
      if (!result.ok) {
        const failure = result as { ok: false; status: number; error: string };
        res.status(failure.status).json({ error: failure.error });
        return;
      }
      res.json({
        complaint: result.complaint,
        assignment: result.assignment,
        updates: store.getComplaintUpdates(result.complaint.id),
      });
    }
  );

  app.post(
    '/api/staff/offers/:assignmentId/reject',
    requireAuth,
    requireRole(['STAFF', 'ADMIN']),
    async (req: AuthenticatedRequest, res) => {
      const assignment = store.getAssignmentById(String(req.params.assignmentId));
      const complaint = assignment ? store.getComplaintById(assignment.complaintId) : undefined;
      const trainStatus = complaint
        ? await getTrainRunningStatus(complaint.trainNumber, complaint.journeyDate)
        : undefined;

      const result = assignmentEngine.rejectOffer(
        String(req.params.assignmentId),
        req.authUser!.id,
        typeof req.body?.reason === 'string' ? req.body.reason : undefined,
        trainStatus
      );
      if (!result.ok) {
        const failure = result as { ok: false; status: number; error: string };
        res.status(failure.status).json({ error: failure.error });
        return;
      }
      res.json({ rejected: true, nextOffer: result.nextOffer });
    }
  );

  // Staff Assigned & Open Complaints
  app.get('/api/staff/complaints', requireAuth, requireRole(['STAFF', 'ADMIN']), (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const all = store.listComplaints();
    const visible =
      user.role === 'ADMIN'
        ? all
        : all.filter((c) => c.assignedStaffId === user.id || c.status === 'UNASSIGNED');
    res.json({ complaints: visible });
  });

  app.get('/api/staff/complaints/:id', requireAuth, requireRole(['STAFF', 'ADMIN']), (req: AuthenticatedRequest, res) => {
    const complaint = store.getComplaintById(String(req.params.id));
    if (!complaint) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    const user = req.authUser!;
    if (
      user.role === 'STAFF' &&
      complaint.assignedStaffId &&
      complaint.assignedStaffId !== user.id
    ) {
      res.status(403).json({ error: 'This complaint is assigned to another cleaning team member.' });
      return;
    }
    res.json({
      complaint,
      updates: store.getComplaintUpdates(complaint.id),
      assignmentHistory: store.listAssignmentHistory(complaint.id),
    });
  });

  // Staff Job Execution State Machine (strict transition validation)
  app.patch('/api/staff/complaints/:id/status', requireAuth, requireRole(['STAFF', 'ADMIN']), (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const complaint = store.getComplaintById(String(req.params.id));
    if (!complaint) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    if (
      user.role === 'STAFF' &&
      complaint.assignedStaffId &&
      complaint.assignedStaffId !== user.id
    ) {
      res.status(403).json({ error: 'You can only update complaints assigned to you.' });
      return;
    }

    const { status, note, completionPhotoKey } = req.body ?? {};
    const targetStatus = status as ComplaintStatus;

    // Staff must submit completion before RESOLVED; they cannot skip directly to RESOLVED
    if (user.role === 'STAFF' && targetStatus === 'RESOLVED') {
      res.status(400).json({
        error:
          'Staff cannot mark a request RESOLVED directly. Start cleaning and submit completion first.',
      });
      return;
    }

    if (!isValidStatusTransition(complaint.status, targetStatus)) {
      res.status(400).json({
        error: `Invalid status transition from ${complaint.status} to ${targetStatus}.`,
      });
      return;
    }

    const cleanNote = typeof note === 'string' ? note.trim().slice(0, 500) : '';
    if (targetStatus === 'COMPLETION_SUBMITTED' && cleanNote.length < 5) {
      res.status(400).json({
        error: 'Please enter completion remarks (at least 5 characters) before submitting completion.',
      });
      return;
    }

    let safeCompletionPhotoKey: string | undefined = complaint.completionPhotoKey;
    if (typeof completionPhotoKey === 'string' && completionPhotoKey.trim()) {
      if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(completionPhotoKey.trim())) {
        res.status(400).json({ error: 'Invalid completion photograph key.' });
        return;
      }
      safeCompletionPhotoKey = completionPhotoKey.trim();
    }

    const now = new Date().toISOString();
    const patch: Partial<Complaint> = {
      status: targetStatus,
      updatedAt: now,
      completionPhotoKey: safeCompletionPhotoKey,
    };

    if (cleanNote) {
      patch.resolutionNote = cleanNote;
    }

    if (targetStatus === 'COMPLETION_SUBMITTED') {
      if (complaint.currentAssignmentId) {
        store.updateAssignment(complaint.currentAssignmentId, { completedAt: now });
      }
      assignmentEngine.releaseStaffWorkload(complaint.assignedStaffId);
    }

    if (targetStatus === 'RESOLVED') {
      patch.resolvedAt = now;
    }

    const updateMessage = cleanNote || `Status updated to ${getStatusLabel(targetStatus)} by ${user.name}.`;

    const updated = store.updateComplaint(
      complaint.id,
      patch,
      {
        id: `upd-${crypto.randomUUID()}`,
        complaintId: complaint.id,
        status: targetStatus,
        message: updateMessage,
        updatedBy: user.name,
        updatedByRole: user.role,
        createdAt: now,
      },
      complaint.passengerId
        ? {
            id: `ntf-${crypto.randomUUID()}`,
            userId: complaint.passengerId,
            complaintId: complaint.id,
            complaintReference: complaint.complaintReference,
            message: `${complaint.complaintReference}: ${getStatusLabel(targetStatus)} — ${updateMessage}`,
            notificationType: 'STATUS',
            read: false,
            channel: 'IN_APP',
            createdAt: now,
          }
        : undefined
    );

    store.addAssignmentHistory({
      id: `hist-${crypto.randomUUID()}`,
      complaintId: complaint.id,
      assignmentId: complaint.currentAssignmentId,
      staffId: user.id,
      staffName: user.name,
      eventType: `STATUS_${targetStatus}`,
      timestamp: now,
      remarks: updateMessage,
    });

    res.json({
      complaint: updated,
      updates: store.getComplaintUpdates(complaint.id),
      assignmentHistory: store.listAssignmentHistory(complaint.id),
    });
  });

  // Admin Overview & Management
  app.get('/api/admin/overview', requireAuth, requireRole(['ADMIN']), (_req, res) => {
    const complaints = store.listComplaints();
    const categories = store.listCategories(true);
    const staffProfiles = store.listStaffProfiles();
    const assignments = store.listAssignments();

    const totalComplaints = complaints.length;
    const searchingRequests = complaints.filter(
      (c) => c.status === 'SUBMITTED' || c.status === 'SEARCHING_FOR_STAFF' || c.status === 'OFFERED_TO_STAFF'
    ).length;
    const assignedRequests = complaints.filter(
      (c) =>
        c.status === 'ASSIGNED' ||
        c.status === 'STAFF_PREPARING' ||
        c.status === 'STAFF_APPROACHING' ||
        c.status === 'CLEANING_IN_PROGRESS'
    ).length;
    const completedRequests = complaints.filter(
      (c) => c.status === 'COMPLETION_SUBMITTED' || c.status === 'RESOLVED'
    ).length;
    const unassignedRequests = complaints.filter(
      (c) => c.status === 'UNASSIGNED' || c.status === 'ESCALATED'
    ).length;
    const openRequests = totalComplaints - completedRequests - complaints.filter((c) => c.status === 'CANCELLED').length;

    const acceptedAssignments = assignments.filter((a) => a.acceptedAt);
    const assignSeconds = acceptedAssignments
      .map((a) => {
        const cmp = complaints.find((c) => c.id === a.complaintId);
        if (!cmp) return null;
        return (new Date(a.acceptedAt!).getTime() - new Date(cmp.createdAt).getTime()) / 1000;
      })
      .filter((v): v is number => v !== null && v >= 0);

    const averageAssignmentSeconds =
      assignSeconds.length > 0
        ? Math.round(assignSeconds.reduce((a, b) => a + b, 0) / assignSeconds.length)
        : null;

    const resolvedList = complaints.filter((c) => c.resolvedAt);
    const resMins = resolvedList
      .map((c) => (new Date(c.resolvedAt!).getTime() - new Date(c.createdAt).getTime()) / 60_000)
      .filter((m) => m >= 0);
    const averageResolutionMinutes =
      resMins.length > 0 ? Math.round(resMins.reduce((a, b) => a + b, 0) / resMins.length) : null;

    const trainMap = new Map<string, { count: number; resolved: number }>();
    const coachMap = new Map<string, number>();
    const categoryMap = new Map<string, number>();
    const dayMap = new Map<string, { submitted: number; resolved: number }>();

    for (const c of complaints) {
      const t = trainMap.get(c.trainNumber) ?? { count: 0, resolved: 0 };
      t.count += 1;
      if (c.status === 'RESOLVED' || c.status === 'COMPLETION_SUBMITTED') t.resolved += 1;
      trainMap.set(c.trainNumber, t);
      coachMap.set(c.coach, (coachMap.get(c.coach) ?? 0) + 1);
      const catLabel = categories.find((cat) => cat.code === c.issueCategory)?.label ?? c.issueCategory;
      categoryMap.set(catLabel, (categoryMap.get(catLabel) ?? 0) + 1);

      const subDay = c.createdAt.slice(0, 10);
      const dEntry = dayMap.get(subDay) ?? { submitted: 0, resolved: 0 };
      dEntry.submitted += 1;
      dayMap.set(subDay, dEntry);

      if (c.resolvedAt) {
        const resDay = c.resolvedAt.slice(0, 10);
        const rEntry = dayMap.get(resDay) ?? { submitted: 0, resolved: 0 };
        rEntry.resolved += 1;
        dayMap.set(resDay, rEntry);
      }
    }

    const staffPerformance = staffProfiles.map((sp) => {
      const assigned = complaints.filter((c) => c.assignedStaffId === sp.userId);
      const resolved = assigned.filter((c) => c.resolvedAt);
      const mins = resolved.map(
        (c) => (new Date(c.resolvedAt!).getTime() - new Date(c.createdAt).getTime()) / 60_000
      );
      return {
        staffId: sp.userId,
        name: sp.name,
        staffType: sp.staffType,
        availability: sp.availability,
        activeJobs: sp.currentActiveJobs,
        maxJobs: sp.maximumActiveJobs,
        assigned: assigned.length,
        resolved: resolved.length,
        avgMinutes: mins.length > 0 ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : null,
      };
    });

    const overview: AdminOverview = {
      totalComplaints,
      openRequests,
      searchingRequests,
      assignedRequests,
      completedRequests,
      unassignedRequests,
      averageAssignmentSeconds,
      averageResolutionMinutes,
      onlineStaffCount: staffProfiles.filter((s) => s.availability === 'ONLINE').length,
      totalStaffCount: staffProfiles.length,
      byTrain: Array.from(trainMap.entries())
        .map(([train, v]) => ({ train, ...v }))
        .sort((a, b) => b.count - a.count),
      byCoach: Array.from(coachMap.entries())
        .map(([coach, count]) => ({ coach, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10),
      byCategory: Array.from(categoryMap.entries())
        .map(([category, count]) => ({ category, count }))
        .sort((a, b) => b.count - a.count),
      dailyTrend: Array.from(dayMap.entries())
        .map(([date, v]) => ({ date, ...v }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      staffPerformance,
    };

    res.json({ overview });
  });

  app.get('/api/admin/complaints', requireAuth, requireRole(['ADMIN']), (_req, res) => {
    res.json({
      complaints: store.listComplaints(),
      assignments: store.listAssignments(),
      assignmentHistory: store.listAssignmentHistory(),
    });
  });

  app.patch('/api/admin/complaints/:id', requireAuth, requireRole(['ADMIN']), async (req: AuthenticatedRequest, res) => {
    const complaint = store.getComplaintById(String(req.params.id));
    if (!complaint) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    const { assignedStaffId, priority, status, note, retriggerSearch } = req.body ?? {};
    const now = new Date().toISOString();
    const patch: Partial<Complaint> = { updatedAt: now };
    const messages: string[] = [];

    if (typeof assignedStaffId === 'string' && assignedStaffId.length > 0) {
      const staffUser = store.getUserById(assignedStaffId);
      if (!staffUser || (staffUser.role !== 'STAFF' && staffUser.role !== 'ADMIN')) {
        res.status(400).json({ error: 'Selected assignee is not an active staff member.' });
        return;
      }
      if (complaint.assignedStaffId && complaint.assignedStaffId !== staffUser.id) {
        assignmentEngine.releaseStaffWorkload(complaint.assignedStaffId);
      }
      const sp = store.getStaffProfileByUserId(staffUser.id);
      if (sp && complaint.assignedStaffId !== staffUser.id) {
        store.updateStaffProfileByUserId(staffUser.id, {
          currentActiveJobs: sp.currentActiveJobs + 1,
        });
      }
      const manualAssignment = store.addAssignment({
        id: `asg-${crypto.randomUUID()}`,
        complaintId: complaint.id,
        staffId: staffUser.id,
        staffName: staffUser.name,
        assignmentType: 'MANUAL_ADMIN',
        offerStatus: 'ACCEPTED',
        offerCreatedAt: now,
        offerExpiresAt: now,
        acceptedAt: now,
      });

      patch.currentAssignmentId = manualAssignment.id;
      patch.assignedStaffId = staffUser.id;
      patch.assignedStaffName = staffUser.name;
      patch.assignmentType = 'MANUAL_ADMIN';
      if (!status) {
        patch.status = 'ASSIGNED';
      }
      messages.push(`Manually assigned to ${staffUser.name}`);

      store.addAssignmentHistory({
        id: `hist-${crypto.randomUUID()}`,
        complaintId: complaint.id,
        assignmentId: manualAssignment.id,
        staffId: staffUser.id,
        staffName: staffUser.name,
        eventType: 'MANUAL_ASSIGNMENT',
        timestamp: now,
        remarks: `Assigned by administrator ${req.authUser!.name}.`,
      });
    }

    if (priority === 'HIGH' || priority === 'MEDIUM' || priority === 'LOW') {
      if (priority !== complaint.priority) {
        patch.priority = priority;
        patch.priorityOverridden = true;
        messages.push(`Priority overridden to ${priority}`);
      }
    }

    if (typeof status === 'string' && status.length > 0) {
      const targetStatus = status as ComplaintStatus;
      if (!isValidStatusTransition(complaint.status, targetStatus) && targetStatus !== 'ESCALATED' && targetStatus !== 'ASSIGNED') {
        res.status(400).json({
          error: `Cannot transition complaint from ${complaint.status} to ${targetStatus}.`,
        });
        return;
      }
      patch.status = targetStatus;
      if (targetStatus === 'RESOLVED') {
        patch.resolvedAt = now;
        assignmentEngine.releaseStaffWorkload(complaint.assignedStaffId);
      }
      messages.push(`Status updated to ${getStatusLabel(targetStatus)}`);
    }

    if (typeof note === 'string' && note.trim()) {
      patch.resolutionNote = note.trim().slice(0, 500);
      messages.push(note.trim().slice(0, 200));
    }

    const finalStatus = (patch.status ?? complaint.status) as ComplaintStatus;
    const summaryMessage = messages.length > 0 ? messages.join(' · ') : 'Updated by Administrator.';

    let updated = store.updateComplaint(
      complaint.id,
      patch,
      {
        id: `upd-${crypto.randomUUID()}`,
        complaintId: complaint.id,
        status: finalStatus,
        message: summaryMessage,
        updatedBy: req.authUser!.name,
        updatedByRole: 'ADMIN',
        createdAt: now,
      },
      complaint.passengerId
        ? {
            id: `ntf-${crypto.randomUUID()}`,
            userId: complaint.passengerId,
            complaintId: complaint.id,
            complaintReference: complaint.complaintReference,
            message: `${complaint.complaintReference}: ${summaryMessage}`,
            notificationType: 'ASSIGNMENT',
            read: false,
            channel: 'IN_APP',
            createdAt: now,
          }
        : undefined
    );

    if (retriggerSearch === true) {
      if (complaint.assignedStaffId) {
        assignmentEngine.releaseStaffWorkload(complaint.assignedStaffId);
      }
      store.updateComplaint(complaint.id, {
        assignedStaffId: undefined,
        assignedStaffName: undefined,
        assignmentType: undefined,
        currentAssignmentId: undefined,
      });
      const trainStatus = await getTrainRunningStatus(complaint.trainNumber, complaint.journeyDate);
      assignmentEngine.startAssignmentWorkflow(complaint.id, trainStatus);
      updated = store.getComplaintById(complaint.id);
    }

    res.json({
      complaint: updated,
      updates: store.getComplaintUpdates(complaint.id),
      assignmentHistory: store.listAssignmentHistory(complaint.id),
    });
  });

  // Admin Staff & Profile Management
  app.get('/api/admin/staff', requireAuth, requireRole(['ADMIN']), (_req, res) => {
    res.json({
      users: store.listUsers(),
      staffProfiles: store.listStaffProfiles(),
    });
  });

  app.post('/api/admin/staff', requireAuth, requireRole(['ADMIN']), (req, res) => {
    const {
      name,
      email,
      role,
      assignedZone,
      password,
      staffType,
      assignedTrainNumbers,
      assignedCoaches,
      assignedStationCode,
      maximumActiveJobs,
    } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Name must be at least 2 characters.' });
      return;
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({ error: 'Valid email is required.' });
      return;
    }
    if (role !== 'STAFF' && role !== 'ADMIN') {
      res.status(400).json({ error: 'Role must be STAFF or ADMIN.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Initial password must be at least 8 characters.' });
      return;
    }
    if (store.getStoredUserByEmail(email)) {
      res.status(409).json({ error: 'Email is already registered.' });
      return;
    }
    const userId = `usr-${crypto.randomUUID()}`;
    const staffProfile: StaffProfile | undefined =
      role === 'STAFF'
        ? {
            id: `stf-${crypto.randomBytes(4).toString('hex')}`,
            userId,
            name: name.trim(),
            email: email.trim().toLowerCase(),
            staffType: staffType === 'STATION' ? 'STATION' : 'ONBOARD',
            availability: 'ONLINE',
            assignedTrainNumbers: Array.isArray(assignedTrainNumbers)
              ? assignedTrainNumbers.map((s) => String(s).trim()).filter(Boolean)
              : [],
            assignedCoaches: Array.isArray(assignedCoaches)
              ? assignedCoaches.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
              : [],
            assignedStationCode:
              typeof assignedStationCode === 'string' && assignedStationCode.trim()
                ? assignedStationCode.trim().toUpperCase()
                : undefined,
            maximumActiveJobs: Math.max(1, Math.min(10, Number(maximumActiveJobs) || 3)),
            currentActiveJobs: 0,
            locationSharingEnabled: false,
          }
        : undefined;

    const created = store.createUser(
      {
        id: userId,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        role,
        assignedZone: typeof assignedZone === 'string' ? assignedZone.trim().slice(0, 120) : undefined,
        active: true,
        notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false },
        createdAt: new Date().toISOString(),
        passwordHash: hashPassword(password),
      },
      staffProfile
    );
    res.status(201).json({ user: created, staffProfile });
  });

  app.patch('/api/admin/staff/:id', requireAuth, requireRole(['ADMIN']), (req: AuthenticatedRequest, res) => {
    const targetId = String(req.params.id);
    const {
      role,
      active,
      assignedZone,
      staffType,
      availability,
      assignedTrainNumbers,
      assignedCoaches,
      assignedStationCode,
      maximumActiveJobs,
    } = req.body ?? {};
    if (targetId === req.authUser!.id && active === false) {
      res.status(400).json({ error: 'You cannot deactivate your own administrator account.' });
      return;
    }
    const patch: Record<string, unknown> = {};
    if (role === 'PASSENGER' || role === 'STAFF' || role === 'ADMIN') patch.role = role;
    if (typeof active === 'boolean') patch.active = active;
    if (typeof assignedZone === 'string') patch.assignedZone = assignedZone.trim().slice(0, 120);

    const updated = store.updateUser(targetId, patch);
    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const spPatch: Partial<StaffProfile> = {};
    if (staffType === 'ONBOARD' || staffType === 'STATION') spPatch.staffType = staffType;
    if (availability === 'ONLINE' || availability === 'OFFLINE' || availability === 'BUSY') {
      spPatch.availability = availability;
    }
    if (Array.isArray(assignedTrainNumbers)) {
      spPatch.assignedTrainNumbers = assignedTrainNumbers.map((s) => String(s).trim()).filter(Boolean);
    }
    if (Array.isArray(assignedCoaches)) {
      spPatch.assignedCoaches = assignedCoaches.map((s) => String(s).trim().toUpperCase()).filter(Boolean);
    }
    if (typeof assignedStationCode === 'string') {
      spPatch.assignedStationCode = assignedStationCode.trim().toUpperCase() || undefined;
    }
    if (typeof maximumActiveJobs === 'number' && maximumActiveJobs >= 1 && maximumActiveJobs <= 10) {
      spPatch.maximumActiveJobs = maximumActiveJobs;
    }
    const updatedProfile =
      Object.keys(spPatch).length > 0
        ? store.updateStaffProfileByUserId(targetId, spPatch)
        : store.getStaffProfileByUserId(targetId);

    res.json({ user: updated, staffProfile: updatedProfile });
  });

  // Admin Train, Station, Operational Rules & Assignment Monitoring
  app.get('/api/admin/network', requireAuth, requireRole(['ADMIN']), (_req, res) => {
    res.json({
      trains: store.listTrains(),
      routes: store.listRoutes(),
      stations: store.listStations(),
      config: store.getOperationalConfig(),
      providerStatus: getProviderConfigStatus(),
    });
  });

  app.post('/api/admin/trains', requireAuth, requireRole(['ADMIN']), (req, res) => {
    const { trainNumber, trainName, stops } = req.body ?? {};
    if (typeof trainNumber !== 'string' || !/^\d{4,5}$/.test(trainNumber.trim())) {
      res.status(400).json({ error: 'Train number must be 4 or 5 digits.' });
      return;
    }
    if (typeof trainName !== 'string' || trainName.trim().length < 3) {
      res.status(400).json({ error: 'Train name is required.' });
      return;
    }
    const routeId = `rte-${trainNumber.trim()}`;
    const train = store.upsertTrain({
      id: `trn-${trainNumber.trim()}`,
      trainNumber: trainNumber.trim(),
      trainName: trainName.trim(),
      routeId,
      providerConfiguration: store.getOperationalConfig().activeTrainProvider,
      active: true,
    });
    if (Array.isArray(stops) && stops.length > 0) {
      store.upsertRoute({
        id: routeId,
        trainNumber: trainNumber.trim(),
        stops,
      });
    }
    res.status(201).json({ train });
  });

  app.post('/api/admin/stations', requireAuth, requireRole(['ADMIN']), (req, res) => {
    const { stationCode, stationName, stationTeamAvailability, eligibleForCleaningHalt } = req.body ?? {};
    if (typeof stationCode !== 'string' || stationCode.trim().length < 2) {
      res.status(400).json({ error: 'Station code is required.' });
      return;
    }
    if (typeof stationName !== 'string' || stationName.trim().length < 2) {
      res.status(400).json({ error: 'Station name is required.' });
      return;
    }
    const station = store.upsertStation({
      id: `stn-${stationCode.trim().toLowerCase()}`,
      stationCode: stationCode.trim().toUpperCase(),
      stationName: stationName.trim(),
      stationTeamAvailability: Boolean(stationTeamAvailability ?? true),
      eligibleForCleaningHalt: Boolean(eligibleForCleaningHalt ?? true),
    });
    res.status(201).json({ station });
  });

  app.patch('/api/admin/stations/:code', requireAuth, requireRole(['ADMIN']), (req, res) => {
    const existing = store.getStationByCode(String(req.params.code));
    if (!existing) {
      res.status(404).json({ error: 'Station not found.' });
      return;
    }
    const updated = store.upsertStation({
      ...existing,
      stationTeamAvailability:
        typeof req.body?.stationTeamAvailability === 'boolean'
          ? req.body.stationTeamAvailability
          : existing.stationTeamAvailability,
      eligibleForCleaningHalt:
        typeof req.body?.eligibleForCleaningHalt === 'boolean'
          ? req.body.eligibleForCleaningHalt
          : existing.eligibleForCleaningHalt,
    });
    res.json({ station: updated });
  });

  app.patch('/api/admin/config', requireAuth, requireRole(['ADMIN']), (req, res) => {
    const body = req.body ?? {};
    const patch: Record<string, unknown> = {};
    if (typeof body.offerTimeoutSeconds === 'number') {
      patch.offerTimeoutSeconds = Math.max(5, Math.min(300, Math.round(body.offerTimeoutSeconds)));
    }
    if (typeof body.maximumActiveJobsDefault === 'number') {
      patch.maximumActiveJobsDefault = Math.max(1, Math.min(10, Math.round(body.maximumActiveJobsDefault)));
    }
    if (typeof body.prioritizeSameCoach === 'boolean') {
      patch.prioritizeSameCoach = body.prioritizeSameCoach;
    }
    if (typeof body.enableStationFallback === 'boolean') {
      patch.enableStationFallback = body.enableStationFallback;
    }
    if (typeof body.autoEscalateOnNoStaff === 'boolean') {
      patch.autoEscalateOnNoStaff = body.autoEscalateOnNoStaff;
    }
    if (typeof body.demonstrationMode === 'boolean') {
      patch.demonstrationMode = body.demonstrationMode;
    }
    if (
      body.activeTrainProvider === 'DEMONSTRATION' ||
      body.activeTrainProvider === 'NTES_OFFICIAL' ||
      body.activeTrainProvider === 'THIRD_PARTY'
    ) {
      patch.activeTrainProvider = body.activeTrainProvider;
    }
    const updated = store.updateOperationalConfig(patch);
    res.json({ config: updated });
  });

  app.get('/api/admin/export', requireAuth, requireRole(['ADMIN']), (_req, res) => {
    const complaints = store.listComplaints();
    const headers = [
      'Complaint Reference',
      'Ticket Type',
      'Train Number',
      'Train Name',
      'Journey Date',
      'Coach',
      'Seat',
      'Current Station',
      'Next Station',
      'Train Source',
      'Category',
      'Priority',
      'Status',
      'Assignment Type',
      'Assigned Staff',
      'Resolution Note',
      'Created At',
      'Resolved At',
      'Demo Record',
    ];

    const rows = complaints.map((c) => [
      c.complaintReference,
      c.ticketType,
      c.trainNumber,
      c.trainName,
      c.journeyDate,
      c.coach,
      c.seatNumber ?? '',
      c.currentStation ?? '',
      c.nextStation ?? '',
      c.trainStatusSource ?? '',
      c.issueCategory,
      c.priority,
      c.status,
      c.assignmentType ?? '',
      c.assignedStaffName ?? 'Unassigned',
      c.resolutionNote ?? '',
      c.createdAt,
      c.resolvedAt ?? '',
      c.isDemoData ? 'Yes' : 'No',
    ]);

    const csv = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="smartrail-clean-report.csv"');
    res.send(csv);
  });

  if (options?.attachVite !== false) {
    if (process.env.NODE_ENV !== 'production') {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distDir, 'index.html'));
      });
    }
  }

  return { app, httpServer, wss };
}

const isDirectEntry =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectEntry) {
  createSmartRailServer({ attachVite: true }).then(({ httpServer }) => {
    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`SmartRail Clean HTTP + WebSocket server running on http://0.0.0.0:${PORT}`);
    });
  });
}
