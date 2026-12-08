/** A spreadsheet or CSV as rows of cells. Numbers stay numbers (Excel stores phone numbers and dates that way). */
export type Cell = string | number | boolean | null;
export type Table = Cell[][];

/** A problem with the FILE itself (not a bad row). The message is safe to show to the person importing. */
export class ImportFileError extends Error {
  constructor(message: string) { super(message); this.name = "ImportFileError"; }
}

export const IMPORT_LIMITS = {
  /** Largest file the browser will read. A list of a few hundred players is a few tens of kilobytes. */
  maxFileBytes: 5 * 1024 * 1024,
  maxRows: 1000,
  maxColumns: 40,
  maxCellChars: 2000,
} as const;
