import { createAgentUIStreamResponse, type UIMessage } from "ai";
import { z } from "zod";
import { auth } from "@/auth";
import { createFinanceChatAgent } from "@/app/lib/chat/agent";
import { checkChatRateLimit } from "@/app/lib/chat/rateLimit";
import { logSafeAIError } from "@/app/lib/ai/errors";

export const maxDuration = 60;

const MAX_REQUEST_BYTES = 512 * 1024; // 512 KB hard cap on raw JSON body
const MAX_MESSAGES_PER_REQUEST = 50;
const MAX_USER_MESSAGE_CHARS = 4_000;
const MAX_ASSISTANT_MESSAGE_CHARS = 24_000;
const MAX_TOTAL_TEXT_CHARS = 100_000;
const STREAM_TIMEOUT_MS = 55_000;

const IncomingPartSchema = z
  .object({
    type: z.string(),
    text: z.string().optional(),
  })
  .passthrough();

const IncomingMessageSchema = z.object({
  id: z.string().min(1).max(128).optional(),
  role: z.enum(["user", "assistant"]),
  parts: z.array(IncomingPartSchema).max(200),
});

const ChatRequestSchema = z.object({
  messages: z.array(IncomingMessageSchema).min(1),
});

class RequestValidationError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function assertSameOriginAndJson(req: Request): void {
  const contentType = req.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json")) {
    throw new RequestValidationError("Content-Type must be application/json.", 415);
  }

  const secFetchSite = req.headers.get("sec-fetch-site")?.toLowerCase();
  if (secFetchSite === "cross-site") {
    throw new RequestValidationError("Cross-site requests are not allowed.", 403);
  }

  const origin = req.headers.get("origin");
  if (origin) {
    const expectedHost = (
      req.headers.get("x-forwarded-host") ??
      req.headers.get("host") ??
      ""
    )
      .split(",")[0]
      .trim()
      .toLowerCase();

    let originHost = "";
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      throw new RequestValidationError("Invalid request origin.", 403);
    }

    if (expectedHost && originHost !== expectedHost) {
      throw new RequestValidationError("Origin mismatch.", 403);
    }
  }
}

async function readJsonWithByteLimit(
  req: Request,
  maxBytes: number
): Promise<unknown> {
  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new RequestValidationError("Request payload is too large.", 413);
    }
  }

  if (!req.body) {
    throw new RequestValidationError("Request body is required.", 400);
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;

    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new RequestValidationError("Request payload is too large.", 413);
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const rawText = new TextDecoder("utf-8", { fatal: false }).decode(merged);
  try {
    return JSON.parse(rawText);
  } catch {
    throw new RequestValidationError("Invalid request payload.", 400);
  }
}

