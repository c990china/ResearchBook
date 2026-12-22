import type { SourceFolder } from "../../api/types.ts";

export function createFolderUpdates(
  save: (sourceId: string, folderIds: string[]) => Promise<SourceFolder[]>,
  apply: (folders: SourceFolder[]) => void,
  onError: (error: unknown) => void,
) {
  let pending = Promise.resolve();
  let version = 0;

  return (sourceId: string, folderIds: string[]) => {
    const current = ++version;
    const wanted = [...folderIds];
    const update = pending.then(async () => {
      try {
        const folders = await save(sourceId, wanted);
        if (current === version) apply(folders);
      } catch (error) {
        if (current === version) onError(error);
      }
    });
    pending = update.catch(() => {});
    return update;
  };
}
