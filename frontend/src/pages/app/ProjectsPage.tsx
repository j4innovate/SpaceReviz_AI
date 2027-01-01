import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Plus,
  Ruler,
  ArrowRight,
  Trash2,
  Sparkles,
  DoorOpen,
  LayoutGrid,
  AlertCircle,
} from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import { FloorPlan2DSvg } from '../../components/FloorPlan2DSvg';
import {
  calcOuterBoundsIn,
  calcRoomAreaSqFt,
  calcTotalAreaSqFt,
  createSample2BHKFloorPlan,
  feetInchesToInches,
  formatFeetInches,
  inchesToMeters,
  validateDimension,
  validateOpeningOffset,
} from '../../utils/floorPlanUtils';
import type {
  FacingDirection,
  FloorPlanData,
  FloorPlanOpening,
  FloorPlanRoom,
  FloorPlanRoomType,
  OpeningKind,
  SpaceCategory,
  WallSide,
} from '../../types';

const ROOM_TYPES: FloorPlanRoomType[] = [
  'Hall',
  'Bedroom',
  'Kitchen',
  'Pooja',
  'Toilet',
  'Portico',
  'Staircase',
];

const FACING_TO_NORTH_AT: Record<FacingDirection, WallSide> = {
  North: 'bottom',
  South: 'top',
  East: 'left',
  West: 'right',
};

function createEmptyFloorPlan(): FloorPlanData {
  return {
    outerWidthIn: 0,
    outerLengthIn: 0,
    facingDirection: 'North',
    northAt: 'bottom',
    rooms: [],
    openings: [],
  };
}

