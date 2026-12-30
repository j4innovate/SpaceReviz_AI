import type {
  CurtainFabric,
  DesignSettings,
  FloorFinish,
  LightingMode,
  SofaFabric,
  SpaceCategory,
} from '../types';

export interface ParseDesignResult {
  patch: Partial<DesignSettings>;
  summary: string[];
  clarification?: string;
}

export function getDefaultDesignSettings(category: SpaceCategory = 'living_room'): DesignSettings {
  return {
    wallColor: category === 'cafe' ? '#edd2c4' : '#f8f5ef',
    floorTile:
      category === 'cafe' ? 'wood' : category === 'office' ? 'concrete' : 'vitrified_tile',
    sofaColor: '#0f766e',
    sofaFabric: 'linen',
    curtainColor: '#f5f0e6',
    curtainFabric: 'sheer',
    lighting: 'day',
  };
}

interface ColorMatch {
  name: string;
  wallHex: string;
  fabricHex: string;
  keywords: string[];
}

const COLOR_MAP: ColorMatch[] = [
  {
    name: 'Blue',
    wallHex: '#bfdbfe',
    fabricHex: '#2563eb',
    keywords: ['blue', 'sky', 'navy', 'vaadli', 'vadli', 'neela', 'nila', 'વાદળી', 'नीला'],
  },
  {
    name: 'Warm White',
    wallHex: '#f8f5ef',
    fabricHex: '#f5f5f4',
    keywords: ['white', 'safed', 'dhavlo', 'સફેદ', 'सफेद'],
  },
  {
    name: 'Ivory Cream',
    wallHex: '#f5ebd6',
    fabricHex: '#f3e8d2',
    keywords: ['cream', 'ivory', 'offwhite', 'off-white', 'ક્રીમ', 'क्रीम'],
  },
  {
    name: 'Beige',
    wallHex: '#e7dfd1',
    fabricHex: '#d8d0c3',
    keywords: ['beige', 'sand', 'tan', 'khaki', 'બેજ', 'बेज'],
  },
  {
    name: 'Grey',
    wallHex: '#94a3b8',
    fabricHex: '#64748b',
    keywords: ['grey', 'gray', 'slate', 'charcoal', 'greige', 'rakhi', 'ગ્રે', 'ग्रे', 'स्लेटी'],
  },
  {
    name: 'Green / Sage',
    wallHex: '#d8e4da',
    fabricHex: '#15803d',
    keywords: ['green', 'sage', 'olive', 'lilo', 'lila', 'hara', 'લીલો', 'हरा'],
  },
  {
    name: 'Teal',
    wallHex: '#ccfbf1',
    fabricHex: '#0f766e',
    keywords: ['teal', 'turquoise', 'peacock', 'ટીલ'],
  },
  {
    name: 'Terracotta',
    wallHex: '#edd2c4',
    fabricHex: '#c2410c',
    keywords: ['terracotta', 'peach', 'orange', 'rust', 'coral', 'કેસરી'],
  },
  {
    name: 'Brown / Walnut',
    wallHex: '#d6c3b3',
    fabricHex: '#6b3f24',
    keywords: ['brown', 'walnut', 'chocolate', 'coffee', 'kaththai', 'ભૂરો', 'कत्थई'],
  },
  {
    name: 'Yellow',
    wallHex: '#fef3c7',
    fabricHex: '#d97706',
    keywords: ['yellow', 'mustard', 'pilo', 'pila', 'પીળો', 'पीला'],
  },
  {
    name: 'Red / Maroon',
    wallHex: '#fecaca',
    fabricHex: '#b91c1c',
    keywords: ['red', 'maroon', 'laal', 'lal', 'લાલ', 'लाल'],
  },
  {
    name: 'Pink / Rose',
    wallHex: '#fbcfe8',
    fabricHex: '#be185d',
    keywords: ['pink', 'rose', 'gulabi', 'ગુલાબી', 'गुलाबी'],
  },
  {
    name: 'Black / Charcoal',
    wallHex: '#475569',
    fabricHex: '#1e293b',
    keywords: ['black', 'kalo', 'kala', 'કાળો', 'काला'],
  },
];

