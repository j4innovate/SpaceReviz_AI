import type { SpaceCategory } from '../types';

export type BudgetTier = 'economy' | 'standard' | 'premium';

export interface BudgetTierMeta {
  id: BudgetTier;
  label: string;
  rangeLabel: string;
  finishSummary: string;
  woodHex: string;
  accentHex: string;
  darkHex: string;
  woodRoughness: number;
  accentRoughness: number;
}

export interface BudgetLineItem {
  item: string;
  finish: string;
  priceInr: number;
}

export const BUDGET_TIERS: BudgetTierMeta[] = [
  {
    id: 'economy',
    label: 'Economy',
    rangeLabel: '₹1.8L – ₹2.8L',
    finishSummary: 'Matte laminate, cotton-blend fabric & powder-coated metal',
    woodHex: '#b08968',
    accentHex: '#64748b',
    darkHex: '#475569',
    woodRoughness: 0.72,
    accentRoughness: 0.85,
  },
  {
    id: 'standard',
    label: 'Standard',
    rangeLabel: '₹3.5L – ₹5.5L',
    finishSummary: 'Teak veneer, woven linen upholstery & brushed steel',
    woodHex: '#6b3f24',
    accentHex: '#0f766e',
    darkHex: '#1e293b',
    woodRoughness: 0.45,
    accentRoughness: 0.6,
  },
  {
    id: 'premium',
    label: 'Premium',
    rangeLabel: '₹7.0L – ₹10.5L+',
    finishSummary: 'Fluted walnut veneer, Italian velvet/leatherette & brass accents',
    woodHex: '#3f2212',
    accentHex: '#b45309',
    darkHex: '#0f172a',
    woodRoughness: 0.25,
    accentRoughness: 0.38,
  },
];

export const INDICATIVE_ESTIMATES: Record<
  SpaceCategory,
  Record<BudgetTier, BudgetLineItem[]>
