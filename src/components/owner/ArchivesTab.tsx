import React, { useMemo, useState } from 'react';
import { ArchivedRecord } from '../../types';
import { formatDateTime } from '../../lib/formatters';
import { Archive, Search } from 'lucide-react';

interface ArchivesTabProps {
  records: ArchivedRecord[];
  error?: string;
}

export const ArchivesTab: React.FC<ArchivesTabProps> = ({ records, error }) => {
  const [query, setQuery] = useState('');
  const filteredRecords = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return records;
    return records.filter(record => JSON.stringify(record.record_data).toLowerCase().includes(search));
  }, [records, query]);

  const getRecordName = (record: ArchivedRecord) => {
    const data = record.record_data;
    return 'name' in data
      ? `${data.name} (${data.code})`
      : `${data.full_name} (${data.email})`;
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-700">Retained records</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">Archives</h1>
        <p className="mt-1 text-sm text-slate-600">
          Deleted branch and user snapshots are kept here. Linked business history is never removed by these actions.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Search archived branches and users"
          aria-label="Search archive"
          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm text-slate-900 shadow-sm outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
        />
      </div>

      {filteredRecords.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <Archive className="mx-auto h-8 w-8 text-slate-400" />
          <h2 className="mt-3 text-base font-bold text-slate-900">No archived records</h2>
          <p className="mt-1 text-sm text-slate-500">
            {query ? 'Try another search.' : 'Deleted branches and users will appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRecords.map(record => (
            <details key={record.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="mr-2 rounded-md bg-slate-100 px-2 py-1 text-[10px] font-bold uppercase text-slate-700">
                    {record.record_type}
                  </span>
                  <span className="font-bold text-slate-900">{getRecordName(record)}</span>
                  <p className="mt-1 text-xs text-slate-500">
                    Deleted {formatDateTime(record.deleted_at)} by {record.deleted_by_name || 'Unknown'}
                  </p>
                </div>
                <span className="text-xs font-semibold text-amber-800">View snapshot</span>
              </summary>
              <pre className="mt-4 overflow-x-auto rounded-xl bg-slate-950 p-4 text-xs leading-relaxed text-slate-100">
                {JSON.stringify(record.record_data, null, 2)}
              </pre>
            </details>
          ))}
        </div>
      )}
    </div>
  );
};
