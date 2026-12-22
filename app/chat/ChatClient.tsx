"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isToolUIPart } from "ai";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  Loader2,
  RotateCcw,
  Square,
} from "lucide-react";
import { getToolActivityLabel } from "@/app/lib/chat/toolLabels";

interface ChatClientProps {
  userName: string | null;
  dataSummary: {
    hasNetWorth: boolean;
    hasSpending: boolean;
  };
}

const MAX_USER_MESSAGE_CHARS = 4_000;

const QUICK_PROMPTS = [
  {
    label: "Compare to peers",
    prompt:
      "Using my profile, net worth, and spending, how do I compare to US peers my age and cost-of-living tier?",
  },
  {
    label: "Save $50k in 3 years",
    prompt:
      "Based on my salary, rent, spending, and current accounts, what would it take to save $50,000 over the next 3 years?",
  },
  {
    label: "Audit recurring bills",
    prompt:
      "Analyze my last 6 months of spending by category and recurring bills. Where is spending creeping up and what are the highest-impact cuts?",
  },
  {
    label: "5-year trajectory",
    prompt:
      "How have my net worth and individual accounts grown over the past year, and at this pace what could I reach in 5 and 10 years?",
  },
];

function getFriendlyHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function getSafeHref(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function ChatClient({
  userName,
  dataSummary,
}: Readonly<ChatClientProps>) {
  const transport = useMemo(
    () => new DefaultChatTransport({ api: "/api/chat" }),
    []
  );

  const {
    messages,
    sendMessage,
    stop,
    regenerate,
    setMessages,
    status,
    error,
    clearError,
  } = useChat({ transport });

  const [input, setInput] = useState("");
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const lastScrollYRef = useRef(0);

  const isBusy = status === "submitted" || status === "streaming";
  const isEmpty = messages.length === 0;
  const hasAnyData = dataSummary.hasNetWorth || dataSummary.hasSpending;

  // Track whether the user is near the bottom of the page; immediately yield
  // scroll control on any deliberate upward scroll.
  useEffect(() => {
    if (isEmpty) {
      shouldAutoScrollRef.current = true;
      setShowScrollToBottom(false);
      return;
    }

    lastScrollYRef.current = window.scrollY;

    const updateScrollState = () => {
      const currentY = window.scrollY;
      const scrolledUp = currentY < lastScrollYRef.current - 4;
      lastScrollYRef.current = currentY;

      const distanceFromBottom =
        document.documentElement.scrollHeight -
        (currentY + window.innerHeight);

      if (scrolledUp) {
        shouldAutoScrollRef.current = false;
        setShowScrollToBottom(distanceFromBottom > 40);
        return;
      }

      const isNearBottom = distanceFromBottom <= 40;
      shouldAutoScrollRef.current = isNearBottom;
      setShowScrollToBottom(!isNearBottom);
    };

    window.addEventListener("scroll", updateScrollState, { passive: true });
    return () => window.removeEventListener("scroll", updateScrollState);
  }, [isEmpty]);

  // Follow streaming output without smooth-animation jitter, and only if the
  // user hasn't scrolled up.
  useEffect(() => {
    if (!isEmpty && shouldAutoScrollRef.current) {
      const targetTop = document.documentElement.scrollHeight;
      window.scrollTo({ top: targetTop, behavior: "instant" });
      lastScrollYRef.current = window.scrollY;
    }
  }, [messages, status, isEmpty]);

  const scrollToBottom = () => {
    shouldAutoScrollRef.current = true;
    setShowScrollToBottom(false);
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: "smooth",
    });
  };

  const submitPrompt = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isBusy) return;
    clearError();
    setInput("");
    shouldAutoScrollRef.current = true;
    setShowScrollToBottom(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    void sendMessage({ text: trimmed });
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitPrompt(input);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitPrompt(input);
    }
  };

  const handleResetChat = () => {
    if (isBusy) stop();
    clearError();
    setMessages([]);
    setInput("");
  };

  const composer = (
    <form
      onSubmit={handleFormSubmit}
      className="w-full rounded-xl bg-[#1b1a17]/95 backdrop-blur-sm border border-[#f4f0e1]/[0.12] focus-within:border-[#f4f0e1]/30 transition-colors shadow-[0_8px_30px_rgba(0,0,0,0.35)]"
    >
      <textarea
        ref={textareaRef}
        rows={isEmpty ? 2 : 1}
        value={input}
        maxLength={MAX_USER_MESSAGE_CHARS}
        onChange={(e) => {
          setInput(e.target.value);
          e.target.style.height = "auto";
          e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
        }}
        onKeyDown={handleKeyDown}
        placeholder="Ask about your finances, goals, or peer benchmarks…"
        aria-label="Ask the financial advisor"
        className="w-full bg-transparent text-[#f4f0e1] placeholder-[#f4f0e1]/35 text-sm sm:text-[15px] px-4 pt-3.5 pb-2 resize-none focus:outline-none max-h-40"
      />

      <div className="flex items-center justify-between px-3 pb-2.5 pt-1 gap-2">
        <div className="flex items-center">
          {!isEmpty && (
            <button
              type="button"
              onClick={handleResetChat}
              className="inline-flex items-center gap-1 text-xs text-[#f4f0e1]/40 hover:text-[#f4f0e1]/80 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              New chat
            </button>
          )}
        </div>

        {isBusy ? (
          <button
            type="button"
            onClick={stop}
            aria-label="Stop generating"
            className="w-8 h-8 rounded-lg flex items-center justify-center bg-[#f4f0e1]/15 text-[#f4f0e1] hover:bg-[#f4f0e1]/25 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1]"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Send message"
            className="w-8 h-8 rounded-lg flex items-center justify-center bg-[#f4f0e1] text-[#141414] hover:opacity-90 disabled:opacity-25 disabled:pointer-events-none transition-opacity focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1]"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
        )}
      </div>
    </form>
  );

  return (
    <div className="relative flex-1 flex flex-col">
      {/* Subtle Architectural Grid Backdrop on landing state (matches home page) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-x-0 top-16 h-[640px] landing-grid [mask-image:radial-gradient(ellipse_75%_65%_at_50%_20%,#000_45%,transparent_100%)] transition-opacity duration-500 ${
          isEmpty ? "opacity-100" : "opacity-0"
        }`}
      />

      <div className="relative z-10 w-full max-w-3xl mx-auto px-4 sm:px-6 pb-6 flex-1 flex flex-col min-h-[calc(100vh-5.5rem)]">
        {isEmpty ? (
          <div className="flex-1 flex flex-col items-center justify-center py-12 -mt-6">
            <div className="w-full max-w-2xl space-y-6">
              <div className="text-center space-y-2">
                <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#f4f0e1]">
                  {userName
                    ? `What do you want to look at, ${userName}?`
                    : "What do you want to look at?"}
                </h2>
                <p className="text-sm text-[#f4f0e1]/50">
                  Read-only access to your accounts, spending, and profile.
                </p>
              </div>

              {composer}

              {/* Quiet single-row suggestion chips underneath composer */}
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {QUICK_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => submitPrompt(item.prompt)}
                    className="px-3 py-1.5 rounded-full text-xs text-[#f4f0e1]/65 border border-[#f4f0e1]/[0.1] bg-[#141414]/70 hover:text-[#f4f0e1] hover:border-[#f4f0e1]/25 hover:bg-[#f4f0e1]/[0.04] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1]/50"
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {!hasAnyData && (
                <p className="text-center text-xs text-[#f4f0e1]/45 pt-2">
                  No accounts or statements yet — add them on{" "}
                  <Link
                    href="/dashboard"
                    className="text-[#f4f0e1]/80 underline underline-offset-4 decoration-[#f4f0e1]/30 hover:text-[#f4f0e1]"
                  >
                    Net Worth
                  </Link>{" "}
                  or{" "}
                  <Link
                    href="/upload"
                    className="text-[#f4f0e1]/80 underline underline-offset-4 decoration-[#f4f0e1]/30 hover:text-[#f4f0e1]"
                  >
                    Spending
                  </Link>
                  .
                </p>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Conversation Canvas */}
            <div className="flex-1 pt-4 pb-8">
              <div className="space-y-8">
                {messages.map((message, messageIndex) => {
                  const isUser = message.role === "user";
                  const msgKey = message.id || `msg-${messageIndex}`;

                  if (isUser) {
                    const userText = message.parts
                      .filter((p) => p.type === "text")
                      .map((p) => p.text)
                      .join("");

                    return (
                      <div
                        key={msgKey}
                        className={`flex justify-end ${
                          messageIndex > 0
                            ? "pt-6 border-t border-[#f4f0e1]/[0.07]"
                            : ""
                        }`}
                      >
                        <div className="max-w-[85%] sm:max-w-[78%] rounded-2xl px-4 py-2.5 bg-[#f4f0e1]/[0.07] text-[#f4f0e1] text-sm sm:text-[15px] leading-relaxed whitespace-pre-wrap">
                          {userText}
                        </div>
                      </div>
                    );
                  }

                  const seenUrls = new Set<string>();
                  const sourceLinks: { url: string; title: string }[] = [];
                  const addSourceLink = (rawUrl?: string, rawTitle?: string) => {
                    const safeUrl = getSafeHref(rawUrl);
                    if (safeUrl && !seenUrls.has(safeUrl)) {
                      seenUrls.add(safeUrl);
                      sourceLinks.push({
                        url: safeUrl,
                        title: rawTitle?.trim() || getFriendlyHostname(safeUrl),
                      });
                    }
                  };

                  for (const part of message.parts) {
                    if (part.type === "source-url") {
                      addSourceLink(part.url, part.title);
                    } else if (
                      isToolUIPart(part) &&
                      getToolName(part) === "researchPublicFinance" &&
                      part.state === "output-available" &&
                      part.output &&
                      typeof part.output === "object" &&
                      "sources" in part.output &&
                      Array.isArray(
                        (part.output as { sources?: unknown }).sources
                      )
                    ) {
                      for (const src of (
                        part.output as {
                          sources: { url?: string; title?: string }[];
                        }
                      ).sources) {
                        if (src && typeof src.url === "string") {
                          addSourceLink(src.url, src.title);
                        }
                      }
                    }
                  }

                  // Group consecutive tool parts in exact chronological order
                  // so each turn's tool calls stay right under its own question and step.
                  type RenderBlock =
                    | {
                        kind: "tools";
                        key: string;
                        items: {
                          toolName: string;
                          state: string;
                        }[];
                      }
                    | {
                        kind: "reasoning";
                        key: string;
                        text: string;
                        isThinking: boolean;
                      }
                    | {
                        kind: "text";
                        key: string;
                        text: string;
                      };

                  const blocks: RenderBlock[] = [];
                  message.parts.forEach((part, idx) => {
                    if (isToolUIPart(part)) {
                      const item = {
                        toolName: getToolName(part),
                        state: part.state,
                      };
                      const prev = blocks[blocks.length - 1];
                      if (prev && prev.kind === "tools") {
                        prev.items.push(item);
                      } else {
                        blocks.push({
                          kind: "tools",
                          key: `tools-${idx}`,
                          items: [item],
                        });
                      }
                    } else if (part.type === "reasoning") {
                      const trimmedThought = part.text.trim();
                      if (trimmedThought) {
                        blocks.push({
                          kind: "reasoning",
                          key: `reasoning-${idx}`,
                          text: trimmedThought,
                          isThinking: part.state === "streaming",
                        });
                      }
                    } else if (part.type === "text") {
                      if (part.text.trim()) {
                        blocks.push({
                          kind: "text",
                          key: `text-${idx}`,
                          text: part.text,
                        });
                      }
                    }
                  });

                  return (
                    <article
                      key={msgKey}
                      className="space-y-3.5 text-[#f4f0e1]"
                    >
                      {blocks.map((block) => {
                        if (block.kind === "tools") {
                          return (
                            <div
                              key={block.key}
                              className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#f4f0e1]/45"
                            >
                              {block.items.map((item, tIdx) => {
                                const labels = getToolActivityLabel(
                                  item.toolName
                                );
                                const isDone =
                                  item.state === "output-available";
                                const isErr = item.state === "output-error";
                                const isRunning = !isDone && !isErr;

                                return (
                                  <span
                                    key={`${block.key}-${tIdx}`}
                                    className="inline-flex items-center gap-1.5"
                                  >
                                    {isRunning && (
                                      <Loader2 className="w-3 h-3 text-[#00A896] animate-spin shrink-0" />
                                    )}
                                    {isDone && (
                                      <Check className="w-3 h-3 text-[#00A896]/80 shrink-0" />
                                    )}
                                    {isErr && (
                                      <AlertCircle className="w-3 h-3 text-rose-400 shrink-0" />
                                    )}
                                    <span>
                                      {isErr
                                        ? `Tool error (${item.toolName})`
                                        : isDone
                                          ? labels.done
                                          : labels.running}
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          );
                        }

                        if (block.kind === "reasoning") {
                          return (
                            <details
                              key={block.key}
                              className="group text-xs text-[#f4f0e1]/45"
                            >
                              <summary className="inline-flex items-center gap-1.5 cursor-pointer select-none list-none hover:text-[#f4f0e1]/75 transition-colors">
                                {block.isThinking ? (
                                  <Loader2 className="w-3 h-3 text-[#00A896] animate-spin shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 transition-transform group-open:rotate-90 shrink-0" />
                                )}
                                <span>
                                  {block.isThinking
                                    ? "Thinking…"
                                    : "Thought process"}
                                </span>
                              </summary>
                              <div className="mt-2 ml-1.5 pl-3.5 border-l border-[#f4f0e1]/15 whitespace-pre-wrap leading-relaxed text-[#f4f0e1]/50">
                                {block.text}
                              </div>
                            </details>
                          );
                        }

                        return (
                          <div
                            key={block.key}
                            className="text-[15px] leading-[1.7] text-[#f4f0e1]/90 space-y-3.5"
                          >
                            <ReactMarkdown
                              remarkPlugins={[remarkGfm]}
                              disallowedElements={["img"]}
                              components={{
                                img: () => null,
                                h1: ({ children }) => (
                                  <h3 className="text-lg font-semibold tracking-tight text-[#f4f0e1] pt-3 first:pt-0">
                                    {children}
                                  </h3>
                                ),
                                h2: ({ children }) => (
                                  <h4 className="text-base font-semibold tracking-tight text-[#f4f0e1] pt-3 first:pt-0">
                                    {children}
                                  </h4>
                                ),
                                h3: ({ children }) => (
                                  <h5 className="text-xs font-medium uppercase tracking-wider text-[#f4f0e1]/55 pt-2.5 first:pt-0">
                                    {children}
                                  </h5>
                                ),
                                p: ({ children }) => (
                                  <p className="text-[#f4f0e1]/90 leading-[1.7]">
                                    {children}
                                  </p>
                                ),
                                ul: ({ children }) => (
                                  <ul className="list-disc pl-5 space-y-1.5 marker:text-[#f4f0e1]/35">
                                    {children}
                                  </ul>
                                ),
                                ol: ({ children }) => (
                                  <ol className="list-decimal pl-5 space-y-1.5 marker:text-[#f4f0e1]/45">
                                    {children}
                                  </ol>
                                ),
                                li: ({ children }) => (
                                  <li className="leading-[1.65] pl-0.5">
                                    {children}
                                  </li>
                                ),
                                strong: ({ children }) => (
                                  <strong className="font-semibold text-[#f4f0e1]">
                                    {children}
                                  </strong>
                                ),
                                hr: () => (
                                  <hr className="border-[#f4f0e1]/10 my-4" />
                                ),
                                blockquote: ({ children }) => (
                                  <blockquote className="border-l-2 border-[#00A896]/60 pl-4 text-[#f4f0e1]/75">
                                    {children}
                                  </blockquote>
                                ),
                                code: ({ children }) => (
                                  <code className="px-1.5 py-0.5 rounded bg-[#f4f0e1]/[0.07] text-[13px] font-mono text-[#f4f0e1]">
                                    {children}
                                  </code>
                                ),
                                a: ({ href, children }) => {
                                  const safe = getSafeHref(href);
                                  if (!safe) return <span>{children}</span>;
                                  return (
                                    <a
                                      href={safe}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[#00A896] underline underline-offset-4 decoration-[#00A896]/40 hover:decoration-[#00A896]"
                                    >
                                      {children}
                                    </a>
                                  );
                                },
                                table: ({ children }) => (
                                  <div className="overflow-x-auto my-3">
                                    <table className="w-full text-sm border-collapse tabular-nums">
                                      {children}
                                    </table>
                                  </div>
                                ),
                                thead: ({ children }) => (
                                  <thead className="border-b border-[#f4f0e1]/20">
                                    {children}
                                  </thead>
                                ),
                                th: ({ children }) => (
                                  <th className="text-left py-2 pr-4 first:pl-0 text-xs font-medium uppercase tracking-wider text-[#f4f0e1]/55">
                                    {children}
                                  </th>
                                ),
                                tr: ({ children }) => (
                                  <tr className="border-b border-[#f4f0e1]/[0.07] last:border-b-0">
                                    {children}
                                  </tr>
                                ),
                                td: ({ children }) => (
                                  <td className="py-2.5 pr-4 first:pl-0 text-sm text-[#f4f0e1]/90">
                                    {children}
                                  </td>
                                ),
                              }}
                            >
                              {block.text}
                            </ReactMarkdown>
                          </div>
                        );
                      })}

                      {sourceLinks.length > 0 && (
                        <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#f4f0e1]/40">
                          <span className="uppercase tracking-wider text-[10px]">
                            Sources
                          </span>
                          {sourceLinks.map((src) => (
                            <a
                              key={src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:text-[#f4f0e1]/85 underline underline-offset-4 decoration-[#f4f0e1]/20 hover:decoration-[#f4f0e1]/60 transition-colors truncate max-w-[240px]"
                            >
                              {src.title}
                            </a>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>

              {status === "submitted" && (
                <div className="mt-6 inline-flex items-center gap-2 text-xs text-[#f4f0e1]/45">
                  <Loader2 className="w-3.5 h-3.5 text-[#00A896] animate-spin" />
                  Thinking…
                </div>
              )}

              {error && (
                <div className="mt-6 pl-3.5 border-l-2 border-[#7B0323] py-1 text-sm text-rose-200/90 flex items-center justify-between gap-4">
                  <span>
                    {error.message ||
                      "Something went wrong while generating a response."}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearError();
                      void regenerate();
                    }}
                    className="text-xs text-[#f4f0e1] underline underline-offset-4 hover:opacity-80 shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

            </div>

            {/* Docked Composer */}
            <div className="sticky bottom-0 pb-2 pt-3 bg-gradient-to-t from-[#141414] via-[#141414] to-transparent">
              {showScrollToBottom && (
                <div className="flex justify-center pb-2">
                  <button
                    type="button"
                    onClick={scrollToBottom}
                    aria-label="Scroll to latest message"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs text-[#f4f0e1]/80 bg-[#1b1a17]/95 border border-[#f4f0e1]/15 hover:border-[#f4f0e1]/35 hover:text-[#f4f0e1] shadow-md transition-colors"
                  >
                    <ArrowDown className="w-3 h-3" />
                    Latest
                  </button>
                </div>
              )}
              {composer}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
