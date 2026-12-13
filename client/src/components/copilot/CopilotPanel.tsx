import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  History,
  Loader2,
  Mail,
  MessageSquare,
  Plus,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useCopilot, type CopilotMessage, type CopilotPendingAction } from '@/context/CopilotContext';
import { cn } from '@/lib/utils';

const QUICK_PROMPTS = [
  'Find high-potential venues in Nairobi that are not leads yet',
  'What should I follow up on today?',
  'Summarise my pipeline in five lines',
  'Which leads have the best contact data?',
];

export function CopilotPanel() {
  const {
    open,
    closePanel,
    messages,
    chatList,
    activeChatId,
    activeChatTitle,
    newChat,
    selectChat,
    deleteChat,
    sending,
    send,
    config,
    confirmAction,
    cancelAction,
    busyActionId,
  } = useCopilot();
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setHistoryOpen(false);
  }, [open, activeChatId]);

  useEffect(() => {
    if (!open) return;
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, open]);

  if (!open) return null;

  const submit = () => {
    const text = draft.trim();
    if (!text || sending) return;
    setDraft('');
    void send(text);
  };

  const configured = config?.configured ?? false;
  const providerLabel =
    config && config.provider !== 'none'
      ? `${config.provider}${config.model ? ` · ${config.model}` : ''}`
      : 'Not configured';

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-ink-950/30 backdrop-blur-[1px] md:hidden"
        onClick={closePanel}
        aria-hidden="true"
      />

      <aside
        role="complementary"
        aria-label="AI copilot"
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[430px] flex-col border-l border-ink-200 bg-white shadow-[-24px_0_60px_-30px_rgba(15,23,42,0.35)]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-ink-100 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink-950 text-white">
              <Sparkles className="h-4 w-4" />
              <span
                className={cn(
                  'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white',
                  configured ? 'bg-emerald-500' : 'bg-amber-400',
                )}
              />
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-ink-950">Copilot</p>
              <p
                className="max-w-[190px] truncate text-[10px] font-medium text-ink-500"
                title={providerLabel}
              >
                {activeChatTitle}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={newChat}
              title="New chat"
              aria-label="New chat"
              className="rounded-lg p-2 text-ink-400 transition hover:bg-ink-50 hover:text-ink-700"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setHistoryOpen((value) => !value)}
              title="Chat history"
              aria-label="Chat history"
              aria-expanded={historyOpen}
              className={cn(
                'rounded-lg p-2 transition hover:bg-ink-50 hover:text-ink-700',
                historyOpen ? 'bg-ink-100 text-ink-800' : 'text-ink-400',
              )}
            >
              <History className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={closePanel}
              title="Close copilot (Esc)"
              aria-label="Close copilot"
              className="rounded-lg p-2 text-ink-400 transition hover:bg-ink-50 hover:text-ink-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {historyOpen ? (
          <div className="absolute inset-x-3 top-[68px] z-20 rounded-xl border border-ink-200 bg-white p-1.5 shadow-float">
            <div className="flex items-center justify-between px-1.5 pb-1.5 pt-1">
              <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">
                Chats
              </p>
              <button
                type="button"
                onClick={() => {
                  newChat();
                  setHistoryOpen(false);
                }}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 hover:bg-brand-50"
              >
                <Plus className="h-3 w-3" /> New
              </button>
            </div>
            <div className="max-h-[280px] space-y-0.5 overflow-y-auto">
              {chatList.map((chat) => (
                <div
                  key={chat.id}
                  className={cn(
                    'group flex items-center gap-1 rounded-lg',
                    chat.id === activeChatId ? 'bg-ink-100' : 'hover:bg-ink-50',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => selectChat(chat.id)}
                    className="min-w-0 flex-1 px-2 py-1.5 text-left"
                  >
                    <p className="truncate text-[11px] font-semibold text-ink-800">{chat.title}</p>
                    <p className="text-[9px] text-ink-400">
                      {chat.messageCount} message{chat.messageCount === 1 ? '' : 's'} ·{' '}
                      {new Date(chat.updatedAt).toLocaleDateString()}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteChat(chat.id)}
                    title={`Delete ${chat.title}`}
                    aria-label={`Delete ${chat.title}`}
                    className="mr-1 rounded-md p-1 text-ink-300 opacity-100 transition hover:bg-rose-50 hover:text-rose-600 sm:opacity-0 sm:group-hover:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {config && !config.configured ? (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-3">
            <p className="text-[11px] font-semibold text-amber-900">The copilot is not configured</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-amber-800">
              Add a provider and API key to start using live answers. Everything else in the
              workspace keeps working.
            </p>
            <button
              type="button"
              onClick={() => {
                closePanel();
                navigate('/settings?tab=ai');
              }}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-950"
            >
              <Settings2 className="h-3 w-3" /> Open AI settings
            </button>
          </div>
        ) : null}

        <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col justify-center gap-4 py-8">
              <div className="flex items-center gap-3 rounded-2xl border border-ink-100 bg-ink-50/60 p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-brand-600 shadow-sm">
                  <MessageSquare className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-ink-900">Ask about your workspace</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-ink-500">
                    Search venues, review leads, draft outreach or propose pipeline updates. Changes
                    always wait for your confirmation.
                  </p>
                </div>
              </div>
              <div className="space-y-1.5">
                <p className="px-1 text-[10px] font-bold uppercase tracking-wide text-ink-400">
                  Try one
                </p>
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void send(prompt)}
                    className="w-full rounded-xl border border-ink-100 bg-white px-3 py-2 text-left text-[11px] font-medium text-ink-600 transition hover:border-ink-200 hover:bg-ink-50 hover:text-ink-900"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => (
              <MessageBubble
                key={message.id}
                message={message}
                busyActionId={busyActionId}
                onConfirm={confirmAction}
                onCancel={cancelAction}
              />
            ))
          )}

          {sending ? (
            <div className="flex items-center gap-2 text-[10px] font-medium text-ink-400">
              <Loader2 className="h-3 w-3 animate-spin" /> Copilot is working…
            </div>
          ) : null}
        </div>

        <div className="border-t border-ink-100 bg-white px-3 py-3">
          <div className="rounded-2xl border border-ink-200 bg-white p-2 shadow-sm focus-within:border-ink-300 focus-within:ring-2 focus-within:ring-ink-900/5">
            <textarea
              ref={inputRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  submit();
                }
              }}
              rows={3}
              placeholder={
                configured
                  ? 'Ask the copilot… (Enter to send)'
                  : 'Configure a provider in Settings to chat'
              }
              className="w-full resize-none border-0 px-2 py-1 text-[12px] leading-relaxed text-ink-800 outline-none placeholder:text-ink-400"
            />
            <div className="flex items-center justify-between px-1 pb-0.5">
              <span className="text-[9px] font-medium text-ink-400">
                AI can make mistakes — review proposals.
              </span>
              <button
                type="button"
                onClick={submit}
                disabled={!draft.trim() || sending}
                aria-label="Send message"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-ink-950 text-white transition hover:bg-ink-900 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
          <p className="mt-1.5 text-center text-[9px] text-ink-400">
            ⌘J toggles the copilot · proposals never change data until confirmed
          </p>
        </div>
      </aside>
    </>
  );
}

