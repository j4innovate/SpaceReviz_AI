import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { AlertTriangle, Compass } from 'lucide-react';
import type { FloorPlanData, FloorPlanRoom } from '../types';
import {
  calcOuterBoundsIn,
  calcRoomAreaSqFt,
  detectRoomOverlaps,
  formatFeetInches,
  inchesToMeters,
  snapRoomPosition,
} from '../utils/floorPlanUtils';

interface FloorPlan2DSvgProps {
  plan: FloorPlanData;
  interactive?: boolean;
  compact?: boolean;
  onMoveRoom?: (roomId: string, xIn: number, yIn: number) => void;
}

const ROOM_FILL: Record<FloorPlanRoom['type'], string> = {
  Hall: '#f0fdfa',
  Bedroom: '#eff6ff',
  Kitchen: '#fffbeb',
  Pooja: '#fef3c7',
  Toilet: '#f1f5f9',
  Portico: '#e2e8f0',
  Staircase: '#e2e8f0',
};

export function FloorPlan2DSvg({
  plan,
  interactive = false,
  compact = false,
  onMoveRoom,
}: FloorPlan2DSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragOffsetRef = useRef<{ dxIn: number; dyIn: number }>({ dxIn: 0, dyIn: 0 });

  const bounds = calcOuterBoundsIn(plan);
  const overlaps = detectRoomOverlaps(plan.rooms);
  const overlappingIds = new Set(overlaps.flat());

  // Scale: pixels per inch
  const pxPerIn = compact ? 1.15 : 1.85;
  const pad = compact ? 28 : 54;
  const drawW = bounds.widthIn * pxPerIn;
  const drawL = bounds.lengthIn * pxPerIn;
  const svgW = drawW + pad * 2;
  const svgH = drawL + pad * 2;

  const clientToInches = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { xIn: 0, yIn: 0 };
    const rect = svg.getBoundingClientRect();
    const scaleX = svgW / rect.width;
    const scaleY = svgH / rect.height;
    const svgX = (clientX - rect.left) * scaleX - pad;
    const svgY = (clientY - rect.top) * scaleY - pad;
    return { xIn: svgX / pxPerIn, yIn: svgY / pxPerIn };
  };

  const handleRoomPointerDown = (e: ReactPointerEvent, room: FloorPlanRoom) => {
    if (!interactive || !onMoveRoom) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const pt = clientToInches(e.clientX, e.clientY);
    dragOffsetRef.current = { dxIn: pt.xIn - room.xIn, dyIn: pt.yIn - room.yIn };
    setDraggingId(room.id);
  };

  const handlePointerMove = (e: ReactPointerEvent) => {
    if (!interactive || !draggingId || !onMoveRoom) return;
    const room = plan.rooms.find((r) => r.id === draggingId);
    if (!room) return;
    const pt = clientToInches(e.clientX, e.clientY);
    const snapped = snapRoomPosition(
      room,
      pt.xIn - dragOffsetRef.current.dxIn,
      pt.yIn - dragOffsetRef.current.dyIn,
      plan.rooms,
      bounds.widthIn,
      bounds.lengthIn,
    );
    onMoveRoom(room.id, snapped.xIn, snapped.yIn);
  };

  const handlePointerUp = () => {
    setDraggingId(null);
  };

  const northAngle =
    plan.northAt === 'top'
      ? 0
      : plan.northAt === 'right'
        ? 90
        : plan.northAt === 'bottom'
          ? 180
          : 270;

  return (
    <div className="space-y-2">
      {!compact && overlaps.length > 0 && (
        <div className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-300 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            <strong>Overlap detected:</strong> {overlaps.length} room pair(s) overlap. Drag rooms to
            adjust positions.
          </span>
        </div>
      )}

      <div className="relative bg-white rounded-lg border border-slate-200 p-2 flex justify-center overflow-x-auto">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${svgW} ${svgH}`}
          className={`max-w-full h-auto ${compact ? 'max-h-44' : 'max-h-[460px]'} select-none`}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          role="img"
          aria-label="2D architectural floor plan"
        >
          {/* Outer Dimension Lines (Top & Left) */}
          {!compact && (
            <g fill="#0B2545" fontSize="11" fontWeight="600">
              {/* Top width dimension */}
              <line
                x1={pad}
                y1={pad - 20}
                x2={pad + drawW}
                y2={pad - 20}
                stroke="#64748b"
                strokeWidth={1.2}
              />
              <line x1={pad} y1={pad - 26} x2={pad} y2={pad - 14} stroke="#64748b" strokeWidth={1.2} />
              <line
                x1={pad + drawW}
                y1={pad - 26}
                x2={pad + drawW}
                y2={pad - 14}
                stroke="#64748b"
                strokeWidth={1.2}
              />
              <text x={pad + drawW / 2} y={pad - 26} textAnchor="middle">
                {formatFeetInches(bounds.widthIn)} ({inchesToMeters(bounds.widthIn)})
              </text>

              {/* Left length dimension */}
              <line
                x1={pad - 20}
                y1={pad}
                x2={pad - 20}
                y2={pad + drawL}
                stroke="#64748b"
                strokeWidth={1.2}
              />
              <line x1={pad - 26} y1={pad} x2={pad - 14} y2={pad} stroke="#64748b" strokeWidth={1.2} />
              <line
                x1={pad - 26}
                y1={pad + drawL}
                x2={pad - 14}
                y2={pad + drawL}
                stroke="#64748b"
                strokeWidth={1.2}
              />
              <text
                x={pad - 28}
                y={pad + drawL / 2}
                textAnchor="middle"
                transform={`rotate(-90 ${pad - 28} ${pad + drawL / 2})`}
              >
                {formatFeetInches(bounds.lengthIn)} ({inchesToMeters(bounds.lengthIn)})
              </text>
            </g>
          )}

          {/* Outer house boundary */}
          <rect
            x={pad}
            y={pad}
            width={drawW}
            height={drawL}
            fill="#f8fafc"
            stroke="#0B2545"
            strokeWidth={compact ? 3 : 4}
          />

          {/* Rooms */}
          {plan.rooms.map((room) => {
            const rx = pad + room.xIn * pxPerIn;
            const ry = pad + room.yIn * pxPerIn;
            const rw = room.widthIn * pxPerIn;
            const rl = room.lengthIn * pxPerIn;
            const isOverlapping = overlappingIds.has(room.id);
            const area = calcRoomAreaSqFt(room);

            return (
              <g
                key={room.id}
                onPointerDown={(e) => handleRoomPointerDown(e, room)}
                className={interactive ? 'cursor-move' : undefined}
              >
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rl}
                  fill={isOverlapping ? '#fee2e2' : ROOM_FILL[room.type]}
                  stroke={isOverlapping ? '#dc2626' : '#0B2545'}
                  strokeWidth={draggingId === room.id ? 3 : 2}
                />

                {!compact && (
                  <>
                    <text
                      x={rx + rw / 2}
                      y={ry + rl / 2 - 6}
                      textAnchor="middle"
                      fontSize={rw < 100 ? '9' : '11'}
                      fontWeight="700"
                      fill="#0B2545"
                    >
                      {room.name}
                    </text>
                    <text
                      x={rx + rw / 2}
                      y={ry + rl / 2 + 7}
                      textAnchor="middle"
                      fontSize={rw < 100 ? '8' : '10'}
                      fill="#334155"
                    >
                      {formatFeetInches(room.widthIn)} × {formatFeetInches(room.lengthIn)}
                    </text>
                    {rl > 75 && (
                      <text
                        x={rx + rw / 2}
                        y={ry + rl / 2 + 19}
                        textAnchor="middle"
                        fontSize="8.5"
                        fill="#009E88"
                        fontWeight="600"
                      >
                        {area.toFixed(1)} sq.ft
                      </text>
                    )}
                  </>
                )}
              </g>
            );
          })}

          {/* Doors (D, MD) & Windows (W) */}
          {plan.openings.map((op) => {
            const room = plan.rooms.find((r) => r.id === op.roomId);
            if (!room) return null;
            const rx = pad + room.xIn * pxPerIn;
            const ry = pad + room.yIn * pxPerIn;
            const rw = room.widthIn * pxPerIn;
            const rl = room.lengthIn * pxPerIn;
            const ow = op.widthIn * pxPerIn;
            const off = op.offsetIn * pxPerIn;

            const isWindow = op.kind === 'W';
            const color = isWindow ? '#0284c7' : op.kind === 'MD' ? '#b45309' : '#0f766e';

            let x1 = rx;
            let y1 = ry;
            let x2 = rx;
            let y2 = ry;
            let lx = rx;
            let ly = ry;

            if (op.wall === 'top') {
              x1 = rx + off;
              y1 = ry;
              x2 = x1 + ow;
              y2 = ry;
              lx = x1 + ow / 2;
              ly = ry - 5;
            } else if (op.wall === 'bottom') {
              x1 = rx + off;
              y1 = ry + rl;
              x2 = x1 + ow;
              y2 = ry + rl;
              lx = x1 + ow / 2;
              ly = ry + rl + 12;
            } else if (op.wall === 'left') {
              x1 = rx;
              y1 = ry + off;
              x2 = rx;
              y2 = y1 + ow;
              lx = rx - 10;
              ly = y1 + ow / 2;
            } else {
              x1 = rx + rw;
              y1 = ry + off;
              x2 = rx + rw;
              y2 = y1 + ow;
              lx = rx + rw + 10;
              ly = y1 + ow / 2;
            }

            return (
              <g key={op.id}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={5} />
                {!compact && !isWindow && (
                  <path
                    d={
                      op.wall === 'bottom' || op.wall === 'top'
                        ? `M ${x1} ${y1} Q ${x1} ${y1 - ow * 0.65} ${x2} ${y2}`
                        : `M ${x1} ${y1} Q ${x1 + ow * 0.65} ${y1} ${x2} ${y2}`
                    }
                    fill="none"
                    stroke={color}
                    strokeWidth={1.2}
                    strokeDasharray="3 2"
                  />
                )}
                {!compact && (
                  <text
                    x={lx}
                    y={ly}
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight="700"
                    fill={color}
                  >
                    {op.kind}
                  </text>
                )}
              </g>
            );
          })}

          {/* Compass Rose (Bottom-right corner) */}
          {!compact && (
            <g transform={`translate(${svgW - 30}, ${svgH - 30})`}>
              <circle r={18} fill="#ffffff" stroke="#cbd5e1" strokeWidth={1.5} />
              <g transform={`rotate(${northAngle})`}>
                <polygon points="0,-13 4,-2 -4,-2" fill="#dc2626" />
                <polygon points="0,13 4,2 -4,2" fill="#64748b" />
              </g>
              <text
                y={plan.northAt === 'bottom' ? 25 : -21}
                textAnchor="middle"
                fontSize="9"
                fontWeight="700"
                fill="#0B2545"
              >
                N
              </text>
            </g>
          )}
        </svg>

        {!compact && (
          <div className="absolute top-2 right-2 inline-flex items-center gap-1 bg-white/90 border border-slate-200 rounded-md px-2 py-1 text-[11px] font-semibold text-brand-navy">
            <Compass className="w-3.5 h-3.5 text-brand-teal-dark" />
            Facing: {plan.facingDirection}
          </div>
        )}
      </div>
    </div>
  );
}
