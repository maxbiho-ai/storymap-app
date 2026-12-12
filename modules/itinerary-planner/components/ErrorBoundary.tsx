"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";

/** A crash inside the importer must never take the map down with it */
export default class ItineraryErrorBoundary extends Component<{ children: ReactNode; silent?: boolean }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[itinerary-planner]", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.silent) return null;
    return (
      <div role="alert" className="pointer-events-auto absolute bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-red-950 px-4 py-2 text-xs text-red-100 shadow-xl">
        The itinerary importer hit a problem.{" "}
        <button type="button" onClick={() => this.setState({ failed: false })} className="font-semibold underline">
          Try again
        </button>
      </div>
    );
  }
}
