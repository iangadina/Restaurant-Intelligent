import { uid } from '../../lib/utils';

export type PendingTool =
  | 'create_lead'
  | 'update_lead_status'
  | 'add_note'
  | 'log_contact'
  | 'bulk_update_status'
  | 'update_lead_contact'
  | 'save_lead_emails'
  | 'save_research'
  | 'delete_lead'
  | 'prepare_email';

export interface PendingAction {
  id: string;
  tool: PendingTool;
  /** Human-readable one-line description shown on the confirmation card. */
  label: string;
  /** Validated, JSON-safe arguments used when the owner confirms. */
  args: Record<string, unknown>;
  /** Extra fields for the UI (lead name, status, note preview, …). */
  preview: Record<string, unknown>;
  createdAt: string;
  expiresAt: number;
}

const TTL_MS = 15 * 60 * 1000;
const MAX_ACTIONS = 40;

const actions = new Map<string, PendingAction>();

function pruneExpired(now = Date.now()): void {
  for (const [id, action] of actions) {
    if (action.expiresAt <= now) actions.delete(id);
  }
}

export function createPendingAction(
  input: Omit<PendingAction, 'id' | 'createdAt' | 'expiresAt'>,
): PendingAction {
  pruneExpired();
  if (actions.size >= MAX_ACTIONS) {
    const oldest = [...actions.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    if (oldest) actions.delete(oldest.id);
  }
  const action: PendingAction = {
    ...input,
    id: uid('ai_act'),
    createdAt: new Date().toISOString(),
    expiresAt: Date.now() + TTL_MS,
  };
  actions.set(action.id, action);
  return action;
}

export function takePendingAction(id: string): PendingAction | null {
  pruneExpired();
  const action = actions.get(id) ?? null;
  if (action) actions.delete(id);
  return action;
}

export function cancelPendingAction(id: string): boolean {
  pruneExpired();
  return actions.delete(id);
}

/** Test helper. */
export function clearPendingActions(): void {
  actions.clear();
}

/** Test helper. */
export function pendingActionCount(): number {
  pruneExpired();
  return actions.size;
}
