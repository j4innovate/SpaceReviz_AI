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
  IndianRupee,
  RotateCcw,
} from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import { Plan2DViewer } from '../../components/Plan2DViewer';
import { BeforeAfterSlider } from '../../components/BeforeAfterSlider';
import { Room3DWalkthrough } from '../../components/Room3DWalkthrough';
import { renderCategoryConceptDataUrl } from '../../utils/categoryRenderGenerator';
import { parseDesignCommand } from '../../utils/parseDesignCommand';
import {
  BUDGET_TIERS,
  INDICATIVE_ESTIMATES,
  formatInr,
  type BudgetTier,
} from '../../data/budgetEstimates';
import type { ConceptVersion, DesignSettings } from '../../types';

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
  const [budgetTier, setBudgetTier] = useState<BudgetTier>('standard');
  const [hasChatDesignEdit, setHasChatDesignEdit] = useState(false);

  const tierIndex = Math.max(
    0,
    BUDGET_TIERS.findIndex((t) => t.id === budgetTier),
  );
  const activeTierMeta = BUDGET_TIERS[tierIndex] ?? BUDGET_TIERS[1];
  const estimateItems =
    INDICATIVE_ESTIMATES[session?.brief.useCategory ?? 'living_room'][budgetTier];
  const estimateTotal = estimateItems.reduce((sum, row) => sum + row.priceInr, 0);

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

    const prevSettings = session.designSettings;
    const result = parseDesignCommand(text, prevSettings);
    const hasChanges = Object.keys(result.patch).length > 0;
    const nextSettings: DesignSettings = hasChanges
      ? { ...prevSettings, ...result.patch }
      : prevSettings;

    const replyText = hasChanges
      ? `Updated 3D walkthrough: ${result.summary.join(', ')}.`
      : result.clarification || 'Could you clarify which item you want to change?';

    if (hasChanges) {
      setHasChatDesignEdit(true);
    }

    updateSession(session.id, (prev) => ({
      ...prev,
      designSettings: nextSettings,
      messages: [
        ...prev.messages,
        { id: `u-${Date.now()}`, sender: 'user', text, timestamp: 'Now' },
        {
          id: `a-${Date.now() + 1}`,
          sender: 'agent',
          text: replyText,
          timestamp: 'Now',
          ...(hasChanges ? { previousSettings: prevSettings } : {}),
        },
      ],
    }));
  };

  const handleUndoDesignChange = (messageId: string, previousSettings: DesignSettings) => {
    updateSession(session.id, (prev) => ({
      ...prev,
      designSettings: previousSettings,
      messages: prev.messages
        .map((m) => (m.id === messageId ? { ...m, previousSettings: undefined } : m))
        .concat({
          id: `a-undo-${Date.now()}`,
          sender: 'agent',
          text: 'Reverted that design change.',
          timestamp: 'Now',
        }),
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
                    <div className="flex items-center justify-between gap-3 mt-1">
                    <span className="text-[10px] opacity-70">{m.timestamp}</span>
                    {m.previousSettings && (
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setHasChatDesignEdit(true);
                            setActiveTab('tour360');
                          }}
                          className="text-[11px] font-semibold text-brand-navy hover:underline"
                        >
                          View in 3D →
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUndoDesignChange(m.id, m.previousSettings!)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-teal-dark hover:underline"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Undo
                        </button>
                      </div>
                    )}
                  </div>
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
          <Plan2DViewer
            plan={session.plan2D}
            floorPlan={session.floorPlan || room?.floorPlan}
            onApprove={handleApprove2D}
          />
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
        <div className="space-y-4">
          <Room3DWalkthrough
            roomTitle={session.title}
            category={session.brief.useCategory}
            floorPlan={session.floorPlan || room?.floorPlan}
            conceptImageUrl={activeVersion?.afterImageUrl}
            emptyImageUrl={activeVersion?.beforeImageUrl}
            budgetTier={budgetTier}
            designSettings={session.designSettings}
            onChangeDesignSettings={(next) =>
              updateSession(session.id, (prev) => ({ ...prev, designSettings: next }))
            }
            preferWalk3D={hasChatDesignEdit}
          />

          {/* Budget Slider in INR (Economy / Standard / Premium) */}
          <section className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2">
                <IndianRupee className="w-4 h-4 text-brand-teal-dark shrink-0" />
                <h3 className="font-semibold text-brand-navy text-sm">
                  Budget Tier &amp; Furniture Finishes (INR)
                </h3>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                  Indicative estimate
                </span>
              </div>

              <div className="text-sm font-bold text-brand-navy">
                Estimated Total: <span className="text-brand-teal-dark">{formatInr(estimateTotal)}</span>
              </div>
            </div>

            {/* Slider + Tier Pills */}
            <div className="space-y-2.5">
              <input
                type="range"
                min={0}
                max={2}
                step={1}
                value={tierIndex}
                aria-label="Budget tier slider"
                onChange={(e) => setBudgetTier(BUDGET_TIERS[Number(e.target.value)].id)}
                className="w-full accent-brand-teal cursor-pointer"
              />

              <div className="grid grid-cols-3 gap-2">
                {BUDGET_TIERS.map((tier) => (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => setBudgetTier(tier.id)}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      budgetTier === tier.id
                        ? 'border-brand-teal bg-teal-50/70'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold text-brand-navy">{tier.label}</div>
                    <div className="text-[11px] text-slate-600">{tier.rangeLabel}</div>
                  </button>
                ))}
              </div>

              <p className="text-xs text-slate-600">
                <strong>Selected Finishes:</strong> {activeTierMeta.finishSummary}
              </p>
            </div>

            {/* Itemised Estimate */}
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Item</th>
                    <th className="px-3 py-2 font-medium">Finish ({activeTierMeta.label})</th>
                    <th className="px-3 py-2 font-medium text-right">Indicative estimate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {estimateItems.map((row) => (
                    <tr key={row.item}>
                      <td className="px-3 py-2 font-medium text-brand-navy">{row.item}</td>
                      <td className="px-3 py-2 text-slate-600">{row.finish}</td>
                      <td className="px-3 py-2 text-right font-semibold text-brand-navy">
                        {formatInr(row.priceInr)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-brand-navy">
                  <tr>
                    <td className="px-3 py-2" colSpan={2}>
                      Total (Indicative estimate — not a contractor quotation)
                    </td>
                    <td className="px-3 py-2 text-right text-brand-teal-dark">
                      {formatInr(estimateTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
