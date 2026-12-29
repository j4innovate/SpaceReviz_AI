import { useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeLabel?: string;
  afterLabel?: string;
}

export function BeforeAfterSlider({
  beforeUrl,
  afterUrl,
  beforeLabel = 'Original Empty Room',
  afterLabel = 'AI Concept',
}: BeforeAfterSliderProps) {
  const [position, setPosition] = useState(55);
  const [fullscreen, setFullscreen] = useState(false);

  const containerClass = fullscreen
    ? 'fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center p-4'
    : 'relative w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100';

  return (
    <div className={containerClass}>
      <div className={`relative w-full ${fullscreen ? 'max-w-5xl aspect-video' : 'aspect-[16/10]'} select-none overflow-hidden rounded-lg`}>
        {/* After image (full base) */}
        <img
          src={afterUrl}
          alt={afterLabel}
          className="absolute inset-0 w-full h-full object-cover"
          draggable={false}
        />

        {/* Before image (clipped) */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          <img
            src={beforeUrl}
            alt={beforeLabel}
            className="w-full h-full object-cover"
            draggable={false}
          />
        </div>

        {/* Divider line */}
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-white shadow-md pointer-events-none"
          style={{ left: `${position}%` }}
        >
          <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-brand-navy text-white border-2 border-white flex items-center justify-center text-xs font-bold shadow">
            ↔
          </div>
        </div>

        {/* Labels */}
        <span className="absolute top-3 left-3 bg-black/65 text-white text-xs font-medium px-2.5 py-1 rounded">
          {beforeLabel}
        </span>
        <span className="absolute top-3 right-12 bg-brand-navy/85 text-brand-teal text-xs font-semibold px-2.5 py-1 rounded">
          {afterLabel}
        </span>

        {/* Fullscreen toggle */}
        <button
          type="button"
          onClick={() => setFullscreen((v) => !v)}
          aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}
          className="absolute top-3 right-3 p-1.5 rounded bg-black/65 text-white hover:bg-black/85"
        >
          {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>

        {/* Accessible range slider overlay */}
        <input
          type="range"
          min={0}
          max={100}
          value={position}
          aria-label="Before and after comparison slider"
          onChange={(e) => setPosition(Number(e.target.value))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
        />
      </div>
    </div>
  );
}
