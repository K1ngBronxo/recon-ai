// The account page.
//
// Shows who you are and what your account holds. The app is free and open
// source, so there is no plan, subscription or billing state to display: the
// account exists only to keep your saved analyses and share links together.

import { useNavigate } from "react-router-dom";
import {
  CalendarDays,
  Check,
  LogOut,
  Mail,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";
import { useAuth } from "../../lib/auth";

export function ProfilePage() {
  const { user, profile, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    try {
      await signOut();
    } finally {
      navigate("/", { replace: true });
    }
  };

  const name = profile?.name || user?.name || "User";
  const email = profile?.email || user?.email || "";
  const avatar = profile?.photoURL || user?.photoURL || "";
  const memberSince = profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString() : null;

  return (
    <div className="mx-auto max-w-3xl px-5 py-8 sm:px-8">
      <div className="text-[12px] font-semibold uppercase tracking-[0.18em] text-accent">Profile</div>
      <h1 className="mt-1.5 text-[26px] font-bold tracking-tight text-heading sm:text-[30px]">Your account</h1>

      {/* Identity */}
      <div className="mt-6 overflow-hidden rounded-2xl border border-line-200">
        <div className="h-28 bg-gradient-to-r from-gold-500/[0.14] via-ink-850 to-ink-900" />
        <div className="relative bg-surface-100 px-6 pb-6">
          <div className="-mt-10 flex items-end gap-4">
            {avatar ? (
              <img src={avatar} alt="" className="h-20 w-20 rounded-2xl object-cover ring-4 ring-ink-950" />
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-gold-500/15 text-2xl font-bold text-accent-hi ring-4 ring-ink-950">
                {name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="pb-1">
              <div className="text-[18px] font-semibold text-heading">{name}</div>
              {memberSince && (
                <div className="flex items-center gap-1.5 text-[12.5px] text-muted">
                  <CalendarDays size={12} /> Member since {memberSince}
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 grid gap-3 border-t border-line-200 pt-5 sm:grid-cols-2">
            <div className="flex items-center gap-3 rounded-xl border border-line-200 bg-ink-900/40 px-4 py-3">
              <Mail size={15} className="shrink-0 text-accent" />
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wider text-faint">Email</div>
                <div className="truncate text-[13.5px] text-heading">{email || "-"}</div>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-line-200 bg-ink-900/40 px-4 py-3">
              <UserRound size={15} className="shrink-0 text-accent" />
              <div>
                <div className="text-[11px] uppercase tracking-wider text-faint">Signed in with</div>
                <div className="text-[13.5px] text-heading">Email</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Account status */}
      <div className="mt-6 rounded-2xl border border-line-300 bg-gradient-to-b from-gold-500/[0.07] to-transparent p-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-gold-500/30 bg-gold-500/10">
            <Sparkles size={17} className="text-accent" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[16px] font-semibold text-heading">Free &amp; open source</span>
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">
                <Check size={10} />
                Full access
              </span>
            </div>
            <div className="mt-0.5 text-[12.5px] text-muted">
              Every feature is available with no plan, trial or payment.
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-start gap-2 rounded-xl border border-line-200 bg-ink-900/40 px-4 py-3 text-[12.5px] leading-relaxed text-muted">
          <ShieldCheck size={14} className="mt-0.5 shrink-0 text-accent" />
          <span>
            Signing in keeps your saved analyses and share links together. Your AI key stays in this
            browser and is sent only to the provider you choose.
          </span>
        </div>
      </div>

      {/* Sign out */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line-200 bg-surface-100 px-6 py-5">
        <p className="text-[12px] text-faint">
          Signed in with your email account. Signing out returns you to the landing page.
        </p>
        <button
          onClick={handleSignOut}
          className="inline-flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-[13.5px] font-semibold text-red-300 transition hover:bg-red-500/20"
        >
          <LogOut size={15} />
          Sign out
        </button>
      </div>
    </div>
  );
}