function MessageBubble({
  message,
  busyActionId,
  onConfirm,
  onCancel,
}: {
  message: CopilotMessage;
  busyActionId: string | null;
  onConfirm: (actionId: string) => Promise<void>;
  onCancel: (actionId: string) => Promise<void>;
}) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[88%] rounded-2xl rounded-br-md bg-ink-950 px-3.5 py-2.5 text-[12px] leading-relaxed text-white">
          {message.content}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {message.tools && message.tools.length > 0 ? (
        <div className="space-y-1">
          {message.tools.map((tool) => (
            <div
              key={tool.id}
              className="flex items-start gap-2 rounded-lg border border-ink-100 bg-ink-50/70 px-2.5 py-1.5"
            >
              <span className="mt-0.5">
                {tool.state === 'running' ? (
                  <Loader2 className="h-3 w-3 animate-spin text-ink-400" />
                ) : tool.state === 'error' ? (
                  <AlertTriangle className="h-3 w-3 text-amber-500" />
                ) : (
                  <Check className="h-3 w-3 text-emerald-500" />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold text-ink-700">{tool.label}</p>
                {tool.summary ? (
                  <p className="truncate text-[10px] text-ink-500">{tool.summary}</p>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {message.content ? (
        <div className="whitespace-pre-wrap rounded-2xl rounded-bl-md border border-ink-100 bg-white px-3.5 py-2.5 text-[12px] leading-relaxed text-ink-700">
          {message.content}
          {message.status === 'streaming' ? (
            <span className="ml-0.5 inline-block h-3 w-1 animate-pulse bg-ink-400 align-middle" />
          ) : null}
        </div>
      ) : message.status === 'streaming' && (!message.tools || message.tools.length === 0) ? (
        <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-ink-100 bg-white px-3.5 py-2.5">
          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-300 [animation-delay:-0.2s]" />
          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-300 [animation-delay:-0.1s]" />
          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-300" />
        </div>
      ) : null}

      {message.error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] leading-relaxed text-rose-700">
          {message.error}
        </div>
      ) : null}

      {message.pending?.map((action) => (
        <PendingCard
          key={action.id}
          action={action}
          busy={busyActionId === action.id}
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      ))}
    </div>
  );
}

function PendingCard({
  action,
  busy,
  onConfirm,
  onCancel,
}: {
  action: CopilotPendingAction;
  busy: boolean;
  onConfirm: (actionId: string) => Promise<void>;
  onCancel: (actionId: string) => Promise<void>;
}) {
  if (action.state === 'confirmed') {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
        <div className="min-w-0">
          <p className="text-[11px] leading-relaxed text-emerald-800">
            {action.result ?? action.label}
          </p>
          {action.mailtoUrl ? (
            <a
              href={action.mailtoUrl}
              className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"
            >
              <Mail className="h-3 w-3" /> Open email draft
            </a>
          ) : null}
        </div>
      </div>
    );
  }

  if (action.state === 'cancelled') {
    return (
      <div className="rounded-xl border border-ink-200 bg-ink-50 px-3 py-2 text-[11px] text-ink-500">
        Discarded — nothing was changed.
      </div>
    );
  }

  const details = Object.entries(action.preview).filter(
    ([key, value]) =>
      !['leadId', 'leadIds'].includes(key) &&
      value !== null &&
      value !== undefined &&
      value !== '',
  );

  return (
    <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-3">
      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-brand-700">
        <Sparkles className="h-3 w-3" /> Needs your confirmation
      </p>
      <p className="mt-1 text-[12px] font-semibold text-ink-900">{action.label}</p>
      {details.length > 0 ? (
        <dl className="mt-2 space-y-1">
          {details.map(([key, value]) => (
            <div key={key} className="flex gap-2 text-[10px]">
              <dt className="w-20 shrink-0 font-medium capitalize text-ink-500">
                {key.replace(/([A-Z])/g, ' $1')}
              </dt>
              <dd className="min-w-0 flex-1 whitespace-pre-line break-words text-ink-700">
                {Array.isArray(value) ? value.join(', ') : String(value)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <div className="mt-2.5 flex items-center gap-2">
        <Button
          size="sm"
          variant="accent"
          loading={busy}
          onClick={() => void onConfirm(action.id)}
          icon={<Check className="h-3.5 w-3.5" />}
        >
          Confirm
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => void onCancel(action.id)}
        >
          Discard
        </Button>
      </div>
      <p className="mt-2 text-[9px] text-ink-400">Nothing is saved until you confirm.</p>
    </div>
  );
}

export function CopilotLauncher() {
  const { open, togglePanel, sending } = useCopilot();
  if (open) return null;

  return (
    <button
      type="button"
      onClick={togglePanel}
      className="group fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full border border-ink-900/10 bg-ink-950 px-4 py-3 text-white shadow-[0_16px_40px_-12px_rgba(15,23,42,0.5)] transition hover:-translate-y-0.5 hover:bg-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 sm:bottom-7 sm:right-7"
      aria-label="Open AI copilot"
    >
      <Sparkles className="h-4 w-4 text-brand-300" />
      <span className="text-xs font-semibold">Copilot</span>
      {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin text-white/70" /> : null}
      <kbd className="hidden rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-white/60 sm:inline">
        ⌘J
      </kbd>
    </button>
  );
}
