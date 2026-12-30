export type UserRole =
  | 'builder_owner'
  | 'sales_executive'
  | 'interior_designer'
  | 'admin';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  organisationName: string;
}

export type SpaceCategory = 'living_room' | 'office' | 'cafe' | 'retail';
export type MeasurementUnit = 'ft' | 'm';
export type FloorFinish = 'wood' | 'marble' | 'vitrified_tile' | 'concrete';
export type LightingMode = 'day' | 'evening' | 'night';
export type SofaFabric = 'linen' | 'velvet' | 'cotton' | 'leatherette';
export type CurtainFabric = 'sheer' | 'linen' | 'cotton' | 'blackout';

export interface DesignSettings {
  wallColor: string;
  floorTile: FloorFinish;
  sofaColor: string;
  sofaFabric: SofaFabric;
  curtainColor: string;
  curtainFabric: CurtainFabric;
  lighting: LightingMode;
}

export type JobStatus =
  | 'draft'
  | 'needs_input'
  | 'ready'
  | 'queued'
  | 'generating'
  | 'review'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'rejected';

export interface Project {
  id: string;
  name: string;
  buildingType: 'residential' | 'commercial';
  locationLabel: string;
  unitCount: number;
  createdAt: string;
}

export interface Room {
  id: string;
  projectId: string;
  unitRef: string;
  name: string;
  roomType: SpaceCategory;
  length: number;
  width: number;
  height: number;
  unit: MeasurementUnit;
  photoUrl?: string;
  floorPlanUrl?: string;
  captureNotes?: string;
  archived?: boolean;
}

export interface DesignBrief {
  spaceId: string;
  useCategory: SpaceCategory;
  language: 'en' | 'hi' | 'gu';
  style: string;
  palette: string;
  mustHaves: string[];
  exclusions: string[];
  budgetPreference?: string;
  fixedFeaturesConfirmed: boolean;
}

export interface ChatMessage {
  id: string;
  sender: 'agent' | 'user';
  text: string;
  timestamp: string;
  previousSettings?: DesignSettings;
}

export interface Plan2DFurniture {
  id: string;
  label: string;
  x: number; // in feet/meters from left wall
  y: number; // from top wall
  w: number;
  h: number;
  color: string;
}

export interface Plan2DOpening {
  id: string;
  type: 'door' | 'window';
  wall: 'top' | 'bottom' | 'left' | 'right';
  offset: number;
  width: number;
}

export interface Plan2DLayout {
  roomWidth: number;
  roomLength: number;
  unit: MeasurementUnit;
  approved: boolean;
  openings: Plan2DOpening[];
  furniture: Plan2DFurniture[];
}

export interface ConceptVersion {
  id: string;
  versionNumber: number;
  parentVersionId?: string;
  title: string;
  changeSummary: string;
  beforeImageUrl: string;
  afterImageUrl: string;
  structuralFlag?: string;
  status: 'pending_review' | 'approved' | 'rejected';
  rejectionReason?: string;
  designerNotes?: string;
  customerFeedback?: string;
  createdAt: string;
}

export interface Session {
  id: string;
  projectId: string;
  roomId: string;
  title: string;
  status: JobStatus;
  brief: DesignBrief;
  designSettings: DesignSettings;
  messages: ChatMessage[];
  plan2D: Plan2DLayout;
  versions: ConceptVersion[];
  selectedConceptId?: string;
  updatedAt: string;
}

export interface ShareLink {
  token: string;
  sessionId: string;
  projectName: string;
  unitRef: string;
  concept: ConceptVersion;
  brief: DesignBrief;
  expiresAt: string;
  revoked: boolean;
  questions: { id: string; text: string; createdAt: string }[];
}

export interface AdminOrg {
  id: string;
  name: string;
  plan: 'Builder Pilot' | 'Designer Pro';
  creditsRemaining: number;
  creditsTotal: number;
  activeJobs: number;
  status: 'active' | 'suspended';
}

export interface CatalogueItem {
  id: string;
  name: string;
  category: 'Sofa' | 'TV Unit' | 'Dining' | 'Mandir' | 'Lighting' | 'Flooring';
  style: string;
  dimensions: string;
  license: 'CC0' | 'Commercial' | 'Pending';
  approved: boolean;
}
