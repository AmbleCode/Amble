import { Component, type ErrorInfo, type ReactNode } from "react";
import { captureClientError } from "@/features/diagnostics/client-errors";

interface OrchestrateErrorBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
  serverId: string;
}

/** Keep a panel/selector render failure inside its dismissible sheet. */
export class OrchestrateErrorBoundary extends Component<
  OrchestrateErrorBoundaryProps,
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    captureClientError({
      source: "render",
      code: "CLIENT_ORCHESTRATE_RENDER_FAILED",
      hostServerId: this.props.serverId,
      error,
      stack: info.componentStack,
    });
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
