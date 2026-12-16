import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppNotification,
  Assignment,
  AssignmentHistory,
  CategoryConfig,
  Complaint,
  ComplaintUpdate,
  OperationalConfig,
  StaffProfile,
  Station,
  Train,
  TrainRoute,
  User,
} from '../src/types/smartrail.ts';
import { hashPassword } from './auth.ts';

export interface StoredUser extends User {
  passwordHash: string;
}

export interface DatabaseState {
  schemaVersion: number;
  users: StoredUser[];
  staffProfiles: StaffProfile[];
  trains: Train[];
  stations: Station[];
  routes: TrainRoute[];
  categories: CategoryConfig[];
  complaints: Complaint[];
  assignments: Assignment[];
  assignmentHistories: AssignmentHistory[];
  updates: ComplaintUpdate[];
  notifications: AppNotification[];
  operationalConfig: OperationalConfig;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_FILE = process.env.SMARTRAIL_DB_FILE
  ? path.resolve(process.cwd(), process.env.SMARTRAIL_DB_FILE)
  : path.resolve(DATA_DIR, 'smartrail-db.json');

function ensureDirectories() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

export function getUploadsDir(): string {
  ensureDirectories();
  return UPLOADS_DIR;
}

function createDefaultStations(): Station[] {
  return [
    {
      id: 'stn-sbc',
      stationCode: 'SBC',
      stationName: 'KSR Bengaluru City Jn',
      latitude: 12.9784,
      longitude: 77.5714,
      stationTeamAvailability: true,
      eligibleForCleaningHalt: true,
    },
    {
      id: 'stn-bpl',
      stationCode: 'BPL',
      stationName: 'Bhopal Jn',
      latitude: 23.2689,
      longitude: 77.4134,
      stationTeamAvailability: true,
      eligibleForCleaningHalt: true,
    },
    {
      id: 'stn-vglj',
      stationCode: 'VGLJ',
      stationName: 'Virangana Lakshmibai Jhansi Jn',
      latitude: 25.4392,
      longitude: 78.5567,
      stationTeamAvailability: true,
      eligibleForCleaningHalt: true,
    },
    {
      id: 'stn-agc',
      stationCode: 'AGC',
      stationName: 'Agra Cantt',
      latitude: 27.1578,
      longitude: 77.9899,
      stationTeamAvailability: true,
      eligibleForCleaningHalt: true,
    },
    {
      id: 'stn-ndls',
      stationCode: 'NDLS',
      stationName: 'New Delhi',
      latitude: 28.6429,
      longitude: 77.2191,
      stationTeamAvailability: true,
      eligibleForCleaningHalt: true,
    },
    {
      id: 'stn-brc',
      stationCode: 'BRC',
      stationName: 'Vadodara Jn',
      latitude: 22.3106,
      longitude: 73.1812,
      stationTeamAvailability: true,
      eligibleForCleaningHalt: true,
    },
    {
      id: 'stn-kota',
      stationCode: 'KOTA',
      stationName: 'Kota Jn',
      latitude: 25.2233,
      longitude: 75.8814,
      stationTeamAvailability: true,
      eligibleForCleaningHalt: true,
    },
    {
      id: 'stn-cnb',
      stationCode: 'CNB',
      stationName: 'Kanpur Central',
      latitude: 26.4538,
      longitude: 80.3511,
      stationTeamAvailability: true,
      eligibleForCleaningHalt: true,
    },
    {
      id: 'stn-pryj',
      stationCode: 'PRYJ',
      stationName: 'Prayagraj Jn',
      latitude: 25.4448,
      longitude: 81.8303,
      stationTeamAvailability: true,
      eligibleForCleaningHalt: true,
    },
    {
      id: 'stn-gaya',
      stationCode: 'GAYA',
      stationName: 'Gaya Jn',
      latitude: 24.8054,
      longitude: 84.9994,
      stationTeamAvailability: false,
      eligibleForCleaningHalt: false,
    },
    {
      id: 'stn-ddu',
      stationCode: 'DDU',
      stationName: 'Pt. Deen Dayal Upadhyaya Jn',
      latitude: 25.2804,
      longitude: 83.1205,
      stationTeamAvailability: true,
      eligibleForCleaningHalt: true,
    },
  ];
}

function createDefaultTrainsAndRoutes(): { trains: Train[]; routes: TrainRoute[] } {
  const routes: TrainRoute[] = [
    {
      id: 'rte-12627',
      trainNumber: '12627',
      stops: [
        {
          stationCode: 'SBC',
          stationName: 'KSR Bengaluru City Jn',
          sequence: 1,
          scheduledArrival: '19:20',
          scheduledDeparture: '19:20',
          haltMinutes: 0,
          distanceKm: 0,
        },
        {
          stationCode: 'BPL',
          stationName: 'Bhopal Jn',
          sequence: 2,
          scheduledArrival: '21:15',
          scheduledDeparture: '21:25',
          haltMinutes: 10,
          distanceKm: 1698,
        },
        {
          stationCode: 'VGLJ',
          stationName: 'Virangana Lakshmibai Jhansi Jn',
          sequence: 3,
          scheduledArrival: '01:05',
          scheduledDeparture: '01:13',
          haltMinutes: 8,
          distanceKm: 1990,
        },
        {
          stationCode: 'AGC',
          stationName: 'Agra Cantt',
          sequence: 4,
          scheduledArrival: '04:02',
          scheduledDeparture: '04:07',
          haltMinutes: 5,
          distanceKm: 2206,
        },
        {
          stationCode: 'NDLS',
          stationName: 'New Delhi',
          sequence: 5,
          scheduledArrival: '09:00',
          scheduledDeparture: '09:00',
          haltMinutes: 0,
          distanceKm: 2401,
        },
      ],
    },
    {
      id: 'rte-12951',
      trainNumber: '12951',
      stops: [
        {
          stationCode: 'MMCT',
          stationName: 'Mumbai Central',
          sequence: 1,
          scheduledArrival: '17:00',
          scheduledDeparture: '17:00',
          haltMinutes: 0,
          distanceKm: 0,
        },
        {
          stationCode: 'BRC',
          stationName: 'Vadodara Jn',
          sequence: 2,
          scheduledArrival: '21:05',
          scheduledDeparture: '21:15',
          haltMinutes: 10,
          distanceKm: 392,
        },
        {
          stationCode: 'KOTA',
          stationName: 'Kota Jn',
          sequence: 3,
          scheduledArrival: '03:15',
          scheduledDeparture: '03:25',
          haltMinutes: 10,
          distanceKm: 920,
        },
        {
          stationCode: 'NDLS',
          stationName: 'New Delhi',
          sequence: 4,
          scheduledArrival: '08:32',
          scheduledDeparture: '08:32',
          haltMinutes: 0,
          distanceKm: 1386,
        },
      ],
    },
    {
      id: 'rte-22436',
      trainNumber: '22436',
      stops: [
        {
          stationCode: 'BSB',
          stationName: 'Varanasi Jn',
          sequence: 1,
          scheduledArrival: '15:00',
          scheduledDeparture: '15:00',
          haltMinutes: 0,
          distanceKm: 0,
        },
        {
          stationCode: 'PRYJ',
          stationName: 'Prayagraj Jn',
          sequence: 2,
          scheduledArrival: '16:30',
          scheduledDeparture: '16:35',
          haltMinutes: 5,
          distanceKm: 124,
        },
        {
          stationCode: 'CNB',
          stationName: 'Kanpur Central',
          sequence: 3,
          scheduledArrival: '18:30',
          scheduledDeparture: '18:35',
          haltMinutes: 5,
          distanceKm: 318,
        },
        {
          stationCode: 'NDLS',
          stationName: 'New Delhi',
          sequence: 4,
          scheduledArrival: '23:00',
          scheduledDeparture: '23:00',
          haltMinutes: 0,
          distanceKm: 759,
        },
      ],
    },
    {
      id: 'rte-12301',
      trainNumber: '12301',
      stops: [
        {
          stationCode: 'HWH',
          stationName: 'Howrah Jn',
          sequence: 1,
          scheduledArrival: '16:50',
          scheduledDeparture: '16:50',
          haltMinutes: 0,
          distanceKm: 0,
        },
        {
          stationCode: 'GAYA',
          stationName: 'Gaya Jn',
          sequence: 2,
          scheduledArrival: '22:35',
          scheduledDeparture: '22:38',
          haltMinutes: 3,
          distanceKm: 458,
        },
        {
          stationCode: 'DDU',
          stationName: 'Pt. Deen Dayal Upadhyaya Jn',
          sequence: 3,
          scheduledArrival: '00:45',
          scheduledDeparture: '00:55',
          haltMinutes: 10,
          distanceKm: 661,
        },
        {
          stationCode: 'CNB',
          stationName: 'Kanpur Central',
          sequence: 4,
          scheduledArrival: '04:45',
          scheduledDeparture: '04:50',
          haltMinutes: 5,
          distanceKm: 1008,
        },
        {
          stationCode: 'NDLS',
          stationName: 'New Delhi',
          sequence: 5,
          scheduledArrival: '10:05',
          scheduledDeparture: '10:05',
          haltMinutes: 0,
          distanceKm: 1451,
        },
      ],
    },
  ];

  const trains: Train[] = [
    {
      id: 'trn-12627',
      trainNumber: '12627',
      trainName: 'Karnataka Express',
      routeId: 'rte-12627',
      providerConfiguration: 'DEMONSTRATION',
      active: true,
    },
    {
      id: 'trn-12951',
      trainNumber: '12951',
      trainName: 'Mumbai Central - New Delhi Tejas Rajdhani',
      routeId: 'rte-12951',
      providerConfiguration: 'DEMONSTRATION',
      active: true,
    },
    {
      id: 'trn-22436',
      trainNumber: '22436',
      trainName: 'Varanasi - New Delhi Vande Bharat Express',
      routeId: 'rte-22436',
      providerConfiguration: 'DEMONSTRATION',
      active: true,
    },
    {
      id: 'trn-12301',
      trainNumber: '12301',
      trainName: 'Howrah - New Delhi Rajdhani Express',
      routeId: 'rte-12301',
      providerConfiguration: 'DEMONSTRATION',
      active: true,
    },
  ];

  return { trains, routes };
}

function createDefaultCategories(): CategoryConfig[] {
  return [
    {
      id: 'cat-toilet',
      code: 'UNCLEAN_TOILET',
      label: 'Unclean Toilet',
      description: 'Soiled toilet floor, blocked commode, broken flush, or water unavailability.',
      defaultPriority: 'HIGH',
      enabled: true,
    },
    {
      id: 'cat-floor',
      code: 'DIRTY_FLOOR',
      label: 'Dirty Coach Floor',
      description: 'Mud, footprints, wet vestibule, or soiled walkway flooring inside coach.',
      defaultPriority: 'MEDIUM',
      enabled: true,
    },
    {
      id: 'cat-garbage',
      code: 'GARBAGE',
      label: 'Garbage Inside Coach',
      description: 'Accumulated wrappers, meal trays, bottles, or litter near doorways or aisles.',
      defaultPriority: 'MEDIUM',
      enabled: true,
    },
    {
      id: 'cat-seat',
      code: 'UNCLEAN_SEAT_BERTH',
      label: 'Unclean Seat or Berth',
      description: 'Stained seat cover, crumbs, or soiled berth surface requiring sanitization.',
      defaultPriority: 'MEDIUM',
      enabled: true,
    },
    {
      id: 'cat-bin',
      code: 'OVERFLOWING_DUSTBIN',
      label: 'Overflowing Dustbin',
      description: 'Vestibule or compartment waste bin full and spilling onto the walkway.',
      defaultPriority: 'HIGH',
      enabled: true,
    },
    {
      id: 'cat-spill',
      code: 'SPILLED_FOOD_LIQUID',
      label: 'Spilled Food or Liquid',
      description: 'Tea, coffee, curry, or beverage spill creating slip or hygiene hazards.',
      defaultPriority: 'HIGH',
      enabled: true,
    },
    {
      id: 'cat-washbasin',
      code: 'UNCLEAN_WASHBASIN',
      label: 'Unclean Washbasin',
      description: 'Clogged sink drain, soap residue on counter, or wet floor near basin.',
      defaultPriority: 'MEDIUM',
      enabled: true,
    },
    {
      id: 'cat-other',
      code: 'OTHER_CLEANLINESS',
      label: 'Other Cleanliness Issue',
      description: 'Bad odour, window stain, or general hygiene observation.',
      defaultPriority: 'LOW',
      enabled: true,
    },
  ];
}

function createSeedState(): DatabaseState {
  const now = Date.now();
  const isoAgo = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const dayStr = (daysAgo: number) =>
    new Date(now - daysAgo * 86_400_000).toISOString().slice(0, 10);

  const demoPasswordHash = hashPassword('SmartRailDemo#2026');

  const users: StoredUser[] = [
    {
      id: 'usr-passenger-1',
      name: 'Arjun Mehta',
      email: 'passenger@smartrail.demo',
      role: 'PASSENGER',
      active: true,
      notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false },
      createdAt: isoAgo(12000),
      passwordHash: demoPasswordHash,
    },
    {
      id: 'usr-staff-1',
      name: 'Ramesh Kumar',
      email: 'staff@smartrail.demo',
      role: 'STAFF',
      assignedZone: 'Onboard Team · Trains 12627, 12951, 22436',
      active: true,
      notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false },
      createdAt: isoAgo(24000),
      passwordHash: demoPasswordHash,
    },
    {
      id: 'usr-staff-2',
      name: 'Priya Nair',
      email: 'priya.staff@smartrail.demo',
      role: 'STAFF',
      assignedZone: 'Onboard Backup · Trains 12627, 12951',
      active: true,
      notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false },
      createdAt: isoAgo(22000),
      passwordHash: demoPasswordHash,
    },
    {
      id: 'usr-staff-3',
      name: 'Vikram Singh',
      email: 'vikram.staff@smartrail.demo',
      role: 'STAFF',
      assignedZone: 'Onboard Team · Trains 12627, 12301',
      active: true,
      notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false },
      createdAt: isoAgo(21000),
      passwordHash: demoPasswordHash,
    },
    {
      id: 'usr-staff-4',
      name: 'Kiran Patel',
      email: 'kiran.station@smartrail.demo',
      role: 'STAFF',
      assignedZone: 'Station Cleaning Team · Jhansi (VGLJ)',
      active: true,
      notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false },
      createdAt: isoAgo(20000),
      passwordHash: demoPasswordHash,
    },
    {
      id: 'usr-staff-5',
      name: 'Deepak Verma',
      email: 'deepak.station@smartrail.demo',
      role: 'STAFF',
      assignedZone: 'Station Cleaning Team · Kota (KOTA) & DDU',
      active: true,
      notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false },
      createdAt: isoAgo(19500),
      passwordHash: demoPasswordHash,
    },
    {
      id: 'usr-admin-1',
      name: 'Ananya Sharma',
      email: 'admin@smartrail.demo',
      role: 'ADMIN',
      assignedZone: 'National Operations Control',
      active: true,
      notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false },
      createdAt: isoAgo(30000),
      passwordHash: demoPasswordHash,
    },
  ];

  const staffProfiles: StaffProfile[] = [
    {
      id: 'stf-1',
      userId: 'usr-staff-1',
      name: 'Ramesh Kumar',
      email: 'staff@smartrail.demo',
      staffType: 'ONBOARD',
      availability: 'ONLINE',
      assignedTrainNumbers: ['12627', '12951', '22436'],
      assignedCoaches: ['S4', 'B2', 'A1'],
      maximumActiveJobs: 3,
      currentActiveJobs: 1,
      locationSharingEnabled: false,
    },
    {
      id: 'stf-2',
      userId: 'usr-staff-2',
      name: 'Priya Nair',
      email: 'priya.staff@smartrail.demo',
      staffType: 'ONBOARD',
      availability: 'ONLINE',
      assignedTrainNumbers: ['12627', '12951'],
      assignedCoaches: ['S3', 'S5', 'B1', 'B3'],
      maximumActiveJobs: 3,
      currentActiveJobs: 1,
      locationSharingEnabled: false,
    },
    {
      id: 'stf-3',
      userId: 'usr-staff-3',
      name: 'Vikram Singh',
      email: 'vikram.staff@smartrail.demo',
      staffType: 'ONBOARD',
      availability: 'ONLINE',
      assignedTrainNumbers: ['12627', '12301'],
      assignedCoaches: ['S1', 'S2', 'B3'],
      maximumActiveJobs: 3,
      currentActiveJobs: 0,
      locationSharingEnabled: false,
    },
    {
      id: 'stf-4',
      userId: 'usr-staff-4',
      name: 'Kiran Patel',
      email: 'kiran.station@smartrail.demo',
      staffType: 'STATION',
      availability: 'ONLINE',
      assignedTrainNumbers: [],
      assignedCoaches: [],
      assignedStationId: 'stn-vglj',
      assignedStationCode: 'VGLJ',
      maximumActiveJobs: 4,
      currentActiveJobs: 0,
      locationSharingEnabled: false,
    },
    {
      id: 'stf-5',
      userId: 'usr-staff-5',
      name: 'Deepak Verma',
      email: 'deepak.station@smartrail.demo',
      staffType: 'STATION',
      availability: 'ONLINE',
      assignedTrainNumbers: [],
      assignedCoaches: [],
      assignedStationId: 'stn-kota',
      assignedStationCode: 'KOTA',
      maximumActiveJobs: 4,
      currentActiveJobs: 0,
      locationSharingEnabled: false,
    },
  ];

  const { trains, routes } = createDefaultTrainsAndRoutes();
  const stations = createDefaultStations();
  const categories = createDefaultCategories();

  const complaints: Complaint[] = [
    {
      id: 'cmp-demo-101',
      complaintReference: 'SRC-20261216-10421',
      passengerId: 'usr-passenger-1',
      passengerName: 'Arjun Mehta',
      ticketType: 'RESERVED',
      ticketFormatValid: true,
      ticketClassLabel: '3AC (Three Tier AC)',
      trainNumber: '12951',
      trainName: 'Mumbai Central - New Delhi Tejas Rajdhani',
      journeyDate: dayStr(0),
      coach: 'B2',
      seatNumber: '42',
      currentStation: 'Vadodara Jn (BRC)',
      nextStation: 'Kota Jn (KOTA)',
      nextStationCode: 'KOTA',
      expectedArrival: '03:27 (+12m)',
      trainStatusSource: 'SmartRail Demonstration Provider',
      trainLocationType: 'DEMONSTRATION',
      trainDataFreshness: 'DEMONSTRATION',
      issueCategory: 'UNCLEAN_WASHBASIN',
      description: 'Washbasin near B2 doorway has soap residue and water pooling around the mat.',
      photoKey: 'demo-washbasin',
      priority: 'MEDIUM',
      priorityOverridden: false,
      status: 'CLEANING_IN_PROGRESS',
      currentAssignmentId: 'asg-demo-101',
      assignedStaffId: 'usr-staff-1',
      assignedStaffName: 'Ramesh Kumar',
      assignmentType: 'ONBOARD_SAME_COACH',
      isDemoData: true,
      createdAt: isoAgo(95),
      updatedAt: isoAgo(22),
    },
    {
      id: 'cmp-demo-102',
      complaintReference: 'SRC-20261216-10894',
      passengerId: 'usr-passenger-1',
      passengerName: 'Arjun Mehta',
      ticketType: 'RESERVED',
      ticketFormatValid: true,
      ticketClassLabel: '2AC (Two Tier AC)',
      trainNumber: '22436',
      trainName: 'Varanasi - New Delhi Vande Bharat Express',
      journeyDate: dayStr(1),
      coach: 'A1',
      seatNumber: '18',
      currentStation: 'Prayagraj Jn (PRYJ)',
      nextStation: 'Kanpur Central (CNB)',
      nextStationCode: 'CNB',
      expectedArrival: '18:30 (On Time)',
      trainStatusSource: 'SmartRail Demonstration Provider',
      trainLocationType: 'DEMONSTRATION',
      trainDataFreshness: 'DEMONSTRATION',
      issueCategory: 'OVERFLOWING_DUSTBIN',
      description: 'Vestibule dustbin near coach A1 entrance is overflowing onto the floor.',
      photoKey: 'demo-dustbin',
      priority: 'HIGH',
      priorityOverridden: false,
      status: 'RESOLVED',
      currentAssignmentId: 'asg-demo-102',
      assignedStaffId: 'usr-staff-1',
      assignedStaffName: 'Ramesh Kumar',
      assignmentType: 'ONBOARD_SAME_COACH',
      resolutionNote: 'Dustbin cleared, liner replaced, and doorway floor sanitized prior to Kanpur halt.',
      feedbackRating: 5,
      feedbackComment: 'Resolved within 25 minutes. Thank you to the onboard team.',
      isDemoData: true,
      createdAt: isoAgo(1620),
      updatedAt: isoAgo(1590),
      resolvedAt: isoAgo(1590),
    },
    {
      id: 'cmp-demo-103',
      complaintReference: 'SRC-20261216-11203',
      passengerName: 'Meera Krishnan',
      ticketType: 'RESERVED',
      ticketFormatValid: true,
      ticketClassLabel: 'Sleeper Class (SL)',
      trainNumber: '12627',
      trainName: 'Karnataka Express',
      journeyDate: dayStr(0),
      coach: 'S3',
      seatNumber: '27',
      currentStation: 'Bhopal Jn (BPL)',
      nextStation: 'Virangana Lakshmibai Jhansi Jn (VGLJ)',
      nextStationCode: 'VGLJ',
      expectedArrival: '01:20 (+15m)',
      trainStatusSource: 'SmartRail Demonstration Provider',
      trainLocationType: 'DEMONSTRATION',
      trainDataFreshness: 'DEMONSTRATION',
      issueCategory: 'UNCLEAN_TOILET',
      description: 'Western toilet at rear end of S3 has blocked drainage and water overflow.',
      priority: 'HIGH',
      priorityOverridden: false,
      status: 'ASSIGNED',
      currentAssignmentId: 'asg-demo-103',
      assignedStaffId: 'usr-staff-2',
      assignedStaffName: 'Priya Nair',
      assignmentType: 'ONBOARD_SAME_COACH',
      isDemoData: true,
      createdAt: isoAgo(58),
      updatedAt: isoAgo(34),
    },
    {
      id: 'cmp-demo-104',
      complaintReference: 'SRC-20261216-11567',
      passengerName: 'Sanjay Gupta',
      ticketType: 'GENERAL',
      ticketFormatValid: true,
      ticketClassLabel: 'General / Unreserved',
      trainNumber: '12301',
      trainName: 'Howrah - New Delhi Rajdhani Express',
      journeyDate: dayStr(0),
      coach: 'GEN-1',
      currentStation: 'Gaya Jn (GAYA)',
      nextStation: 'Pt. Deen Dayal Upadhyaya Jn (DDU)',
      nextStationCode: 'DDU',
      expectedArrival: '00:50 (+5m)',
      trainStatusSource: 'SmartRail Demonstration Provider',
      trainLocationType: 'DEMONSTRATION',
      trainDataFreshness: 'DEMONSTRATION',
      issueCategory: 'DIRTY_FLOOR',
      description: 'Tea spill and snack wrappers near the entry corridor require mopping.',
      priority: 'MEDIUM',
      priorityOverridden: false,
      status: 'UNASSIGNED',
      isDemoData: true,
      createdAt: isoAgo(18),
      updatedAt: isoAgo(18),
    },
  ];

  const assignments: Assignment[] = [
    {
      id: 'asg-demo-101',
      complaintId: 'cmp-demo-101',
      staffId: 'usr-staff-1',
      staffName: 'Ramesh Kumar',
      assignmentType: 'ONBOARD_SAME_COACH',
      offerStatus: 'ACCEPTED',
      offerCreatedAt: isoAgo(94),
      offerExpiresAt: isoAgo(93),
      acceptedAt: isoAgo(94),
    },
    {
      id: 'asg-demo-102',
      complaintId: 'cmp-demo-102',
      staffId: 'usr-staff-1',
      staffName: 'Ramesh Kumar',
      assignmentType: 'ONBOARD_SAME_COACH',
      offerStatus: 'ACCEPTED',
      offerCreatedAt: isoAgo(1619),
      offerExpiresAt: isoAgo(1618),
      acceptedAt: isoAgo(1619),
      completedAt: isoAgo(1590),
    },
    {
      id: 'asg-demo-103',
      complaintId: 'cmp-demo-103',
      staffId: 'usr-staff-2',
      staffName: 'Priya Nair',
      assignmentType: 'ONBOARD_SAME_COACH',
      offerStatus: 'ACCEPTED',
      offerCreatedAt: isoAgo(57),
      offerExpiresAt: isoAgo(56),
      acceptedAt: isoAgo(34),
    },
  ];

  const assignmentHistories: AssignmentHistory[] = [
    {
      id: 'hist-101-1',
      complaintId: 'cmp-demo-101',
      assignmentId: 'asg-demo-101',
      staffId: 'usr-staff-1',
      staffName: 'Ramesh Kumar',
      eventType: 'OFFER_ACCEPTED',
      timestamp: isoAgo(94),
      remarks: 'Matched as onboard staff assigned to Train 12951 Coach B2.',
    },
    {
      id: 'hist-103-1',
      complaintId: 'cmp-demo-103',
      assignmentId: 'asg-demo-103',
      staffId: 'usr-staff-2',
      staffName: 'Priya Nair',
      eventType: 'OFFER_ACCEPTED',
      timestamp: isoAgo(34),
      remarks: 'Matched as onboard staff assigned to Train 12627 Coach S3.',
    },
  ];

  const updates: ComplaintUpdate[] = [
    {
      id: 'upd-101-1',
      complaintId: 'cmp-demo-101',
      status: 'SUBMITTED',
      message: 'Request submitted for Train 12951, Coach B2.',
      updatedBy: 'Arjun Mehta',
      updatedByRole: 'PASSENGER',
      createdAt: isoAgo(95),
    },
    {
      id: 'upd-101-2',
      complaintId: 'cmp-demo-101',
      status: 'ASSIGNED',
      message: 'Assigned to onboard cleaning staff Ramesh Kumar.',
      updatedBy: 'Assignment Engine',
      updatedByRole: 'SYSTEM',
      createdAt: isoAgo(94),
    },
    {
      id: 'upd-101-3',
      complaintId: 'cmp-demo-101',
      status: 'CLEANING_IN_PROGRESS',
      message: 'Ramesh Kumar started cleaning Coach B2 washbasin.',
      updatedBy: 'Ramesh Kumar',
      updatedByRole: 'STAFF',
      createdAt: isoAgo(22),
    },
    {
      id: 'upd-102-1',
      complaintId: 'cmp-demo-102',
      status: 'SUBMITTED',
      message: 'Complaint submitted for overflowing dustbin in Coach A1.',
      updatedBy: 'Arjun Mehta',
      updatedByRole: 'PASSENGER',
      createdAt: isoAgo(1620),
    },
    {
      id: 'upd-102-2',
      complaintId: 'cmp-demo-102',
      status: 'RESOLVED',
      message: 'Dustbin cleared, liner replaced, and doorway floor sanitized prior to Kanpur halt.',
      updatedBy: 'Ramesh Kumar',
      updatedByRole: 'STAFF',
      createdAt: isoAgo(1590),
    },
    {
      id: 'upd-103-1',
      complaintId: 'cmp-demo-103',
      status: 'ASSIGNED',
      message: 'Assigned to onboard staff Priya Nair (Coach S3).',
      updatedBy: 'Assignment Engine',
      updatedByRole: 'SYSTEM',
      createdAt: isoAgo(34),
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'ntf-101',
      userId: 'usr-passenger-1',
      complaintId: 'cmp-demo-101',
      complaintReference: 'SRC-20261216-10421',
      message: 'Cleaning in progress for Coach B2 (Train 12951) by Ramesh Kumar.',
      notificationType: 'STATUS',
      read: false,
      channel: 'IN_APP',
      createdAt: isoAgo(22),
    },
  ];

  const operationalConfig: OperationalConfig = {
    offerTimeoutSeconds: 30,
    maximumActiveJobsDefault: 3,
    prioritizeSameCoach: true,
    enableStationFallback: true,
    autoEscalateOnNoStaff: true,
    activeTrainProvider: 'DEMONSTRATION',
    demonstrationMode: true,
    minimumStationHaltMinutes: 5,
  };

  return {
    schemaVersion: 2,
    users,
    staffProfiles,
    trains,
    stations,
    routes,
    categories,
    complaints,
    assignments,
    assignmentHistories,
    updates,
    notifications,
    operationalConfig,
  };
}

