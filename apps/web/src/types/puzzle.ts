/** Final coordinates of a puzzle: proposed by a member, validated by the owner. */
export interface FinalCoords {
  lat: number | null;
  lon: number | null;
  status: 'none' | 'pending' | 'validated';
  proposedBy: { id: string; username: string } | null;
  proposedAt: string | null;
  validatedAt: string | null;
}

/** Address of the published position, filled by the API geocoding worker. */
export interface GeoInfo {
  status: 'none' | 'pending' | 'done' | 'failed';
  address: string | null;
  postcode: string | null;
  city: string | null;
  department: string | null;
  departmentCode: string | null;
  region: string | null;
  country: string | null;
  countryCode: string | null;
}

/** A puzzle resource as returned by the API (template-filtered optional fields). */
export interface Puzzle {
  id: string;
  collectionId: string;
  sortOrder: number;
  title: string;
  description?: string | null;
  status: string;
  workers: { id: string; username: string }[];
  checkerUrl: string | null;
  updatedAt: string;
  gcCode?: string | null;
  difficulty?: number | null;
  terrain?: number | null;
  lat?: number | null;
  lon?: number | null;
  final?: FinalCoords;
  geo?: GeoInfo;
  hint?: string | null;
  spoiler?: string | null;
  customFields?: unknown;
}

/** Valid forward-only status transitions. */
export const STATUS_NEXT: Record<string, string | null> = {
  open: 'in_progress',
  in_progress: 'solved',
  solved: 'verified',
  verified: null,
};

/** Human-readable status labels. */
export const STATUS_LABELS: Record<string, string> = {
  open: 'Open',
  in_progress: 'In progress',
  solved: 'Solved',
  verified: 'Verified',
};
