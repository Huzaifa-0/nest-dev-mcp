// These run on every log message of the user's app, so they must stay linear: no unanchored `\w*` prefix.
// ponytail: pattern based, so it misses secrets without a telltale name.
const RULES: [RegExp, string][] = [
  [/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, '$1 [redacted]'],
  [/(:\/\/[^\s:/@]*):[^\s@/]+@/g, '$1:[redacted]@'],
  [
    /((?:password|passwd|secret|token|api[-_]?key|private[-_]?key)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s"',;}]+)/gi,
    '$1[redacted]',
  ],
];

/** Column and field names whose values are hidden. */
export const isSecretField = (name: string): boolean =>
  /pass(word|wd|phrase|code)?$|pwd|secret|token|api_?key|private_?key|credential|hash|salt/i.test(
    name,
  );

/** Broader than for columns: in an environment file, any KEY is likely to be one. */
export const isSecretVariable = (name: string): boolean =>
  isSecretField(name) || /pass|key|auth|dsn|cert|signature|pin$/i.test(name);

export function redact(text: string): string {
  return RULES.reduce(
    (result, [pattern, replacement]) => result.replace(pattern, replacement),
    text,
  );
}
