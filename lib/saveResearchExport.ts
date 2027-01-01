// Writes the research export to a folder the participant picks. The picker and the
// export are injected so the order of operations can be tested without a device.
type Writable = { write(content: string): void };
export type ExportDirectory = { createFile(name: string, mimeType: string): Writable };

/**
 * The folder is chosen first. If the picker is cancelled, or the export is locked
 * or invalid, no file is created. Returns the file name that was written.
 */
export async function saveResearchExport(
  pickDirectory: () => Promise<ExportDirectory>,
  exportEvents: () => Promise<string>,
  now: number = Date.now(),
): Promise<string> {
  const directory = await pickDirectory();
  const json = await exportEvents();
  const name = "greenquest-events-" + now + ".json";
  directory.createFile(name, "application/json").write(json);
  return name;
}
