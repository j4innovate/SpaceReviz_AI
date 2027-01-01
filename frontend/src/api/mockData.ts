import { getDefaultDesignSettings } from '../utils/parseDesignCommand';
import { createSample2BHKFloorPlan, floorPlanToPlan2DLayout } from '../utils/floorPlanUtils';
import type {
  AdminOrg,
  CatalogueItem,
  FloorPlanData,
  Project,
  Room,
  Session,
  ShareLink,
} from '../types';

export const MOCK_PROJECTS: Project[] = [
  {
    id: 'proj-1',
    name: 'Skyline Residency',
    buildingType: 'residential',
    locationLabel: 'SG Highway, Ahmedabad',
    unitCount: 24,
    createdAt: '2026-12-20',
  },
  {
    id: 'proj-2',
    name: 'Infocity Business Hub',
    buildingType: 'commercial',
    locationLabel: 'Gandhinagar',
    unitCount: 12,
    createdAt: '2026-12-24',
  },
];

const EMPTY_ROOM_IMG = '/renders/empty_room.jpg';
const FURNISHED_V1_IMG = '/renders/concept_v1.jpg';
const FURNISHED_V2_IMG = '/renders/concept_v2.jpg';

const SAMPLE_2BHK_PLAN = createSample2BHKFloorPlan();

const DIRECTOR_OFFICE_PLAN: FloorPlanData = {
  outerWidthIn: 216,
  outerLengthIn: 168,
  facingDirection: 'North',
  northAt: 'top',
  rooms: [
    {
      id: 'do-main',
      type: 'Hall',
      name: 'Director Office',
      widthIn: 216,
      lengthIn: 168,
      xIn: 0,
      yIn: 0,
    },
  ],
  openings: [
    { id: 'do-w1', roomId: 'do-main', kind: 'W', wall: 'top', offsetIn: 48, widthIn: 96 },
    { id: 'do-md1', roomId: 'do-main', kind: 'MD', wall: 'bottom', offsetIn: 84, widthIn: 42 },
  ],
};

const CORNER_CAFE_PLAN: FloorPlanData = {
  outerWidthIn: 240,
  outerLengthIn: 180,
  facingDirection: 'East',
  northAt: 'left',
  rooms: [
    {
      id: 'cc-main',
      type: 'Hall',
      name: 'Corner Café',
      widthIn: 180,
      lengthIn: 180,
      xIn: 0,
      yIn: 0,
    },
    {
      id: 'cc-kitchen',
      type: 'Kitchen',
      name: 'Prep Kitchen',
      widthIn: 60,
      lengthIn: 180,
      xIn: 180,
      yIn: 0,
    },
  ],
  openings: [
    { id: 'cc-md1', roomId: 'cc-main', kind: 'MD', wall: 'bottom', offsetIn: 66, widthIn: 48 },
    { id: 'cc-w1', roomId: 'cc-main', kind: 'W', wall: 'left', offsetIn: 36, widthIn: 72 },
    { id: 'cc-d1', roomId: 'cc-kitchen', kind: 'D', wall: 'left', offsetIn: 66, widthIn: 36 },
  ],
};

export const MOCK_ROOMS: Room[] = [
  {
    id: 'room-1',
    projectId: 'proj-1',
    unitRef: 'Flat 401',
    name: '2BHK North-Facing Plan',
    roomType: 'living_room',
    length: 24.25,
    width: 22.25,
    height: 10,
    unit: 'ft',
    floorPlan: SAMPLE_2BHK_PLAN,
    captureNotes: 'North-facing 2BHK, main door on north wall',
  },
  {
    id: 'room-2',
    projectId: 'proj-1',
    unitRef: 'Flat 402',
    name: 'Master Bedroom',
    roomType: 'living_room',
    length: 14,
    width: 11,
    height: 10,
    unit: 'ft',
    captureNotes: 'Floor plan measurements pending',
  },
  {
    id: 'room-3',
    projectId: 'proj-2',
    unitRef: 'Suite 204',
    name: 'Director Office',
    roomType: 'office',
    length: 18,
    width: 14,
    height: 10.5,
    unit: 'ft',
    floorPlan: DIRECTOR_OFFICE_PLAN,
    captureNotes: 'Glass facade on north wall',
  },
  {
    id: 'room-4',
    projectId: 'proj-2',
    unitRef: 'Shop G-02',
    name: 'Corner Café Space',
    roomType: 'cafe',
    length: 20,
    width: 15,
    height: 11,
    unit: 'ft',
    floorPlan: CORNER_CAFE_PLAN,
    captureNotes: 'Corner frontage, plumbing point on back wall',
  },
];

