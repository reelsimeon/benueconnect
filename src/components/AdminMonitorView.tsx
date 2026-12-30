import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BadgeCheck,
  Download,
  RefreshCw,
  Search,
  Shield,
  Users,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { fetchAdminOverview } from '../lib/apiClient';
import type { AdminLogItem, AdminOverviewResponse, MemberProfile } from '../types';
import { formatRelativeTime } from '../utils/geo';
import { Avatar } from './Avatar';

interface AdminMonitorViewProps {
  liveMember: MemberProfile | null;
  liveLog: AdminLogItem | null;
}

type AdminTab = 'members' | 'activity';

function csvEscape(val: unknown): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export const AdminMonitorView: React.FC<AdminMonitorViewProps> = ({ liveMember, liveLog }) => {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>('members');
  const [query, setQuery] = useState('');

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const overview = await fetchAdminOverview();
      setData(overview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  // Merge live newly registered / updated members
  useEffect(() => {
    if (!liveMember) return;
    setData((prev) => {
      if (!prev) return prev;
      const idx = prev.members.findIndex((m) => m.uid === liveMember.uid);
      const nextMembers =
        idx >= 0
          ? prev.members.map((m) => (m.uid === liveMember.uid ? { ...m, ...liveMember } : m))
          : [liveMember, ...prev.members];
      return {
        ...prev,
        members: nextMembers,
        stats: {
          ...prev.stats,
          totalMembers: nextMembers.length,
          onlineNow: nextMembers.filter((m) => m.isOnline).length,
          sharingLocation: nextMembers.filter(
            (m) => m.shareLocation && typeof m.lat === 'number'
          ).length,
        },
      };
    });
  }, [liveMember]);

  // Merge live activity logs
  useEffect(() => {
    if (!liveLog) return;
    setData((prev) => {
      if (!prev) return prev;
      if (prev.logs.some((l) => l.id === liveLog.id)) return prev;
      return {
        ...prev,
        logs: [liveLog, ...prev.logs].slice(0, 120),
      };
    });
  }, [liveLog]);

  const filteredMembers = useMemo(() => {
    const members = data?.members || [];
    const q = query.trim().replace(/^@+/, '').toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.usernameLower.includes(q) ||
        m.displayName.toLowerCase().includes(q) ||
        m.city.toLowerCase().includes(q)
    );
  }, [data?.members, query]);

  const handleExportCsv = () => {
    if (!data) return;
    const headers = ['Display Name', 'Username', 'Age', 'Town', 'Online', 'Sharing Location', 'Alerts On', 'Joined'];
    const rows = data.members.map((m) => [
      csvEscape(m.displayName),
      csvEscape(`@${m.username}`),
      csvEscape(m.age),
      csvEscape(m.city),
      csvEscape(m.isOnline ? 'Yes' : 'No'),
      csvEscape(m.shareLocation ? 'Yes' : 'No'),
      csvEscape(m.notificationsEnabled === false ? 'No' : 'Yes'),
      csvEscape(new Date(m.createdAt).toISOString()),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `benue-connect-members-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 lg:pb-12 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C084FC] mb-1">
            <Shield className="w-3.5 h-3.5" />
            Private to @{APP_CONFIG.adminUsername}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Admin Monitor
          </h1>
          <p className="text-sm text-purple-200/65 mt-0.5">
            Live directory of registered members and recent community activity.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="min-h-[40px] px-3.5 rounded-xl bg-white/8 hover:bg-white/14 border border-white/10 text-xs font-semibold text-purple-100 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!data || data.members.length === 0}
            className="min-h-[40px] px-4 rounded-xl btn-coral text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export List
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-500/15 border border-rose-400/35 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: 'Total Members', value: data?.stats.totalMembers ?? 0 },
          { label: 'Online Now', value: data?.stats.onlineNow ?? 0 },
          { label: 'Sharing Location', value: data?.stats.sharingLocation ?? 0 },
          { label: 'Sparks Sent', value: data?.stats.totalSparks ?? 0 },
          { label: 'Active Messages', value: data?.stats.activeMessages ?? 0 },
        ].map((stat) => (
          <div key={stat.label} className="rounded-2xl glass-card p-4">
            <p className="text-xs text-purple-200/60">{stat.label}</p>
            <p className="mt-1 font-display text-2xl font-bold font-mono-data text-white">
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="inline-flex rounded-2xl glass-card p-1 gap-1">
          <button
            type="button"
            onClick={() => setTab('members')}
            className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'members' ? 'btn-coral text-white' : 'text-purple-100/75 hover:bg-white/5'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Members ({data?.members.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setTab('activity')}
            className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'activity' ? 'btn-coral text-white' : 'text-purple-100/75 hover:bg-white/5'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Activity ({data?.logs.length ?? 0})
          </button>
        </div>

        {tab === 'members' && (
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-purple-200/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter members..."
              className="w-full min-h-[40px] rounded-xl glass-card pl-10 pr-3.5 text-xs text-white placeholder:text-purple-200/45 focus:outline-none focus:ring-2 focus:ring-[#9D4EDD]/70"
            />
          </div>
        )}
      </div>

      {/* Content */}
      {tab === 'members' ? (
        <div className="rounded-3xl glass-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm min-w-[680px]">
              <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-purple-200/55">
                <tr>
                  <th className="py-3.5 px-5 font-semibold">Member</th>
                  <th className="py-3.5 px-3 font-semibold">Age</th>
                  <th className="py-3.5 px-3 font-semibold">Town</th>
                  <th className="py-3.5 px-3 font-semibold">Status</th>
                  <th className="py-3.5 px-3 font-semibold">Location</th>
                  <th className="py-3.5 px-3 font-semibold">Alerts</th>
                  <th className="py-3.5 px-5 font-semibold text-right">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {loading && !data ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs text-purple-200/55">
                      Loading member directory...
                    </td>
                  </tr>
                ) : filteredMembers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs text-purple-200/55">
                      No matching members found.
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((m) => (
                    <tr key={m.uid} className="hover:bg-white/4 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <Avatar
                            src={m.avatarUrl}
                            name={m.displayName}
                            size="sm"
                            online={m.isOnline}
                            showOnlineDot
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-white truncate flex items-center gap-1">
                              {m.displayName}
                              {m.verified && (
                                <BadgeCheck className="w-3.5 h-3.5 text-sky-400 shrink-0 fill-sky-400/20" />
                              )}
                            </p>
                            <p className="text-xs text-[#C084FC] truncate">@{m.username}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-mono-data text-purple-100">{m.age}</td>
                      <td className="py-3.5 px-3 text-purple-100/80 text-xs">
                        {m.city || 'Not set'}
                      </td>
                      <td className="py-3.5 px-3 text-xs">
                        <span
                          className={
                            m.isOnline ? 'text-emerald-300 font-semibold' : 'text-purple-200/55'
                          }
                        >
                          {m.isOnline ? 'Online' : formatRelativeTime(m.lastSeenAt)}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-purple-100/75">
                        {m.shareLocation ? 'Live' : 'Hidden'}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-purple-100/75">
                        {m.notificationsEnabled === false ? 'Paused' : 'On'}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono-data text-xs text-purple-200/55">
                        {formatRelativeTime(m.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-3xl glass-card divide-y divide-white/5 overflow-hidden">
          {!data || data.logs.length === 0 ? (
            <div className="p-10 text-center text-sm text-purple-200/60">
              No community activity logged yet.
            </div>
          ) : (
            data.logs.map((entry) => (
              <div
                key={entry.id}
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-white/4"
              >
                <div className="min-w-0">
                  <p className="text-sm text-purple-50">{entry.summary}</p>
                  <p className="text-[11px] text-[#C084FC] mt-0.5">@{entry.actorUsername}</p>
                </div>
                <span className="text-xs font-mono-data text-purple-200/50 shrink-0">
                  {formatRelativeTime(entry.createdAt)}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
