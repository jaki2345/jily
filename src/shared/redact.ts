// Masks secrets/PII in text before it is stored or sent to a model.
const RULES: [RegExp, string][] = [
  [/\b(?:nvapi|sk|pk|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{16,}\b/g, '[token]'],
  [/\bAIza[0-9A-Za-z_-]{30,}\b/g, '[token]'],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi, 'Bearer [token]'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/g, '[jwt]'],
  [/\b(?:\d[ -]?){13,19}\b/g, '[card]'],
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]'],
  [/\b(password|passwd|pwd|secret|رمز)\s*[:=]\s*\S+/gi, '$1: [hidden]'],
];
export function redact(t: string): string { let o = t || ''; for (const [r, s] of RULES) o = o.replace(r, s); return o; }
