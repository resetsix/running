import React, { Component, type ErrorInfo, type ReactNode } from 'react';

interface MapErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle: string;
  retryLabel: string;
}

interface MapErrorBoundaryState {
  hasError: boolean;
  resetKey: number;
}

class MapErrorBoundary extends Component<
  MapErrorBoundaryProps,
  MapErrorBoundaryState
> {
  state: MapErrorBoundaryState = {
    hasError: false,
    resetKey: 0,
  };

  static getDerivedStateFromError(): Partial<MapErrorBoundaryState> {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('RunMap render error:', error, errorInfo);
  }

  private handleRetry = () => {
    this.setState((prev) => ({
      hasError: false,
      resetKey: prev.resetKey + 1,
    }));
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="flex h-full w-full flex-col items-center justify-center gap-3 px-4 text-center"
        >
          <p className="text-sm opacity-75">{this.props.fallbackTitle}</p>
          <button
            type="button"
            onClick={this.handleRetry}
            className="border-current/25 cursor-pointer rounded border px-3 py-1.5 text-xs font-medium opacity-85 transition-opacity hover:opacity-100"
          >
            {this.props.retryLabel}
          </button>
        </div>
      );
    }

    return (
      <React.Fragment key={this.state.resetKey}>
        {this.props.children}
      </React.Fragment>
    );
  }
}

export default MapErrorBoundary;
