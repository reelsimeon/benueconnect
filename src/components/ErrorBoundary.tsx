import React from 'react';
import { RefreshCw } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { BrandLogo } from './BrandLogo';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error(`[${APP_CONFIG.name}] error:`, error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#120E1D]">
          <div className="max-w-sm w-full rounded-3xl glass-card p-6 text-center">
            <div className="flex justify-center mb-4">
              <BrandLogo size="lg" />
            </div>
            <h2 className="font-display text-xl font-bold text-white">
              Something went wrong
            </h2>
            <p className="mt-2 text-sm text-purple-100/70">
              Please refresh to jump right back into {APP_CONFIG.name}.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl btn-coral text-white text-sm font-semibold px-5 py-2.5 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Refresh
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