export const MOCK_SESSIONS: Session[] = [
  {
    id: 'sess-1',
    projectId: 'proj-1',
    roomId: 'room-1',
    title: 'Flat 401 — Living Room (Patel Family)',
    status: 'completed',
    updatedAt: '2026-12-29 16:20',
    brief: {
      spaceId: 'room-1',
      useCategory: 'living_room',
      language: 'gu',
      style: 'Modern Indian',
      palette: 'Warm White, Teak & Teal',
      mustHaves: ['6-seater sofa', 'TV unit with storage', 'Pooja corner'],
      exclusions: ['Dark black walls', 'Heavy chandelier'],
      budgetPreference: 'Mid-range (₹4L–₹6L)',
      fixedFeaturesConfirmed: true,
    },
    designSettings: getDefaultDesignSettings('living_room'),
    messages: [
      {
        id: 'm1',
        sender: 'agent',
        text: 'નમસ્તે! મેં Flat 401 નો 16×12 ft લિવિંગ રૂમ, 1 વિન્ડો અને 1 મેઈન ડોર ઓળખી લીધો છે. તમારે કેવો સ્ટાઇલ અને ફર્નિચર જોઈએ છે?',
        timestamp: '16:10',
      },
      {
        id: 'm2',
        sender: 'user',
        text: '4 ફેમિલી મેમ્બર્સ છે, લાઈટ કલર, મોડર્ન સ્ટાઇલ, વધારે સ્ટોરેજ અને એક પૂજા કોર્નર જોઈએ.',
        timestamp: '16:12',
      },
      {
        id: 'm3',
        sender: 'agent',
        text: 'બરાબર! મેં 2D લેઆઉટ તૈયાર કર્યો છે જેમાં વૉક-વે ક્લિયર રહે છે. કૃપા કરીને 2D પ્લાન અપ્રૂવ કરો જેથી 3D/કન્સેપ્ટ રેન્ડર શરૂ કરી શકાય.',
        timestamp: '16:13',
      },
    ],
    plan2D: floorPlanToPlan2DLayout(SAMPLE_2BHK_PLAN, true),
    floorPlan: SAMPLE_2BHK_PLAN,
    versions: [
      {
        id: 'ver-1',
        versionNumber: 1,
        title: 'Concept v1 — Modern Warm + Teal Sofa',
        changeSummary: 'Initial concept from approved 2D plan',
        beforeImageUrl: EMPTY_ROOM_IMG,
        afterImageUrl: FURNISHED_V1_IMG,
        status: 'approved',
        designerNotes: 'Good natural light balance. Check TV unit depth near pooja unit.',
        createdAt: '2026-12-29 16:16',
      },
      {
        id: 'ver-2',
        versionNumber: 2,
        parentVersionId: 'ver-1',
        title: 'Concept v2 — Beige Compact Sofa',
        changeSummary: 'Targeted edit: Smaller sofa in beige fabric; keep everything else',
        beforeImageUrl: EMPTY_ROOM_IMG,
        afterImageUrl: FURNISHED_V2_IMG,
        status: 'approved',
        customerFeedback: 'Beige sofa looks much more spacious!',
        createdAt: '2026-12-29 16:20',
      },
    ],
    selectedConceptId: 'ver-2',
  },
  {
    id: 'sess-2',
    projectId: 'proj-2',
    roomId: 'room-3',
    title: 'Suite 204 — Director & Team Office',
    status: 'ready',
    updatedAt: '2026-12-30 10:15',
    brief: {
      spaceId: 'room-3',
      useCategory: 'office',
      language: 'en',
      style: 'Modern Minimalist Office',
      palette: 'Warm Oak, Charcoal & Matte White',
      mustHaves: ['Workstations for 6', 'Glass meeting cabin', 'Reception desk'],
      exclusions: ['Cluttered open cables'],
      budgetPreference: 'Mid-range (₹6L–₹9L)',
      fixedFeaturesConfirmed: true,
    },
    designSettings: getDefaultDesignSettings('office'),
    messages: [
      {
        id: 'om1',
        sender: 'agent',
        text: 'Office brief ready for Suite 204 (18×14 ft). Review the 2D workstation & cabin zoning and approve to generate.',
        timestamp: '10:15',
      },
    ],
    plan2D: {
      roomWidth: 18,
      roomLength: 14,
      unit: 'ft',
      approved: false,
      openings: [
        { id: 'oop-1', type: 'window', wall: 'top', offset: 3, width: 10 },
        { id: 'oop-2', type: 'door', wall: 'right', offset: 8, width: 3.5 },
      ],
      furniture: [
        { id: 'of1', label: 'Reception', x: 1.5, y: 9.5, w: 5, h: 2.2, color: '#0B2545' },
        { id: 'of2', label: 'Workstations (6)', x: 1.5, y: 2.5, w: 8, h: 3.5, color: '#0f766e' },
        { id: 'of3', label: 'Meeting Cabin', x: 11.5, y: 1.5, w: 5, h: 5.5, color: '#475569' },
      ],
    },
    versions: [],
  },
  {
    id: 'sess-3',
    projectId: 'proj-2',
    roomId: 'room-4',
    title: 'Shop G-02 — Artisan Café Concept',
    status: 'ready',
    updatedAt: '2026-12-30 10:30',
    brief: {
      spaceId: 'room-4',
      useCategory: 'cafe',
      language: 'en',
      style: 'Warm Artisan Café',
      palette: 'Terracotta, Warm Wood & Sage Green',
      mustHaves: ['Coffee counter', '4-seater tables', 'Window bar seating'],
      exclusions: ['Cold sterile lighting'],
      budgetPreference: 'Boutique (₹8L–₹12L)',
      fixedFeaturesConfirmed: true,
    },
    designSettings: getDefaultDesignSettings('cafe'),
    messages: [
      {
        id: 'cm1',
        sender: 'agent',
        text: 'Café zoning ready for Shop G-02 (20×15 ft). Note: Kitchen, ventilation & fire requirements need specialist planning. Approve the 2D layout to generate.',
        timestamp: '10:30',
      },
    ],
    plan2D: {
      roomWidth: 20,
      roomLength: 15,
      unit: 'ft',
      approved: false,
      openings: [
        { id: 'cop-1', type: 'window', wall: 'top', offset: 2, width: 12 },
        { id: 'cop-2', type: 'door', wall: 'right', offset: 9, width: 4 },
      ],
      furniture: [
        { id: 'cf1', label: 'Order Counter', x: 1.0, y: 1.0, w: 7, h: 2.5, color: '#78350f' },
        { id: 'cf2', label: 'Table 1 (4P)', x: 2.0, y: 7.0, w: 3.5, h: 2.8, color: '#0f766e' },
        { id: 'cf3', label: 'Table 2 (4P)', x: 7.5, y: 7.0, w: 3.5, h: 2.8, color: '#0f766e' },
        { id: 'cf4', label: 'Window Bar', x: 13.5, y: 2.0, w: 2.5, h: 7.0, color: '#b45309' },
      ],
    },
    versions: [],
  },
];

