"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";

const LEVELS = [
  { key: "all", label: "Every sign-in", hint: "All sign-ins, guest visits and access requests" },
  { key: "new", label: "New users", hint: "First sign-in of a new user, and access requests" },
  { key: "requests", label: "Access requests", hint: "Only when someone asks for creator access" },
  { key: "off", label: "Off", hint: "No Telegram messages" },
] as const;

type Level = (typeof LEVELS)[number]["key"];

/** Which events reach the admin's Telegram (RLS lets only admins read and change it) */
export default function AlertSettings() {
  const [level, setLevel] = useState<Level | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [ignoreOwn, setIgnoreOwn] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getSupabase()
      .from("admin_settings")
      .select("whatsapp_level, ignore_own_signins")
      .maybeSingle()
      .then(({ data, error }) => {
        if (error || !data) setStatus({ ok: false, text: "Settings are not available yet: run migrations 015 and 019 in Supabase" });
        else {
          setLevel(data.whatsapp_level as Level);
          setIgnoreOwn(data.ignore_own_signins as boolean);
        }
      });
  }, []);

  const choose = async (next: Level) => {
    setBusy(true);
    setStatus(null);
    const { error } = await getSupabase().from("admin_settings").update({ whatsapp_level: next }).eq("id", true);
    if (error) setStatus({ ok: false, text: error.message });
    else setLevel(next);
    setBusy(false);
  };

  const toggleOwn = async (next: boolean) => {
    setBusy(true);
    setStatus(null);
    const { error } = await getSupabase().from("admin_settings").update({ ignore_own_signins: next }).eq("id", true);
    if (error) setStatus({ ok: false, text: error.message });
    else setIgnoreOwn(next);
    setBusy(false);
  };

  const test = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const { data } = await getSupabase().auth.getSession();
      const res = await fetch("/api/admin/telegram-test", { method: "POST", headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` } });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setStatus(res.ok ? { ok: true, text: "Sent. Check your Telegram." } : { ok: false, text: body.error ?? "The test failed" });
    } catch {
      setStatus({ ok: false, text: "The test failed" });
    }
    setBusy(false);
  };

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">Telegram alerts</h3>
      <div className="space-y-2 rounded-xl bg-white/5 p-3 text-xs">
        <div role="radiogroup" aria-label="Telegram alerts" className="flex flex-wrap gap-1.5">
          {LEVELS.map((l) => (
            <button key={l.key} type="button" role="radio" aria-checked={level === l.key} disabled={busy || level === null} onClick={() => choose(l.key)} className={`rounded-lg px-2.5 py-1 font-semibold transition disabled:opacity-40 ${level === l.key ? "bg-amber-300 text-neutral-900" : "bg-white/10 hover:bg-white/15"}`}>
              {l.label}
            </button>
          ))}
        </div>
        <p className="text-neutral-400">{LEVELS.find((l) => l.key === level)?.hint}</p>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={ignoreOwn} disabled={busy || level === null} onChange={(e) => void toggleOwn(e.target.checked)} className="accent-amber-300" />
          Ignore own sign-ins
        </label>
        <button type="button" disabled={busy} onClick={test} className="rounded-lg bg-white/10 px-2.5 py-1 font-semibold hover:bg-white/15 disabled:opacity-40">Send test message</button>
        {status && <p role="status" className={status.ok ? "text-emerald-300" : "text-red-300"}>{status.text}</p>}
      </div>
    </section>
  );
}
