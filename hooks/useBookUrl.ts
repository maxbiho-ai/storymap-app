"use client";

import { useEffect, useRef } from "react";
import { useBookStore } from "@/store/bookStore";
import { specFromParams, writeBookParams } from "@/lib/book";

/**
 * Keeps the open StoryBook in the URL (?book=…&bp=…) so it can be shared, and opens the book a
 * shared link points to on first load.
 */
export function useBookUrl() {
  const spec = useBookStore((s) => s.spec);
  const page = useBookStore((s) => s.page);
  const restored = useRef(false);

  // Mirror the open book into the URL (replaceState: turning pages doesn't flood history).
  // Declared first so on mount it runs before the restore below and leaves a shared link untouched.
  useEffect(() => {
    if (!restored.current) return;
    const current = new URL(window.location.href);
    const next = writeBookParams(current, spec, page);
    if (next.href !== current.href) window.history.replaceState(window.history.state, "", next);
  }, [spec, page]);

  // Restore from the link (once)
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const found = specFromParams(new URLSearchParams(window.location.search));
    if (found) useBookStore.getState().openBook(found.spec, found.page);
  }, []);
}
