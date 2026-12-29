import { useState, type FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Building2, Sparkles, ArrowRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { UserRole } from '../../types';

const ROLE_OPTIONS: { value: UserRole; label: string; desc: string }[] = [
  { value: 'sales_executive', label: 'Builder Sales Executive', desc: 'Tablet site visits & client sessions' },
  { value: 'builder_owner', label: 'Builder / Developer Owner', desc: 'Projects, quotas & pilot results' },
  { value: 'interior_designer', label: 'Interior Designer', desc: 'Design review, notes & handoff brief' },
  { value: 'admin', label: 'J4_Innovate Admin', desc: 'Organisations, limits, jobs & catalogue' },
];

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('Aayushi Patel');
  const [email, setEmail] = useState('aayushi@skylinebuilders.in');
  const [role, setRole] = useState<UserRole>('sales_executive');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    login({ name, email, role });
    navigate(role === 'admin' ? '/admin' : '/');
  };

  return (
    <div className="min-h-screen bg-brand-surface flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-brand-navy text-brand-teal mb-1">
            <Building2 className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-brand-navy">
            Space<span className="text-brand-teal">Reviz</span> AI
          </h1>
          <p className="text-sm text-slate-600">
            Help people see their future inside an empty space.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-teal"
              placeholder="Enter your name"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Work Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-teal"
              placeholder="name@company.com"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Select Role (Pilot Demo Mode)
            </label>
            <div className="grid grid-cols-1 gap-2">
              {ROLE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRole(opt.value)}
                  className={`text-left rounded-lg border px-3 py-2.5 transition-colors ${
                    role === opt.value
                      ? 'border-brand-teal bg-teal-50/70'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-sm font-semibold text-brand-navy">{opt.label}</div>
                  <div className="text-xs text-slate-500">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="w-full flex items-center justify-center gap-2 bg-brand-navy hover:bg-slate-800 text-white font-semibold py-2.5 rounded-lg transition-colors"
          >
            <span>Continue to Workspace</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="pt-4 border-t border-slate-100 text-center">
          <Link
            to="/share/demo-flat-401"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-teal-dark hover:underline"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Preview Public Customer Share Link (No Login)
          </Link>
        </div>
      </div>
    </div>
  );
}
