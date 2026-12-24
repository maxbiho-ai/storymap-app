"use client";

import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";

const keyFor = (userId: string) => `storymap:onboarding:v1:${userId}`;
/** Accounts older than this have found their way around already */
const NEW_FOR_MS = 30 * 86_400_000;

interface Props {
  user: User;
  canUpload: boolean;
  onExplore: () => void;
  onPlan: () => void;
  onUpload: () => void;
}

/** First steps for a new account: dismissible, remembered per user in this browser */
export default function WelcomeGuide({ user, canUpload, onExplore, onPlan, onUpload }: Props) {
  const [show, setShow] = useState(false);
  const [done, setDone] = useState<string[]>([]);

  useEffect(() => {
    if (Date.now() - Date.parse(user.created_at) > NEW_FOR_MS) return setShow(false);
    try {
      const saved = JSON.parse(localStorage.getItem(keyFor(user.id)) ?? "{}") as { dismissed?: boolean; done?: string[] };
      setDone(saved.done ?? []);
      setShow(!saved.dismissed);
    } catch {
      setShow(true);
    }
  }, [user.id, user.created_at]);

  const save = (patch: { dismissed?: boolean; done?: string[] }) => {
    try {
      localStorage.setItem(keyFor(user.id), JSON.stringify({ done, ...patch }));
    } catch {
      /* storage blocked: the guide just shows again next time */
    }
  };

  if (!show) return null;

  const steps = [
    { id: "explore", title: "Explore a country", text: "Pick one in the Destinations list.", run: onExplore },
    { id: "plan", title: "Plan a photo day", text: "Add stops and see sunrise and sunset times.", run: onPlan },
    {
      id: "upload",
      title: canUpload ? "Upload your first photos" : "Request upload access",
      text: canUpload ? "They pin themselves from the camera's GPS." : "Tap here, or later use the menu at the top.",
      run: onUpload,
    },
  ];

  return (
    <section
      aria-label="Getting started"
      className="absolute inset-x-2 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 rounded-2xl border border-amber-300/30 bg-neutral-950/95 p-3 text-neutral-100 shadow-2xl backdrop-blur md:inset-x-auto md:bottom-6 md:left-1/2 md:w-[360px] md:-translate-x-1/2"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Welcome to StoryMap 👋</h2>
          <p className="text-[11px] text-neutral-400">Three good first steps</p>
        </div>
        <button type="button" onClick={() => { setShow(false); save({ dismissed: true }); }} aria-label="Dismiss the getting started guide" className="flex h-8 w-8 items-center justify-center text-xl leading-none text-neutral-400 hover:text-white">×</button>
      </div>
      <ol className="mt-2 space-y-1">
        {steps.map((s, i) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => {
                const next = done.includes(s.id) ? done : [...done, s.id];
                setDone(next);
                save({ done: next, dismissed: next.length === steps.length });
                if (next.length === steps.length) setShow(false);
                s.run();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-start hover:bg-white/5"
            >
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${done.includes(s.id) ? "bg-emerald-400 text-neutral-900" : "bg-amber-300 text-neutral-900"}`}>
                {done.includes(s.id) ? "✓" : i + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold">{s.title}</span>
                <span className="block text-[11px] text-neutral-400">{s.text}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
