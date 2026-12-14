import { readContentFile, type ContentFile } from "./file";
import { validateContent } from "./validate";

type ParseResult = { ok: true; file: ContentFile } | { ok: false; error: string };

/**
 * Parses and deeply validates an imported content file (a guide, a plan, a collection or any
 * number of them; version 3 files are migrated). Nothing is returned unless all of it is valid.
 */
export function parseContentImport(json: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return { ok: false, error: "Not valid JSON" };
  }
  if (typeof data === "object" && data !== null && "profiles" in data) {
    return { ok: false, error: "This is a profile export. Import it under Settings → Profiles." };
  }
  const file = readContentFile(data);
  if (!file) return { ok: false, error: "Not a Georama Workshop content file" };
  const errors = validateContent(file);
  if (errors.length) return { ok: false, error: errors.slice(0, 5).join("\n") };
  return { ok: true, file };
}
