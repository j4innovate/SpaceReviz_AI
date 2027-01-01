import { CheckCircle2 } from 'lucide-react';
import { FloorPlan2DSvg } from './FloorPlan2DSvg';
import {
  calcOuterBoundsIn,
  calcTotalAreaSqFt,
  formatFeetInches,
  inchesToMeters,
} from '../utils/floorPlanUtils';
import type { FloorPlanData, Plan2DLayout } from '../types';

interface Plan2DViewerProps {
  plan: Plan2DLayout;
  floorPlan?: FloorPlanData;
  onApprove: () => void;
}

export function Plan2DViewer({ plan, floorPlan, onApprove }: Plan2DViewerProps) {
  const scale = 28;
  const pad = 32;
  const svgW = plan.roomWidth * scale + pad * 2;
  const svgH = plan.roomLength * scale + pad * 2;

  const bounds = floorPlan ? calcOuterBoundsIn(floorPlan) : null;
  const totalArea = floorPlan ? calcTotalAreaSqFt(floorPlan) : null;

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold text-brand-navy text-sm">
            {floorPlan && bounds ? (
              <>
                2D Floor Plan ({formatFeetInches(bounds.widthIn)} ×{' '}
                {formatFeetInches(bounds.lengthIn)} · {inchesToMeters(bounds.widthIn)} ×{' '}
                {inchesToMeters(bounds.lengthIn)} · {totalArea?.toFixed(1)} sq.ft)
              </>
            ) : (
              <>
                2D Layout Plan ({plan.roomWidth} × {plan.roomLength} {plan.unit})
              </>
            )}
          </h3>
          <p className="text-xs text-slate-500">
            Verify rooms, doors (D/MD), windows (W), and orientation before starting 3D rendering.
          </p>
        </div>

        {plan.approved ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-full">
            <CheckCircle2 className="w-4 h-4" />
            2D Plan Approved
          </span>
        ) : (
          <button
            type="button"
            onClick={onApprove}
            className="inline-flex items-center gap-1.5 bg-brand-teal hover:bg-brand-teal-dark text-brand-navy text-xs font-semibold px-3.5 py-2 rounded-lg transition-colors"
          >
            <CheckCircle2 className="w-4 h-4" />
            Approve 2D Plan
          </button>
        )}
      </div>

      {floorPlan ? (
        <FloorPlan2DSvg plan={floorPlan} />
      ) : (
        <div className="overflow-x-auto bg-slate-50 rounded-lg border border-slate-200 p-3 flex justify-center">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="max-w-full h-auto max-h-80"
            role="img"
            aria-label="2D room furniture layout"
          >
            {/* Room boundary */}
            <rect
              x={pad}
              y={pad}
              width={plan.roomWidth * scale}
              height={plan.roomLength * scale}
              fill="#ffffff"
              stroke="#0B2545"
              strokeWidth={4}
            />

            {/* Openings */}
            {plan.openings.map((op) => {
              const isWindow = op.type === 'window';
              const color = isWindow ? '#38bdf8' : '#f59e0b';
              if (op.wall === 'top') {
                return (
                  <g key={op.id}>
                    <rect
                      x={pad + op.offset * scale}
                      y={pad - 4}
                      width={op.width * scale}
                      height={8}
                      fill={color}
                    />
                    <text
                      x={pad + (op.offset + op.width / 2) * scale}
                      y={pad - 10}
                      fontSize="10"
                      textAnchor="middle"
                      fill="#334155"
                    >
                      {op.type}
                    </text>
                  </g>
                );
              }
              return (
                <g key={op.id}>
                  <rect
                    x={pad + plan.roomWidth * scale - 4}
                    y={pad + op.offset * scale}
                    width={8}
                    height={op.width * scale}
                    fill={color}
                  />
                  <text
                    x={pad + plan.roomWidth * scale + 14}
                    y={pad + (op.offset + op.width / 2) * scale}
                    fontSize="10"
                    fill="#334155"
                  >
                    {op.type}
                  </text>
                </g>
              );
            })}

            {/* Furniture */}
            {plan.furniture.map((item) => (
              <g key={item.id}>
                <rect
                  x={pad + item.x * scale}
                  y={pad + item.y * scale}
                  width={item.w * scale}
                  height={item.h * scale}
                  rx={4}
                  fill={item.color}
                  fillOpacity={0.85}
                />
                <text
                  x={pad + (item.x + item.w / 2) * scale}
                  y={pad + (item.y + item.h / 2) * scale + 3}
                  fontSize="10"
                  fontWeight="600"
                  textAnchor="middle"
                  fill="#ffffff"
                >
                  {item.label}
                </text>
              </g>
            ))}
          </svg>
        </div>
      )}
    </div>
  );
}
