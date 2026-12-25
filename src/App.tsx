import React from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoginPage } from './components/auth/LoginPage';
import { OwnerLayout } from './components/owner/OwnerLayout';
import { SellerLayout } from './components/seller/SellerLayout';
import { AlertCircle, X } from 'lucide-react';

function AppContent() {
  const { currentRoute, routeNotice, clearRouteNotice, isAuthenticated, isPasswordRecovery } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      {/* Route notification banner (e.g., if unauthorized URL was accessed) */}
      {routeNotice && (
        <div className="bg-amber-500 text-white px-4 py-2.5 text-xs font-semibold flex items-center justify-between sticky top-0 z-50 shadow-sm">
          <div className="flex items-center gap-2 max-w-7xl mx-auto flex-1">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{routeNotice}</span>
          </div>
          <button
            onClick={clearRouteNotice}
            className="p-1 hover:bg-amber-600 rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {!isAuthenticated || currentRoute === 'login' || isPasswordRecovery ? (
        <LoginPage />
      ) : currentRoute === 'seller' ? (
        <SellerLayout />
      ) : (
        <OwnerLayout />
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
