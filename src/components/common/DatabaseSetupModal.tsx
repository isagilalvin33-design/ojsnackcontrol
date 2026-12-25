import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Database, X } from 'lucide-react';
import { getSupabaseCredentials, testSupabaseConnection } from '../../lib/supabase';

interface DatabaseSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRefreshData?: () => void;
}

export const DatabaseSetupModal: React.FC<DatabaseSetupModalProps> = ({
  isOpen,
  onClose,
  onRefreshData,
}) => {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const credentials = getSupabaseCredentials();

  if (!isOpen) return null;

  const handleTest = async () => {
    if (!credentials.isConfigured) {
      setTestResult({ ok: false, message: 'Supabase project environment variables are missing.' });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult(await testSupabaseConnection(credentials.url, credentials.anonKey));
    } finally {
      setTesting(false);
    }
  };

  const handleRefresh = async () => {
    try {
      if (onRefreshData) await onRefreshData();
      setTestResult({ ok: true, message: 'Access data refreshed from Supabase.' });
    } catch (error) {
      setTestResult({
        ok: false,
        message: error instanceof Error ? error.message : 'Could not refresh access data.',
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="database-setup-title"
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <Database className="h-5 w-5 text-slate-800" />
            <div>
              <h2 id="database-setup-title" className="text-base font-bold text-slate-900">
                Supabase Connection
              </h2>
              <p className="text-xs text-slate-500">Authentication and persistent PostgreSQL storage</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-6">
          <div className={`rounded-xl border p-4 text-sm ${credentials.isConfigured ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
            <div className="font-bold">{credentials.isConfigured ? 'Supabase is configured' : 'Supabase is not configured'}</div>
            <div className="mt-1 break-all font-mono text-xs">{credentials.url || 'Set VITE_SUPABASE_URL in the app environment'}</div>
          </div>

          <p className="text-xs leading-relaxed text-slate-600">
            Project credentials are supplied by the deployment environment and cannot be changed in the browser.
            The publishable key is public; never put a service-role key or JWT signing secret in this app.
          </p>

          {testResult && (
            <div className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${testResult.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
              {testResult.ok
                ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
              <span>{testResult.message}</span>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700">
            Apply the versioned SQL migration in <code>supabase/migrations</code> before deploying.
            Deploy the <code>manage-users</code> Edge Function and configure its server-side secrets in Supabase.
            Local/demo authentication and browser-side credential overrides are disabled.
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={handleRefresh}
              className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
            >
              Refresh access
            </button>
            <button
              type="button"
              onClick={handleTest}
              disabled={testing}
              className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {testing ? 'Testing…' : 'Test connection'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
