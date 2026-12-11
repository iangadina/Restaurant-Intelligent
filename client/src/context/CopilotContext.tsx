import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  cancelAiAction,
  confirmAiAction,
  fetchAiConfig,
  streamCopilotChat,
  type AiConfig,
  type CopilotTurn,
  type PendingAction,
} from '@/services/aiService';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/context/ToastContext';
import { uid } from '@/lib/utils';

export interface CopilotToolTrace {
  id: string;
  name: string;
  label: string;
  state: 'running' | 'done' | 'error';
  summary?: string;
}

export interface CopilotPendingAction extends PendingAction {
  state: 'pending' | 'confirmed' | 'cancelled';
  result?: string;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status: 'streaming' | 'done' | 'error';
  tools?: CopilotToolTrace[];
  pending?: CopilotPendingAction[];
  error?: string;
}

interface CopilotContextValue {
  open: boolean;
  openPanel: () => void;
  closePanel: () => void;
  togglePanel: () => void;
  messages: CopilotMessage[];
  sending: boolean;
  config: AiConfig | null;
  configLoading: boolean;
  refreshConfig: () => Promise<void>;
  send: (message: string) => Promise<void>;
  confirmAction: (actionId: string) => Promise<void>;
  cancelAction: (actionId: string) => Promise<void>;
  clearHistory: () => void;
  busyActionId: string | null;
}

const CopilotContext = createContext<CopilotContextValue | null>(null);
const HISTORY_KEY = 'ri:copilot-history';
const MAX_PERSISTED = 40;

function loadHistory(): CopilotMessage[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<{ role?: unknown; content?: unknown }>;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          (item.role === 'user' || item.role === 'assistant') &&
          typeof item.content === 'string' &&
          item.content.trim(),
      )
      .slice(-MAX_PERSISTED)
      .map((item) => ({
        id: uid('msg'),
        role: item.role as 'user' | 'assistant',
        content: String(item.content),
        status: 'done' as const,
      }));
  } catch {
    return [];
  }
}

