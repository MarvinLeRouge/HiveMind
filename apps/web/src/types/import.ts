/** What a GPX import does with one geocache of the file. */
export type ImportAction = 'create' | 'update' | 'unchanged' | 'skip';

/** Problem codes reported by the API on one geocache. */
export type ImportProblemCode =
  | 'DUPLICATE_IN_FILE'
  | 'POSITION_MOVED'
  | 'FINALS_KEPT'
  | 'MISSING_REQUIRED'
  | 'GC_WITHOUT_POSITION'
  | 'ADVENTURE_LAB'
  | 'MISSING_TITLE'
  | 'INVALID_VALUE';

/** Problem found on one geocache; a blocking one refuses the whole import. */
export interface ImportProblem {
  code: ImportProblemCode;
  blocking: boolean;
  message: string;
}

/** A field an update changes, with its stored and imported values. */
export interface ImportFieldChange {
  field:
    | 'title'
    | 'difficulty'
    | 'terrain'
    | 'hint'
    | 'spoiler'
    | 'checkerUrl'
    | 'position';
  from: string | number | null;
  to: string | number | null;
}

/** Report line for one geocache of the file. */
export interface ImportItem {
  title: string;
  gcCode: string | null;
  action: ImportAction;
  changes: ImportFieldChange[];
  final: 'set' | 'kept' | null;
  problems: ImportProblem[];
}

/** GPX or CSV import report, from an analysis (dry run) or from the import itself. */
export interface GpxImportReport {
  created: number;
  updated: number;
  unchanged: number;
  skippedWaypoints: number;
  ignoredFields: string[];
  finalsSet: number;
  finalsSkipped: string[];
  positionsNotApplied: string[];
  blocking: boolean;
  items: ImportItem[];
}

/** Puzzle fields a CSV column can be mapped to, in the order the mapping screen lists them. */
export const CSV_FIELDS = [
  'title',
  'gcCode',
  'difficulty',
  'terrain',
  'coords',
  'hint',
  'spoiler',
  'checkerUrl',
] as const;

/** A puzzle field a CSV column can be mapped to. */
export type CsvField = (typeof CSV_FIELDS)[number];

/** CSV column name to the puzzle field it fills; unmapped columns are ignored. */
export type CsvMapping = Record<string, CsvField>;

/** Columns and first rows of a CSV file, to build the mapping screen. */
export interface CsvPreview {
  columns: string[];
  rows: Record<string, string>[];
}
