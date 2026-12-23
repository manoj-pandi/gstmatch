// A GSTR-2B picked on the wrong page, carried to the right one. When the file is
// for another of the user's clients (or another month), "Open … →" opens that
// month and uploads the same file there, so the user doesn't have to pick it again.
//
// It lives in memory only: navigating inside the app keeps it, a reload drops it.

let pending: { periodId: string; file: File } | null = null;

export const keepGstr2bFor = (periodId: string, file: File) => {
  pending = { periodId, file };
};

// The file waiting for this month, once (later calls get null).
export const takeGstr2bFor = (periodId: string): File | null => {
  if (!pending || pending.periodId !== periodId) return null;
  const { file } = pending;
  pending = null;
  return file;
};
