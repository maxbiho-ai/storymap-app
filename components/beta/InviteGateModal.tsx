"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { ACCESS_REVIEW_TIME, pendingRequestDate, redeemInviteCode, submitAccessRequest } from "@/lib/beta";

interface Props {
  userId: string;
  email: string;
  fullName: string;
  onClose: () => void;
  /** Code redeemed: access is on, open the uploader */
  onUnlocked: () => void;
}

const field =
  "w-full rounded-lg border border-white/10 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 outline-none placeholder:text-neutral-500 focus:border-amber-300/70";

/** Shown to a signed-in user without upload access: redeem an invite code, or request creator access */
export default function InviteGateModal({ userId, email, fullName, onClose, onUnlocked }: Props) {
  const [code, setCode] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  const [name, setName] = useState(fullName);
  const [message, setMessage] = useState("");
  const [reqBusy, setReqBusy] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);
  /** When the open request was sent (ISO), or null */
  const [sent, setSent] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void pendingRequestDate(userId).then((d) => alive && d && setSent(d));
    return () => {
      alive = false;
    };
  }, [userId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const redeem = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setCodeBusy(true);
    setCodeError(null);
    const r = await redeemInviteCode(code);
    setCodeBusy(false);
    if (r.ok) onUnlocked();
    else setCodeError(r.error);
  };

  const request = async (e: FormEvent) => {
    e.preventDefault();
    setReqBusy(true);
    setReqError(null);
    try {
      await submitAccessRequest({ userId, email, fullName: name, message });
      setSent(new Date().toISOString());
    } catch (err) {
      setReqError(err instanceof Error ? err.message : "Could not send the request");
    } finally {
      setReqBusy(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="beta-title" className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-neutral-950 p-5 text-neutral-100 shadow-2xl ring-1 ring-white/10">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">Invite-only beta</p>
            <h2 id="beta-title" className="text-lg font-semibold">Uploading is by approval during the beta</h2>
            <p className="mt-1 text-xs text-neutral-400">Browsing the map, filtering and trip planning are free for everyone. To put your own photos on the map, ask for upload access below, or redeem an invite code.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-2xl leading-none text-neutral-500 hover:text-white">×</button>
        </div>

        {sent ? (
          <div role="status" className="space-y-1 rounded-xl bg-emerald-400/10 px-3 py-3 text-sm text-emerald-200">
            <p className="font-semibold">✓ Request received · waiting for review</p>
            <p className="text-xs">
              Sent {new Date(sent).toLocaleDateString("en-GB", { day: "numeric", month: "long" })} for {email}. We review every request by hand, {ACCESS_REVIEW_TIME}. Once approved, press Upload again.
            </p>
          </div>
        ) : (
          <form onSubmit={request} className="space-y-2">
            <p className="text-sm font-semibold">Request upload access</p>
            <p className="text-xs text-neutral-400">Free during beta. Reviewed by hand, {ACCESS_REVIEW_TIME}.</p>
            <input value={email} readOnly aria-label="Email" className={`${field} opacity-70`} />
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Name" maxLength={80} className={field} />
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Optional: tell us what you shoot (max 500 characters)"
              aria-label="Message"
              maxLength={500}
              rows={3}
              className={`${field} resize-none`}
            />
            {reqError && <p className="text-xs text-red-300">{reqError}</p>}
            <button type="submit" disabled={reqBusy} className="w-full min-h-11 rounded-lg bg-amber-300 px-4 py-2 text-sm font-semibold text-neutral-900 hover:bg-amber-200 disabled:opacity-40">
              {reqBusy ? "Sending…" : "Request Upload Access"}
            </button>
          </form>
        )}

        <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-wide text-neutral-500">
          <span className="h-px flex-1 bg-white/10" /> or <span className="h-px flex-1 bg-white/10" />
        </div>

        <form onSubmit={redeem} className="space-y-2">
          <label htmlFor="invite-code" className="text-sm font-semibold">Have an invite code?</label>
          <div className="flex gap-2">
            <input
              id="invite-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="BETA-XXXXXX"
              autoComplete="off"
              spellCheck={false}
              className={`${field} font-mono uppercase tracking-wider`}
            />
            <button type="submit" disabled={codeBusy || !code.trim()} className="shrink-0 rounded-lg bg-white/10 px-4 py-2 text-sm font-semibold hover:bg-white/15 disabled:opacity-40">
              {codeBusy ? "Checking…" : "Redeem"}
            </button>
          </div>
          {codeError && <p className="text-xs text-red-300">{codeError}</p>}
        </form>
      </div>
    </div>,
    document.body,
  );
}
