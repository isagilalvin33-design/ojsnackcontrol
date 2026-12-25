import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  Store,
  ShieldCheck,
  Lock,
  Mail,
  ArrowRight,
  AlertCircle,
  Eye,
  EyeOff,
  Building2,
  Receipt,
} from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';

export const LoginPage: React.FC = () => {
  const {
    login,
    resetPassword,
    updatePassword,
    isPasswordRecovery,
    configurationError,
    routeNotice,
    clearRouteNotice,
  } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.trim()) {
      setErrorMsg('Please enter your account email address');
      return;
    }

    setIsLoading(true);
    try {
      const res = await login(email.trim(), password);
      if (!res.success) {
        setErrorMsg(res.error || 'Authentication failed. Please verify your credentials.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'An error occurred during authentication');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setIsLoading(true);
    try {
      await resetPassword(email);
      setSuccessMsg('If this email belongs to an account, Supabase will send a password reset link.');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not request a password reset.');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsLoading(true);
    try {
      await updatePassword(newPassword);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not update your password.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#020d1a] flex flex-col justify-center items-center p-4 sm:p-6 lg:p-8 relative overflow-hidden font-sans">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(44,92,179,0.22),_transparent_42%),radial-gradient(circle_at_bottom_right,_rgba(245,158,11,0.12),_transparent_30%)]" />
      <div className="absolute top-10 left-1/2 -translate-x-1/2 w-[28rem] h-[28rem] bg-amber-500/5 rounded-full blur-3xl" />

      <div className="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-8 items-center">
        <div className="text-white flex flex-col items-center lg:items-start text-center lg:text-left">
          <div className="flex justify-center lg:justify-start">
            <BrandLogo size="xl" variant="badge" />
          </div>

          <div className="mt-7 max-w-xl">
            <p className="text-[15px] sm:text-[17px] text-slate-200/90 leading-relaxed font-medium">
              Enterprise retail operations for snack shops across Kampala and Uganda. Live multi-branch inventory, MTN & Airtel Mobile Money POS, and net profit analytics.
            </p>
          </div>

          <div className="mt-8 w-full max-w-[28rem] space-y-3 text-left">
            <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-900/60 border border-slate-800/80 shadow-[0_14px_32px_rgba(2,6,23,0.25)]">
              <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-white text-[15px]">Multi-Branch Synchronization</div>
                <div className="text-[12px] text-slate-400">Kampala Central, Wandegeya, Nakawa & Ntinda</div>
              </div>
            </div>

            <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-900/60 border border-slate-800/80 shadow-[0_14px_32px_rgba(2,6,23,0.25)]">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-white text-[15px]">MTN MoMo & Airtel Money POS</div>
                <div className="text-[12px] text-slate-400">Touch register with instant receipt generation</div>
              </div>
            </div>

            <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-900/60 border border-slate-800/80 shadow-[0_14px_32px_rgba(2,6,23,0.25)]">
              <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-white text-[15px]">Role-Based Access Control</div>
                <div className="text-[12px] text-slate-400">Owners to /admin, Cashiers to /seller</div>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-[28px] p-6 sm:p-8 shadow-[0_25px_80px_rgba(15,23,42,0.35)] border border-slate-200/90 space-y-6">
          <div>
            <h2 className="text-[28px] font-black tracking-[-0.04em] text-slate-900">Sign In to Your Workspace</h2>
            <p className="text-sm text-slate-500 mt-2">
              Your role and branch authorization are verified automatically to route you to the correct interface.
            </p>
          </div>

          {(configurationError || routeNotice) && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2.5 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{configurationError || routeNotice}</span>
              {routeNotice && (
                <button type="button" className="ml-auto" onClick={clearRouteNotice} aria-label="Dismiss message">
                  <span aria-hidden="true">×</span>
                </button>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2.5 font-medium">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-medium">
              {successMsg}
            </div>
          )}

          {isPasswordRecovery ? (
            <form onSubmit={handlePasswordUpdate} className="space-y-4">
              <label className="block text-xs font-bold text-slate-700">
                New password
                <input
                  type="password"
                  required
                  minLength={12}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={event => setNewPassword(event.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-3 font-mono text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </label>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full rounded-xl bg-slate-900 px-4 py-3.5 text-xs font-extrabold text-white disabled:opacity-60"
              >
                {isLoading ? 'Updating password…' : 'Set new password'}
              </button>
            </form>
          ) : resetMode ? (
            <form onSubmit={handleResetRequest} className="space-y-4">
              <label className="block text-xs font-bold text-slate-700">
                Account email address
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={event => setEmail(event.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-3 font-mono text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </label>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full rounded-xl bg-slate-900 px-4 py-3.5 text-xs font-extrabold text-white disabled:opacity-60"
              >
                {isLoading ? 'Sending…' : 'Send password reset link'}
              </button>
              <button type="button" onClick={() => setResetMode(false)} className="w-full text-xs font-bold text-slate-600 hover:text-slate-900">
                Back to sign in
              </button>
            </form>
          ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Work Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="name@julienne.ug"
                  className="w-full pl-10 pr-3.5 py-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 font-mono text-slate-900 transition-all bg-slate-50/50 focus:bg-white"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setResetMode(true);
                    setErrorMsg('');
                    setSuccessMsg('');
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-900"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 font-mono text-slate-900 transition-all bg-slate-50/50 focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="p-1 text-slate-400 hover:text-slate-600 absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold rounded-xl transition-all flex items-center justify-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer min-h-[44px]"
            >
              {isLoading ? (
                <span>Verifying Role & Connecting...</span>
              ) : (
                <>
                  <span>Sign In & Open Portal</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
          )}

        </div>
      </div>
    </div>
  );
};
