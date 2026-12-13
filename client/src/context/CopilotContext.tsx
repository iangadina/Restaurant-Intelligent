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
  mailtoUrl?: string;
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

export interface CopilotChat {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: CopilotMessage[];
}

export interface CopilotChatSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
}

interface CopilotContextValue {
  open: boolean;
  openPanel: () => void;
  closePanel: () => void;
  togglePanel: () => void;
  messages: CopilotMessage[];
  chatList: CopilotChatSummary[];
  activeChatId: string;
  activeChatTitle: string;
  newChat: () => void;
  selectChat: (id: string) => void;
  deleteChat: (id: string) => void;
  renameChat: (id: string, title: string) => void;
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

interface ChatState {
  chats: CopilotChat[];
  activeChatId: string;
}

const CopilotContext = createContext<CopilotContextValue | null>(null);
const CHATS_KEY = 'ri:copilot-chats-v2';
const ACTIVE_CHAT_KEY = 'ri:copilot-chats-active';
const LEGACY_KEY = 'ri:copilot-history';
const MAX_CHATS = 20;
const MAX_MESSAGES = 60;
const HISTORY_TURNS = 10;

function createChat(title = 'New chat'): CopilotChat {
  const now = new Date().toISOString();
  return { id: uid('chat'), title, createdAt: now, updatedAt: now, messages: [] };
}

function titleFromText(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return 'New chat';
  return clean.length > 42 ? `${clean.slice(0, 42)}…` : clean;
}

function loadStoredChats(): CopilotChat[] {
  try {
    const raw = window.localStorage.getItem(CHATS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];

    return parsed.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const chat = item as Record<string, unknown>;
      if (typeof chat.id !== 'string' || typeof chat.title !== 'string') return [];
      if (!Array.isArray(chat.messages)) return [];

      const messages: CopilotMessage[] = chat.messages.flatMap((message) => {
        if (!message || typeof message !== 'object') return [];
        const entry = message as Record<string, unknown>;
        if (entry.role !== 'user' && entry.role !== 'assistant') return [];
        if (typeof entry.content !== 'string' || !entry.content.trim()) return [];
        return [
          {
            id: uid('msg'),
            role: entry.role as 'user' | 'assistant',
            content: entry.content,
            status: 'done' as const,
          },
        ];
      });

      return [
        {
          id: chat.id,
          title: chat.title,
          createdAt: typeof chat.createdAt === 'string' ? chat.createdAt : new Date().toISOString(),
          updatedAt: typeof chat.updatedAt === 'string' ? chat.updatedAt : new Date().toISOString(),
          messages: messages.slice(-MAX_MESSAGES),
        },
      ];
    });
  } catch {
    return [];
  }
}

