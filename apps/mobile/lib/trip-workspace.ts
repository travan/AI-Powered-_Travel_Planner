import { mobileApiUrl } from "./api";
import { getAuthSession } from "./auth-provider";
import { getTripRolePermissions, type TripRole, type TripRolePermissions } from "@travel/types";

export type WorkspaceMember = {
  userId: string;
  displayName?: string | null;
  email?: string | null;
  role: TripRole;
  status: "invited" | "active" | "removed";
};

// The production workspace endpoint returns a summary, with permissions derived
// from the membership role using the same rules as the web application.
export type WorkspaceResponse = {
  title: string;
  primaryCitySlug: string | null;
  membership: WorkspaceMember;
  members: WorkspaceMember[];
};

export type Workspace = WorkspaceResponse & {
  permissions: TripRolePermissions;
};

export function normalizeWorkspace(data: WorkspaceResponse): Workspace {
  return { ...data, permissions: getTripRolePermissions(data.membership.role) };
}

export type WorkspaceActivity = {
  id: string;
  title: string;
  category: string;
  scheduledAt: string | null;
  locationName: string | null;
  address: string | null;
  estimatedCost: number | null;
  currency: string;
  createdByUserId: string;
  status: string;
  participants: Array<{ userId: string; status: "joined" | "declined" | "maybe" }>;
};

export type WorkspaceExpense = {
  id: string;
  title: string;
  amount: number;
  currency: string;
  paidByUserId: string;
  activityId: string | null;
  status: string;
  splits: Array<{ id: string; userId: string; amount: number; status: string }>;
};

export async function workspaceRequest<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const session = await getAuthSession();
  if (!session?.access_token) throw new Error("Please sign in to access this trip.");
  const response = await fetch(mobileApiUrl(path), {
    method,
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data?.message;
    throw new Error(
      Array.isArray(message) ? message.join(", ") :
        typeof message === "string" ? message : `Request failed (${response.status}).`,
    );
  }
  return data as T;
}

export function memberName(member: WorkspaceMember | undefined, fallback: string) {
  const candidates = [member?.displayName, member?.email, fallback];
  for (const candidate of candidates) {
    const value = candidate?.trim();
    if (!value || value.length > 48) continue;
    // Avoid showing bearer/JWT-like identifiers returned by incomplete mock profiles.
    if (/^[A-Za-z0-9_-]{48,}\.[A-Za-z0-9_-]+\./.test(value)) continue;
    return value;
  }
  return "Traveler";
}

export function formatMoney(amount: number, currency: string) {
  return `${amount.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currency}`;
}

export function calculateBalances(expenses: WorkspaceExpense[]) {
  const balances = new Map<string, Map<string, number>>();
  for (const expense of expenses) {
    if (expense.status === "rejected" || expense.status === "void") continue;
    const currency = balances.get(expense.currency) ?? new Map<string, number>();
    balances.set(expense.currency, currency);
    currency.set(expense.paidByUserId, (currency.get(expense.paidByUserId) ?? 0) + expense.amount);
    for (const split of expense.splits) {
      // Settled shares have already been paid to the payer. Waived shares
      // remain with the payer and do not create a debt.
      if (split.status === "settled" || split.status === "waived") {
        currency.set(expense.paidByUserId, (currency.get(expense.paidByUserId) ?? 0) - split.amount);
        continue;
      }
      currency.set(split.userId, (currency.get(split.userId) ?? 0) - split.amount);
    }
  }
  return balances;
}
