import type {
  FloorPlanData,
  FloorPlanOpening,
  FloorPlanRoom,
  Plan2DLayout,
} from '../types';

export function feetInchesToInches(feet: number, inches: number): number {
  return Math.round((feet * 12 + inches) * 100) / 100;
}

export function formatFeetInches(totalInches: number): string {
  const safe = Math.max(0, Math.round(totalInches));
  const ft = Math.floor(safe / 12);
  const inch = safe % 12;
  return `${ft}'${inch}"`;
}

export function inchesToMeters(totalInches: number): string {
  const meters = totalInches * 0.0254;
  return `${meters.toFixed(2)} m`;
}

export function calcRoomAreaSqFt(room: FloorPlanRoom): number {
  return (room.widthIn * room.lengthIn) / 144;
}

export function calcTotalAreaSqFt(plan: FloorPlanData): number {
  return plan.rooms.reduce((sum, r) => sum + calcRoomAreaSqFt(r), 0);
}

export function calcOuterBoundsIn(plan: FloorPlanData): {
  widthIn: number;
  lengthIn: number;
} {
  if (plan.outerWidthIn > 0 && plan.outerLengthIn > 0) {
    const maxRight = plan.rooms.reduce((m, r) => Math.max(m, r.xIn + r.widthIn), 0);
    const maxBottom = plan.rooms.reduce((m, r) => Math.max(m, r.yIn + r.lengthIn), 0);
    return {
      widthIn: Math.max(plan.outerWidthIn, maxRight),
      lengthIn: Math.max(plan.outerLengthIn, maxBottom),
    };
  }
  const widthIn = plan.rooms.reduce((m, r) => Math.max(m, r.xIn + r.widthIn), 120);
  const lengthIn = plan.rooms.reduce((m, r) => Math.max(m, r.yIn + r.lengthIn), 120);
  return { widthIn, lengthIn };
}

export function detectRoomOverlaps(rooms: FloorPlanRoom[]): Array<[string, string]> {
  const overlaps: Array<[string, string]> = [];
  const eps = 1; // 1 inch tolerance for touching walls
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const a = rooms[i];
      const b = rooms[j];
      const overlapX = a.xIn < b.xIn + b.widthIn - eps && a.xIn + a.widthIn > b.xIn + eps;
      const overlapY = a.yIn < b.yIn + b.lengthIn - eps && a.yIn + a.lengthIn > b.yIn + eps;
      if (overlapX && overlapY) {
        overlaps.push([a.id, b.id]);
      }
    }
  }
  return overlaps;
}

export function snapRoomPosition(
  movingRoom: FloorPlanRoom,
  rawX: number,
  rawY: number,
  otherRooms: FloorPlanRoom[],
  outerW: number,
  outerL: number,
  thresholdIn = 8,
): { xIn: number; yIn: number } {
  let xIn = Math.max(0, Math.min(outerW - movingRoom.widthIn, rawX));
  let yIn = Math.max(0, Math.min(outerL - movingRoom.lengthIn, rawY));

  const xCandidates = [0, outerW - movingRoom.widthIn];
  const yCandidates = [0, outerL - movingRoom.lengthIn];

  for (const r of otherRooms) {
    if (r.id === movingRoom.id) continue;
    xCandidates.push(r.xIn, r.xIn + r.widthIn, r.xIn - movingRoom.widthIn, r.xIn + r.widthIn - movingRoom.widthIn);
    yCandidates.push(r.yIn, r.yIn + r.lengthIn, r.yIn - movingRoom.lengthIn, r.yIn + r.lengthIn - movingRoom.lengthIn);
  }

  for (const cx of xCandidates) {
    if (Math.abs(xIn - cx) <= thresholdIn) {
      xIn = Math.max(0, Math.min(outerW - movingRoom.widthIn, cx));
      break;
    }
  }
  for (const cy of yCandidates) {
    if (Math.abs(yIn - cy) <= thresholdIn) {
      yIn = Math.max(0, Math.min(outerL - movingRoom.lengthIn, cy));
      break;
    }
  }

  return { xIn: Math.round(xIn), yIn: Math.round(yIn) };
}

export function validateDimension(
  feetRaw: string,
  inchesRaw: string,
  label: string,
): string | null {
  if (feetRaw.trim() === '' && inchesRaw.trim() === '') {
    return `${label} is required.`;
  }
  const ft = Number(feetRaw || 0);
  const inc = Number(inchesRaw || 0);
  if (Number.isNaN(ft) || Number.isNaN(inc)) {
    return `${label} must be a valid number.`;
  }
  if (ft < 0 || inc < 0) {
    return `${label} cannot be negative.`;
  }
  if (inc >= 12) {
    return `${label} inches must be between 0 and 11.`;
  }
  if (ft * 12 + inc <= 0) {
    return `${label} must be greater than zero.`;
  }
  return null;
}

export function validateOpeningOffset(
  feetRaw: string,
  inchesRaw: string,
  label: string,
): string | null {
  if (feetRaw.trim() === '' && inchesRaw.trim() === '') {
    return `${label} is required.`;
  }
  const ft = Number(feetRaw || 0);
  const inc = Number(inchesRaw || 0);
  if (Number.isNaN(ft) || Number.isNaN(inc) || ft < 0 || inc < 0 || inc >= 12) {
    return `${label} must be 0 or greater (inches 0–11).`;
  }
  return null;
}