export function CopilotProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<CopilotMessage[]>(loadHistory);
  const [sending, setSending] = useState(false);
  const [config, setConfig] = useState<AiConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const { applyServerLeads } = useAppData();
  const toast = useToast();

  const refreshConfig = useCallback(async () => {
    setConfigLoading(true);
    try {
      const response = await fetchAiConfig();
      setConfig(response.config);
    } catch (error) {
      console.info('[copilot] could not load AI config', error);
    } finally {
      setConfigLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshConfig();
  }, [refreshConfig]);

  // Persist conversation text only; pending actions are server-side and expire.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const payload = messages
          .filter((message) => message.content.trim())
          .slice(-MAX_PERSISTED)
          .map((message) => ({ role: message.role, content: message.content }));
        window.localStorage.setItem(HISTORY_KEY, JSON.stringify(payload));
      } catch {
        // Ignore storage failures.
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [messages]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') {
        event.preventDefault();
        setOpen((value) => !value);
      } else if (event.key === 'Escape' && openRef.current) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  const openPanel = useCallback(() => setOpen(true), []);
  const closePanel = useCallback(() => setOpen(false), []);
  const togglePanel = useCallback(() => setOpen((value) => !value), []);

  const patchMessage = useCallback(
    (id: string, updater: (message: CopilotMessage) => CopilotMessage) => {
      setMessages((current) =>
        current.map((message) => (message.id === id ? updater(message) : message)),
      );
    },
    [],
  );

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || sending) return;

      const assistantId = uid('msg');
      const history: CopilotTurn[] = [
        ...messages
          .filter((message) => message.content.trim())
          .slice(-10)
          .map((message) => ({ role: message.role, content: message.content })),
        { role: 'user', content: text },
      ];

      setMessages((current) => [
        ...current,
        { id: uid('msg'), role: 'user', content: text, status: 'done' },
        {
          id: assistantId,
          role: 'assistant',
          content: '',
          status: 'streaming',
          tools: [],
          pending: [],
        },
      ]);
      setSending(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        await streamCopilotChat({
          messages: history,
          signal: controller.signal,
          onEvent: (event) => {
            if (event.type === 'text') {
              patchMessage(assistantId, (message) => ({
                ...message,
                content: message.content + event.delta,
              }));
              return;
            }
            if (event.type === 'tool_start') {
              patchMessage(assistantId, (message) => ({
                ...message,
                tools: [
                  ...(message.tools ?? []),
                  { id: event.id, name: event.name, label: event.label, state: 'running' },
                ],
              }));
              return;
            }
            if (event.type === 'tool_result') {
              patchMessage(assistantId, (message) => ({
                ...message,
                tools: (message.tools ?? []).map((tool) =>
                  tool.id === event.id
                    ? {
                        ...tool,
                        state: event.ok ? 'done' : 'error',
                        summary: event.summary,
                      }
                    : tool,
                ),
              }));
              return;
            }
            if (event.type === 'pending_action') {
              patchMessage(assistantId, (message) => ({
                ...message,
                pending: [
                  ...(message.pending ?? []),
                  { ...event.action, state: 'pending' },
                ],
              }));
              return;
            }
            if (event.type === 'error') {
              patchMessage(assistantId, (message) => ({
                ...message,
                status: 'error',
                error: event.message,
              }));
            }
          },
        });

        patchMessage(assistantId, (message) => ({
          ...message,
          status: message.status === 'error' ? 'error' : 'done',
        }));
      } catch (error) {
        if (controller.signal.aborted) return;
        const message =
          error instanceof Error ? error.message : 'The copilot could not answer. Try again.';
        patchMessage(assistantId, (current) => ({
          ...current,
          status: 'error',
          error: message,
        }));
      } finally {
        abortRef.current = null;
        setSending(false);
      }
    },
    [messages, patchMessage, sending],
  );

  const confirmAction = useCallback(
    async (actionId: string) => {
      setBusyActionId(actionId);
      try {
        const result = await confirmAiAction(actionId);
        applyServerLeads(result.leads);
        setMessages((current) =>
          current.map((message) => ({
            ...message,
            pending: message.pending?.map((action) =>
              action.id === actionId
                ? { ...action, state: 'confirmed', result: result.summary }
                : action,
            ),
          })),
        );
        toast.success('Copilot action applied', result.summary);
      } catch (error) {
        toast.error(
          'Could not apply the action',
          error instanceof Error ? error.message : 'Try asking the copilot again.',
        );
      } finally {
        setBusyActionId(null);
      }
    },
    [applyServerLeads, toast],
  );

  const cancelAction = useCallback(
    async (actionId: string) => {
      setBusyActionId(actionId);
      try {
        await cancelAiAction(actionId);
        setMessages((current) =>
          current.map((message) => ({
            ...message,
            pending: message.pending?.map((action) =>
              action.id === actionId ? { ...action, state: 'cancelled' } : action,
            ),
          })),
        );
        toast.info('Proposal discarded', 'Nothing was changed.');
      } catch {
        toast.info('Proposal discarded', 'Nothing was changed.');
      } finally {
        setBusyActionId(null);
      }
    },
    [toast],
  );

  const clearHistory = useCallback(() => {
    abortRef.current?.abort();
    setMessages([]);
    try {
      window.localStorage.removeItem(HISTORY_KEY);
    } catch {
      // Ignore storage failures.
    }
  }, []);

  const value = useMemo<CopilotContextValue>(
    () => ({
      open,
      openPanel,
      closePanel,
      togglePanel,
      messages,
      sending,
      config,
      configLoading,
      refreshConfig,
      send,
      confirmAction,
      cancelAction,
      clearHistory,
      busyActionId,
    }),
    [
      open,
      openPanel,
      closePanel,
      togglePanel,
      messages,
      sending,
      config,
      configLoading,
      refreshConfig,
      send,
      confirmAction,
      cancelAction,
      clearHistory,
      busyActionId,
    ],
  );

  return <CopilotContext.Provider value={value}>{children}</CopilotContext.Provider>;
}

export function useCopilot(): CopilotContextValue {
  const context = useContext(CopilotContext);
  if (!context) throw new Error('useCopilot must be used inside CopilotProvider');
  return context;
}
