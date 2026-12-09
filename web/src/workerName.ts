/** Only shorten generated worker labels. Paths, session IDs and legacy names aren't display labels. */
export function workerName(label: string): string {
  return /(?:^|-)(worker-\d+)$/i.exec(label)?.[1]?.toLowerCase() ?? label;
}
