import { Link } from 'react-router-dom';
import {
  PlusCircle,
  Sparkles,
  Clock,
  AlertCircle,
  FolderKanban,
  ArrowUpRight,
  MessageSquare,
} from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import { useAuth } from '../../context/AuthContext';

export function DashboardPage() {
  const { user } = useAuth();
  const { projects, sessions, creditsRemaining } = useAppData();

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
