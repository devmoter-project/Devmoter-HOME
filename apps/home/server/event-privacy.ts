import type { JsonValue } from "@devmoter/contracts";

const CREDENTIAL_FIELDS = new Set([
  "apikey", "password", "passwd", "pwd", "authorization", "cookie", "setcookie",
  "token", "accesstoken", "refreshtoken", "idtoken", "servicetoken", "authtoken",
  "sessiontoken", "secret", "secretkey", "clientsecret", "privatekey", "xapikey",
  "credential", "credentials"
]);
const PRIVATE_INPUT_FIELDS = new Set([
  "input", "textinput", "inputtext", "rawinput", "fullinput", "userinput", "rawbody", "prompt"
]);
const REDACTED = "[REDACTED]";
const OMITTED = "[OMITTED]";

const normalizeField = (name: string): string => name.toLowerCase().replace(/[-_\s]/g, "");
const eventKeyValue = /\b([A-Za-z][A-Za-z0-9_-]{0,63})("?\s*[=:]\s*)(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s,;?&"'<>]+)/g;

/** Best-effort removal of known credential formats. This is a secondary guard, not a substitute for scoped inputs. */
export function redactDiagnosticText(text: string): string {
  return text
    .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/-]{8,}=*/gi, REDACTED)
    .replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}\b/g, REDACTED)
    .replace(/\b(?:ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{16,}\b/g, REDACTED)
    .replace(/\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, REDACTED)
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, REDACTED)
    .replace(/\bdsasvc_[A-Za-z0-9_-]{16,}\b/g, REDACTED)
    .replace(eventKeyValue, (original, key: string, separator: string) => {
      if (!CREDENTIAL_FIELDS.has(normalizeField(key))) return original;
      const valueStart = original.charAt(key.length + separator.length);
      const quote = valueStart === '"' || valueStart === "'" ? valueStart : "";
      return `${key}${separator}${quote}${REDACTED}${quote}`;
    });
}

/** Copy validated public JSON without carrying operator inputs into the UI-facing log. */
export function minimizeEventData(value: JsonValue, depth = 0): JsonValue {
  if (depth > 12) return OMITTED;
  if (typeof value === "string") return redactDiagnosticText(value);
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => minimizeEventData(item, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([key, child]) => {
    const name = normalizeField(key);
    if (CREDENTIAL_FIELDS.has(name)) return [key, REDACTED];
    if (PRIVATE_INPUT_FIELDS.has(name)) return [key, OMITTED];
    return [key, minimizeEventData(child, depth + 1)];
  }));
}
