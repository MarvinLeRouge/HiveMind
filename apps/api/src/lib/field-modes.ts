/**
 * Template modes of the puzzle fields that have an input in the puzzle forms.
 * The index and the two custom fields are not enforced: no puzzle form writes them,
 * so a "required" custom field could never be satisfied.
 */
export interface FieldModes {
  gcCodeMode: string;
  difficultyMode: string;
  terrainMode: string;
  coordsMode: string;
  hintMode: string;
  spoilerMode: string;
}

const FIELDS = [
  ['gcCode', 'gcCodeMode'],
  ['difficulty', 'difficultyMode'],
  ['terrain', 'terrainMode'],
  ['coords', 'coordsMode'],
  ['hint', 'hintMode'],
  ['spoiler', 'spoilerMode'],
] as const;

const isEmpty = (v: unknown): boolean =>
  v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

function badRequest(message: string): Error {
  return Object.assign(new Error(message), { statusCode: 400 });
}

/**
 * Checks a puzzle create or update request against the template modes: a required
 * field must hold a value, a disabled field must not (null or empty is tolerated,
 * the edit form sends every field). With `partial` (update), only the fields present
 * in the request are checked. Throws 400 listing every offending field.
 */
export function assertFieldModes(
  modes: FieldModes,
  data: Record<string, unknown>,
  partial: boolean,
): void {
  const disabled: string[] = [];
  const required: string[] = [];
  for (const [field, modeKey] of FIELDS) {
    const mode = modes[modeKey];
    if (!(field in data) || data[field] === undefined) {
      if (!partial && mode === 'required') required.push(field);
      continue;
    }
    if (mode === 'disabled' && !isEmpty(data[field])) disabled.push(field);
    if (mode === 'required' && isEmpty(data[field])) required.push(field);
  }
  const parts = [
    disabled.length ? `disabled by the template: ${disabled.join(', ')}` : '',
    required.length ? `required by the template: ${required.join(', ')}` : '',
  ].filter(Boolean);
  if (parts.length) throw badRequest(`Invalid fields, ${parts.join('; ')}`);
}

/**
 * Applies the template modes to imported puzzles (position already parsed into
 * lat/lon) without refusing anything: disabled fields are dropped and reported,
 * and each row lists the required fields it lacks (empty when complete).
 */
export function inspectImportFieldModes<T extends { title: string }>(
  modes: FieldModes,
  rows: T[],
): { rows: T[]; ignoredFields: string[]; missing: string[][] } {
  const ignored = new Set<string>();
  const missing: string[][] = [];

  const kept = rows.map((row) => {
    const copy: Record<string, unknown> = { ...row };
    const lacking: string[] = [];
    for (const [field, modeKey] of FIELDS) {
      const keys = field === 'coords' ? ['lat', 'lon'] : [field];
      const present = keys.some((k) => !isEmpty(copy[k]));
      if (modes[modeKey] === 'disabled' && present) {
        keys.forEach((k) => delete copy[k]);
        ignored.add(field);
      } else if (modes[modeKey] === 'required' && !present) {
        lacking.push(field);
      }
    }
    missing.push(lacking);
    return copy as T;
  });

  return { rows: kept, ignoredFields: [...ignored], missing };
}

/**
 * Applies the template modes to imported puzzles (position already parsed into
 * lat/lon): disabled fields are dropped and reported, and the import is refused
 * (400) when a puzzle lacks a required field, listing the puzzles.
 */
export function applyImportFieldModes<T extends { title: string }>(
  modes: FieldModes,
  rows: T[],
): { rows: T[]; ignoredFields: string[] } {
  const inspected = inspectImportFieldModes(modes, rows);
  const missing = inspected.rows
    .map((row, i) => ({ row, lacking: inspected.missing[i]! }))
    .filter(({ lacking }) => lacking.length)
    .map(({ row, lacking }) => `${row.title} (${lacking.join(', ')})`);

  if (missing.length) {
    const shown = missing.slice(0, 10).join(', ');
    const more = missing.length > 10 ? ` and ${missing.length - 10} more` : '';
    throw badRequest(
      `Missing fields required by the template: ${shown}${more}`,
    );
  }
  return { rows: inspected.rows, ignoredFields: inspected.ignoredFields };
}
