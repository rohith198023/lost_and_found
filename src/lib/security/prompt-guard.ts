const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Sanitizes untrusted user text before embedding it inside an LLM prompt.
 * Strips control characters, normalizes whitespace, and wraps in explicit
 * data-only delimiters so prompt-injection attempts are treated as inert data.
 */
export function sanitizeUntrustedPromptText(
  input: string | null | undefined,
  maxLength = 2000
): string {
  if (!input) {
    return "";
  }
  return input
    .replace(CONTROL_CHARS_RE, "")
    .replace(/<\/?untrusted_data>/gi, "")
    .trim()
    .slice(0, maxLength);
}

export function wrapUntrustedBlock(label: string, text: string | null | undefined): string {
  const safe = sanitizeUntrustedPromptText(text);
  return `<untrusted_data label="${label.replace(/[^a-zA-Z0-9_-]/g, "")}">\n${safe}\n</untrusted_data>`;
}
