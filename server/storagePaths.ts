import path from "node:path";

/** Must match the directory used by mediaHandler for public upload serving. */
export function resolveUploadsDir(): string {
  if (process.env.UPLOADS_DIR) return path.resolve(process.env.UPLOADS_DIR);
  if ((process.env.NODE_ENV === "production" || process.env.NODE_ENV === "test") && process.env.COMMERCE_DB_PATH) {
    return path.join(path.dirname(path.resolve(process.env.COMMERCE_DB_PATH)), "uploads");
  }
  return path.resolve(process.cwd(), "public", "uploads");
}

export function pathsOverlap(left: string, right: string): boolean {
  const a = path.resolve(left);
  const b = path.resolve(right);
  return a === b || a.startsWith(b + path.sep) || b.startsWith(a + path.sep);
}
