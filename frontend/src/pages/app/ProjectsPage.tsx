import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Camera,
  Plus,
  Ruler,
  AlertTriangle,
  ArrowRight,
  ImagePlus,
} from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import type { MeasurementUnit, SpaceCategory } from '../../types';

export function ProjectsPage() {
  const { projects, rooms, addProject, addRoom } = useAppData();
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id ?? '');

  // New project form
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [projName, setProjName] = useState('');
  const [projType, setProjType] = useState<'residential' | 'commercial'>('residential');
  const [projLocation, setProjLocation] = useState('');

  // New room form
  const [showRoomForm, setShowRoomForm] = useState(false);
  const [unitRef, setUnitRef] = useState('Flat 402');
  const [roomName, setRoomName] = useState('Living Room');
  const [roomType, setRoomType] = useState<SpaceCategory>('living_room');
  const [unit, setUnit] = useState<MeasurementUnit>('ft');
  const [length, setLength] = useState('15');
  const [width, setWidth] = useState('12');
  const [height, setHeight] = useState('10');
  const [captureNotes, setCaptureNotes] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string | undefined>(undefined);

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

  const handlePhotoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleCreateRoom = (e: FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    addRoom({
      projectId: activeProject.id,
      unitRef: unitRef.trim() || 'Unit 1',
      name: roomName.trim() || 'Room',
      roomType,
      length: Number(length) || 12,
      width: Number(width) || 10,
      height: Number(height) || 10,
      unit,
      photoUrl: photoPreview,
      captureNotes: captureNotes.trim() || undefined,
    });
    setShowRoomForm(false);
    setPhotoPreview(undefined);
    setCaptureNotes('');
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy">Project & Room Library</h1>
          <p className="text-sm text-slate-600">
            Approved empty-space photos, measurements, and capture notes per unit.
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

      {/* Rooms header */}
      {activeProject && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-brand-navy">
              Units & Rooms — {activeProject.name}
            </h2>
            <button
              type="button"
              onClick={() => setShowRoomForm((v) => !v)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-teal-dark hover:underline"
            >
              <Plus className="w-4 h-4" />
              Add Room
            </button>
          </div>

          {showRoomForm && (
            <form
              onSubmit={handleCreateRoom}
              className="bg-white rounded-xl border border-slate-200 p-4 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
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
                  <label className="block text-xs font-medium text-slate-600 mb-1">Room Name</label>
                  <input
                    required
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
                  <select
                    value={roomType}
                    onChange={(e) => setRoomType(e.target.value as SpaceCategory)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="living_room">Living Room</option>
                    <option value="office">Simple Office</option>
                    <option value="cafe">Café</option>
                    <option value="retail">Retail / Showroom</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Single Unit (ft or m)
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as MeasurementUnit)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="ft">Feet (ft)</option>
                    <option value="m">Metres (m)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Length ({unit})
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={length}
                    onChange={(e) => setLength(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Width ({unit})
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={width}
                    onChange={(e) => setWidth(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Height ({unit})
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={height}
                    onChange={(e) => setHeight(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Capture Notes (doors, windows, lighting)
                  </label>
                  <input
                    value={captureNotes}
                    onChange={(e) => setCaptureNotes(e.target.value)}
                    placeholder="e.g. North window, no people in frame"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 cursor-pointer hover:bg-slate-50">
                  <ImagePlus className="w-4 h-4 text-brand-teal-dark" />
                  <span>{photoPreview ? 'Photo Ready ✓' : 'Upload Empty Room Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>

                <button
                  type="submit"
                  className="bg-brand-teal text-brand-navy font-semibold text-sm px-4 py-2 rounded-lg hover:bg-brand-teal-dark"
                >
                  Save Room
                </button>
              </div>
            </form>
          )}

          {/* Room Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {projectRooms.map((room) => (
              <div
                key={room.id}
                className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col"
              >
                <div className="h-44 bg-slate-100 relative flex items-center justify-center">
                  {room.photoUrl ? (
                    <img
                      src={room.photoUrl}
                      alt={`${room.unitRef} ${room.name}`}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center px-4 text-slate-500">
                      <AlertTriangle className="w-6 h-6 mx-auto mb-1 text-amber-500" />
                      <p className="text-xs font-medium">Missing source photo</p>
                    </div>
                  )}
                  <span className="absolute top-2 left-2 bg-brand-navy/90 text-white text-xs font-semibold px-2.5 py-1 rounded-md">
                    {room.unitRef}
                  </span>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <h3 className="font-semibold text-brand-navy">{room.name}</h3>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-1">
                      <Ruler className="w-3.5 h-3.5" />
                      <span>
                        {room.length} × {room.width} × {room.height} {room.unit}
                      </span>
                    </div>
                    {room.captureNotes && (
                      <p className="text-xs text-slate-600 mt-2 flex items-start gap-1.5">
                        <Camera className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-400" />
                        <span>{room.captureNotes}</span>
                      </p>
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
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
