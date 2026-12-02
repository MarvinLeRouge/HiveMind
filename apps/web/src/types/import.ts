/** What a GPX import does with one geocache of the file. */
export type ImportAction = 'create' | 'update' | 'unchanged' | 'skip';

/** Problem codes reported by the API on one geocache. */
export type ImportProblemCode =
  | 'DUPLICATE_IN_FILE'
  | 'POSITION_MOVED'
  | 'FINALS_KEPT'
  | 'MISSING_REQUIRED'
  | 'GC_WITHOUT_POSITION'
  | 'ADVENTURE_LAB';

/** Problem found on one geocache; a blocking one refuses the whole import. */
export interface ImportProblem {
  code: ImportProblemCode;
  blocking: boolean;
  message: string;
}

/** A field an update changes, with its stored and imported values. */
export interface ImportFieldChange {
  field: 'title' | 'difficulty' | 'terrain' | 'hint' | 'position';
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

/** GPX import report, from an analysis (dry run) or from the import itself. */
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
