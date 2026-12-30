import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PlusCircle,
  Sparkles,
  Clock,
  AlertCircle,
  FolderKanban,
  ArrowUpRight,
  MessageSquare,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Layers,
} from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import { useAuth } from '../../context/AuthContext';

export function DashboardPage() {
  const { user } = useAuth();
  const { projects, sessions, creditsRemaining } = useAppData();
  const [showGuide, setShowGuide] = useState(true);

  const jobsInProgress = sessions.filter(
    (s) => s.status === 'queued' || s.status === 'generating',
  ).length;
  const failedJobs = sessions.filter((s) => s.status === 'failed').length;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy">Organisation Dashboard</h1>
          <p className="text-sm text-slate-600">
            {user?.organisationName} · Manage projects, sessions, and generation quota.
          </p>
        </div>

        <Link
          to="/sessions/new"
          className="inline-flex items-center justify-center gap-2 bg-brand-teal hover:bg-brand-teal-dark text-brand-navy font-semibold px-4 py-2.5 rounded-lg transition-colors"
        >
          <PlusCircle className="w-5 h-5" />
          New Visualization Session
        </Link>
      </div>

      {/* Visual Quick-Start Guide for New Users */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-brand-teal-dark shrink-0" />
            <h2 className="text-sm font-semibold text-brand-navy">
              How It Works — Visual Example (For New Users)
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/sessions/sess-1"
              className="text-xs font-semibold text-brand-teal-dark hover:underline"
            >
              Try Demo Session →
            </Link>
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-brand-navy"
            >
              {showGuide ? (
                <>
                  Hide <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  Show <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>

        {showGuide && (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50 flex flex-col">
              <img
                src="/renders/empty_room.jpg"
                alt="Step 1: Empty room photo"
                className="w-full h-28 object-cover"
              />
              <div className="p-2.5 space-y-0.5">
                <span className="text-[11px] font-bold text-brand-teal-dark">STEP 1</span>
                <p className="text-xs font-semibold text-brand-navy">Upload Empty Room</p>
                <p className="text-[11px] text-slate-600">
                  Add room photo & measurements (ft/m).
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50 flex flex-col">
              <div className="w-full h-28 bg-white border-b border-slate-200 flex flex-col items-center justify-center p-2 text-center">
                <Layers className="w-7 h-7 text-brand-navy mb-1" />
                <span className="text-[11px] font-medium text-slate-700">
                  “Modern Indian, light colours, pooja corner”
                </span>
              </div>
              <div className="p-2.5 space-y-0.5">
                <span className="text-[11px] font-bold text-brand-teal-dark">STEP 2</span>
                <p className="text-xs font-semibold text-brand-navy">Chat & Approve 2D Plan</p>
                <p className="text-[11px] text-slate-600">
                  Confirm doors, windows & layout first.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50 flex flex-col">
              <img
                src="/renders/concept_v1.jpg"
                alt="Step 3: AI furnished concept"
                className="w-full h-28 object-cover"
              />
              <div className="p-2.5 space-y-0.5">
                <span className="text-[11px] font-bold text-brand-teal-dark">STEP 3</span>
                <p className="text-xs font-semibold text-brand-navy">Compare & Edit</p>
                <p className="text-[11px] text-slate-600">
                  Slide Before/After & request targeted edits.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50 flex flex-col">
              <img
                src="/renders/concept_v2.jpg"
                alt="Step 4: Refined concept & share"
                className="w-full h-28 object-cover"
              />
              <div className="p-2.5 space-y-0.5">
                <span className="text-[11px] font-bold text-brand-teal-dark">STEP 4</span>
                <p className="text-xs font-semibold text-brand-navy">3D Tour & Share Link</p>
                <p className="text-[11px] text-slate-600">
                  Explore 3D view & share privately with client.
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Quota & status summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
            <Sparkles className="w-4 h-4 text-brand-teal-dark" />
            Remaining Quota
          </div>
          <p className="text-2xl font-bold text-brand-navy">{creditsRemaining} credits</p>
          <p className="text-xs text-slate-500 mt-1">
            {creditsRemaining === 0
              ? 'Quota exhausted — contact admin'
              : 'Pilot plan · 1 credit per render'}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
            <Clock className="w-4 h-4 text-amber-500" />
            Jobs in Progress
          </div>
          <p className="text-2xl font-bold text-brand-navy">{jobsInProgress}</p>
          <p className="text-xs text-slate-500 mt-1">
            {jobsInProgress > 0 ? 'Rendering in queue' : 'All renders completed'}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
            <AlertCircle className="w-4 h-4 text-rose-500" />
            Failed Jobs
          </div>
          <p className="text-2xl font-bold text-brand-navy">{failedJobs}</p>
          <p className="text-xs text-slate-500 mt-1">
            {failedJobs > 0 ? 'Review & retry required' : 'No errors reported'}
          </p>
        </div>
      </div>

      {/* Active Projects */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-brand-navy">Active Projects</h2>
          <Link to="/projects" className="text-sm font-medium text-brand-teal-dark hover:underline">
            View all →
          </Link>
        </div>

        {projects.length === 0 ? (
          <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center">
            <p className="text-sm text-slate-600 mb-3">No projects yet.</p>
            <Link
              to="/projects"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-brand-navy text-brand-navy text-sm font-medium"
            >
              Add First Project
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {projects.map((proj) => (
              <Link
                key={proj.id}
                to="/projects"
                className="bg-white rounded-xl border border-slate-200 p-4 hover:border-brand-teal transition-colors flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-lg bg-slate-100 text-brand-navy">
                    <FolderKanban className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-brand-navy">{proj.name}</h3>
                    <p className="text-xs text-slate-500">
                      {proj.locationLabel} · {proj.unitCount} units
                    </p>
                    <span className="inline-block mt-2 text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 capitalize">
                      {proj.buildingType}
                    </span>
                  </div>
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-400 shrink-0" />
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Recent Sessions */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-brand-navy">Recent Sessions</h2>
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
          {sessions.map((session) => (
            <Link
              key={session.id}
              to={`/sessions/${session.id}`}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-teal-50 text-brand-teal-dark">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-semibold text-brand-navy text-sm">{session.title}</div>
                  <div className="text-xs text-slate-500">
                    {session.brief.style} · {session.versions.length} version(s) · Updated{' '}
                    {session.updatedAt}
                  </div>
                </div>
              </div>
              <span
                className={`self-start sm:self-center text-xs font-medium px-2.5 py-1 rounded-full capitalize ${
                  session.status === 'completed'
                    ? 'bg-emerald-50 text-emerald-700'
                    : session.status === 'failed'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-amber-50 text-amber-700'
                }`}
              >
                {session.status.replace('_', ' ')}
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
