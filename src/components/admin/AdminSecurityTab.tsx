import { useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Eye,
  KeyRound,
  RotateCcw,
  ShieldAlert,
  ShieldOff,
  X,
} from 'lucide-react';
import { Booking, LoginAttemptRecord, ReviewItem, SecurityAlert, UserProfile } from '../../types/cineverse';

export interface SuspectProfile {
  key: string;
  email: string;
  userId?: string;
  displayName: string;
  ipAddresses: string[];
  devices: string[];
  failedAttempts: number;
  lastAttemptAt: string;
  blocked: boolean;
  suspended: boolean;
}

export interface SecurityDashboardPayload {
  summary: {
    totalAttempts: number;
    suspiciousCount: number;
    blockedCount: number;
    suspendedCount: number;
    unresolvedAlertsCount: number;
  };
  loginAttempts: LoginAttemptRecord[];
  securityAlerts: SecurityAlert[];
  suspects: SuspectProfile[];
}

export interface InspectedUserDetail {
  user: UserProfile;
  bookings: Booking[];
  loginAttempts: LoginAttemptRecord[];
  reviews: ReviewItem[];
}

interface Props {
  data: SecurityDashboardPayload | null;
  onResolveAlert: (id: string) => Promise<void>;
  onInspectUser: (uid: string) => Promise<InspectedUserDetail | null>;
  onSecurityAction: (
    uid: string,
    action: 'suspend' | 'block' | 'restore',
    reason: string,
    durationHours?: number
  ) => Promise<void>;
  onForceReset: (uid: string) => Promise<void>;
  onSendMessage: (uid: string, title: string, message: string) => Promise<void>;
}

