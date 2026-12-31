/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import type { AuditCategory, AuditIssue, AuditSeverity, EditorSelection } from '../types';
import type { NavActions, NavMeta } from './FloatingNavWidget';

interface AuditViewProps {
  issues: AuditIssue[];
  onJump: (target: EditorSelection) => void;
  onRegisterNav?: (meta: NavMeta, actions: NavActions) => void;
}

const CATEGORIES: Array<'all' | AuditCategory> = [
  'all',
  'reference',
  'duplicate',
  'grid',
  'route',
  'chunk',
  'spawn',
  'dungeon',
];

export function AuditView({ issues, onJump, onRegisterNav }: AuditViewProps) {
  const [severity, setSeverity] = useState<'all' | AuditSeverity>('all');
  const [category, setCategory] = useState<'all' | AuditCategory>('all');
  const [search, setSearch] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!onRegisterNav) return;
    onRegisterNav(
      { label: 'Audit' },
      {
        reset: () => {
          scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
          tableScrollRef.current?.scrollTo({ left: 0, behavior: 'smooth' });
        },
      }
    );
  }, [onRegisterNav]);

  const errorCount = useMemo(
    () => issues.filter((i) => i.severity === 'error').length,
    [issues]
  );
  const warningCount = issues.length - errorCount;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issues.filter((i) => {
      if (severity !== 'all' && i.severity !== severity) return false;
      if (category !== 'all' && i.category !== category) return false;
      if (q && !i.message.toLowerCase().includes(q) && !i.category.includes(q)) return false;
      return true;
    });
  }, [issues, severity, category, search]);

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#0b1117]">
      {/* Summary Header */}
      <div className="px-6 py-4 border-b border-[#1e293b] bg-[#111820] flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <h2 className="text-base font-semibold text-[#e6edf3]">World Audit</h2>
          <p className="text-xs text-[#8b99aa] mt-0.5 tabular-nums">
            {errorCount} errors · {warningCount} warnings across live draft registries
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter messages..."
            className="w-52 px-2.5 py-1.5 text-xs bg-[#0b1117] border border-[#1e293b] rounded text-[#e6edf3] placeholder-[#64748b]"
          />

          <div className="flex items-center gap-0.5 p-0.5 bg-[#0b1117] border border-[#1e293b] rounded">
            {(['all', 'error', 'warning'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSeverity(s)}
                className={`px-2.5 py-1 text-xs font-medium capitalize rounded transition-colors cursor-pointer ${
                  severity === s
                    ? 'bg-[#16202c] text-[#e6edf3]'
                    : 'text-[#8b99aa] hover:text-[#e6edf3]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as 'all' | AuditCategory)}
            className="px-2.5 py-1.5 text-xs capitalize bg-[#0b1117] border border-[#1e293b] rounded text-[#e6edf3]"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                Category: {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Results Table */}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 py-4">
        {issues.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center text-center gap-2">
            <CheckCircle2 className="w-8 h-8 text-[#1f9d55]" />
            <h3 className="text-sm font-semibold text-[#e6edf3]">No world issues detected</h3>
            <p className="text-xs text-[#8b99aa] max-w-md">
              All references, ASCII grids, cardinal routes, chunk placements, spawn overrides, and dungeon specs passed validation.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#8b99aa]">
            No audit issues match the active filters.
          </div>
        ) : (
          <div ref={tableScrollRef} className="border border-[#1e293b] rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#111820] border-b border-[#1e293b] text-[11px] font-semibold text-[#8b99aa]">
                  <th className="py-2.5 px-3 w-24">Severity</th>
                  <th className="py-2.5 px-3 w-28">Category</th>
                  <th className="py-2.5 px-3">Message</th>
                  <th className="py-2.5 px-3 w-28 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1e293b] text-xs">
                {filtered.map((issue) => (
                  <tr
                    key={issue.id}
                    className="hover:bg-[#111820] transition-colors"
                  >
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          issue.severity === 'error' ? 'text-[#f87171]' : 'text-[#fbbf24]'
                        }`}
                      >
                        {issue.severity === 'error' ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        {issue.severity === 'error' ? 'Error' : 'Warning'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[#8b99aa] capitalize font-mono-tabular">
                      {issue.category}
                    </td>
                    <td className="py-2.5 px-3 text-[#cbd5e1]">{issue.message}</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {issue.target ? (
                        <button
                          type="button"
                          onClick={() => onJump(issue.target!)}
                          className="text-xs font-medium text-[#d99b26] hover:text-[#e6a932] cursor-pointer"
                        >
                          Open
                        </button>
                      ) : (
                        <span className="text-[#475569]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
