import { CheckCircle2, Clock, ShieldCheck, Layers } from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';

export function AdminPage() {
  const { orgs, catalogue, sessions, toggleCatalogueApproval } = useAppData();

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-brand-navy">J4_Innovate Admin Panel</h1>
        <p className="text-sm text-slate-600">
          Organisations, credit quotas, render job health, and furniture catalogue approvals.
        </p>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
            <ShieldCheck className="w-4 h-4 text-brand-teal-dark" />
            Active Organisations
          </div>
          <p className="text-2xl font-bold text-brand-navy">{orgs.length}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
            <Clock className="w-4 h-4 text-amber-500" />
            Total Sessions
          </div>
          <p className="text-2xl font-bold text-brand-navy">{sessions.length}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
            <Layers className="w-4 h-4 text-brand-navy" />
            Approved Catalogue Items
          </div>
          <p className="text-2xl font-bold text-brand-navy">
            {catalogue.filter((c) => c.approved).length} / {catalogue.length}
          </p>
        </div>
      </div>

      {/* Organisations & Usage */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 font-semibold text-sm text-brand-navy">
          Organisations & Credit Limits
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Organisation</th>
                <th className="px-4 py-2.5">Plan</th>
                <th className="px-4 py-2.5">Credits Remaining</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {orgs.map((org) => (
                <tr key={org.id}>
                  <td className="px-4 py-3 font-medium text-brand-navy">{org.name}</td>
                  <td className="px-4 py-3 text-slate-600">{org.plan}</td>
                  <td className="px-4 py-3">
                    {org.creditsRemaining} / {org.creditsTotal}
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium capitalize">
                      {org.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Furniture Catalogue Approval */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 font-semibold text-sm text-brand-navy">
          3D Furniture & Material Catalogue (License & Size Check)
        </div>
        <div className="divide-y divide-slate-100">
          {catalogue.map((item) => (
            <div
              key={item.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div>
                <div className="font-semibold text-brand-navy">{item.name}</div>
                <div className="text-slate-500">
                  {item.category} · {item.style} · {item.dimensions} · License:{' '}
                  <strong>{item.license}</strong>
                </div>
              </div>

              <button
                type="button"
                onClick={() => toggleCatalogueApproval(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold ${
                  item.approved
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {item.approved ? 'Approved' : 'Approve Item'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
