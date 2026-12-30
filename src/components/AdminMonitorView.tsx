import React, { useEffect, useMemo, useState } from 'react';
import { Download, Search, ShieldCheck } from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { APP_CONFIG } from '../config/appConfig';
import { db, handleFirestoreError } from '../lib/firebase';
import { OperationType, type AdminLogDoc, type AdminMemberDoc } from '../types';
import { formatCoordinates, formatRelativeTime } from '../utils/geo';

interface AdminMonitorViewProps {
  isAdmin: boolean;
}

export const AdminMonitorView: React.FC<AdminMonitorViewProps> = ({ isAdmin }) => {
  const [members, setMembers] = useState<AdminMemberDoc[]>([]);
  const [logs, setLogs] = useState<AdminLogDoc[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [tab, setTab] = useState<'members' | 'logs'>('members');

  useEffect(() => {
    if (!isAdmin) return;

    const unsubMembers = onSnapshot(
      query(collection(db, 'adminMembers'), orderBy('createdAt', 'desc'), limit(200)),
      (snap) => {
        setMembers(snap.docs.map((d) => d.data() as AdminMemberDoc));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'adminMembers')
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'adminLogs'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        setLogs(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminLogDoc, 'id'>),
          }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'adminLogs')
    );

    return () => {
      unsubMembers();
      unsubLogs();
    };
  }, [isAdmin]);

  const filteredMembers = useMemo(() => {
    const q = searchTerm.trim().replace(/^@+/, '').toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.username.toLowerCase().includes(q) ||
        m.displayName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.city || '').toLowerCase().includes(q)
    );
  }, [members, searchTerm]);

  if (!isAdmin) {
    return null;
  }

  const onlineCount = members.filter((m) => m.isOnline).length;
  const gpsCount = members.filter((m) => m.shareLocation && typeof m.lat === 'number').length;
  const pushCount = members.filter((m) => m.notificationsEnabled).length;

  const exportCsv = () => {
    const header = ['UID', 'Username', 'Display Name', 'Email', 'Age', 'City', 'Online', 'GPS', 'Lat', 'Lng', 'Push Enabled'];
    const rows = members.map((m) => [
      m.uid,
      `@${m.username}`,
      `"${m.displayName.replace(/"/g, '""')}"`,
      m.email,
      String(m.age),
      `"${(m.city || '').replace(/"/g, '""')}"`,
      m.isOnline ? 'Yes' : 'No',
      m.shareLocation ? 'Yes' : 'No',
      typeof m.lat === 'number' ? String(m.lat) : '',
      typeof m.lng === 'number' ? String(m.lng) : '',
      m.notificationsEnabled ? 'Yes' : 'No',
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `benue-connect-members-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-10 pb-24 lg:pb-12 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            Private Admin Monitor · @{APP_CONFIG.adminUsername}
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            {APP_CONFIG.name} Operations
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Real-time member directory and live activity stream enforced by Firestore security rules.
          </p>
        </div>

        <button
          type="button"
          onClick={exportCsv}
          className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-2 cursor-pointer self-start sm:self-auto"
        >
          <Download className="w-4 h-4" />
          Export Members CSV
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Registered</p>
          <p className="mt-1 text-2xl font-bold font-mono-data text-slate-900 dark:text-white">
            {members.length}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Online Now</p>
          <p className="mt-1 text-2xl font-bold font-mono-data text-emerald-700 dark:text-emerald-400">
            {onlineCount}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Sharing Live GPS</p>
          <p className="mt-1 text-2xl font-bold font-mono-data text-slate-900 dark:text-white">
            {gpsCount}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Push Alerts Enabled</p>
          <p className="mt-1 text-2xl font-bold font-mono-data text-slate-900 dark:text-white">
            {pushCount}
          </p>
        </div>
      </div>

      {/* View Switcher & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setTab('members')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
              tab === 'members'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Members ({members.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
              tab === 'logs'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Activity Logs ({logs.length})
          </button>
        </div>

        {tab === 'members' && (
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter members by @handle or email..."
              className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 pl-10 pr-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
        )}
      </div>

      {/* Table / Feed */}
      {tab === 'members' ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60">
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Age</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Live Coordinates</th>
                  <th className="py-3 px-4">Push</th>
                  <th className="py-3 px-4">Registered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredMembers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500 dark:text-slate-400">
                      No matching registered members.
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((m) => (
                    <tr key={m.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-slate-900 dark:text-white">{m.displayName}</p>
                        <p className="text-emerald-700 dark:text-emerald-400">@{m.username}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {m.email}
                      </td>
                      <td className="py-3 px-4 font-mono-data text-slate-800 dark:text-slate-200">
                        {m.age}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {m.isOnline ? 'Online' : `Seen ${formatRelativeTime(m.lastSeenAt)}`}
                      </td>
                      <td className="py-3 px-4 font-mono-data text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {m.shareLocation ? formatCoordinates(m.lat, m.lng) : 'Hidden'}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {m.notificationsEnabled ? 'Enabled' : 'Off'}
                      </td>
                      <td className="py-3 px-4 font-mono-data text-slate-500 dark:text-slate-400 whitespace-nowrap">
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
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {logs.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No activity logs yet.
            </p>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    @{log.actorUsername}
                  </span>
                  <span className="mx-1.5 text-slate-400">·</span>
                  <span className="font-mono-data text-slate-500 dark:text-slate-400">
                    {log.eventType}
                  </span>
                  <p className="mt-0.5 text-sm text-slate-800 dark:text-slate-200">
                    {log.summary}
                  </p>
                </div>
                <span className="font-mono-data text-slate-400 shrink-0">
                  {formatRelativeTime(log.createdAt)}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
