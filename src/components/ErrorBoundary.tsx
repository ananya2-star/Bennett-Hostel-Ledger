import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

function parseErrorMessage(rawMessage: string): string {
  try {
    const parsed = JSON.parse(rawMessage) as {
      error?: string;
      operationType?: string;
      path?: string;
    };
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('insufficient permissions')) {
        return `Permission denied while trying to ${parsed.operationType ?? 'access'} ${parsed.path ?? 'data'}. Please verify you are signed in with your account.`;
      }
      return parsed.error;
    }
  } catch {
    // Not JSON
  }
  return rawMessage || 'Something unexpected went wrong.';
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: parseErrorMessage(error.message),
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled application error:', error, info);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FAF8F3] dark:bg-[#111613] px-4">
          <div className="w-full max-w-md rounded-2xl border border-[#E4DDD0] dark:border-[#2A342E] bg-[#FFFDF9] dark:bg-[#19201C] p-6 shadow-sm">
            <div className="flex items-center gap-3 text-[#9E4747] dark:text-[#E29A9A]">
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <h1 className="text-lg font-semibold text-[#242926] dark:text-[#EDEBE4]">
                Unable to load ledger
              </h1>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#565E58] dark:text-[#B4BEB7]">
              {this.state.message}
            </p>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1B4332] hover:bg-[#143326] dark:bg-[#2D6A4F] px-4 py-2 text-sm font-medium text-[#FFFDF9] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Try Again
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#DFD7C8] dark:border-[#2C3730] px-4 py-2 text-sm font-medium text-[#242926] dark:text-[#EDEBE4] hover:bg-[#F3EEE4] dark:hover:bg-[#222B25] transition-colors"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
