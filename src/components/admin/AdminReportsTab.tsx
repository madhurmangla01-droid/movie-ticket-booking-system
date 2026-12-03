import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AdminAnalyticsData } from './AdminOverviewTab';

export interface AuditLogEntry {
  id: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

interface Props {
  analytics: AdminAnalyticsData | null;
  auditLogs: AuditLogEntry[];
  onExportCsv: () => Promise<void>;
  onExportExcel: () => Promise<void>;
}

export function AdminReportsTab({ analytics, auditLogs, onExportCsv, onExportExcel }: Props) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Analytics Reports & Audit Log</h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Conversion funnel, customer retention, payment mix, peak showtimes, and immutable admin actions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={onExportCsv}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:border-amber-500"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV Export</span>
          </button>
          <button
            type="button"
            onClick={onExportExcel}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:border-amber-500"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel (.xls)</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-xl bg-amber-500 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-amber-400"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      {analytics && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-4">
            <h3 className="font-display font-bold text-sm">Booking Conversion Funnel</h3>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.conversionFunnel} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#3f3f46" opacity={0.25} />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="stage" type="category" width={125} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#F59E0B" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-4">
            <h3 className="font-display font-bold text-sm">Peak Screening Hours (Tickets)</h3>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.peakHours}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#3f3f46" opacity={0.25} />
                  <XAxis dataKey="time" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="tickets" fill="#38BDF8" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-3">
            <h3 className="font-display font-bold text-sm">Payment Methods & Seat Tier Yield</h3>
            <div className="space-y-2 text-xs">
              {analytics.paymentMethodStats.map((pm) => (
                <div
                  key={pm.method}
                  className="p-2.5 rounded-lg bg-slate-50 dark:bg-zinc-950 flex justify-between"
                >
                  <span className="font-medium">{pm.method} ({pm.count} orders)</span>
                  <span className="font-mono font-semibold text-amber-500">₹{pm.amount.toLocaleString()}</span>
                </div>
              ))}
            </div>
            <div className="pt-2 border-t border-slate-200 dark:border-zinc-800 grid grid-cols-3 gap-2 text-xs">
              {analytics.seatOccupancyByTier.map((st) => (
                <div key={st.tier} className="p-2.5 rounded-lg bg-slate-50 dark:bg-zinc-950">
                  <div className="text-slate-500">{st.tier}</div>
                  <div className="font-bold tabular-nums">{st.sold} seats</div>
                  <div className="font-mono text-[11px] text-amber-500">₹{st.revenue}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-3">
            <h3 className="font-display font-bold text-sm">Viewer Retention & Repeat Behavior</h3>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950">
                <div className="text-xs text-slate-500">Repeat Rate</div>
                <div className="font-display text-2xl font-bold text-emerald-500 mt-1 tabular-nums">
                  {analytics.retentionStats.repeatRate}%
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950">
                <div className="text-xs text-slate-500">Repeat Viewers</div>
                <div className="font-display text-2xl font-bold mt-1 tabular-nums">
                  {analytics.retentionStats.repeatCustomers}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950">
                <div className="text-xs text-slate-500">Single-Order</div>
                <div className="font-display text-2xl font-bold mt-1 tabular-nums">
                  {analytics.retentionStats.singleCustomers}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Immutable Admin Audit Log */}
      <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-3">
        <h3 className="font-display font-bold text-sm">Administrative Audit Trail</h3>
        <div className="space-y-2 max-h-96 overflow-y-auto">
          {auditLogs.map((l) => (
            <div
              key={l.id}
              className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div>
                <span className="font-mono font-semibold text-amber-500">{l.action}</span>{' '}
                <span className="text-slate-700 dark:text-zinc-300">· {l.details}</span>
              </div>
              <div className="text-[11px] text-slate-500 shrink-0 tabular-nums">
                {l.actorEmail} · {new Date(l.createdAt).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