class SmartRailStore {
  private state: DatabaseState;

  constructor() {
    ensureDirectories();
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<DatabaseState>;
        if (!parsed.schemaVersion || parsed.schemaVersion < 2) {
          this.state = this.migrateFromV1(parsed);
          this.persist();
        } else {
          this.state = parsed as DatabaseState;
        }
      } catch {
        this.state = createSeedState();
        this.persist();
      }
    } else {
      this.state = createSeedState();
      this.persist();
    }
  }

  private migrateFromV1(oldState: Partial<DatabaseState>): DatabaseState {
    const fresh = createSeedState();
    const oldUsers = Array.isArray(oldState.users) ? oldState.users : [];
    const mergedUsers = [...fresh.users];
    for (const u of oldUsers) {
      if (!mergedUsers.some((m) => m.id === u.id || m.email === u.email)) {
        mergedUsers.push(u);
      }
    }
    const oldComplaints = Array.isArray(oldState.complaints) ? oldState.complaints : [];
    const customComplaints = oldComplaints.filter((c) => !c.isDemoData);
    return {
      ...fresh,
      users: mergedUsers,
      complaints: [...customComplaints, ...fresh.complaints],
    };
  }

  public persist() {
    ensureDirectories();
    const tmpFile = `${DB_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  }

  public sanitizeUser(u: StoredUser): User {
    const { passwordHash: _omit, ...safe } = u;
    return safe;
  }

  public getOperationalConfig(): OperationalConfig {
    return { ...this.state.operationalConfig };
  }

  public updateOperationalConfig(patch: Partial<OperationalConfig>): OperationalConfig {
    this.state.operationalConfig = { ...this.state.operationalConfig, ...patch };
    this.persist();
    return this.getOperationalConfig();
  }

  public getUserById(id: string): User | undefined {
    const found = this.state.users.find((u) => u.id === id);
    return found ? this.sanitizeUser(found) : undefined;
  }

  public getStoredUserByEmail(email: string): StoredUser | undefined {
    const norm = email.trim().toLowerCase();
    return this.state.users.find((u) => u.email.toLowerCase() === norm);
  }

  public getDemoUserByRole(role: User['role']): User | undefined {
    const found = this.state.users.find((u) => u.role === role && u.active);
    return found ? this.sanitizeUser(found) : undefined;
  }

  public listUsers(): User[] {
    return this.state.users.map((u) => this.sanitizeUser(u));
  }

  public createUser(user: StoredUser, staffProfile?: StaffProfile): User {
    this.state.users.push(user);
    if (staffProfile) {
      this.state.staffProfiles.push(staffProfile);
    }
    this.persist();
    return this.sanitizeUser(user);
  }

  public updateUser(id: string, patch: Partial<StoredUser>): User | undefined {
    const idx = this.state.users.findIndex((u) => u.id === id);
    if (idx === -1) return undefined;
    this.state.users[idx] = { ...this.state.users[idx], ...patch };
    this.persist();
    return this.sanitizeUser(this.state.users[idx]);
  }

  // Staff Profiles
  public listStaffProfiles(): StaffProfile[] {
    return [...this.state.staffProfiles];
  }

  public getStaffProfileByUserId(userId: string): StaffProfile | undefined {
    return this.state.staffProfiles.find((s) => s.userId === userId);
  }

  public upsertStaffProfile(profile: StaffProfile): StaffProfile {
    const idx = this.state.staffProfiles.findIndex((s) => s.userId === profile.userId);
    if (idx === -1) {
      this.state.staffProfiles.push(profile);
    } else {
      this.state.staffProfiles[idx] = profile;
    }
    this.persist();
    return profile;
  }

  public updateStaffProfileByUserId(
    userId: string,
    patch: Partial<StaffProfile>
  ): StaffProfile | undefined {
    const idx = this.state.staffProfiles.findIndex((s) => s.userId === userId);
    if (idx === -1) return undefined;
    this.state.staffProfiles[idx] = { ...this.state.staffProfiles[idx], ...patch };
    this.persist();
    return this.state.staffProfiles[idx];
  }

  // Trains, Routes & Stations
  public listTrains(): Train[] {
    return [...this.state.trains];
  }

  public getTrainByNumber(trainNumber: string): Train | undefined {
    return this.state.trains.find((t) => t.trainNumber === trainNumber.trim());
  }

  public upsertTrain(train: Train): Train {
    const idx = this.state.trains.findIndex((t) => t.trainNumber === train.trainNumber);
    if (idx === -1) this.state.trains.push(train);
    else this.state.trains[idx] = train;
    this.persist();
    return train;
  }

  public listRoutes(): TrainRoute[] {
    return [...this.state.routes];
  }

  public getRouteByTrainNumber(trainNumber: string): TrainRoute | undefined {
    return this.state.routes.find((r) => r.trainNumber === trainNumber.trim());
  }

  public upsertRoute(route: TrainRoute): TrainRoute {
    const idx = this.state.routes.findIndex((r) => r.trainNumber === route.trainNumber);
    if (idx === -1) this.state.routes.push(route);
    else this.state.routes[idx] = route;
    this.persist();
    return route;
  }

  public listStations(): Station[] {
    return [...this.state.stations];
  }

  public getStationByCode(code: string): Station | undefined {
    const norm = code.trim().toUpperCase();
    return this.state.stations.find((s) => s.stationCode.toUpperCase() === norm);
  }

  public upsertStation(station: Station): Station {
    const idx = this.state.stations.findIndex(
      (s) => s.stationCode.toUpperCase() === station.stationCode.toUpperCase()
    );
    if (idx === -1) this.state.stations.push(station);
    else this.state.stations[idx] = station;
    this.persist();
    return station;
  }

  // Categories
  public listCategories(includeDisabled = false): CategoryConfig[] {
    return includeDisabled
      ? [...this.state.categories]
      : this.state.categories.filter((c) => c.enabled);
  }

  public addCategory(category: CategoryConfig): CategoryConfig {
    this.state.categories.push(category);
    this.persist();
    return category;
  }

  public updateCategory(id: string, patch: Partial<CategoryConfig>): CategoryConfig | undefined {
    const idx = this.state.categories.findIndex((c) => c.id === id);
    if (idx === -1) return undefined;
    this.state.categories[idx] = { ...this.state.categories[idx], ...patch };
    this.persist();
    return this.state.categories[idx];
  }

  // Complaints
  public listComplaints(): Complaint[] {
    return [...this.state.complaints].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  public getComplaintById(id: string): Complaint | undefined {
    return this.state.complaints.find((c) => c.id === id);
  }

  public getComplaintByReference(ref: string): Complaint | undefined {
    const norm = ref.trim().toUpperCase();
    return this.state.complaints.find((c) => c.complaintReference.toUpperCase() === norm);
  }

  public createComplaint(
    complaint: Complaint,
    initialUpdate: ComplaintUpdate,
    notification?: AppNotification
  ): Complaint {
    this.state.complaints.unshift(complaint);
    this.state.updates.push(initialUpdate);
    if (notification) {
      this.state.notifications.unshift(notification);
    }
    this.persist();
    return complaint;
  }

  public updateComplaint(
    id: string,
    patch: Partial<Complaint>,
    newUpdate?: ComplaintUpdate,
    notification?: AppNotification
  ): Complaint | undefined {
    const idx = this.state.complaints.findIndex((c) => c.id === id);
    if (idx === -1) return undefined;
    this.state.complaints[idx] = { ...this.state.complaints[idx], ...patch };
    if (newUpdate) {
      this.state.updates.push(newUpdate);
    }
    if (notification) {
      this.state.notifications.unshift(notification);
    }
    this.persist();
    return this.state.complaints[idx];
  }

  public getComplaintUpdates(complaintId: string): ComplaintUpdate[] {
    return this.state.updates
      .filter((u) => u.complaintId === complaintId)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }

  // Assignments & Audit History
  public listAssignments(complaintId?: string): Assignment[] {
    const filtered = complaintId
      ? this.state.assignments.filter((a) => a.complaintId === complaintId)
      : this.state.assignments;
    return [...filtered].sort(
      (a, b) => new Date(b.offerCreatedAt).getTime() - new Date(a.offerCreatedAt).getTime()
    );
  }

  public getAssignmentById(id: string): Assignment | undefined {
    return this.state.assignments.find((a) => a.id === id);
  }

  public listPendingOffersForStaff(staffId: string): Assignment[] {
    const now = Date.now();
    return this.state.assignments.filter(
      (a) =>
        a.staffId === staffId &&
        a.offerStatus === 'PENDING' &&
        new Date(a.offerExpiresAt).getTime() > now
    );
  }

  public addAssignment(assignment: Assignment): Assignment {
    this.state.assignments.unshift(assignment);
    this.persist();
    return assignment;
  }

  public updateAssignment(id: string, patch: Partial<Assignment>): Assignment | undefined {
    const idx = this.state.assignments.findIndex((a) => a.id === id);
    if (idx === -1) return undefined;
    this.state.assignments[idx] = { ...this.state.assignments[idx], ...patch };
    this.persist();
    return this.state.assignments[idx];
  }

  public addAssignmentHistory(entry: AssignmentHistory): AssignmentHistory {
    this.state.assignmentHistories.push(entry);
    this.persist();
    return entry;
  }

  public listAssignmentHistory(complaintId?: string): AssignmentHistory[] {
    const items = complaintId
      ? this.state.assignmentHistories.filter((h) => h.complaintId === complaintId)
      : this.state.assignmentHistories;
    return [...items].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
  }

  // Notifications
  public addNotification(notification: AppNotification): AppNotification {
    this.state.notifications.unshift(notification);
    this.persist();
    return notification;
  }

  public listNotificationsForUser(userId: string): AppNotification[] {
    return this.state.notifications
      .filter((n) => n.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public markNotificationRead(id: string, userId: string): AppNotification | undefined {
    const idx = this.state.notifications.findIndex((n) => n.id === id && n.userId === userId);
    if (idx === -1) return undefined;
    this.state.notifications[idx] = { ...this.state.notifications[idx], read: true };
    this.persist();
    return this.state.notifications[idx];
  }

  public generateUniqueReference(): string {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    for (let i = 0; i < 10; i++) {
      const rand = crypto.randomInt(10000, 99999);
      const ref = `SRC-${today}-${rand}`;
      if (!this.getComplaintByReference(ref)) {
        return ref;
      }
    }
    return `SRC-${today}-${Date.now().toString().slice(-5)}`;
  }
}

export const store = new SmartRailStore();
