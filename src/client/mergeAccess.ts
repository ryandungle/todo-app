type Person = { userId: string };

/**
 * Who loses access when `sources` are merged into the target and deleted: their members who aren't in the target.
 * Each person counts once. `listNames` are the sources that have at least one of them.
 */
export function accessLostByMerge(target: Person[], sources: { name: string; members: Person[] }[]) {
  const keeps = new Set(target.map((m) => m.userId));
  const losing = sources.map((s) => ({ name: s.name, ids: s.members.map((m) => m.userId).filter((id) => !keeps.has(id)) }));
  return {
    count: new Set(losing.flatMap((s) => s.ids)).size,
    listNames: losing.filter((s) => s.ids.length > 0).map((s) => s.name),
  };
}
