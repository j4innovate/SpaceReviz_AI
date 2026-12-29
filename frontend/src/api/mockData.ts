import type {
  AdminOrg,
  CatalogueItem,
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

export const MOCK_ROOMS: Room[] = [
  {
    id: 'room-1',
    projectId: 'proj-1',
    unitRef: 'Flat 401',
    name: 'Living Room',
    roomType: 'living_room',
    length: 16,
    width: 12,
    height: 10,
    unit: 'ft',
    photoUrl: EMPTY_ROOM_IMG,
    captureNotes: 'East-facing window, main door on right wall',
  },
  {
    id: 'room-2',
    projectId: 'proj-1',
    unitRef: 'Flat 401',
    name: 'Master Bedroom',
    roomType: 'living_room',
    length: 14,
    width: 11,
    height: 10,
    unit: 'ft',
    captureNotes: 'Photo pending from site visit',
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
    photoUrl: EMPTY_ROOM_IMG,
    captureNotes: 'Glass facade on north wall',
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
    plan2D: {
      roomWidth: 16,
      roomLength: 12,
      unit: 'ft',
      approved: true,
      openings: [
        { id: 'op-1', type: 'window', wall: 'top', offset: 4, width: 6 },
        { id: 'op-2', type: 'door', wall: 'right', offset: 2, width: 3.5 },
      ],
      furniture: [
        { id: 'f1', label: '3+2 Sofa', x: 3, y: 7.5, w: 7.5, h: 3, color: '#0f766e' },
        { id: 'f2', label: 'Coffee Table', x: 5, y: 5, w: 3.5, h: 2, color: '#92400e' },
        { id: 'f3', label: 'TV Unit', x: 4, y: 0.6, w: 6, h: 1.5, color: '#1e293b' },
        { id: 'f4', label: 'Pooja Corner', x: 0.6, y: 1.2, w: 2.2, h: 2.2, color: '#b45309' },
      ],
    },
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