export function AdminSecurityTab({
  data,
  onResolveAlert,
  onInspectUser,
  onSecurityAction,
  onForceReset,
  onSendMessage,
}: Props) {
  const [inspectDetail, setInspectDetail] = useState<InspectedUserDetail | null>(null);
  const [actionReason, setActionReason] = useState('Suspicious unauthorized login attempts detected');
  const [msgTitle, setMsgTitle] = useState('Security Notice from CineVerse');
  const [msgBody, setMsgBody] = useState('');
  const [busy, setBusy] = useState(false);

  const openInspect = async (uid?: string) => {
    if (!uid) return;
    setBusy(true);
    try {
      const res = await onInspectUser(uid);
      if (res) setInspectDetail(res);
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <div className="p-8 rounded-2xl border border-slate-200 dark:border-zinc-800 text-sm text-slate-500">
        Loading threat & authentication telemetry…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold">Security & Threat Monitoring</h2>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          Track failed authentication probes, attacker IPs & device fingerprints, admin lockout events, and account suspensions.
        </p>
      </div>

      {/* Security Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
          <div className="text-xs text-slate-500">Login Attempts</div>
          <div className="font-display text-2xl font-bold mt-1 tabular-nums">{data.summary.totalAttempts}</div>
        </div>
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="text-xs text-amber-600 dark:text-amber-400">Suspicious Events</div>
          <div className="font-display text-2xl font-bold mt-1 text-amber-500 tabular-nums">
            {data.summary.suspiciousCount}
          </div>
        </div>
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4">
          <div className="text-xs text-rose-500">Open Threat Alerts</div>
          <div className="font-display text-2xl font-bold mt-1 text-rose-500 tabular-nums">
            {data.summary.unresolvedAlertsCount}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
          <div className="text-xs text-slate-500">Suspended Users</div>
          <div className="font-display text-2xl font-bold mt-1 tabular-nums">{data.summary.suspendedCount}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
          <div className="text-xs text-slate-500">Blocked Permanently</div>
          <div className="font-display text-2xl font-bold mt-1 tabular-nums">{data.summary.blockedCount}</div>
        </div>
      </div>

      {/* Active Security Alerts */}
      <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-sm flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-500" />
            <span>Security Alerts & Intrusion Signals</span>
          </h3>
        </div>
        <div className="space-y-2.5">
          {data.securityAlerts.length === 0 ? (
            <div className="text-xs text-slate-500 py-4">No alerts recorded.</div>
          ) : (
            data.securityAlerts.map((a) => (
              <div
                key={a.id}
                className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  a.resolved
                    ? 'border-slate-200 dark:border-zinc-800 opacity-65'
                    : a.severity === 'critical' || a.severity === 'high'
                    ? 'border-rose-500/40 bg-rose-500/10'
                    : 'border-amber-500/40 bg-amber-500/10'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="uppercase font-bold text-[10px] tracking-wider text-rose-500">
                      {a.severity}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">{a.title}</span>
                    <span className="font-mono text-[11px] text-slate-500">IP: {a.ipAddress}</span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(a.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-zinc-300">{a.message}</p>
                </div>
                {!a.resolved ? (
                  <button
                    type="button"
                    onClick={() => onResolveAlert(a.id)}
                    className="px-3 py-1.5 rounded-lg bg-slate-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold shrink-0"
                  >
                    Mark Resolved
                  </button>
                ) : (
                  <span className="text-xs text-emerald-500 font-semibold inline-flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Resolved
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Suspect & Attacker Profiles */}
      <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
          <h3 className="font-display font-bold text-sm">Flagged Actors & Suspect Profiles</h3>
          <span className="text-xs text-slate-500">{data.suspects.length} tracked actors</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800 text-slate-500">
              <tr>
                <th className="p-3.5">Actor / Email</th>
                <th className="p-3.5">IP Addresses</th>
                <th className="p-3.5">Devices</th>
                <th className="p-3.5">Failed Count</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
              {data.suspects.map((s) => (
                <tr key={s.key}>
                  <td className="p-3.5">
                    <div className="font-semibold text-slate-900 dark:text-white">{s.displayName}</div>
                    <div className="text-slate-500 font-mono text-[11px]">{s.email}</div>
                  </td>
                  <td className="p-3.5 font-mono text-[11px]">{s.ipAddresses.join(', ')}</td>
                  <td className="p-3.5 text-slate-500">{s.devices.join(', ')}</td>
                  <td className="p-3.5 font-mono font-bold text-rose-500 tabular-nums">
                    {s.failedAttempts}
                  </td>
                  <td className="p-3.5">
                    {s.blocked ? (
                      <span className="text-rose-500 font-semibold">Blocked</span>
                    ) : s.suspended ? (
                      <span className="text-amber-500 font-semibold">Suspended</span>
                    ) : (
                      <span className="text-emerald-500 font-semibold">Active</span>
                    )}
                  </td>
                  <td className="p-3.5">
                    {s.userId ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => openInspect(s.userId)}
                          className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-zinc-700 hover:border-amber-500 inline-flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3" />
                          Inspect
                        </button>
                        {!s.suspended && !s.blocked && (
                          <button
                            type="button"
                            onClick={() =>
                              onSecurityAction(s.userId!, 'suspend', 'Suspicious authentication pattern', 24)
                            }
                            className="px-2.5 py-1 rounded-md border border-amber-500/40 text-amber-500 hover:bg-amber-500/10"
                          >
                            Suspend 24h
                          </button>
                        )}
                        {!s.blocked ? (
                          <button
                            type="button"
                            onClick={() =>
                              onSecurityAction(s.userId!, 'block', 'Permanently blocked by Security Ops')
                            }
                            className="px-2.5 py-1 rounded-md border border-rose-500/40 text-rose-500 hover:bg-rose-500/10"
                          >
                            Block
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSecurityAction(s.userId!, 'restore', 'Access restored')}
                            className="px-2.5 py-1 rounded-md border border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10"
                          >
                            Restore
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400">External IP</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Real-Time Login Attempts Audit Log */}
      <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800">
          <h3 className="font-display font-bold text-sm">Authentication & Login Attempt Telemetry</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800 text-slate-500">
              <tr>
                <th className="p-3.5">Time</th>
                <th className="p-3.5">Portal</th>
                <th className="p-3.5">Name / Email</th>
                <th className="p-3.5">IP Address</th>
                <th className="p-3.5">Device / Browser</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
              {data.loginAttempts.map((a) => (
                <tr key={a.id} className={a.suspicious ? 'bg-rose-500/5' : ''}>
                  <td className="p-3.5 font-mono text-[11px] tabular-nums">
                    {new Date(a.createdAt).toLocaleString()}
                  </td>
                  <td className="p-3.5 uppercase font-semibold text-[11px]">{a.portal}</td>
                  <td className="p-3.5">
                    <div className="font-medium">{a.attemptedName}</div>
                    <div className="text-[11px] text-slate-500 font-mono">{a.attemptedEmail}</div>
                  </td>
                  <td className="p-3.5 font-mono text-[11px]">{a.ipAddress}</td>
                  <td className="p-3.5 text-slate-500">{a.deviceInfo}</td>
                  <td className="p-3.5">
                    <span
                      className={`font-semibold ${
                        a.status === 'success'
                          ? 'text-emerald-500'
                          : a.status === 'locked' || a.status === 'blocked'
                          ? 'text-rose-500'
                          : 'text-amber-500'
                      }`}
                    >
                      {a.status}
                    </span>
                    {a.suspicious && (
                      <span className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] text-rose-500 font-semibold">
                        <AlertTriangle className="w-3 h-3" />
                        Suspicious
                      </span>
                    )}
                  </td>
                  <td className="p-3.5 text-slate-500">{a.reason || 'Verified'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Forensic User Inspector Modal */}
      {inspectDetail && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-xl font-bold">{inspectDetail.user.displayName}</h3>
                <p className="text-xs text-slate-500 font-mono">
                  {inspectDetail.user.email} · {inspectDetail.user.city} · Role: {inspectDetail.user.role}
                  {inspectDetail.user.adminSubRole ? ` (${inspectDetail.user.adminSubRole})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectDetail(null)}
                aria-label="Close inspector"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 space-y-3">
              <div className="text-xs font-semibold">Enforcement & Security Controls</div>
              <input
                type="text"
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="Reason for suspension / block / restoration"
                className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-xs"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await onSecurityAction(inspectDetail.user.uid, 'suspend', actionReason, 24);
                    await openInspect(inspectDetail.user.uid);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <ShieldOff className="w-3.5 h-3.5" />
                  Suspend 24h
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onSecurityAction(inspectDetail.user.uid, 'block', actionReason);
                    await openInspect(inspectDetail.user.uid);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Block Permanently
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onSecurityAction(inspectDetail.user.uid, 'restore', 'Cleared by Security Review');
                    await openInspect(inspectDetail.user.uid);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restore Access
                </button>
                <button
                  type="button"
                  onClick={() => onForceReset(inspectDetail.user.uid)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Force Password Reset
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 p-4 space-y-2">
                <div className="font-semibold">Recent Login History ({inspectDetail.loginAttempts.length})</div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {inspectDetail.loginAttempts.length === 0 ? (
                    <div className="text-slate-500">No login records yet.</div>
                  ) : (
                    inspectDetail.loginAttempts.map((l) => (
                      <div key={l.id} className="p-2 rounded bg-slate-50 dark:bg-zinc-900 flex justify-between gap-2">
                        <span className="font-mono">{l.ipAddress} · {l.deviceInfo}</span>
                        <span className={l.status === 'success' ? 'text-emerald-500' : 'text-rose-500'}>
                          {l.status}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 p-4 space-y-2">
                <div className="font-semibold">Bookings ({inspectDetail.bookings.length})</div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {inspectDetail.bookings.length === 0 ? (
                    <div className="text-slate-500">No ticket bookings on record.</div>
                  ) : (
                    inspectDetail.bookings.map((b) => (
                      <div key={b.id} className="p-2 rounded bg-slate-50 dark:bg-zinc-900 flex justify-between gap-2">
                        <span>{b.reference} · {b.contentTitle}</span>
                        <span className="font-mono">₹{b.totalAmount}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!msgBody.trim()) return;
                await onSendMessage(inspectDetail.user.uid, msgTitle, msgBody);
                setMsgBody('');
              }}
              className="p-4 rounded-xl border border-slate-200 dark:border-zinc-800 space-y-2"
            >
              <div className="text-xs font-semibold">Send Direct Security / Support Message</div>
              <input
                type="text"
                value={msgTitle}
                onChange={(e) => setMsgTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 px-3 py-1.5 text-xs"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={msgBody}
                  onChange={(e) => setMsgBody(e.target.value)}
                  placeholder="Write direct notification / email message to user…"
                  className="flex-1 rounded-lg border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-amber-500 text-zinc-950 text-xs font-semibold"
                >
                  Send
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
