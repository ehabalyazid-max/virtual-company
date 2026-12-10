/**
 * Pure frontend logic (unit-tested with Vitest — no DOM/network needed).
 */

/** Task status machine — mirrors backend/app/services/rbac.py */
export const TASK_TRANSITIONS: Record<string, string[]> = {
  Pending: ["Assigned", "Cancelled", "In Progress"],
  Assigned: ["In Progress", "Cancelled", "Pending"],
  "In Progress": ["Waiting for Approval", "Under Review", "Failed", "Cancelled", "Completed"],
  "Waiting for Approval": ["Under Review", "In Progress", "Cancelled", "Failed"],
  "Under Review": ["Completed", "In Progress", "Failed", "Cancelled"],
  Completed: [],
  Failed: ["Assigned", "Pending", "Cancelled"],
  Cancelled: [],
};

export function canTransition(from: string, to: string): boolean {
  if (from === to) return true;
  return (TASK_TRANSITIONS[from] ?? []).includes(to);
}

export const STATUS_TONE: Record<string, string> = {
  Pending: "slate",
  Assigned: "blue",
  "In Progress": "indigo",
  "Waiting for Approval": "amber",
  "Under Review": "purple",
  Completed: "green",
  Failed: "red",
  Cancelled: "slate",
  available: "green",
  busy: "amber",
  offline: "slate",
  needs_intervention: "red",
  pending: "amber",
  approved: "green",
  rejected: "red",
};

export function toneFor(status: string): string {
  return STATUS_TONE[status] ?? "slate";
}

/** Floor plan lookup for the 3D world (mirrors backend desk_position) */
export function floorOfDesk(
  desk: { floor: number; x?: number; z?: number } | null | undefined,
): number {
  return desk?.floor ?? 0;
}

/** Detects whether a CEO message looks like a work order (same heuristic as backend) */
export function looksLikeWorkOrder(text: string): boolean {
  const t = text.toLowerCase();
  const keys = [
    "do ", "create", "build", "run ", "execute", "prepare", "start", "launch",
    "develop", "write a plan", "assign",
  ];
  return keys.some((k) => t.includes(k));
}

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}
