// The primary sign-in affordance.
//
// Sign-in is a full page (email + password) rather than a popup, so this button
// routes to /login. That is deliberate: credential entry needs a real form with
// validation, error states and password reset — none of which fit in a popup.

import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { cn } from "./ui";

export function AuthButton({
  label = "Sign in",
  className,
  size = "md",
}: {
  label?: string;
  className?: string;
  size?: "md" | "lg";
}) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => navigate("/login")}
      className={cn(
        "inline-flex items-center justify-center gap-2.5 rounded-xl font-semibold transition-all duration-150 select-none",
        "bg-accent text-accent-ink hover:bg-accent-hi shadow-gold",
        size === "lg" ? "px-7 py-3.5 text-[15px]" : "px-5 py-2.5 text-[14px]",
        className
      )}
    >
      {label === "Sign in" ? <SignInIcon /> : <UserPlusIcon />}
      {label}
    </button>
  );
}

function SignInIcon(): ReactNode {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
      <polyline points="10 17 15 12 10 7" />
      <line x1="15" y1="12" x2="3" y2="12" />
    </svg>
  );
}

function UserPlusIcon(): ReactNode {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <line x1="19" y1="8" x2="19" y2="14" />
      <line x1="22" y1="11" x2="16" y2="11" />
    </svg>
  );
}