function sanitizeIncomingMessages(rawBody: unknown): UIMessage[] {
  const parsed = ChatRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new RequestValidationError(
      "Invalid chat messages format. Only user and assistant messages are allowed.",
      400
    );
  }

  const sanitized: UIMessage[] = [];

  for (const msg of parsed.data.messages) {
    // Reject file/multimodal parts outright across all roles
    if (msg.parts.some((p) => p.type === "file")) {
      throw new RequestValidationError("File attachments are not supported.", 400);
    }

    if (msg.role === "user") {
      // User turns may only contain text parts (prevents tool/data/reasoning spoofing)
      const hasDisallowedPart = msg.parts.some(
        (p) => p.type !== "text" || typeof p.text !== "string"
      );
      if (hasDisallowedPart) {
        throw new RequestValidationError(
          "User messages may only contain plain text.",
          400
        );
      }

      const text = msg.parts
        .map((p) => p.text ?? "")
        .join("")
        .trim();

      if (!text) continue;
      if (text.length > MAX_USER_MESSAGE_CHARS) {
        throw new RequestValidationError(
          `Messages must be ${MAX_USER_MESSAGE_CHARS.toLocaleString()} characters or fewer.`,
          400
        );
      }

      sanitized.push({
        id: msg.id ?? crypto.randomUUID(),
        role: "user",
        parts: [{ type: "text", text }],
      });
    } else {
      // For prior assistant turns, retain text parts only so clients cannot spoof
      // tool results, reasoning blocks, or replay bloated historical tool JSON.
      const text = msg.parts
        .filter(
          (p): p is { type: "text"; text: string } =>
            p.type === "text" && typeof p.text === "string"
        )
        .map((p) => p.text)
        .join("")
        .trim();

      if (!text) continue;

      const boundedText =
        text.length > MAX_ASSISTANT_MESSAGE_CHARS
          ? `${text.slice(0, MAX_ASSISTANT_MESSAGE_CHARS - 1)}…`
          : text;

      sanitized.push({
        id: msg.id ?? crypto.randomUUID(),
        role: "assistant",
        parts: [{ type: "text", text: boundedText }],
      });
    }
  }

  // Keep only the most recent window, then align to the first "user" message so
  // providers like Gemini never receive a history starting with an assistant turn.
  let windowed = sanitized.slice(-MAX_MESSAGES_PER_REQUEST);
  const firstUserIdx = windowed.findIndex((m) => m.role === "user");
  if (firstUserIdx === -1) {
    throw new RequestValidationError(
      "At least one user message is required.",
      400
    );
  }
  windowed = windowed.slice(firstUserIdx);

  // Enforce a total character budget across the remaining conversation window
  const messageCharLength = (m: UIMessage) =>
    m.parts.reduce(
      (sum, part) => sum + (part.type === "text" ? part.text.length : 0),
      0
    );

  let totalChars = windowed.reduce((sum, m) => sum + messageCharLength(m), 0);
  while (totalChars > MAX_TOTAL_TEXT_CHARS && windowed.length > 1) {
    const removed = windowed.shift();
    if (removed) {
      totalChars -= messageCharLength(removed);
    }
    while (windowed.length > 1 && windowed[0].role !== "user") {
      const extra = windowed.shift();
      if (extra) {
        totalChars -= messageCharLength(extra);
      }
    }
  }

  if (windowed.length === 0 || windowed[0].role !== "user") {
    throw new RequestValidationError(
      "At least one user message is required.",
      400
    );
  }

  if (windowed[windowed.length - 1].role !== "user") {
    throw new RequestValidationError(
      "The latest message must be from the user.",
      400
    );
  }

  return windowed;
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json(
      { error: "Unauthorized: Please sign in to use the financial advisor." },
      { status: 401 }
    );
  }

  let validatedMessages: UIMessage[];
  try {
    assertSameOriginAndJson(req);

    const rateLimit = checkChatRateLimit(session.user.id);
    if (!rateLimit.allowed) {
      return Response.json(
        {
          error:
            "You have sent too many advisor requests recently. Please wait a moment and try again.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const body = await readJsonWithByteLimit(req, MAX_REQUEST_BYTES);
    validatedMessages = sanitizeIncomingMessages(body);
  } catch (err) {
    if (err instanceof RequestValidationError) {
      return Response.json({ error: err.message }, { status: err.status });
    }
    return Response.json({ error: "Invalid request payload." }, { status: 400 });
  }

  try {
    const { agent, provider, modelId } = createFinanceChatAgent(
      session.user.id
    );

    const abortSignal = AbortSignal.any([
      req.signal,
      AbortSignal.timeout(STREAM_TIMEOUT_MS),
    ]);

    return await createAgentUIStreamResponse({
      agent,
      uiMessages: validatedMessages,
      generateMessageId: () => crypto.randomUUID(),
      sendSources: true,
      sendReasoning: true,
      abortSignal,
      onError: (err) => {
        logSafeAIError("Finance chat stream error", err, {
          provider,
          model: modelId,
        });
        return "Sorry, I ran into a problem generating a response. Please try again.";
      },
    });
  } catch (err) {
    logSafeAIError("Finance chat route initialization error", err);
    return Response.json(
      {
        error:
          "Unable to start the financial advisor right now. Please check your AI configuration and try again.",
      },
      { status: 500 }
    );
  }
}