/**
 * Sample North-facing 2BHK (North at bottom):
 * Kitchen 10'0" x 6'0", Bedroom 1 10'0" x 10'0", Hall 10'0" x 16'0",
 * Bedroom 2 10'0" x 8'0", Pooja 4'3" x 4'0", Toilet 4'3" x 5'6",
 * Portico 10'9" x 8'0". Outer house: 22'3" x 24'3".
 */
export function createSample2BHKFloorPlan(): FloorPlanData {
  const rooms: FloorPlanRoom[] = [
    {
      id: 'sr-bed1',
      type: 'Bedroom',
      name: 'Bedroom 1',
      widthIn: 120,
      lengthIn: 120,
      xIn: 0,
      yIn: 0,
    },
    {
      id: 'sr-kitchen',
      type: 'Kitchen',
      name: 'Kitchen',
      widthIn: 120,
      lengthIn: 72,
      xIn: 0,
      yIn: 120,
    },
    {
      id: 'sr-bed2',
      type: 'Bedroom',
      name: 'Bedroom 2',
      widthIn: 120,
      lengthIn: 96,
      xIn: 0,
      yIn: 192,
    },
    {
      id: 'sr-toilet',
      type: 'Toilet',
      name: 'Toilet',
      widthIn: 51,
      lengthIn: 66,
      xIn: 120,
      yIn: 0,
    },
    {
      id: 'sr-pooja',
      type: 'Pooja',
      name: 'Pooja',
      widthIn: 51,
      lengthIn: 48,
      xIn: 120,
      yIn: 66,
    },
    {
      id: 'sr-hall',
      type: 'Hall',
      name: 'Hall',
      widthIn: 120,
      lengthIn: 192,
      xIn: 171,
      yIn: 0,
    },
    {
      id: 'sr-portico',
      type: 'Portico',
      name: 'Portico',
      widthIn: 129,
      lengthIn: 96,
      xIn: 162,
      yIn: 195,
    },
  ];

  const openings: FloorPlanOpening[] = [
    { id: 'so-md', roomId: 'sr-hall', kind: 'MD', wall: 'bottom', offsetIn: 42, widthIn: 42 },
    { id: 'so-d1', roomId: 'sr-bed1', kind: 'D', wall: 'right', offsetIn: 72, widthIn: 36 },
    { id: 'so-d2', roomId: 'sr-bed2', kind: 'D', wall: 'right', offsetIn: 18, widthIn: 36 },
    { id: 'so-d3', roomId: 'sr-toilet', kind: 'D', wall: 'bottom', offsetIn: 12, widthIn: 30 },
    { id: 'so-w1', roomId: 'sr-hall', kind: 'W', wall: 'top', offsetIn: 30, widthIn: 60 },
    { id: 'so-w2', roomId: 'sr-kitchen', kind: 'W', wall: 'left', offsetIn: 18, widthIn: 48 },
    { id: 'so-w3', roomId: 'sr-bed2', kind: 'W', wall: 'bottom', offsetIn: 36, widthIn: 48 },
  ];

  return {
    outerWidthIn: 291, // 24'3"
    outerLengthIn: 291, // 24'3"
    facingDirection: 'North',
    northAt: 'bottom',
    rooms,
    openings,
  };
}

const ROOM_COLORS: Record<FloorPlanRoom['type'], string> = {
  Hall: '#0f766e',
  Bedroom: '#1e3a8a',
  Kitchen: '#b45309',
  Pooja: '#d97706',
  Toilet: '#475569',
  Portico: '#0B2545',
  Staircase: '#334155',
};

export function floorPlanToPlan2DLayout(
  plan: FloorPlanData,
  approved = false,
): Plan2DLayout {
  const bounds = calcOuterBoundsIn(plan);
  return {
    roomWidth: Math.round((bounds.widthIn / 12) * 10) / 10,
    roomLength: Math.round((bounds.lengthIn / 12) * 10) / 10,
    unit: 'ft',
    approved,
    openings: plan.openings.map((op) => {
      const room = plan.rooms.find((r) => r.id === op.roomId);
      const baseOffset =
        op.wall === 'top' || op.wall === 'bottom'
          ? (room?.xIn ?? 0) + op.offsetIn
          : (room?.yIn ?? 0) + op.offsetIn;
      return {
        id: op.id,
        type: op.kind === 'W' ? 'window' : 'door',
        wall: op.wall,
        offset: Math.round((baseOffset / 12) * 10) / 10,
        width: Math.round((op.widthIn / 12) * 10) / 10,
      };
    }),
    furniture: plan.rooms.map((r) => ({
      id: r.id,
      label: `${r.name} (${formatFeetInches(r.widthIn)}×${formatFeetInches(r.lengthIn)})`,
      x: Math.round((r.xIn / 12) * 10) / 10,
      y: Math.round((r.yIn / 12) * 10) / 10,
      w: Math.round((r.widthIn / 12) * 10) / 10,
      h: Math.round((r.lengthIn / 12) * 10) / 10,
      color: ROOM_COLORS[r.type],
    })),
  };
}