const FLOOR_KEYWORDS: { finish: FloorFinish; label: string; keywords: string[] }[] = [
  { finish: 'wood', label: 'Wood', keywords: ['wood', 'wooden', 'oak', 'teak', 'lakdu', 'lakdi', 'લાકડું', 'लकड़ी'] },
  { finish: 'marble', label: 'Marble', keywords: ['marble', 'italian', 'aaras', 'આરસ', 'માર્બલ', 'संगमरमर'] },
  { finish: 'vitrified_tile', label: 'Vitrified Tile', keywords: ['vitrified', 'tile', 'tiles', 'ટાઇલ', 'ટાઇલ્સ', 'टाइल'] },
  { finish: 'concrete', label: 'Concrete', keywords: ['concrete', 'cement', 'matte grey', 'સિમેન્ટ', 'कोन्क्रीट'] },
];

const SOFA_FABRICS: { fabric: SofaFabric; label: string; keywords: string[] }[] = [
  { fabric: 'velvet', label: 'Velvet', keywords: ['velvet', 'makhmal', 'મખમલ', 'मखमल'] },
  { fabric: 'linen', label: 'Linen', keywords: ['linen', 'લિનન', 'लिनन'] },
  { fabric: 'cotton', label: 'Cotton', keywords: ['cotton', 'suutar', 'સુતરાઉ', 'कॉटन'] },
  { fabric: 'leatherette', label: 'Leatherette', keywords: ['leather', 'leatherette', 'ચામડું', 'लेदर'] },
];

const CURTAIN_FABRICS: { fabric: CurtainFabric; label: string; keywords: string[] }[] = [
  { fabric: 'sheer', label: 'Sheer', keywords: ['sheer', 'net', 'transparent', 'જાળી', 'શીયર'] },
  { fabric: 'linen', label: 'Linen', keywords: ['linen', 'લિનન'] },
  { fabric: 'cotton', label: 'Cotton', keywords: ['cotton', 'સુતરાઉ'] },
  { fabric: 'blackout', label: 'Blackout', keywords: ['blackout', 'thick', 'heavy', 'dark', 'જાડા'] },
];

const LIGHTING_KEYWORDS: { mode: LightingMode; label: string; keywords: string[] }[] = [
  { mode: 'day', label: 'Daylight', keywords: ['day', 'daylight', 'morning', 'sunlight', 'bright', 'savar', 'savare', 'divas', 'સવાર', 'દિવસ', 'सुबह', 'दिन'] },
  { mode: 'evening', label: 'Evening', keywords: ['evening', 'sunset', 'warm', 'sanj', 'sanje', 'shaam', 'sham', 'સાંજ', 'સાંજે', 'शाम'] },
  { mode: 'night', label: 'Night', keywords: ['night', 'dark', 'raat', 'raate', 'ratri', 'રાત', 'રાત્રે', 'रात'] },
];

const NEGATION_WORDS = [
  'nathi',
  'nahi',
  'nai',
  'not',
  'no ',
  "don't",
  'dont',
  'avoid',
  'cancel',
  'hatavo',
  'નથી',
  'નહીં',
  'ના ',
  'नहीं',
  'मत',
];

function hasNegation(text: string): boolean {
  const padded = ` ${text.toLowerCase()} `;
  return NEGATION_WORDS.some((w) => padded.includes(w));
}

function matchesAny(text: string, keywords: string[]): boolean {
  return keywords.some((kw) => text.includes(kw));
}

/**
 * Pure frontend parser for English, Gujarati, Hindi & romanized Gujarati design commands.
 * Kept isolated so a backend AI endpoint can replace it without changing callers.
 */
