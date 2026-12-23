import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Link, useRouteError } from 'react-router';
import { buttonClass } from '@/components/ui/buttonStyles';
import { StateMessage } from '@/components/ui/StateMessage';

function CrashMessage({ error }: { error: unknown }) {
  return (
    <StateMessage
      title="This screen stopped working"
      actions={
        <>
          <button type="button" className={buttonClass('primary')} onClick={() => window.location.reload()}>
            Reload
          </button>
          <a href="/" className={buttonClass()}>
            Go to dashboard
          </a>
        </>
      }
    >
      <p>Your saved projects are safe. Reloading usually fixes this.</p>
      <details className="mt-4 text-left text-[13px]">
        <summary className="cursor-pointer">Technical details</summary>
        <pre className="mt-2 max-h-48 overflow-auto rounded-md bg-bg p-3 whitespace-pre-wrap">
          {error instanceof Error ? error.message : String(error)}
        </pre>
      </details>
    </StateMessage>
  );
}

/** A crash in one screen. The top bar and navigation stay usable. */
export function RouteCrash() {
  const error = useRouteError();
  return <CrashMessage error={error} />;
}

export function NotFound() {
  return (
    <StateMessage
      title="Page not found"
      actions={
        <Link to="/" className={buttonClass('primary')}>
          Go to dashboard
        </Link>
      }
    >
      <title>Page not found · Musfikur Creative Studio</title>
      <p>That address doesn’t match anything in the app.</p>
    </StateMessage>
  );
}

/** Last resort, for a crash outside any screen. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { error?: unknown }> {
  override state: { error?: unknown } = {};

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error('Unknown error') };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('App crashed', error, info.componentStack);
  }

  override render() {
    return this.state.error ? <CrashMessage error={this.state.error} /> : this.props.children;
  }
}