export const MOCK_SHARE_LINKS: Record<string, ShareLink> = {
  'demo-flat-401': {
    token: 'demo-flat-401',
    sessionId: 'sess-1',
    projectName: 'Skyline Residency',
    unitRef: 'Flat 401 — Living Room',
    concept: MOCK_SESSIONS[0].versions[1],
    brief: MOCK_SESSIONS[0].brief,
    expiresAt: '2027-01-15',
    revoked: false,
    questions: [
      {
        id: 'q1',
        text: 'Is covered car parking included with Flat 401?',
        createdAt: '2026-12-29 16:45',
      },
    ],
  },
};

export const MOCK_ORGS: AdminOrg[] = [
  {
    id: 'org-1',
    name: 'Skyline Builders Pvt Ltd',
    plan: 'Builder Pilot',
    creditsRemaining: 18,
    creditsTotal: 25,
    activeJobs: 0,
    status: 'active',
  },
  {
    id: 'org-2',
    name: 'Aayushi Interior Studio',
    plan: 'Designer Pro',
    creditsRemaining: 42,
    creditsTotal: 50,
    activeJobs: 1,
    status: 'active',
  },
];

export const MOCK_CATALOGUE: CatalogueItem[] = [
  {
    id: 'cat-1',
    name: 'L-Shape Linen Sofa (Teak Base)',
    category: 'Sofa',
    style: 'Modern Indian',
    dimensions: '7.5 × 3.0 ft',
    license: 'CC0',
    approved: true,
  },
  {
    id: 'cat-2',
    name: 'Fluted Walnut TV Console',
    category: 'TV Unit',
    style: 'Minimal',
    dimensions: '6.0 × 1.5 ft',
    license: 'Commercial',
    approved: true,
  },
  {
    id: 'cat-3',
    name: 'Carved Teak Pooja Mandir',
    category: 'Mandir',
    style: 'Traditional',
    dimensions: '2.2 × 2.2 ft',
    license: 'Pending',
    approved: false,
  },
];
