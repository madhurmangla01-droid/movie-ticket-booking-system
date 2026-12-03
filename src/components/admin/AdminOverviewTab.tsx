import {
  Activity,
  BarChart3,
  Radio,
  Ticket,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface AdminAnalyticsData {
  metrics: {
    totalUsers: number;
    totalBookings: number;
    confirmedBookings: number;
    totalRevenue: number;
    ticketsSold: number;
    occupancyRate: number;
    cancellationsCount: number;
    activeTitles: number;
    totalScreenings: number;
    onlineUsersCount: number;
  };
  popularGenres: { genre: string; count: number }[];
  topTitles: { title: string; bookings: number; revenue: number }[];
  cityDemand: { city: string; bookings: number; revenue: number }[];
  seatOccupancyByTier: { tier: string; sold: number; revenue: number }[];
  paymentMethodStats: { method: string; count: number; amount: number }[];
  peakHours: { time: string; tickets: number }[];
  dailyTrends: { date: string; tickets: number; bookings: number; revenue: number }[];
  conversionFunnel: { stage: string; count: number }[];
  retentionStats: { repeatCustomers: number; singleCustomers: number; repeatRate: number };
}

export interface LiveFeedEvent {
  id: string;
  title: string;
  detail: string;
  time: string;
  kind: 'booking' | 'seat' | 'security';
}

interface Props {
  analytics: AdminAnalyticsData | null;
  rangeDays: number;
  onRangeChange: (days: number) => void;
  onlineUsersCount: number;
  liveFeed: LiveFeedEvent[];
}

export function AdminOverviewTab({
  analytics,
  rangeDays,
  onRangeChange,
  onlineUsersCount,
  liveFeed,
}: Props) {
  if (!analytics) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-28 rounded-2xl bg-slate-100 dark:bg-zinc-900 animate-pulse" />
        ))}
      </div>
    );
  }

  const m = analytics.metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Executive Overview & Live Monitor</h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Real-time box office velocity, occupancy telemetry, and active Socket.IO booking feeds.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
          {[7, 14, 30].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onRangeChange(d)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                rangeDays === d
                  ? 'bg-white dark:bg-zinc-800 text-slate-950 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      {/* 6 Executive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
            <span>Revenue</span>
            <TrendingUp className="w-4 h-4 text-amber-500" />
          </div>
          <div className="font-display text-2xl font-bold tabular-nums">
            ₹{m.totalRevenue.toLocaleString()}
          </div>
          <div className="text-[11px] text-emerald-500 font-medium">
            {m.confirmedBookings} confirmed orders
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
            <span>Tickets Sold</span>
            <Ticket className="w-4 h-4 text-amber-500" />
          </div>
          <div className="font-display text-2xl font-bold tabular-nums">{m.ticketsSold}</div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">
            Across {m.totalScreenings} active shows
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
            <span>Occupancy</span>
            <BarChart3 className="w-4 h-4 text-sky-500" />
          </div>
          <div className="font-display text-2xl font-bold tabular-nums">{m.occupancyRate}%</div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">
            {m.activeTitles} catalog titles
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
            <span>Total Users</span>
            <Users className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="font-display text-2xl font-bold tabular-nums">{m.totalUsers}</div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">
            {analytics.retentionStats.repeatRate}% repeat rate
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
            <span>Online Now</span>
            <Radio className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="font-display text-2xl font-bold tabular-nums text-emerald-500">
            {onlineUsersCount || m.onlineUsersCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Live WebSockets</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
            <span>Cancellations</span>
            <XCircle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="font-display text-2xl font-bold tabular-nums">{m.cancellationsCount}</div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Refunds tracked</div>
        </div>
      </div>

      {/* Revenue Chart + City Demand + Live Activity Feed */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm">Revenue Trajectory ({rangeDays}d)</h3>
            <span className="text-[11px] text-slate-500 dark:text-zinc-400">Daily INR</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics.dailyTrends}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#F59E0B" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#3f3f46" opacity={0.25} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#F59E0B"
                  strokeWidth={2}
                  fill="url(#revGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-4 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm">City Demand</h3>
            <span className="text-[11px] text-slate-500 dark:text-zinc-400">Revenue by City</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.cityDemand}>
                <CartesianGrid strokeDasharray="3 3" stroke="#3f3f46" opacity={0.25} />
                <XAxis dataKey="city" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="revenue" fill="#38BDF8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-3 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display font-bold text-sm flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-500" />
              <span>Live Socket Monitor</span>
            </h3>
          </div>
          <div className="flex-1 space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {liveFeed.length === 0 ? (
              <div className="text-xs text-slate-500 dark:text-zinc-400 py-8 text-center">
                Listening for real-time bookings, seat locks, and security telemetry…
              </div>
            ) : (
              liveFeed.map((ev) => (
                <div
                  key={ev.id}
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-semibold ${
                        ev.kind === 'security'
                          ? 'text-rose-500'
                          : ev.kind === 'booking'
                          ? 'text-emerald-500'
                          : 'text-amber-500'
                      }`}
                    >
                      {ev.title}
                    </span>
                    <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                      {ev.time}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-zinc-400 line-clamp-2">
                    {ev.detail}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Daily Sales Breakdown Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-sm">Daily Sales Breakdown</h3>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              Day-by-day box office orders, tickets sold, and revenue (last {rangeDays} days)
            </p>
          </div>
          {analytics.dailyTrends.length > 0 && (() => {
            const today = analytics.dailyTrends[analytics.dailyTrends.length - 1];
            return (
              <div className="px-3.5 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs flex items-center gap-3">
                <span className="font-semibold text-amber-600 dark:text-amber-400">Today ({today.date}):</span>
                <span className="font-mono font-bold tabular-nums">₹{today.revenue.toLocaleString()}</span>
                <span className="text-slate-500 dark:text-zinc-400 tabular-nums">
                  {today.tickets} tickets · {today.bookings} orders
                </span>
              </div>
            );
          })()}
        </div>
        <div className="overflow-x-auto max-h-64 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800 text-slate-500 sticky top-0">
              <tr>
                <th className="p-3.5">Date</th>
                <th className="p-3.5">Orders</th>
                <th className="p-3.5">Tickets Sold</th>
                <th className="p-3.5 text-right">Daily Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
              {[...analytics.dailyTrends].reverse().map((d) => (
                <tr key={d.date}>
                  <td className="p-3.5 font-mono font-medium">{d.date}</td>
                  <td className="p-3.5 tabular-nums">{d.bookings}</td>
                  <td className="p-3.5 tabular-nums">{d.tickets}</td>
                  <td className="p-3.5 text-right font-mono font-bold text-amber-500 tabular-nums">
                    ₹{d.revenue.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Top Titles Breakdown */}
      <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-3">
        <h3 className="font-display font-bold text-sm">Top Grossing Titles</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {analytics.topTitles.map((t) => (
            <div
              key={t.title}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{t.title}</div>
                <div className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                  {t.bookings} seats sold
                </div>
              </div>
              <div className="font-mono font-bold text-sm text-amber-500 tabular-nums shrink-0">
                ₹{t.revenue.toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
