import { Component, type ReactNode } from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full bg-[#0b1018] text-slate-100 flex flex-col items-center justify-center p-6 text-center">
          <h1 className="font-display text-2xl text-[#D4A24C] mb-2">Universal King</h1>
          <p className="text-sm text-slate-300 max-w-md mb-4">{this.state.message}</p>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded bg-[#D4A24C] text-[#0B1018] text-sm font-semibold hover:bg-[#E2B564]"
          >
            Reload Simulation
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
