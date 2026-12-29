import { useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { Building2, Download, Send, ShieldAlert } from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import { BeforeAfterSlider } from '../../components/BeforeAfterSlider';
import { PUBLIC_CONCEPT_DISCLAIMER } from '../../utils/constants';

export function PublicSharePage() {
  const { token } = useParams();
  const { shareLinks } = useAppData();
  const link = token ? shareLinks[token] : undefined;

  const [question, setQuestion] = useState('');
  const [sentQuestions, setSentQuestions] = useState<string[]>([]);

  if (!link || link.revoked) {
    return (
      <div className="min-h-screen bg-brand-surface flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
          <ShieldAlert className="w-8 h-8 text-rose-500 mx-auto" />
          <h1 className="text-lg font-bold text-brand-navy">Link Unavailable</h1>
          <p className="text-sm text-slate-600">
            This shared concept link has expired or been revoked by the project team.
          </p>
        </div>
      </div>
    );
  }

  const handleAsk = (e: FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setSentQuestions((prev) => [...prev, question.trim()]);
    setQuestion('');
  };

  return (
    <div className="min-h-screen bg-brand-surface text-slate-900">
      <header className="bg-brand-navy text-white px-4 py-3">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-lg">
            <Building2 className="w-5 h-5 text-brand-teal" />
            <span>
              Space<span className="text-brand-teal">Reviz</span> AI
            </span>
          </div>
          <span className="text-xs text-slate-300">Private Concept Preview</span>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-brand-navy">{link.projectName}</h1>
            <p className="text-sm text-slate-600">{link.unitRef}</p>
          </div>
          <a
            href={link.concept.afterImageUrl}
            download={`${link.unitRef.replace(/\s+/g, '_')}_concept.svg`}
            className="inline-flex items-center justify-center gap-2 bg-brand-teal hover:bg-brand-teal-dark text-brand-navy text-sm font-semibold px-4 py-2 rounded-lg"
          >
            <Download className="w-4 h-4" />
            Download Concept
          </a>
        </div>

        {/* Before / After Slider */}
        <BeforeAfterSlider
          beforeUrl={link.concept.beforeImageUrl}
          afterUrl={link.concept.afterImageUrl}
          afterLabel={link.concept.title}
        />

        {/* Mandatory Public Disclaimer */}
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs text-amber-900">
          <strong>Important Notice:</strong> {PUBLIC_CONCEPT_DISCLAIMER}
        </div>

        {/* Preferences (no internal prompts/model IDs exposed) */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2 text-sm">
          <h2 className="font-semibold text-brand-navy">Your Selected Preferences</h2>
          <p className="text-xs text-slate-600">
            <strong>Style:</strong> {link.brief.style} · <strong>Palette:</strong>{' '}
            {link.brief.palette}
          </p>
          <p className="text-xs text-slate-600">
            <strong>Included items:</strong> {link.brief.mustHaves.join(', ')}
          </p>
        </div>

        {/* Buyer Follow-up Question Box */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h2 className="font-semibold text-brand-navy text-sm">
            Have a question for the sales or design team?
          </h2>
          <form onSubmit={handleAsk} className="flex gap-2">
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder='e.g. "Is covered parking included?" or "Can we change the TV unit?"'
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="bg-brand-navy text-white px-4 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </form>

          {sentQuestions.length > 0 && (
            <div className="space-y-1.5 pt-2">
              {sentQuestions.map((q, i) => (
                <div key={i} className="text-xs bg-teal-50 text-brand-navy px-3 py-2 rounded-lg">
                  Sent to team: "{q}"
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
