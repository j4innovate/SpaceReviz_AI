import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Send,
  Sparkles,
  Layers,
  Compass,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Share2,
  Loader2,
} from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import { Plan2DViewer } from '../../components/Plan2DViewer';
import { BeforeAfterSlider } from '../../components/BeforeAfterSlider';
import { Room3DWalkthrough } from '../../components/Room3DWalkthrough';
import { renderCategoryConceptDataUrl } from '../../utils/categoryRenderGenerator';
import type { ConceptVersion } from '../../types';

type TabKey = 'chat_2d' | 'compare' | 'tour360';

export function WorkspacePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { sessions, rooms, updateSession, consumeCredit, creditsRemaining } = useAppData();

  const session = sessions.find((s) => s.id === id) ?? sessions[0];
  const room = rooms.find((r) => r.id === session?.roomId);

  const [activeTab, setActiveTab] = useState<TabKey>(
    session?.versions.length ? 'compare' : 'chat_2d',
  );
  const [chatInput, setChatInput] = useState('');
  const [editPrompt, setEditPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [activeVersionId, setActiveVersionId] = useState<string>(
    session?.selectedConceptId || session?.versions[session.versions.length - 1]?.id || '',
  );

  if (!session) {
    return (
      <div className="max-w-3xl mx-auto bg-white rounded-xl border border-slate-200 p-6">
        <p className="text-sm text-slate-600">Session not found.</p>
        <Link to="/" className="text-sm text-brand-teal-dark font-semibold underline mt-2 inline-block">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const activeVersion =
    session.versions.find((v) => v.id === activeVersionId) ??
    session.versions[session.versions.length - 1];

  const handleSendMessage = (e: FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const text = chatInput.trim();
    setChatInput('');

    updateSession(session.id, (prev) => ({
      ...prev,
      messages: [
        ...prev.messages,
        { id: `u-${Date.now()}`, sender: 'user', text, timestamp: 'Now' },
        {
          id: `a-${Date.now() + 1}`,
          sender: 'agent',
          text: `Noted: "${text}". Brief updated — fixed doors and windows remain locked.`,
          timestamp: 'Now',
        },
      ],
    }));
  };

  const handleApprove2D = () => {
    updateSession(session.id, (prev) => ({
      ...prev,
      plan2D: { ...prev.plan2D, approved: true },
    }));
  };

  const handleGenerate = (revisionText?: string) => {
    if (isGenerating) return; // Idempotency guard against double clicks
    if (!session.plan2D.approved) return;
    if (!consumeCredit()) {
      alert('Quota exhausted! Ask J4_Innovate Admin to top up credits.');
      return;
    }

    setIsGenerating(true);
    updateSession(session.id, (prev) => ({ ...prev, status: 'generating' }));

    setTimeout(() => {
      const nextNum = session.versions.length + 1;
      const isLiving = session.brief.useCategory === 'living_room';
      const fallbackSource =
        room?.photoUrl ||
        session.versions[0]?.beforeImageUrl ||
        (isLiving
          ? '/renders/empty_room.jpg'
          : renderCategoryConceptDataUrl(session.brief.useCategory, 'empty'));

      const wantsAlt =
        revisionText?.toLowerCase().includes('beige') ||
        revisionText?.toLowerCase().includes('teal') ||
        revisionText?.toLowerCase().includes('small') ||
        nextNum % 2 === 0;

      const fallbackRender = isLiving
        ? wantsAlt
          ? '/renders/concept_v2.jpg'
          : '/renders/concept_v1.jpg'
        : renderCategoryConceptDataUrl(
            session.brief.useCategory,
            wantsAlt ? 'alt' : 'furnished',
          );

      const newVer: ConceptVersion = {
        id: `ver-${Date.now()}`,
        versionNumber: nextNum,
        parentVersionId: revisionText ? activeVersion?.id : undefined,
        title: revisionText
          ? `Concept v${nextNum} — Targeted Revision`
          : `Concept v${nextNum} — ${session.brief.style}`,
        changeSummary: revisionText || `Generated from approved 2D plan (${session.brief.palette})`,
        beforeImageUrl: fallbackSource,
        afterImageUrl: fallbackRender,
        status: 'pending_review',
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      updateSession(session.id, (prev) => ({
        ...prev,
        status: 'completed',
        versions: [...prev.versions, newVer],
        selectedConceptId: newVer.id,
      }));
      setActiveVersionId(newVer.id);
      setEditPrompt('');
      setIsGenerating(false);
      setActiveTab('compare');
    }, 900);
  };

  const handleReviewStatus = (
    status: 'approved' | 'rejected',
    structuralFlag?: string,
  ) => {
    if (!activeVersion) return;
    updateSession(session.id, (prev) => ({
      ...prev,
      selectedConceptId: status === 'approved' ? activeVersion.id : prev.selectedConceptId,
      versions: prev.versions.map((v) =>
        v.id === activeVersion.id
          ? { ...v, status, structuralFlag }
          : v,
      ),
    }));
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white rounded-xl border border-slate-200 p-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-brand-navy">{session.title}</h1>
            <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 capitalize">
              {session.status}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Style: {session.brief.style} · Palette: {session.brief.palette} · Credits left:{' '}
            <strong>{creditsRemaining}</strong>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!session.plan2D.approved || isGenerating}
            onClick={() => handleGenerate()}
            className="inline-flex items-center gap-2 bg-brand-teal hover:bg-brand-teal-dark disabled:opacity-50 text-brand-navy text-xs font-semibold px-3.5 py-2 rounded-lg"
          >
            {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {isGenerating ? 'Rendering...' : 'Generate Concept (1 Credit)'}
          </button>

          <button
            type="button"
            onClick={() => navigate(`/sessions/${session.id}/handoff`)}
            className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-slate-800 text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
          >
            <Share2 className="w-4 h-4" />
            Select & Share
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('chat_2d')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border ${
            activeTab === 'chat_2d'
              ? 'bg-brand-navy text-white border-brand-navy'
              : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          <Layers className="w-4 h-4" />
          Chat & 2D Plan
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('compare')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border ${
            activeTab === 'compare'
              ? 'bg-brand-navy text-white border-brand-navy'
              : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          Compare & Edits ({session.versions.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('tour360')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border ${
            activeTab === 'tour360'
              ? 'bg-brand-navy text-white border-brand-navy'
              : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          <Compass className="w-4 h-4" />
          3D Walkthrough (Three.js)
        </button>
      </div>

      {/* Tab 1: Chat + 2D Plan */}
      {activeTab === 'chat_2d' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Conversation */}
          <div className="bg-white rounded-xl border border-slate-200 flex flex-col h-[460px]">
            <div className="px-4 py-3 border-b border-slate-100 font-semibold text-sm text-brand-navy">
              Guided Preference Chat ({session.brief.language.toUpperCase()})
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {session.messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm ${
                    m.sender === 'user'
                      ? 'ml-auto bg-brand-navy text-white'
                      : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  <span>{m.text}</span>
                  <span className="text-[10px] opacity-70 mt-1">{m.timestamp}</span>
                </div>
              ))}
            </div>

            <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-100 flex gap-2">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type in Gujarati, Hindi or English..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-teal"
              />
              <button
                type="submit"
                className="bg-brand-teal hover:bg-brand-teal-dark text-brand-navy px-3.5 py-2 rounded-lg font-semibold"
                aria-label="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* 2D Plan Approval */}
          <Plan2DViewer plan={session.plan2D} onApprove={handleApprove2D} />
        </div>
      )}

      {/* Tab 2: Comparison & Targeted Edits */}
      {activeTab === 'compare' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-4">
            {activeVersion ? (
              <>
                <BeforeAfterSlider
                  beforeUrl={activeVersion.beforeImageUrl}
                  afterUrl={activeVersion.afterImageUrl}
                  afterLabel={activeVersion.title}
                />

                {/* Staff Review Gate */}
                <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-600">
                    <strong>Review Status:</strong>{' '}
                    <span className="capitalize">{activeVersion.status.replace('_', ' ')}</span>
                    {activeVersion.structuralFlag && (
                      <span className="ml-2 text-amber-700 font-medium">
                        (Flag: {activeVersion.structuralFlag})
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleReviewStatus('approved')}
                      className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleReviewStatus('rejected', 'Window or column shifted')
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Flag Structural Change
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReviewStatus('rejected')}
                      className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                </div>

                {/* Targeted Revision Box */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (editPrompt.trim()) handleGenerate(editPrompt.trim());
                  }}
                  className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-2"
                >
                  <input
                    value={editPrompt}
                    onChange={(e) => setEditPrompt(e.target.value)}
                    placeholder='Targeted edit (e.g. "Change only sofa fabric to beige; keep everything else")'
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={!editPrompt.trim() || isGenerating}
                    className="bg-brand-navy hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 rounded-lg"
                  >
                    Create Revision
                  </button>
                </form>
              </>
            ) : (
              <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600">
                No concepts generated yet. Approve the 2D plan first, then click{' '}
                <strong>Generate Concept</strong>.
              </div>
            )}
          </div>

          {/* Version History */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 h-fit">
            <h3 className="font-semibold text-brand-navy text-sm">Version History</h3>
            {session.versions.length === 0 ? (
              <p className="text-xs text-slate-500">Versions will appear here once generated.</p>
            ) : (
              <div className="space-y-2">
                {session.versions.map((ver) => (
                  <button
                    key={ver.id}
                    type="button"
                    onClick={() => setActiveVersionId(ver.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors ${
                      activeVersion?.id === ver.id
                        ? 'border-brand-teal bg-teal-50/50'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-brand-navy">
                      <span>{ver.title}</span>
                      <span>{ver.createdAt}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{ver.changeSummary}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Three.js 3D Walkthrough */}
      {activeTab === 'tour360' && (
        <Room3DWalkthrough
          roomTitle={session.title}
          category={session.brief.useCategory}
          conceptImageUrl={activeVersion?.afterImageUrl}
          emptyImageUrl={activeVersion?.beforeImageUrl || room?.photoUrl}
        />
      )}
    </div>
  );
}
