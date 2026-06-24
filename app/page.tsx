'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

// ─── Types ───────────────────────────────────────────────────────────────

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface Settings {
  apiKey: string;
  model: string;
  rememberKey: boolean;
}

// ─── Constants ───────────────────────────────────────────────────────────

const STORAGE_KEY_SETTINGS = 'deepseek-chat-settings';
const DEFAULT_MODEL = 'deepseek-chat';

// ─── Helpers ─────────────────────────────────────────────────────────────

function loadSettings(): Settings {
  if (typeof window === 'undefined') {
    return { apiKey: '', model: DEFAULT_MODEL, rememberKey: false };
  }
  try {
    const saved = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        apiKey: parsed.apiKey || '',
        model: parsed.model || DEFAULT_MODEL,
        rememberKey: parsed.rememberKey || false,
      };
    }
  } catch {
    // Ignore parse errors
  }
  return { apiKey: '', model: DEFAULT_MODEL, rememberKey: false };
}

function saveSettings(settings: Settings) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
  } catch {
    // localStorage might be full or disabled
  }
}

// ─── API Call ────────────────────────────────────────────────────────────

async function sendChatRequest(
  messages: { role: string; content: string }[],
  apiKey: string,
  model: string,
  onChunk: (text: string) => void,
  signal: AbortSignal
): Promise<void> {
  const response = await fetch('/api/deepseek-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, apiKey, model }),
    signal,
  });

  // Check for error responses
  if (!response.ok) {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const errData = await response.json();
      throw new Error(errData.error || `请求失败 (${response.status})`);
    }
    const text = await response.text();
    throw new Error(text || `请求失败 (${response.status})`);
  }

  // Stream the response
  const reader = response.body?.getReader();
  if (!reader) throw new Error('无法读取响应流');

  const decoder = new TextDecoder();

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const text = decoder.decode(value, { stream: true });
      if (text) {
        onChunk(text);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

// ─── Message Content Renderer ───────────────────────────────────────────

function MessageContent({ content }: { content: string }) {
  // Simple rendering - convert newlines to <br/> and detect code blocks
  const parts = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="message-content">
      {parts.map((part, i) => {
        if (part.startsWith('```') && part.endsWith('```')) {
          const codeContent = part.slice(3, -3);
          const firstLine = codeContent.split('\n')[0];
          const langMatch = firstLine.match(/^([a-zA-Z0-9_+#-]+)/);
          const lang = langMatch ? langMatch[1] : '';
          const code = lang
            ? codeContent.slice(lang.length).trimStart()
            : codeContent;
          return (
            <pre key={i} className="relative group">
              {lang && (
                <div className="absolute top-2 right-3 text-paper-400 text-xs font-mono uppercase tracking-wider">
                  {lang}
                </div>
              )}
              <code>{code}</code>
            </pre>
          );
        }
        // Split by double newlines for paragraphs
        const paragraphs = part.split(/\n{2,}/);
        return (
          <React.Fragment key={i}>
            {paragraphs.map((para, j) => {
              const trimmed = para.trim();
              if (!trimmed) return null;
              // Single newlines within paragraph -> <br/>
              const withBreaks = trimmed.split(/(\n)/g).map((seg, k) =>
                seg === '\n' ? <br key={k} /> : seg
              );
              return <p key={j}>{withBreaks}</p>;
            })}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ─── Copy Button ─────────────────────────────────────────────────────────

function CopyButton({ content }: { content: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API might be unavailable
    }
  }, [content]);

  return (
    <button
      onClick={handleCopy}
      className="text-xs text-ink-400 hover:text-ink-600 transition-colors focus:outline-none"
      title="复制回复"
    >
      {copied ? '已复制' : '复制'}
    </button>
  );
}

// ─── Main Component ─────────────────────────────────────────────────────

export default function ChatPage() {
  // State
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<Settings>({
    apiKey: '',
    model: DEFAULT_MODEL,
    rememberKey: false,
  });

  // Refs
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const streamingContentRef = useRef('');
  const settingsInitialized = useRef(false);

  // Load settings on mount
  useEffect(() => {
    if (!settingsInitialized.current) {
      settingsInitialized.current = true;
      const loaded = loadSettings();
      setSettings(loaded);
      if (loaded.rememberKey && loaded.apiKey) {
        setShowSettings(false);
      } else {
        setShowSettings(true);
      }
    }
  }, []);

  // Auto-scroll to bottom
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Auto-resize textarea
  useEffect(() => {
    const ta = textareaRef.current;
    if (ta) {
      ta.style.height = 'auto';
      ta.style.height = Math.min(ta.scrollHeight, 200) + 'px';
    }
  }, [input]);

  // ─── Settings Handlers ────────────────────────────────────────────────

  const updateSetting = useCallback(
    <K extends keyof Settings>(key: K, value: Settings[K]) => {
      setSettings((prev) => {
        const next = { ...prev, [key]: value };
        if (next.rememberKey) {
          saveSettings(next);
        } else {
          saveSettings({ ...next, apiKey: '' });
        }
        return next;
      });
    },
    []
  );

  // ─── Send Message ─────────────────────────────────────────────────────

  const handleSend = useCallback(async () => {
    const trimmed = input.trim();
    if (!trimmed || isStreaming || !settings.apiKey) return;

    setError(null);
    const userMessage: ChatMessage = { role: 'user', content: trimmed };
    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInput('');
    setIsStreaming(true);
    streamingContentRef.current = '';

    // Add a placeholder assistant message
    const assistantMessage: ChatMessage = { role: 'assistant', content: '' };
    setMessages((prev) => [...prev, assistantMessage]);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const apiMessages = updatedMessages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      await sendChatRequest(
        apiMessages,
        settings.apiKey,
        settings.model || DEFAULT_MODEL,
        (chunk) => {
          streamingContentRef.current += chunk;
          setMessages((prev) => {
            const updated = [...prev];
            const last = updated[updated.length - 1];
            if (last && last.role === 'assistant') {
              updated[updated.length - 1] = {
                ...last,
                content: streamingContentRef.current,
              };
            }
            return updated;
          });
        },
        controller.signal
      );
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        // User stopped generation; keep what we have
      } else {
        const errMsg =
          err instanceof Error ? err.message : '发生未知错误，请重试。';
        setError(errMsg);
        // Remove the empty assistant message on error
        setMessages((prev) => {
          const updated = [...prev];
          const last = updated[updated.length - 1];
          if (last && last.role === 'assistant' && !last.content) {
            updated.pop();
          }
          return updated;
        });
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
      streamingContentRef.current = '';
    }
  }, [input, isStreaming, settings.apiKey, settings.model, messages]);

  // ─── Stop Generation ──────────────────────────────────────────────────

  const handleStop = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  }, []);

  // ─── Clear Conversation ───────────────────────────────────────────────

  const handleClear = useCallback(() => {
    setMessages([]);
    setError(null);
  }, []);

  // ─── Keyboard Handler ────────────────────────────────────────────────

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  // ─── Render ───────────────────────────────────────────────────────────

  const hasApiKey = settings.apiKey.length > 0;
  const canSend = hasApiKey && !isStreaming && input.trim().length > 0;

  return (
    <div className="flex flex-col h-screen max-h-screen">
      {/* ── Header ─────────────────────────────────────────────────── */}
      <header className="flex-shrink-0 border-b border-paper-200 bg-paper-50/80 backdrop-blur-sm">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between">
          <h1 className="text-lg font-semibold tracking-tight text-ink-800 select-none">
            Chat API
          </h1>
          <div className="flex items-center gap-2">
            {messages.length > 0 && (
              <button
                onClick={handleClear}
                className="text-xs text-ink-400 hover:text-ink-600 transition-colors px-2 py-1 rounded hover:bg-paper-200"
              >
                清空对话
              </button>
            )}
            <button
              onClick={() => setShowSettings((v) => !v)}
              className={`text-xs px-2 py-1 rounded transition-colors ${
                showSettings
                  ? 'bg-ink-100 text-ink-700'
                  : 'text-ink-400 hover:text-ink-600 hover:bg-paper-200'
              }`}
            >
              {showSettings ? '关闭设置' : hasApiKey ? '已设置' : '设置'}
            </button>
          </div>
        </div>
      </header>

      {/* ── Settings Panel ──────────────────────────────────────────── */}
      {showSettings && (
        <div className="flex-shrink-0 border-b border-paper-200 bg-paper-50/90 backdrop-blur-sm">
          <div className="max-w-3xl mx-auto px-4 py-4 space-y-3">
            <div>
              <label
                htmlFor="api-key-input"
                className="block text-xs font-medium text-ink-500 mb-1.5 tracking-wide uppercase"
              >
                DeepSeek API Key
              </label>
              <div className="flex gap-2">
                <input
                  id="api-key-input"
                  type="password"
                  value={settings.apiKey}
                  onChange={(e) => updateSetting('apiKey', e.target.value)}
                  placeholder="sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                  className="flex-1 bg-paper-100 border border-paper-300 rounded-lg px-3 py-2 text-sm text-ink-800 placeholder-ink-300 focus:outline-none focus:ring-1 focus:ring-ink-300 focus:border-ink-300 transition-all"
                  autoComplete="off"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <input
                  id="remember-key"
                  type="checkbox"
                  checked={settings.rememberKey}
                  onChange={(e) =>
                    updateSetting('rememberKey', e.target.checked)
                  }
                  className="rounded border-paper-300 text-ink-600 focus:ring-ink-300 focus:ring-offset-0 focus:ring-1"
                />
                <label
                  htmlFor="remember-key"
                  className="text-xs text-ink-500 select-none"
                >
                  记住到本地
                </label>
              </div>
              <div className="flex items-center gap-2">
                <label
                  htmlFor="model-select"
                  className="text-xs text-ink-500 select-none"
                >
                  模型
                </label>
                <input
                  id="model-select"
                  type="text"
                  value={settings.model}
                  onChange={(e) => updateSetting('model', e.target.value)}
                  placeholder="deepseek-chat"
                  className="w-36 bg-paper-100 border border-paper-300 rounded-lg px-2.5 py-1.5 text-xs text-ink-800 placeholder-ink-300 focus:outline-none focus:ring-1 focus:ring-ink-300 focus:border-ink-300 transition-all"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Error Banner ────────────────────────────────────────────── */}
      {error && (
        <div className="flex-shrink-0 border-b border-red-200 bg-red-50">
          <div className="max-w-3xl mx-auto px-4 py-2.5 flex items-start justify-between gap-2">
            <p className="text-xs text-red-700 leading-relaxed">{error}</p>
            <button
              onClick={() => setError(null)}
              className="text-red-400 hover:text-red-600 flex-shrink-0 text-xs"
            >
              关闭
            </button>
          </div>
        </div>
      )}

      {/* ── Messages Area ───────────────────────────────────────────── */}
      <main className="flex-1 overflow-y-auto min-h-0">
        <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center pt-16 pb-8 select-none">
              <div className="text-center">
                <h2 className="text-xl font-semibold text-ink-400 mb-2 tracking-tight">
                  Chat API
                </h2>
                <p className="text-sm text-ink-300 max-w-sm leading-relaxed">
                  {hasApiKey
                    ? '输入问题开始对话。Shift + Enter 换行，Enter 发送。'
                    : '请先在设置中填写你的 DeepSeek API Key。'}
                </p>
              </div>
            </div>
          )}

          {messages.map((msg, idx) => (
            <div key={idx} className="stream-fade-in">
              <div
                className={`flex ${
                  msg.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                <div
                  className={`max-w-[85%] sm:max-w-[75%] ${
                    msg.role === 'user'
                      ? 'bg-ink-100 text-ink-800 rounded-2xl rounded-br-md px-4 py-2.5'
                      : 'text-ink-800 pr-4'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                      {msg.content}
                    </p>
                  ) : (
                    <>
                      <MessageContent content={msg.content} />
                      {/* Only show copy when content exists and not streaming the current message */}
                      {msg.content &&
                        !(isStreaming && idx === messages.length - 1) && (
                          <div className="mt-2 flex justify-end">
                            <CopyButton content={msg.content} />
                          </div>
                        )}
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}

          {/* Streaming indicator */}
          {isStreaming &&
            !messages[messages.length - 1]?.content && (
              <div className="stream-fade-in">
                <div className="flex justify-start">
                  <div className="flex items-center gap-1.5 px-1 py-2">
                    <span className="pulse-dot inline-block w-1.5 h-1.5 rounded-full bg-ink-400" />
                    <span className="pulse-dot inline-block w-1.5 h-1.5 rounded-full bg-ink-400" />
                    <span className="pulse-dot inline-block w-1.5 h-1.5 rounded-full bg-ink-400" />
                  </div>
                </div>
              </div>
            )}

          <div ref={messagesEndRef} />
        </div>
      </main>

      {/* ── Input Area ──────────────────────────────────────────────── */}
      <footer className="flex-shrink-0 border-t border-paper-200 bg-paper-50/80 backdrop-blur-sm">
        <div className="max-w-3xl mx-auto px-4 py-3">
          <div className="flex items-end gap-2">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                hasApiKey ? '输入你的问题…' : '请先填写 API Key'
              }
              disabled={isStreaming}
              rows={1}
              className="flex-1 bg-paper-100 border border-paper-300 rounded-lg px-3 py-2 text-sm text-ink-800 placeholder-ink-300 resize-none focus:outline-none focus:ring-1 focus:ring-ink-300 focus:border-ink-300 transition-all disabled:opacity-50 disabled:cursor-not-allowed max-h-[200px]"
              style={{ minHeight: '40px' }}
            />
            {isStreaming ? (
              <button
                onClick={handleStop}
                className="flex-shrink-0 bg-red-100 text-red-700 hover:bg-red-200 rounded-lg px-3 py-2 text-sm transition-colors focus:outline-none"
                style={{ height: '40px' }}
              >
                停止
              </button>
            ) : (
              <button
                onClick={handleSend}
                disabled={!canSend}
                className={`flex-shrink-0 rounded-lg px-4 py-2 text-sm transition-all focus:outline-none ${
                  canSend
                    ? 'bg-ink-700 text-paper-50 hover:bg-ink-800 active:bg-ink-900'
                    : 'bg-paper-200 text-ink-300 cursor-not-allowed'
                }`}
                style={{ height: '40px' }}
              >
                发送
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
