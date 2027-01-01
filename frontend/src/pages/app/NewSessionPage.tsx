import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Sparkles } from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import { CATEGORY_PRESETS, MVP_SPACE_CATEGORIES } from '../../utils/constants';
import { getDefaultDesignSettings } from '../../utils/parseDesignCommand';
import { calcTotalAreaSqFt, floorPlanToPlan2DLayout } from '../../utils/floorPlanUtils';
import type { Session, SpaceCategory } from '../../types';

export function NewSessionPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { rooms, projects, createSession } = useAppData();

  const initialRoomId = searchParams.get('roomId') || rooms[0]?.id || '';
  const paramCategory = searchParams.get('category') as SpaceCategory | null;
  const initialCategory: SpaceCategory =
    paramCategory && paramCategory in CATEGORY_PRESETS ? paramCategory : 'living_room';
  const initialPreset = CATEGORY_PRESETS[initialCategory];

  const [roomId, setRoomId] = useState(initialRoomId);
  const [useCategory, setUseCategory] = useState<SpaceCategory>(initialCategory);
  const [language, setLanguage] = useState<'en' | 'hi' | 'gu'>('gu');
  const [style, setStyle] = useState(initialPreset.style);
  const [palette, setPalette] = useState(initialPreset.palette);
  const [mustHaves, setMustHaves] = useState(initialPreset.mustHaves);
  const [exclusions, setExclusions] = useState(initialPreset.exclusions);
  const [budget, setBudget] = useState('₹4L–₹6L (design direction only)');
  const [fixedConfirmed, setFixedConfirmed] = useState(true);

  const handleCategoryChange = (nextCat: SpaceCategory) => {
    setUseCategory(nextCat);
    const preset = CATEGORY_PRESETS[nextCat];
    setStyle(preset.style);
    setPalette(preset.palette);
    setMustHaves(preset.mustHaves);
    setExclusions(preset.exclusions);
  };

  const selectedRoom = rooms.find((r) => r.id === roomId) ?? rooms[0];
  const selectedProject = projects.find((p) => p.id === selectedRoom?.projectId);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedRoom || !fixedConfirmed) return;

    const id = `sess-${Date.now()}`;
    const newSession: Session = {
      id,
      projectId: selectedRoom.projectId,
      roomId: selectedRoom.id,
      title: `${selectedRoom.unitRef} — ${selectedRoom.name}`,
      status: 'ready',
      updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      brief: {
        spaceId: selectedRoom.id,
        useCategory,
        language,
        style,
        palette,
        mustHaves: mustHaves
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        exclusions: exclusions
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        budgetPreference: budget,
        fixedFeaturesConfirmed: fixedConfirmed,
      },
      designSettings: getDefaultDesignSettings(useCategory),
      messages: [
        {
          id: `msg-${Date.now()}`,
          sender: 'agent',
          text:
            language === 'gu'
              ? `${selectedRoom.unitRef} (${selectedRoom.length}×${selectedRoom.width} ${selectedRoom.unit}) માટે બ્રીફ તૈયાર છે. 2D પ્લાન ચેક કરીને અપ્રૂવ કરો.`
              : `Brief ready for ${selectedRoom.unitRef} (${selectedRoom.length}×${selectedRoom.width} ${selectedRoom.unit}). Please review and approve the 2D plan to generate your concept.`,
          timestamp: 'Just now',
        },
      ],
      plan2D: selectedRoom.floorPlan
        ? floorPlanToPlan2DLayout(selectedRoom.floorPlan, false)
        : {
            roomWidth: selectedRoom.length,
            roomLength: selectedRoom.width,
            unit: selectedRoom.unit,
            approved: false,
            openings: [
              { id: 'op-1', type: 'window', wall: 'top', offset: 3, width: 5 },
              { id: 'op-2', type: 'door', wall: 'right', offset: 2, width: 3.5 },
            ],
            furniture: CATEGORY_PRESETS[useCategory].defaultFurniture,
          },
      floorPlan: selectedRoom.floorPlan,
      versions: [],
    };

    createSession(newSession);
    navigate(`/sessions/${id}`);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-brand-navy">New Visualization Session</h1>
        <p className="text-sm text-slate-600">
          Select a room, confirm fixed doors/windows, and enter the customer's design brief.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-5"
      >
        {/* Room & Category */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Room / Unit
            </label>
            <select
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.unitRef} — {r.name} (
                  {r.floorPlan
                    ? `${calcTotalAreaSqFt(r.floorPlan).toFixed(0)} sq.ft, ${r.floorPlan.rooms.length} rooms`
                    : `${r.length}×${r.width} ${r.unit}`}
                  )
                </option>
              ))}
            </select>
            {selectedProject && (
              <p className="text-xs text-slate-500 mt-1">Project: {selectedProject.name}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Use Category (MVP)
            </label>
            <select
              value={useCategory}
              onChange={(e) => handleCategoryChange(e.target.value as SpaceCategory)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              {MVP_SPACE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-amber-700 mt-1">
              {CATEGORY_PRESETS[useCategory].boundaryNote}
            </p>
          </div>
        </div>

        {/* Language & Style */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Conversation Language
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as 'en' | 'hi' | 'gu')}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="gu">Gujarati (ગુજરાતી)</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="en">English</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Preferred Style
            </label>
            <input
              required
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Colour Palette & Mood
          </label>
          <input
            required
            value={palette}
            onChange={(e) => setPalette(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Must-Have Items (comma separated)
          </label>
          <input
            required
            value={mustHaves}
            onChange={(e) => setMustHaves(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Things to Avoid
            </label>
            <input
              value={exclusions}
              onChange={(e) => setExclusions(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Budget Band (Direction only, not quotation)
            </label>
            <input
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        {/* Fixed features confirmation */}
        <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={fixedConfirmed}
            onChange={(e) => setFixedConfirmed(e.target.checked)}
            className="mt-1 rounded text-brand-teal"
          />
          <span className="text-xs text-slate-700">
            <strong>Confirm Fixed Features:</strong> Visible doors, windows, columns, ceiling, and
            floor boundaries must remain preserved in all generated concepts.
          </span>
        </label>

        <button
          type="submit"
          disabled={!fixedConfirmed}
          className="w-full inline-flex items-center justify-center gap-2 bg-brand-teal hover:bg-brand-teal-dark disabled:opacity-50 text-brand-navy font-semibold py-2.5 rounded-lg transition-colors"
        >
          <Sparkles className="w-4 h-4" />
          <span>Open Session Workspace</span>
          <CheckCircle2 className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