> = {
  living_room: {
    economy: [
      { item: '3+2 Fabric Sofa', finish: 'Pine frame, cotton-blend fabric', priceInr: 48000 },
      { item: 'TV Unit with Storage', finish: '18mm pre-lam MDF matte', priceInr: 36000 },
      { item: 'Coffee Table & Rug', finish: 'Engineered wood + flatweave rug', priceInr: 18000 },
      { item: 'Compact Pooja Unit', finish: 'Matte laminate with LED strip', priceInr: 22000 },
      { item: 'Curtains, Paint & Lights', finish: 'Basic sheer + LED downlights', priceInr: 58000 },
    ],
    standard: [
      { item: '6-Seater L-Shape Sofa', finish: 'Kiln-dried wood, woven linen', priceInr: 95000 },
      { item: 'Fluted TV Console & Panel', finish: 'Teak veneer + soft-close drawers', priceInr: 78000 },
      { item: 'Teak Coffee Table & Rug', finish: 'Solid teak + handloom wool rug', priceInr: 38000 },
      { item: 'Carved Pooja Mandir', finish: 'Teak veneer + warm backlit jaali', priceInr: 46000 },
      { item: 'POP Cove, Curtains & Paint', finish: 'Royal emulsion + cove LED', priceInr: 125000 },
    ],
    premium: [
      { item: 'Designer Modular Sofa', finish: 'Italian velvet / leatherette + brass legs', priceInr: 185000 },
      { item: 'Custom Walnut TV Wall', finish: 'Fluted walnut veneer + marble back', priceInr: 165000 },
      { item: 'Marble-Top Coffee Table & Rug', finish: 'Italian marble + tufted silk-wool rug', priceInr: 82000 },
      { item: 'Bespoke Pooja Sanctuary', finish: 'Solid walnut, brass bells & Onyx backlight', priceInr: 95000 },
      { item: 'Architectural Lighting & Paint', finish: 'Textured limewash + magnetic track lights', priceInr: 210000 },
    ],
  },
  office: {
    economy: [
      { item: '6-Person Workstations', finish: 'Pre-lam particle board + MS legs', priceInr: 84000 },
      { item: 'Ergonomic Task Chairs (6)', finish: 'Mesh back, nylon base', priceInr: 36000 },
      { item: 'Reception Desk', finish: 'Matte laminate finish', priceInr: 32000 },
      { item: 'Partition & Lighting', finish: 'Aluminium frame + LED panels', priceInr: 68000 },
    ],
    standard: [
      { item: '6-Person Modular Desks', finish: 'Oak laminate + cable raceways', priceInr: 135000 },
      { item: 'Ergonomic Chairs (6)', finish: 'Lumbar mesh + synchro-tilt', priceInr: 66000 },
      { item: 'Glass Meeting Cabin', finish: '10mm toughened glass + acoustic seal', priceInr: 115000 },
      { item: 'Reception & Acoustic Panels', finish: 'Fluted oak + warm linear lights', priceInr: 98000 },
    ],
    premium: [
      { item: 'Executive Desks & Cabin', finish: 'Walnut veneer + leatherette inlay', priceInr: 245000 },
      { item: 'High-Back Ergonomic Chairs', finish: 'Cast aluminium + breathable weave', priceInr: 132000 },
      { item: 'Double-Glazed Meeting Suite', finish: 'Acoustic glass + conference table', priceInr: 215000 },
      { item: 'Designer Reception & Lighting', finish: 'Stone cladding + DALI dimmable lights', priceInr: 185000 },
    ],
  },
  cafe: {
    economy: [
      { item: 'Service & Coffee Counter', finish: 'Laminate front + granite top', priceInr: 65000 },
      { item: 'Dining Tables & Chairs (4 sets)', finish: 'Powder-coated steel + pine top', priceInr: 72000 },
      { item: 'Menu Board & Pendant Lights', finish: 'Chalkboard + basic metal shades', priceInr: 28000 },
      { item: 'Wall Paint & Flooring Prep', finish: 'Warm emulsion + basic tiles', priceInr: 65000 },
    ],
    standard: [
      { item: 'Artisan Coffee Counter', finish: 'Fluted teak + quartz countertop', priceInr: 128000 },
      { item: 'Dining Tables & Seating (4 sets)', finish: 'Solid wood + cushioned sage chairs', priceInr: 136000 },
      { item: 'Custom Menu & Pendant Lighting', finish: 'Backlit menu + warm copper pendants', priceInr: 54000 },
      { item: 'Feature Wall & Wood Flooring', finish: 'Terracotta texture + oak planks', priceInr: 118000 },
    ],
    premium: [
      { item: 'Bespoke Barista Counter', finish: 'Walnut slats + terrazzo/marble slab', priceInr: 235000 },
      { item: 'Boutique Booths & Dining Sets', finish: 'Curved velvet booths + brass inlay tables', priceInr: 240000 },
      { item: 'Architectural Lighting & Signage', finish: 'Custom brass pendants + neon/LED art', priceInr: 98000 },
      { item: 'Acoustic Ceiling & Flooring', finish: 'Timber baffles + Italian terrazzo', priceInr: 195000 },
    ],
  },
  retail: {
    economy: [
      { item: 'Perimeter Display Racks', finish: 'Slotted MS channels + MDF shelves', priceInr: 75000 },
      { item: 'Billing Counter', finish: 'Matte laminate counter', priceInr: 34000 },
      { item: 'Center Display Table', finish: 'Laminate + metal frame', priceInr: 26000 },
      { item: 'Track Lighting & Paint', finish: 'Standard LED spotlights', priceInr: 55000 },
    ],
    standard: [
      { item: 'Custom Display Wall Units', finish: 'Walnut veneer + integrated LED strips', priceInr: 155000 },
      { item: 'Billing & Trial Zone', finish: 'Fluted wood + full-length mirror', priceInr: 82000 },
      { item: 'Center Island Gondola', finish: 'Brushed brass + tempered glass', priceInr: 58000 },
      { item: 'CRI-90 Track Lighting & Tile', finish: 'High-CRI spots + vitrified flooring', priceInr: 110000 },
    ],
    premium: [
      { item: 'Luxury Boutique Fixtures', finish: 'Brushed brass, walnut & stone niches', priceInr: 295000 },
      { item: 'Sculptural Billing Desk', finish: 'Fluted marble + concealed POS', priceInr: 145000 },
      { item: 'Center Island & Lounge', finish: 'Velvet ottoman + brass display vitrine', priceInr: 115000 },
      { item: 'Gallery Lighting & Limestone', finish: 'Recessed museum spots + limestone floor', priceInr: 210000 },
    ],
  },
};

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}