function migrateLegacyHistory(): CopilotChat[] {
  try {
    const raw = window.localStorage.getItem(LEGACY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<{ role?: unknown; content?: unknown }>;
    if (!Array.isArray(parsed)) return [];
    const chat = createChat('Earlier conversation');
    chat.messages = parsed.flatMap((item) => {
      if (item.role !== 'user' && item.role !== 'assistant') return [];
      if (typeof item.content !== 'string' || !item.content.trim()) return [];
      return [
        {
          id: uid('msg'),
          role: item.role as 'user' | 'assistant',
          content: item.content,
          status: 'done' as const,
        },
      ];
    });
    return chat.messages.length > 0 ? [chat] : [];
  } catch {
    return [];
  }
}

function loadChatState(): ChatState {
  const stored = loadStoredChats();
  const migrated = stored.length > 0 ? stored : migrateLegacyHistory();
  const chats = (migrated.length > 0 ? migrated : [createChat()]).slice(0, MAX_CHATS);
  let activeChatId = chats[0].id;
  try {
    const saved = window.localStorage.getItem(ACTIVE_CHAT_KEY);
    if (saved && chats.some((chat) => chat.id === saved)) activeChatId = saved;
  } catch {
    // Ignore storage failures.
  }
  return { chats, activeChatId };
}

export function CopilotProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [chatState, setChatState] = useState<ChatState>(loadChatState);
  const [sending, setSending] = useState(false);
  const [config, setConfig] = useState<AiConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const { applyServerLeads, applyServerLeadDeletion } = useAppData();
  const toast = useToast();

  const activeChat =
    chatState.chats.find((chat) => chat.id === chatState.activeChatId) ?? chatState.chats[0];
  const messages = activeChat?.messages ?? [];

  const chatList = useMemo<CopilotChatSummary[]>(
    () =>
      [...chatState.chats]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((chat) => ({
          id: chat.id,
          title: chat.title,
          createdAt: chat.createdAt,
          updatedAt: chat.updatedAt,
          messageCount: chat.messages.length,
        })),
    [chatState.chats],
  );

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
        const payload = chatState.chats.slice(0, MAX_CHATS).map((chat) => ({
          id: chat.id,
          title: chat.title,
          createdAt: chat.createdAt,
          updatedAt: chat.updatedAt,
          messages: chat.messages
            .filter((message) => message.content.trim())
            .slice(-MAX_MESSAGES)
            .map((message) => ({ role: message.role, content: message.content })),
        }));
        window.localStorage.setItem(CHATS_KEY, JSON.stringify(payload));
        window.localStorage.setItem(ACTIVE_CHAT_KEY, chatState.activeChatId);
        window.localStorage.removeItem(LEGACY_KEY);
      } catch {
        // Ignore storage failures.
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [chatState]);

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

  const newChat = useCallback(() => {
    const chat = createChat();
    setChatState((current) => ({
      chats: [chat, ...current.chats].slice(0, MAX_CHATS),
      activeChatId: chat.id,
    }));
  }, []);

  const selectChat = useCallback((id: string) => {
    setChatState((current) =>
      current.chats.some((chat) => chat.id === id)
        ? { ...current, activeChatId: id }
        : current,
    );
  }, []);

  const deleteChat = useCallback((id: string) => {
    setChatState((current) => {
      const remaining = current.chats.filter((chat) => chat.id !== id);
      if (remaining.length === 0) {
        const chat = createChat();
        return { chats: [chat], activeChatId: chat.id };
      }
      return {
        chats: remaining,
        activeChatId: current.activeChatId === id ? remaining[0].id : current.activeChatId,
      };
    });
  }, []);

  const renameChat = useCallback((id: string, title: string) => {
    const nextTitle = title.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!nextTitle) return;
    setChatState((current) => ({
      ...current,
      chats: current.chats.map((chat) =>
        chat.id === id ? { ...chat, title: nextTitle, updatedAt: new Date().toISOString() } : chat,
      ),
    }));
  }, []);

  const patchChat = useCallback(
    (chatId: string, updater: (chat: CopilotChat) => CopilotChat) => {
      setChatState((current) => ({
        ...current,
        chats: current.chats.map((chat) => (chat.id === chatId ? updater(chat) : chat)),
      }));
    },
    [],
  );

  const patchMessage = useCallback(
    (chatId: string, id: string, updater: (message: CopilotMessage) => CopilotMessage) => {
      patchChat(chatId, (chat) => ({
        ...chat,
        updatedAt: new Date().toISOString(),
        messages: chat.messages.map((message) => (message.id === id ? updater(message) : message)),
      }));
    },
    [patchChat],
  );

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || sending) return;

      const chatId = activeChat?.id;
      if (!chatId) return;

      const history: CopilotTurn[] = [
        ...activeChat.messages
          .filter((message) => message.content.trim())
          .slice(-HISTORY_TURNS)
          .map((message) => ({ role: message.role, content: message.content })),
        { role: 'user', content: text },
      ];

      const assistantId = uid('msg');
      const startedAt = new Date().toISOString();

      patchChat(chatId, (chat) => {
        const hasUserMessage = chat.messages.some((message) => message.role === 'user');
        return {
          ...chat,
          title: hasUserMessage ? chat.title : titleFromText(text),
          updatedAt: startedAt,
          messages: [
            ...chat.messages,
            { id: uid('msg'), role: 'user', content: text, status: 'done' },
            {
              id: assistantId,
              role: 'assistant',
              content: '',
              status: 'streaming',
              tools: [],
              pending: [],
            },
          ],
        };
      });
      setSending(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        await streamCopilotChat({
          messages: history,
          signal: controller.signal,
          onEvent: (event) => {
            if (event.type === 'text') {
              patchMessage(chatId, assistantId, (message) => ({
                ...message,
                content: message.content + event.delta,
              }));
              return;
            }
            if (event.type === 'tool_start') {
              patchMessage(chatId, assistantId, (message) => ({
                ...message,
                tools: [
                  ...(message.tools ?? []),
                  { id: event.id, name: event.name, label: event.label, state: 'running' },
                ],
              }));
              return;
            }
            if (event.type === 'tool_result') {
              patchMessage(chatId, assistantId, (message) => ({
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
              patchMessage(chatId, assistantId, (message) => ({
                ...message,
                pending: [
                  ...(message.pending ?? []),
                  { ...event.action, state: 'pending' },
                ],
              }));
              return;
            }
            if (event.type === 'error') {
              patchMessage(chatId, assistantId, (message) => ({
                ...message,
                status: 'error',
                error: event.message,
              }));
            }
          },
        });

        patchMessage(chatId, assistantId, (message) => ({
          ...message,
          status: message.status === 'error' ? 'error' : 'done',
        }));
      } catch (error) {
        if (controller.signal.aborted) return;
        const message =
          error instanceof Error ? error.message : 'The copilot could not answer. Try again.';
        patchMessage(chatId, assistantId, (current) => ({
          ...current,
          status: 'error',
          error: message,
        }));
      } finally {
        abortRef.current = null;
        setSending(false);
      }
    },
    [activeChat, patchChat, patchMessage, sending],
  );

  const confirmAction = useCallback(
    async (actionId: string) => {
      setBusyActionId(actionId);
      try {
        const result = await confirmAiAction(actionId);
        applyServerLeads(result.leads);
        if (result.deletedLeadIds?.length) applyServerLeadDeletion(result.deletedLeadIds);
        setChatState((current) => ({
          ...current,
          chats: current.chats.map((chat) => ({
            ...chat,
            messages: chat.messages.map((message) => ({
              ...message,
              pending: message.pending?.map((action) =>
                action.id === actionId
                  ? {
                      ...action,
                      state: 'confirmed',
                      result: result.summary,
                      mailtoUrl: result.mailtoUrl,
                    }
                  : action,
              ),
            })),
          })),
        }));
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
    [applyServerLeadDeletion, applyServerLeads, toast],
  );

  const cancelAction = useCallback(
    async (actionId: string) => {
      setBusyActionId(actionId);
      try {
        await cancelAiAction(actionId);
        setChatState((current) => ({
          ...current,
          chats: current.chats.map((chat) => ({
            ...chat,
            messages: chat.messages.map((message) => ({
              ...message,
              pending: message.pending?.map((action) =>
                action.id === actionId ? { ...action, state: 'cancelled' } : action,
              ),
            })),
          })),
        }));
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
    if (!activeChat) return;
    patchChat(activeChat.id, (chat) => ({
      ...chat,
      title: 'New chat',
      updatedAt: new Date().toISOString(),
      messages: [],
    }));
  }, [activeChat, patchChat]);

  const value = useMemo<CopilotContextValue>(
    () => ({
      open,
      openPanel,
      closePanel,
      togglePanel,
      messages,
      chatList,
      activeChatId: activeChat?.id ?? '',
      activeChatTitle: activeChat?.title ?? 'New chat',
      newChat,
      selectChat,
      deleteChat,
      renameChat,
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
      chatList,
      activeChat,
      newChat,
      selectChat,
      deleteChat,
      renameChat,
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
