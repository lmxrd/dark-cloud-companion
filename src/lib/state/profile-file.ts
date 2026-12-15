// Reading a profile file: version 4 as it is, version 3 migrated (after its first-release plans are
// adopted, see guide/compat/adopt.ts). Null when it is neither.
import { APP_ID } from "@/lib/app/names";
import { ExportFile, type Profile } from "./profiles";
import { ExportFileV3, type ProfileV3 } from "./migrate/v3";
import { migrateProfile } from "./migrate/to-v4";

export async function readProfileFile(
  data: unknown,
  adopt: (ps: ProfileV3[]) => Promise<ProfileV3[]>,
): Promise<ExportFile | null> {
  const now = ExportFile.safeParse(data);
  if (now.success) return now.data;
  const old = ExportFileV3.safeParse(data);
  if (!old.success) return null;
  const profiles: Profile[] = (await adopt(old.data.profiles)).map(migrateProfile);
  // Only what version 4 reads back: a profile that can't be is not taken in half.
  const file = ExportFile.safeParse({
    app: APP_ID,
    kind: "profile",
    version: 4,
    profiles,
  });
  return file.success ? file.data : null;
}
