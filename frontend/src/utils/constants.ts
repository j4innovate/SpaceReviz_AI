import type { Plan2DFurniture, SpaceCategory } from '../types';

export const PUBLIC_CONCEPT_DISCLAIMER =
  'AI interior concept based on this photo. Final design, dimensions, materials and execution may differ.';

export const SUPPORTED_UNITS = [
  { value: 'ft', label: 'Feet (ft)' },
  { value: 'm', label: 'Metres (m)' },
] as const;

export const MVP_SPACE_CATEGORIES: { value: SpaceCategory; label: string }[] = [
  { value: 'living_room', label: 'Residential Living Room' },
  { value: 'office', label: 'Office / Studio' },
  { value: 'cafe', label: 'Café / Dining Space' },
  { value: 'retail', label: 'Retail / Showroom' },
];

export interface CategoryPreset {
  style: string;
  palette: string;
  mustHaves: string;
  exclusions: string;
  boundaryNote: string;
  defaultFurniture: Plan2DFurniture[];
}

export const CATEGORY_PRESETS: Record<SpaceCategory, CategoryPreset> = {
  living_room: {
    style: 'Modern Indian',
    palette: 'Light Warm White & Teak',
    mustHaves: '6-seater sofa, TV unit with storage, Pooja corner',
    exclusions: 'Dark black walls',
    boundaryNote: 'Visual concept only — no exact furniture-fit claim without verified dimensions.',
    defaultFurniture: [
      { id: 'f1', label: 'Sofa', x: 2.5, y: 7, w: 7, h: 2.8, color: '#0f766e' },
      { id: 'f2', label: 'TV Unit', x: 3.5, y: 0.6, w: 5.5, h: 1.5, color: '#1e293b' },
      { id: 'f3', label: 'Pooja', x: 0.6, y: 1.2, w: 2.0, h: 2.0, color: '#b45309' },
    ],
  },
  office: {
    style: 'Modern Minimalist Office',
    palette: 'Warm Oak, Charcoal & Matte White',
    mustHaves: 'Workstations for 6, Glass meeting cabin, Reception desk, Acoustic panels',
    exclusions: 'Cluttered open cables, Harsh fluorescent glare',
    boundaryNote: 'Conceptual layout only — no certified occupancy capacity or circulation claim.',
    defaultFurniture: [
      { id: 'o1', label: 'Reception', x: 1.0, y: 7.5, w: 4.5, h: 2.0, color: '#0B2545' },
      { id: 'o2', label: 'Workstations (6)', x: 1.5, y: 2.0, w: 7.5, h: 3.0, color: '#0f766e' },
      { id: 'o3', label: 'Meeting Cabin', x: 10.5, y: 1.0, w: 4.5, h: 5.0, color: '#475569' },
    ],
  },
  cafe: {
    style: 'Warm Artisan Café',
    palette: 'Terracotta, Warm Wood, Sage Green & Cream',
    mustHaves: 'Service & coffee counter, 2-seater & 4-seater dining tables, Feature pendant lights',
    exclusions: 'Cold sterile lighting, Plastic chairs',
    boundaryNote: 'Conceptual dining layout only — kitchen, ventilation and fire safety require specialist planning.',
    defaultFurniture: [
      { id: 'c1', label: 'Order Counter', x: 0.8, y: 0.8, w: 6.5, h: 2.2, color: '#78350f' },
      { id: 'c2', label: 'Table 1 (4P)', x: 2.0, y: 5.5, w: 3.2, h: 2.5, color: '#0f766e' },
      { id: 'c3', label: 'Table 2 (4P)', x: 7.5, y: 5.5, w: 3.2, h: 2.5, color: '#0f766e' },
      { id: 'c4', label: 'Window Bar', x: 11.5, y: 1.5, w: 2.2, h: 6.5, color: '#b45309' },
    ],
  },
  retail: {
    style: 'Premium Boutique Showroom',
    palette: 'Limestone Beige, Brushed Brass & Walnut',
    mustHaves: 'Display racks, Billing counter, Trial/seating zone, Accent track lighting',
    exclusions: 'Overcrowded central aisle',
    boundaryNote: 'Visual zoning is conceptual, not an approved fit-out or structural plan.',
    defaultFurniture: [
      { id: 'r1', label: 'Display Wall', x: 0.8, y: 0.6, w: 9.0, h: 1.4, color: '#1e293b' },
      { id: 'r2', label: 'Center Island', x: 4.5, y: 4.5, w: 4.0, h: 2.2, color: '#b45309' },
      { id: 'r3', label: 'Billing Counter', x: 10.5, y: 7.0, w: 3.8, h: 2.0, color: '#0B2545' },
    ],
  },
};
