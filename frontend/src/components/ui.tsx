"use client";

import React from "react";

export function Card({
  children,
  className = "",
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <div className={`card card-pad ${className}`} onClick={onClick}>
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}

const badgeTones: Record<string, string> = {
  green:
    "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-400",
  amber:
    "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-400",
  red: "bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-500/10 dark:text-rose-400",
  blue: "bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-500/10 dark:text-sky-400",
  indigo:
    "bg-indigo-50 text-indigo-700 ring-indigo-600/20 dark:bg-indigo-500/10 dark:text-indigo-400",
  slate:
    "bg-slate-100 text-slate-600 ring-slate-500/20 dark:bg-slate-500/10 dark:text-slate-400",
  purple:
    "bg-purple-50 text-purple-700 ring-purple-600/20 dark:bg-purple-500/10 dark:text-purple-400",
};

export const STATUS_TONE: Record<string, string> = {
  // tasks
  Pending: "slate",
  Assigned: "blue",
  "In Progress": "indigo",
  "Waiting for Approval": "amber",
  "Under Review": "purple",
  Completed: "green",
  Failed: "red",
  Cancelled: "slate",
  // employee status
  available: "green",
  busy: "amber",
  offline: "slate",
  needs_intervention: "red",
  // approval
  pending: "amber",
  approved: "green",
  rejected: "red",
  // projects
  planning: "blue",
  active: "indigo",
  on_hold: "amber",
};

export function Badge({
  children,
  tone = "slate",
  className = "",
}: {
  children: React.ReactNode;
  tone?: string;
  className?: string;
}) {
  const t = badgeTones[tone] ?? badgeTones.slate;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${t} ${className}`}
    >
      {children}
    </span>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = "indigo",
  onClick,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: "indigo" | "green" | "amber" | "red" | "blue" | "purple";
  onClick?: () => void;
}) {
  const accents: Record<string, string> = {
    indigo: "border-l-indigo-500",
    green: "border-l-emerald-500",
    amber: "border-l-amber-500",
    red: "border-l-rose-500",
    blue: "border-l-sky-500",
    purple: "border-l-purple-500",
  };
  return (
    <div
      onClick={onClick}
      className={`card border-l-4 p-4 ${accents[tone]} ${
        onClick ? "cursor-pointer transition hover:shadow-md" : ""
      }`}
    >
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
      </div>
      <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
        {value}
      </div>
      {hint && (
        <div className="mt-1 text-xs text-slate-400 dark:text-slate-500">
          {hint}
        </div>
      )}
    </div>
  );
}

export function Spinner({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-10 text-sm text-slate-500">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
      {label}
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="py-12 text-center">
      <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
        {title}
      </div>
      {hint && (
        <div className="mt-1 text-xs text-slate-400">{hint}</div>
      )}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  width = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  width?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className={`card w-full ${width} max-h-[85vh] overflow-y-auto p-0`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {title}
          </h3>
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            ✕
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function ErrorNote({ msg }: { msg: string }) {
  if (!msg) return null;
  return (
    <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400">
      {msg}
    </div>
  );
}

export function Progress({ value }: { value: number }) {
  const color =
    value >= 100
      ? "bg-emerald-500"
      : value >= 50
        ? "bg-brand-500"
        : value > 0
          ? "bg-amber-500"
          : "bg-slate-300";
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
      <div
        className={`h-full rounded-full ${color} transition-all`}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}
