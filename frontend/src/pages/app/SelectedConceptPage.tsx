import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Download, Share2, Check, Copy, Ban, ArrowLeft } from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import { PUBLIC_CONCEPT_DISCLAIMER } from '../../utils/constants';

export function SelectedConceptPage() {
  const { id } = useParams();
  const { sessions, shareLinks, createShareLink, revokeShareLink, updateSession } = useAppData();

  const session = sessions.find((s) => s.id === id) ?? sessions[0];
  const selectedConcept =
    session?.versions.find((v) => v.id === session.selectedConceptId) ??
    session?.versions[session.versions.length - 1];

  const [designerNote, setDesignerNote] = useState(selectedConcept?.designerNotes || '');
  const [savedNote, setSavedNote] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  if (!session || !selectedConcept) {
    return (
      <div className="max-w-3xl mx-auto bg-white rounded-xl border border-slate-200 p-6 space-y-3">
        <h1 className="text-lg font-bold text-brand-navy">No Concept Selected</h1>
        <p className="text-sm text-slate-600">
          Generate and approve at least one concept in the workspace before creating a handoff or share link.
        </p>
        <Link
          to={session ? `/sessions/${session.id}` : '/'}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-teal-dark hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Workspace
        </Link>
      </div>
    );
  }

  const sessionLinks = Object.values(shareLinks).filter((l) => l.sessionId === session.id);

  const handleSaveNote = () => {
    updateSession(session.id, (prev) => ({
      ...prev,
      versions: prev.versions.map((v) =>
        v.id === selectedConcept.id ? { ...v, designerNotes: designerNote } : v,
      ),
    }));
    setSavedNote(true);
    setTimeout(() => setSavedNote(false), 1500);
  };

  const handleCreateShare = () => {
    createShareLink(session.id, selectedConcept);
  };

  const handleCopy = (token: string) => {
    const url = `${window.location.origin}/share/${token}`;
    navigator.clipboard?.writeText(url);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 1500);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to={`/sessions/${session.id}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-brand-navy mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Workspace
          </Link>
          <h1 className="text-2xl font-bold text-brand-navy">
            Selected Concept & Designer Handoff
          </h1>
        </div>

        <div className="flex gap-2">
          <a
            href={selectedConcept.afterImageUrl}
            download={`${session.title.replace(/\s+/g, '_')}_concept.svg`}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-brand-navy hover:bg-slate-50"
          >
            <Download className="w-4 h-4" />
            Download Concept
          </a>

          <button
            type="button"
            onClick={handleCreateShare}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-teal hover:bg-brand-teal-dark text-brand-navy text-sm font-semibold"
          >
            <Share2 className="w-4 h-4" />
            Create Private Share Link
          </button>
        </div>
      </div>

      {/* Selected Image + Brief */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <img
            src={selectedConcept.afterImageUrl}
            alt={selectedConcept.title}
            className="w-full aspect-[16/10] object-cover"
          />
          <div className="p-4 border-t border-slate-100 space-y-1">
            <div className="font-semibold text-brand-navy">{selectedConcept.title}</div>
            <p className="text-xs text-slate-600">{selectedConcept.changeSummary}</p>
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 mt-2">
              {PUBLIC_CONCEPT_DISCLAIMER}
            </p>
          </div>
        </div>

        <div className="space-y-4">
          {/* Brief Summary */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2 text-sm">
            <h2 className="font-semibold text-brand-navy">Design Brief</h2>
            <div className="text-xs text-slate-600 space-y-1.5">
              <p><strong>Style:</strong> {session.brief.style}</p>
              <p><strong>Palette:</strong> {session.brief.palette}</p>
              <p><strong>Must-haves:</strong> {session.brief.mustHaves.join(', ')}</p>
              <p><strong>Avoid:</strong> {session.brief.exclusions.join(', ') || 'None'}</p>
              <p><strong>Budget direction:</strong> {session.brief.budgetPreference || 'Not set'}</p>
            </div>
          </div>

          {/* Designer Notes */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <h2 className="font-semibold text-brand-navy text-sm">Designer Handoff Notes</h2>
            <textarea
              rows={3}
              value={designerNote}
              onChange={(e) => setDesignerNote(e.target.value)}
              placeholder="Add site measurement checks or material notes..."
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
            />
            <button
              type="button"
              onClick={handleSaveNote}
              className="w-full bg-brand-navy text-white text-xs font-semibold py-2 rounded-lg hover:bg-slate-800"
            >
              {savedNote ? 'Saved ✓' : 'Save Handoff Notes'}
            </button>
          </div>
        </div>
      </div>

      {/* Private Share Links */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <h2 className="font-semibold text-brand-navy text-sm">Private Customer Share Links</h2>
        {sessionLinks.length === 0 ? (
          <p className="text-xs text-slate-500">No share links generated yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {sessionLinks.map((link) => (
              <div
                key={link.token}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <Link
                    to={`/share/${link.token}`}
                    className="font-semibold text-brand-teal-dark hover:underline"
                  >
                    /share/{link.token}
                  </Link>
                  <span className="ml-2 text-slate-500">
                    Expires {link.expiresAt} · {link.revoked ? 'Revoked' : 'Active'}
                  </span>
                </div>

                {!link.revoked && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy(link.token)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50"
                    >
                      {copiedToken === link.token ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedToken === link.token ? 'Copied' : 'Copy Link'}
                    </button>
                    <button
                      type="button"
                      onClick={() => revokeShareLink(link.token)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-200 text-rose-700 hover:bg-rose-50"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Revoke
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