export function parseDesignCommand(
  message: string,
  current: DesignSettings,
): ParseDesignResult {
  const text = message.trim().toLowerCase();
  if (!text) {
    return {
      patch: {},
      summary: [],
      clarification: 'Tell me what to change — e.g. wall colour, floor tile, sofa, curtains, or lighting.',
    };
  }

  // Handle negation (e.g. "blue nathi joitu", "not velvet")
  if (hasNegation(text)) {
    const negatedColor = COLOR_MAP.find((c) => matchesAny(text, c.keywords));
    if (negatedColor) {
      return {
        patch: {},
        summary: [],
        clarification: `Okay, I won't use ${negatedColor.name}. Which colour would you like instead (e.g. Warm White, Beige, Sage, or Grey)?`,
      };
    }
    return {
      patch: {},
      summary: [],
      clarification: 'Got it — I did not change anything. Which colour, fabric, or lighting would you prefer instead?',
    };
  }

  const patch: Partial<DesignSettings> = {};
  const summary: string[] = [];

  const mentionsWall = matchesAny(text, ['wall', 'walls', 'diwal', 'diwaal', 'paint', 'દીવાલ', 'दीवार']);
  const mentionsFloor = matchesAny(text, ['floor', 'flooring', 'tile', 'tiles', 'ફ્લોર', 'ટાઇલ', 'ટાઇલ્સ', 'ફર્શ', 'फर्श', 'टाइल']);
  const mentionsSofa = matchesAny(text, ['sofa', 'couch', 'seating', 'સોફા', 'सोफा']);
  const mentionsCurtain = matchesAny(text, ['curtain', 'curtains', 'parda', 'pardaa', 'drapes', 'પડદા', 'पर्दा', 'पर्दे']);
  const mentionsLight = matchesAny(text, ['light', 'lighting', 'mood', 'લાઇટ', 'રોશની', 'रोशनी']);

  const matchedColor = COLOR_MAP.find((c) => matchesAny(text, c.keywords));
  const matchedFloor = FLOOR_KEYWORDS.find((f) => matchesAny(text, f.keywords));
  const matchedSofaFabric = SOFA_FABRICS.find((f) => matchesAny(text, f.keywords));
  const matchedCurtainFabric = CURTAIN_FABRICS.find((f) => matchesAny(text, f.keywords));
  const matchedLighting = LIGHTING_KEYWORDS.find((l) => matchesAny(text, l.keywords));

  if (mentionsWall && matchedColor && current.wallColor !== matchedColor.wallHex) {
    patch.wallColor = matchedColor.wallHex;
    summary.push(`Wall colour → ${matchedColor.name}`);
  }

  if (matchedFloor && current.floorTile !== matchedFloor.finish) {
    patch.floorTile = matchedFloor.finish;
    summary.push(`Flooring → ${matchedFloor.label}`);
  }

  if (mentionsSofa) {
    if (matchedColor && current.sofaColor !== matchedColor.fabricHex) {
      patch.sofaColor = matchedColor.fabricHex;
      summary.push(`Sofa colour → ${matchedColor.name}`);
    }
    if (matchedSofaFabric && current.sofaFabric !== matchedSofaFabric.fabric) {
      patch.sofaFabric = matchedSofaFabric.fabric;
      summary.push(`Sofa fabric → ${matchedSofaFabric.label}`);
    }
  }

  if (mentionsCurtain) {
    if (matchedColor && current.curtainColor !== matchedColor.fabricHex) {
      patch.curtainColor = matchedColor.fabricHex;
      summary.push(`Curtain colour → ${matchedColor.name}`);
    }
    if (matchedCurtainFabric && current.curtainFabric !== matchedCurtainFabric.fabric) {
      patch.curtainFabric = matchedCurtainFabric.fabric;
      summary.push(`Curtain fabric → ${matchedCurtainFabric.label}`);
    }
  }

  if ((mentionsLight || matchedLighting) && matchedLighting && current.lighting !== matchedLighting.mode) {
    patch.lighting = matchedLighting.mode;
    summary.push(`Lighting → ${matchedLighting.label}`);
  }

  // If user named a colour without specifying wall/sofa/curtain, ask a short clarifying question
  if (summary.length === 0 && matchedColor && !mentionsWall && !mentionsSofa && !mentionsCurtain) {
    return {
      patch: {},
      summary: [],
      clarification: `Would you like ${matchedColor.name} for the walls, sofa, or curtains?`,
    };
  }

  // If user named a fabric without specifying sofa/curtain
  if (summary.length === 0 && (matchedSofaFabric || matchedCurtainFabric) && !mentionsSofa && !mentionsCurtain) {
    const fab = matchedSofaFabric?.label || matchedCurtainFabric?.label;
    return {
      patch: {},
      summary: [],
      clarification: `Should I apply ${fab} fabric to the sofa or the curtains?`,
    };
  }

  // If user mentioned floor without specifying a finish
  if (summary.length === 0 && mentionsFloor && !matchedFloor) {
    return {
      patch: {},
      summary: [],
      clarification: 'Which flooring would you like — Wood, Marble, Vitrified Tile, or Concrete?',
    };
  }

  if (summary.length === 0) {
    return {
      patch: {},
      summary: [],
      clarification:
        'I can update wall colour, floor tile, sofa colour/fabric, curtain colour/fabric, or lighting (day/evening/night). What would you like to change?',
    };
  }

  return { patch, summary };
}
