import { analyzeDoc } from './draw/digest.mjs';
import { applyCommand } from './draw/doc.mjs';
import { closestOnSegment } from './draw/geom.mjs';

// Operate on native wall-derived rooms, including concave polygons. A partition
// is removable only when its entire length belongs to the selected pair.
export function mergeRoomCandidates(doc, roomId) {
  const model = analyzeDoc(doc), room = model.levels.flatMap(level => level.rooms).find(item => item.id === roomId);
  if (!room?.label) return [];
  const level = model.levelById.get(room.levelId), candidates = [];
  for (const neighbour of level.rooms.filter(item => item.label && item.id !== room.id)) {
    const shared = room.edges.filter(edge => !edge.exterior && edge.space === neighbour.spaceId);
    if (!shared.length) continue;
    const ids = [...new Set(shared.flatMap(edge => edge.wallIds))];
    const walls = ids.map(id => doc.walls.find(wall => wall.id === id));
    if (walls.some(wall => !wall || wall.structural || wall.loadBearing || !shared.some(edge =>
      closestOnSegment(wall.a, edge.a, edge.b).dist < 1e-6 && closestOnSegment(wall.b, edge.a, edge.b).dist < 1e-6))) continue;
    const removed = new Set(ids);
    const command = { type: 'delete', ids: [...ids, neighbour.label.id,
      ...doc.openings.filter(opening => removed.has(opening.wall)).map(opening => opening.id)] };
    let candidate;
    try { candidate = applyCommand(doc, command).doc; } catch { continue; }
    const after = analyzeDoc(candidate), rooms = after.levelById.get(room.levelId)?.rooms || [];
    const merged = rooms.find(item => item.id === room.id);
    if (rooms.length !== level.rooms.length - 1 || !merged ||
      after.levelById.get(room.levelId).roomAt(neighbour.label.seed)?.id !== room.id) continue;
    candidates.push({ key: 'merge:' + neighbour.id, neighbourId: neighbour.id, neighbourName: neighbour.name,
      doc: candidate, desc: 'دمج ' + room.name + ' مع ' + neighbour.name + ' بإزالة الفاصل المشترك وفتحاته. تبقى تسمية ' + room.name + '.',
      removedWallIds: ids, removedOpeningIds: command.ids.filter(id => doc.openings.some(opening => opening.id === id)) });
  }
  return candidates;
}
