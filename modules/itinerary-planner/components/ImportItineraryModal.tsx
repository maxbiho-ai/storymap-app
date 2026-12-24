"use client";

import { useEffect, useRef, useState } from "react";
import AiBadge from "@/components/AiBadge";
import { isoDate } from "@/lib/trip";
import { requestParse } from "../api";
import { buildTrip } from "../geocode";
import { PROMPT_EN, PROMPT_HE } from "../prompt";
import { useImportStore, type ImportTab } from "../store";
import { MAX_RAW_TEXT } from "../types";

const input = "w-full rounded-lg border border-white/10 bg-[#0F172A] px-3 py-2 text-sm text-white outline-none placeholder:text-slate-500 focus:border-[#FACC15]";
const primary = "rounded-xl bg-[#FACC15] px-4 py-2.5 text-sm font-bold text-slate-900 hover:bg-[#EAB308] disabled:opacity-50";

type Progress = { phase: "parse" } | { phase: "geocode"; done: number; total: number };

/** Step 1: paste an itinerary (tab A) or copy the helper prompt (tab B) */
export default function ImportItineraryModal({ signedIn, onRequireLogin }: { signedIn: boolean; onRequireLogin: () => void }) {
  const tab = useImportStore((s) => s.modal);
  const openModal = useImportStore((s) => s.openModal);
  const closeModal = useImportStore((s) => s.closeModal);
  const startReview = useImportStore((s) => s.startReview);

  // Kept while the modal is closed, so a sign-in or an accidental close never loses the paste
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [startDate, setStartDate] = useState("");
  const [enrich, setEnrich] = useState(true);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState<"en" | "he">("en");
  const [copied, setCopied] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const cancel = () => {
    abort.current?.abort();
    setProgress(null);
  };
  const close = () => {
    cancel();
    setError(null);
    closeModal();
  };

  useEffect(() => {
    if (!tab) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  if (!tab) return null;

  const generate = async () => {
    if (!signedIn) {
      close();
      return onRequireLogin();
    }
    if (text.trim().length < 10) return setError("Paste your itinerary first");
    const controller = new AbortController();
    abort.current = controller;
    setError(null);
    setProgress({ phase: "parse" });
    try {
      const itinerary = await requestParse({ rawText: text.trim(), enrichPhotoSpots: enrich }, controller.signal);
      const { trip, dropped } = await buildTrip(itinerary, {
        title,
        startDate: startDate || isoDate(new Date()),
        sourceText: text.trim(),
        signal: controller.signal,
        onProgress: (done, total) => setProgress({ phase: "geocode", done, total }),
      });
      if (controller.signal.aborted) return;
      if (!trip.days.some((d) => d.stops.length)) throw new Error("None of the places could be located on the map");
      setProgress(null);
      startReview(trip, dropped);
    } catch (e) {
      if (controller.signal.aborted) return;
      setProgress(null);
      setError(e instanceof Error ? e.message : "The import failed");
    }
  };

  const prompt = lang === "en" ? PROMPT_EN : PROMPT_HE;
  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy was blocked by the browser. Select the text and copy it.");
    }
  };

  const tabButton = (key: ImportTab, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === key}
      disabled={Boolean(progress)}
      onClick={() => openModal(key)}
      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${tab === key ? "bg-[#FACC15] text-slate-900" : "text-slate-300 hover:bg-white/10"}`}
    >
      {label}
    </button>
  );

  const geocoding = progress?.phase === "geocode";
  const stage = (label: string, state: "done" | "active" | "waiting") => (
    <li className={`flex items-center gap-2 ${state === "waiting" ? "text-slate-500" : "text-slate-100"}`}>
      <span aria-hidden className={`flex h-4 w-4 items-center justify-center text-[#FACC15] ${state === "active" ? "animate-pulse" : ""}`}>
        {state === "done" ? "✓" : state === "active" ? "●" : "○"}
      </span>
      {label}
    </li>
  );

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-2 backdrop-blur-sm sm:items-center" onPointerDown={(e) => e.target === e.currentTarget && !progress && close()}>
      <div role="dialog" aria-modal="true" aria-label="Import AI Itinerary" className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#1E293B] text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold">✨ Import AI Itinerary</h2>
            <AiBadge note="up to 8 per 10 min" />
          </div>
          <button type="button" onClick={close} aria-label="Close" className="text-xl leading-none text-slate-400 hover:text-white">×</button>
        </div>
        <div role="tablist" className="flex gap-1 px-4 pt-3">
          {tabButton("paste", "Paste Itinerary")}
          {tabButton("prompt", "Copy AI Prompt")}
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {progress ? (
            <div className="space-y-4 py-6" aria-live="polite">
              <ol className="mx-auto w-fit space-y-2 text-sm">
                {stage("Parsing days & stops...", geocoding ? "done" : "active")}
                {stage("Finding golden-hour photo spots...", geocoding ? "done" : "active")}
                {stage(`Geocoding coordinates...${progress.phase === "geocode" ? ` ${progress.done}/${progress.total}` : ""}`, geocoding ? "active" : "waiting")}
              </ol>
              <p className="text-center text-[11px] text-slate-400">A long trip can take up to a minute.</p>
              <div className="flex justify-center">
                <button type="button" onClick={cancel} className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20">Cancel</button>
              </div>
            </div>
          ) : tab === "paste" ? (
            <>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={MAX_RAW_TEXT}
                rows={10}
                dir="auto"
                aria-label="Itinerary text"
                placeholder="Paste the itinerary from ChatGPT, Claude, Gemini or your own notes, in any language"
                className={`${input} resize-y`}
              />
              <p className="-mt-2 text-end text-[11px] tabular-nums text-slate-500">
                {text.length.toLocaleString("en-US")} / {MAX_RAW_TEXT.toLocaleString("en-US")}
              </p>
              <div className="grid gap-2 sm:grid-cols-[1fr_11rem]">
                <label className="text-[11px] text-slate-400">
                  Trip Title (optional)
                  <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} dir="auto" placeholder="Detected from the text" className={`${input} mt-0.5`} />
                </label>
                <label className="text-[11px] text-slate-400">
                  Start Date (optional)
                  <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={`${input} mt-0.5 [color-scheme:dark]`} />
                </label>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                <input type="checkbox" checked={enrich} onChange={(e) => setEnrich(e.target.checked)} className="h-4 w-4 accent-[#FACC15]" />
                Auto-suggest extra photography spots along the route
              </label>
            </>
          ) : (
            <>
              <p className="text-xs text-slate-300">Paste this into ChatGPT, Claude or Gemini, fill in the brackets, then bring the answer back to the first tab.</p>
              <div className="flex gap-1">
                {(["en", "he"] as const).map((l) => (
                  <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)} className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${lang === l ? "bg-white/20" : "text-slate-400 hover:bg-white/10"}`}>
                    {l === "en" ? "English" : "עברית"}
                  </button>
                ))}
              </div>
              <pre dir={lang === "he" ? "rtl" : "ltr"} className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg bg-[#0F172A] p-3 font-sans text-xs leading-relaxed text-slate-200">{prompt}</pre>
            </>
          )}
          {error && <p role="alert" className="rounded-lg bg-red-950/70 px-3 py-2 text-xs text-red-200">{error}</p>}
        </div>

        {!progress && (
          <div className="flex justify-end border-t border-white/10 px-4 py-3">
            {tab === "paste" ? (
              <button type="button" onClick={generate} disabled={text.trim().length < 10} className={primary}>Generate Photo Map</button>
            ) : (
              <button type="button" onClick={copyPrompt} className={primary}>{copied ? "Copied ✓" : "📋 Copy Prompt"}</button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