export function ProjectsPage() {
  const { projects, rooms, addProject, addRoom } = useAppData();
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id ?? '');

  // New project form
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [projName, setProjName] = useState('');
  const [projType, setProjType] = useState<'residential' | 'commercial'>('residential');
  const [projLocation, setProjLocation] = useState('');

  // Floor plan builder state
  const [showRoomForm, setShowRoomForm] = useState(false);
  const [unitRef, setUnitRef] = useState('Flat 402');
  const [planName, setPlanName] = useState('2BHK Floor Plan');
  const [roomCategory, setRoomCategory] = useState<SpaceCategory>('living_room');
  const [ceilingHeightFt, setCeilingHeightFt] = useState('10');
  const [captureNotes, setCaptureNotes] = useState('');

  const [outerWFt, setOuterWFt] = useState('');
  const [outerWIn, setOuterWIn] = useState('');
  const [outerLFt, setOuterLFt] = useState('');
  const [outerLIn, setOuterLIn] = useState('');

  const [floorPlan, setFloorPlan] = useState<FloorPlanData>(createEmptyFloorPlan);

  // Add room sub-form
  const [newRoomType, setNewRoomType] = useState<FloorPlanRoomType>('Hall');
  const [newRoomName, setNewRoomName] = useState('Hall');
  const [newRoomWFt, setNewRoomWFt] = useState('10');
  const [newRoomWIn, setNewRoomWIn] = useState('0');
  const [newRoomLFt, setNewRoomLFt] = useState('16');
  const [newRoomLIn, setNewRoomLIn] = useState('0');
  const [roomError, setRoomError] = useState<string | null>(null);

  // Add opening sub-form
  const [openRoomId, setOpenRoomId] = useState('');
  const [openKind, setOpenKind] = useState<OpeningKind>('D');
  const [openWall, setOpenWall] = useState<WallSide>('bottom');
  const [openOffFt, setOpenOffFt] = useState('2');
  const [openOffIn, setOpenOffIn] = useState('0');
  const [openWFt, setOpenWFt] = useState('3');
  const [openWIn, setOpenWIn] = useState('0');
  const [openError, setOpenError] = useState<string | null>(null);

  const [formError, setFormError] = useState<string | null>(null);

  const activeProject = projects.find((p) => p.id === selectedProjectId) ?? projects[0];
  const projectRooms = rooms.filter((r) => r.projectId === activeProject?.id);

  const handleCreateProject = (e: FormEvent) => {
    e.preventDefault();
    if (!projName.trim()) return;
    const created = addProject({
      name: projName.trim(),
      buildingType: projType,
      locationLabel: projLocation.trim() || 'Ahmedabad',
      unitCount: 1,
    });
    setSelectedProjectId(created.id);
    setProjName('');
    setProjLocation('');
    setShowProjectForm(false);
  };

  const handleLoadSamplePlan = () => {
    const sample = createSample2BHKFloorPlan();
    setFloorPlan(sample);
    setPlanName('North-Facing 2BHK');
    setOuterWFt(String(Math.floor(sample.outerWidthIn / 12)));
    setOuterWIn(String(sample.outerWidthIn % 12));
    setOuterLFt(String(Math.floor(sample.outerLengthIn / 12)));
    setOuterLIn(String(sample.outerLengthIn % 12));
    setOpenRoomId(sample.rooms[0]?.id ?? '');
    setRoomError(null);
    setOpenError(null);
    setFormError(null);
  };

  const handleFacingChange = (dir: FacingDirection) => {
    setFloorPlan((prev) => ({
      ...prev,
      facingDirection: dir,
      northAt: FACING_TO_NORTH_AT[dir],
    }));
  };

  const handleOuterDimensionChange = (
    wFt: string,
    wIn: string,
    lFt: string,
    lIn: string,
  ) => {
    setOuterWFt(wFt);
    setOuterWIn(wIn);
    setOuterLFt(lFt);
    setOuterLIn(lIn);

    const wVal = feetInchesToInches(Number(wFt || 0), Number(wIn || 0));
    const lVal = feetInchesToInches(Number(lFt || 0), Number(lIn || 0));
    setFloorPlan((prev) => ({
      ...prev,
      outerWidthIn: wVal > 0 ? wVal : 0,
      outerLengthIn: lVal > 0 ? lVal : 0,
    }));
  };

  const handleAddRoomItem = () => {
    if (!newRoomName.trim()) {
      setRoomError('Room name is required.');
      return;
    }
    const wErr = validateDimension(newRoomWFt, newRoomWIn, 'Room width');
    if (wErr) {
      setRoomError(wErr);
      return;
    }
    const lErr = validateDimension(newRoomLFt, newRoomLIn, 'Room length');
    if (lErr) {
      setRoomError(lErr);
      return;
    }

    const widthIn = feetInchesToInches(Number(newRoomWFt || 0), Number(newRoomWIn || 0));
    const lengthIn = feetInchesToInches(Number(newRoomLFt || 0), Number(newRoomLIn || 0));

    // Place next to existing rooms to avoid initial stacking
    const nextX = floorPlan.rooms.reduce((maxX, r) => Math.max(maxX, r.xIn + r.widthIn), 0);
    const useNewRow = floorPlan.outerWidthIn > 0 && nextX + widthIn > floorPlan.outerWidthIn;
    const xIn = useNewRow ? 0 : nextX;
    const yIn = useNewRow
      ? floorPlan.rooms.reduce((maxY, r) => Math.max(maxY, r.yIn + r.lengthIn), 0)
      : 0;

    const created: FloorPlanRoom = {
      id: `rm-${Date.now()}`,
      type: newRoomType,
      name: newRoomName.trim(),
      widthIn,
      lengthIn,
      xIn,
      yIn,
    };

    setFloorPlan((prev) => ({ ...prev, rooms: [...prev.rooms, created] }));
    if (!openRoomId) setOpenRoomId(created.id);
    setRoomError(null);
    setFormError(null);
  };

  const handleRemoveRoomItem = (roomId: string) => {
    setFloorPlan((prev) => ({
      ...prev,
      rooms: prev.rooms.filter((r) => r.id !== roomId),
      openings: prev.openings.filter((o) => o.roomId !== roomId),
    }));
  };

  const handleAddOpeningItem = () => {
    const targetId = openRoomId || floorPlan.rooms[0]?.id;
    if (!targetId) {
      setOpenError('Add at least one room before adding doors or windows.');
      return;
    }
    const offErr = validateOpeningOffset(openOffFt, openOffIn, 'Distance from corner');
    if (offErr) {
      setOpenError(offErr);
      return;
    }
    const wErr = validateDimension(openWFt, openWIn, 'Opening width');
    if (wErr) {
      setOpenError(wErr);
      return;
    }

    const offsetIn = feetInchesToInches(Number(openOffFt || 0), Number(openOffIn || 0));
    const widthIn = feetInchesToInches(Number(openWFt || 0), Number(openWIn || 0));

    const opening: FloorPlanOpening = {
      id: `op-${Date.now()}`,
      roomId: targetId,
      kind: openKind,
      wall: openWall,
      offsetIn,
      widthIn,
    };

    setFloorPlan((prev) => ({ ...prev, openings: [...prev.openings, opening] }));
    setOpenError(null);
  };

  const handleRemoveOpeningItem = (openingId: string) => {
    setFloorPlan((prev) => ({
      ...prev,
      openings: prev.openings.filter((o) => o.id !== openingId),
    }));
  };

  const handleMoveRoom = (roomId: string, xIn: number, yIn: number) => {
    setFloorPlan((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) => (r.id === roomId ? { ...r, xIn, yIn } : r)),
    }));
  };

  const handleSaveFloorPlanUnit = (e: FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    if (!unitRef.trim() || !planName.trim()) {
      setFormError('Unit reference and plan name are required.');
      return;
    }
    if (floorPlan.rooms.length === 0) {
      setFormError('Please add at least one room or load the sample plan.');
      return;
    }
    const heightFt = Number(ceilingHeightFt);
    if (Number.isNaN(heightFt) || heightFt <= 0) {
      setFormError('Ceiling height must be greater than zero.');
      return;
    }

    if (outerWFt || outerWIn) {
      const wErr = validateDimension(outerWFt, outerWIn, 'Outer house width');
      if (wErr) {
        setFormError(wErr);
        return;
      }
    }
    if (outerLFt || outerLIn) {
      const lErr = validateDimension(outerLFt, outerLIn, 'Outer house length');
      if (lErr) {
        setFormError(lErr);
        return;
      }
    }

    const bounds = calcOuterBoundsIn(floorPlan);
    const finalizedPlan: FloorPlanData = {
      ...floorPlan,
      outerWidthIn: floorPlan.outerWidthIn > 0 ? floorPlan.outerWidthIn : bounds.widthIn,
      outerLengthIn: floorPlan.outerLengthIn > 0 ? floorPlan.outerLengthIn : bounds.lengthIn,
    };

    addRoom({
      projectId: activeProject.id,
      unitRef: unitRef.trim(),
      name: planName.trim(),
      roomType: roomCategory,
      width: Math.round((bounds.widthIn / 12) * 100) / 100,
      length: Math.round((bounds.lengthIn / 12) * 100) / 100,
      height: heightFt,
      unit: 'ft',
      floorPlan: finalizedPlan,
      captureNotes: captureNotes.trim() || undefined,
    });

    setShowRoomForm(false);
    setFloorPlan(createEmptyFloorPlan());
    setOuterWFt('');
    setOuterWIn('');
    setOuterLFt('');
    setOuterLIn('');
    setCaptureNotes('');
    setFormError(null);
  };

  const totalAreaSqFt = calcTotalAreaSqFt(floorPlan);
  const currentBounds = calcOuterBoundsIn(floorPlan);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy">Project &amp; Floor Plan Library</h1>
          <p className="text-sm text-slate-600">
            Measurement-based floor plans, room layouts, doors, windows, and orientation per unit.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowProjectForm((v) => !v)}
          className="inline-flex items-center gap-2 bg-brand-navy text-white text-sm font-semibold px-4 py-2.5 rounded-lg hover:bg-slate-800"
        >
          <Plus className="w-4 h-4" />
          New Project
        </button>
      </div>

      {showProjectForm && (
        <form
          onSubmit={handleCreateProject}
          className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Project Name</label>
            <input
              required
              value={projName}
              onChange={(e) => setProjName(e.target.value)}
              placeholder="e.g. Emerald Heights"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Building Type</label>
            <select
              value={projType}
              onChange={(e) => setProjType(e.target.value as 'residential' | 'commercial')}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="residential">Residential</option>
              <option value="commercial">Commercial</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Location</label>
            <input
              value={projLocation}
              onChange={(e) => setProjLocation(e.target.value)}
              placeholder="e.g. Bopal, Ahmedabad"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="bg-brand-teal text-brand-navy font-semibold text-sm px-4 py-2 rounded-lg hover:bg-brand-teal-dark"
          >
            Save Project
          </button>
        </form>
      )}

      {/* Project Tabs */}
      <div className="flex flex-wrap gap-2">
        {projects.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setSelectedProjectId(p.id)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium border transition-colors ${
              activeProject?.id === p.id
                ? 'bg-brand-navy text-white border-brand-navy'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Building2 className="w-4 h-4" />
            {p.name}
          </button>
        ))}
      </div>

      {/* Units & Floor Plans */}
      {activeProject && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-brand-navy">
              Units &amp; Floor Plans — {activeProject.name}
            </h2>
            <button
              type="button"
              onClick={() => setShowRoomForm((v) => !v)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-teal-dark hover:underline"
            >
              <Plus className="w-4 h-4" />
              {showRoomForm ? 'Close Builder' : 'Add Floor Plan'}
            </button>
          </div>

          {showRoomForm && (
            <form
              onSubmit={handleSaveFloorPlanUnit}
              className="bg-white rounded-xl border border-slate-200 p-5 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-bold text-brand-navy">
                    Measurement-Based Floor Plan Builder
                  </h3>
                  <p className="text-xs text-slate-500">
                    Enter rooms in feet &amp; inches, place doors/windows, and drag rooms to align walls.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleLoadSamplePlan}
                  className="inline-flex items-center gap-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-semibold px-3 py-2 rounded-lg"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  Load sample plan
                </button>
              </div>

              {/* Unit Metadata & Outer Bounds */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Unit Ref</label>
                  <input
                    required
                    value={unitRef}
                    onChange={(e) => setUnitRef(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Plan Name</label>
                  <input
                    required
                    value={planName}
                    onChange={(e) => setPlanName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
                  <select
                    value={roomCategory}
                    onChange={(e) => setRoomCategory(e.target.value as SpaceCategory)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="living_room">Residential / Living</option>
                    <option value="office">Simple Office</option>
                    <option value="cafe">Café</option>
                    <option value="retail">Retail / Showroom</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Facing Direction
                  </label>
                  <select
                    value={floorPlan.facingDirection}
                    onChange={(e) => handleFacingChange(e.target.value as FacingDirection)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="North">North (N at bottom)</option>
                    <option value="South">South (N at top)</option>
                    <option value="East">East (N at left)</option>
                    <option value="West">West (N at right)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Ceiling Height (ft)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={ceilingHeightFt}
                    onChange={(e) => setCeilingHeightFt(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Optional Outer House Dimensions */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 rounded-lg p-3 border border-slate-200">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Outer House Width (ft / in)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min="0"
                      placeholder="ft"
                      value={outerWFt}
                      onChange={(e) =>
                        handleOuterDimensionChange(e.target.value, outerWIn, outerLFt, outerLIn)
                      }
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                    />
                    <input
                      type="number"
                      min="0"
                      max="11"
                      placeholder="in"
                      value={outerWIn}
                      onChange={(e) =>
                        handleOuterDimensionChange(outerWFt, e.target.value, outerLFt, outerLIn)
                      }
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Outer House Length (ft / in)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min="0"
                      placeholder="ft"
                      value={outerLFt}
                      onChange={(e) =>
                        handleOuterDimensionChange(outerWFt, outerWIn, e.target.value, outerLIn)
                      }
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                    />
                    <input
                      type="number"
                      min="0"
                      max="11"
                      placeholder="in"
                      value={outerLIn}
                      onChange={(e) =>
                        handleOuterDimensionChange(outerWFt, outerWIn, outerLFt, e.target.value)
                      }
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
                  <input
                    value={captureNotes}
                    onChange={(e) => setCaptureNotes(e.target.value)}
                    placeholder="e.g. Vastu compliant, corner plot"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                  />
                </div>
              </div>

              {/* Two-column Builder + Live SVG */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Left: Add Rooms + Add Openings */}
                <div className="lg:col-span-5 space-y-4">
                  {/* Add Room */}
                  <div className="rounded-lg border border-slate-200 p-3.5 space-y-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-brand-navy uppercase tracking-wide">
                      <LayoutGrid className="w-3.5 h-3.5 text-brand-teal-dark" />
                      1. Add Room
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Type
                        </label>
                        <select
                          value={newRoomType}
                          onChange={(e) => {
                            const t = e.target.value as FloorPlanRoomType;
                            setNewRoomType(t);
                            setNewRoomName(t);
                          }}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                        >
                          {ROOM_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Name
                        </label>
                        <input
                          value={newRoomName}
                          onChange={(e) => setNewRoomName(e.target.value)}
                          placeholder="e.g. Bedroom 1"
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Width (ft / in)
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="number"
                            min="0"
                            value={newRoomWFt}
                            onChange={(e) => setNewRoomWFt(e.target.value)}
                            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          />
                          <input
                            type="number"
                            min="0"
                            max="11"
                            value={newRoomWIn}
                            onChange={(e) => setNewRoomWIn(e.target.value)}
                            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Length (ft / in)
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="number"
                            min="0"
                            value={newRoomLFt}
                            onChange={(e) => setNewRoomLFt(e.target.value)}
                            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          />
                          <input
                            type="number"
                            min="0"
                            max="11"
                            value={newRoomLIn}
                            onChange={(e) => setNewRoomLIn(e.target.value)}
                            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          />
                        </div>
                      </div>
                    </div>

                    {roomError && (
                      <p className="text-xs text-rose-600 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        {roomError}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={handleAddRoomItem}
                      className="w-full inline-flex items-center justify-center gap-1.5 bg-brand-navy text-white text-xs font-semibold py-2 rounded-lg hover:bg-slate-800"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Room to Plan
                    </button>

                    {floorPlan.rooms.length > 0 && (
                      <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 border-t border-slate-100 pt-2">
                        {floorPlan.rooms.map((r) => (
                          <div
                            key={r.id}
                            className="py-1.5 flex items-center justify-between text-xs"
                          >
                            <div>
                              <span className="font-semibold text-brand-navy">{r.name}</span>{' '}
                              <span className="text-slate-500">
                                ({formatFeetInches(r.widthIn)} × {formatFeetInches(r.lengthIn)} ·{' '}
                                {calcRoomAreaSqFt(r).toFixed(1)} sq.ft)
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveRoomItem(r.id)}
                              className="text-slate-400 hover:text-rose-600 p-1"
                              aria-label={`Remove ${r.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Add Door / Window */}
                  <div className="rounded-lg border border-slate-200 p-3.5 space-y-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-brand-navy uppercase tracking-wide">
                      <DoorOpen className="w-3.5 h-3.5 text-brand-teal-dark" />
                      2. Add Door / Window
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Room
                        </label>
                        <select
                          value={openRoomId || floorPlan.rooms[0]?.id || ''}
                          onChange={(e) => setOpenRoomId(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white"
                        >
                          {floorPlan.rooms.length === 0 ? (
                            <option value="">No rooms</option>
                          ) : (
                            floorPlan.rooms.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name}
                              </option>
                            ))
                          )}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Type
                        </label>
                        <select
                          value={openKind}
                          onChange={(e) => setOpenKind(e.target.value as OpeningKind)}
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white"
                        >
                          <option value="D">Door (D)</option>
                          <option value="MD">Main Door (MD)</option>
                          <option value="W">Window (W)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Wall
                        </label>
                        <select
                          value={openWall}
                          onChange={(e) => setOpenWall(e.target.value as WallSide)}
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white"
                        >
                          <option value="top">Top</option>
                          <option value="bottom">Bottom</option>
                          <option value="left">Left</option>
                          <option value="right">Right</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          From Corner (ft / in)
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="number"
                            min="0"
                            value={openOffFt}
                            onChange={(e) => setOpenOffFt(e.target.value)}
                            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          />
                          <input
                            type="number"
                            min="0"
                            max="11"
                            value={openOffIn}
                            onChange={(e) => setOpenOffIn(e.target.value)}
                            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Width (ft / in)
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="number"
                            min="0"
                            value={openWFt}
                            onChange={(e) => setOpenWFt(e.target.value)}
                            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          />
                          <input
                            type="number"
                            min="0"
                            max="11"
                            value={openWIn}
                            onChange={(e) => setOpenWIn(e.target.value)}
                            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          />
                        </div>
                      </div>
                    </div>

                    {openError && (
                      <p className="text-xs text-rose-600 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        {openError}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={handleAddOpeningItem}
                      className="w-full inline-flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-brand-navy text-xs font-semibold py-2 rounded-lg"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add {openKind}
                    </button>

                    {floorPlan.openings.length > 0 && (
                      <div className="max-h-28 overflow-y-auto divide-y divide-slate-100 border-t border-slate-100 pt-2">
                        {floorPlan.openings.map((op) => {
                          const rm = floorPlan.rooms.find((r) => r.id === op.roomId);
                          return (
                            <div
                              key={op.id}
                              className="py-1 flex items-center justify-between text-xs"
                            >
                              <span className="text-slate-700">
                                <strong>{op.kind}</strong> on {rm?.name ?? 'Room'} ({op.wall}, @
                                {formatFeetInches(op.offsetIn)}, w={formatFeetInches(op.widthIn)})
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveOpeningItem(op.id)}
                                className="text-slate-400 hover:text-rose-600 p-1"
                                aria-label="Remove opening"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Live Scaled 2D SVG */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-brand-navy">
                      Live 2D Floor Plan (Drag rooms to position &amp; snap to walls)
                    </span>
                    <span className="text-slate-600">
                      Total Room Area:{' '}
                      <strong className="text-brand-teal-dark">
                        {totalAreaSqFt.toFixed(1)} sq.ft
                      </strong>{' '}
                      · Outer:{' '}
                      <strong>
                        {formatFeetInches(currentBounds.widthIn)} ×{' '}
                        {formatFeetInches(currentBounds.lengthIn)}
                      </strong>{' '}
                      ({inchesToMeters(currentBounds.widthIn)} ×{' '}
                      {inchesToMeters(currentBounds.lengthIn)})
                    </span>
                  </div>

                  {floorPlan.rooms.length > 0 ? (
                    <FloorPlan2DSvg
                      plan={floorPlan}
                      interactive
                      onMoveRoom={handleMoveRoom}
                    />
                  ) : (
                    <div className="h-72 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-center px-4 text-slate-500">
                      <Ruler className="w-7 h-7 mb-2 text-slate-400" />
                      <p className="text-sm font-medium text-brand-navy">
                        No rooms added yet
                      </p>
                      <p className="text-xs mt-1">
                        Add rooms on the left or click <strong>Load sample plan</strong> above.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {formError && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowRoomForm(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-brand-teal text-brand-navy font-semibold text-sm px-5 py-2 rounded-lg hover:bg-brand-teal-dark"
                >
                  Save Floor Plan
                </button>
              </div>
            </form>
          )}

          {/* Room / Unit Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {projectRooms.map((room) => {
              const fp = room.floorPlan;
              const areaSqFt = fp ? calcTotalAreaSqFt(fp) : room.length * room.width;
              const bounds = fp ? calcOuterBoundsIn(fp) : null;

              return (
                <div
                  key={room.id}
                  className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col"
                >
                  <div className="h-48 bg-slate-50 relative p-2 flex items-center justify-center border-b border-slate-100">
                    {fp ? (
                      <div className="w-full">
                        <FloorPlan2DSvg plan={fp} compact />
                      </div>
                    ) : (
                      <div className="text-center px-4 text-slate-500">
                        <Ruler className="w-6 h-6 mx-auto mb-1 text-slate-400" />
                        <p className="text-xs font-medium">
                          {room.length} × {room.width} {room.unit}
                        </p>
                      </div>
                    )}
                    <span className="absolute top-2 left-2 bg-brand-navy/90 text-white text-xs font-semibold px-2.5 py-1 rounded-md">
                      {room.unitRef}
                    </span>
                    {fp && (
                      <span className="absolute top-2 right-2 bg-white/95 border border-slate-200 text-brand-navy text-[11px] font-semibold px-2 py-0.5 rounded-md">
                        {fp.facingDirection}
                      </span>
                    )}
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                    <div>
                      <h3 className="font-semibold text-brand-navy">{room.name}</h3>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 mt-1">
                        <span className="inline-flex items-center gap-1">
                          <Ruler className="w-3.5 h-3.5" />
                          {bounds
                            ? `${formatFeetInches(bounds.widthIn)} × ${formatFeetInches(bounds.lengthIn)}`
                            : `${room.length} × ${room.width} ${room.unit}`}
                        </span>
                        <span>·</span>
                        <span className="font-semibold text-brand-teal-dark">
                          {areaSqFt.toFixed(1)} sq.ft
                        </span>
                        {fp && (
                          <>
                            <span>·</span>
                            <span>{fp.rooms.length} rooms</span>
                          </>
                        )}
                      </div>
                      {room.captureNotes && (
                        <p className="text-xs text-slate-600 mt-2">{room.captureNotes}</p>
                      )}
                    </div>

                    <Link
                      to={`/sessions/new?roomId=${room.id}`}
                      className="w-full inline-flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-brand-teal hover:text-brand-navy text-brand-navy text-xs font-semibold py-2 rounded-lg transition-colors"
                    >
                      <span>Start Session</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
