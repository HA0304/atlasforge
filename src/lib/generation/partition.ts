import type { LandMask } from "./mask";

export interface LandComponent {
  mask: LandMask;
  indices: Uint32Array;
  labels: Int32Array;
  componentId: number;
  width: number;
  height: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  area: number;
  center: { x: number; y: number };
}

function getLandCells(mask: LandMask): number[] {
  const cells: number[] = [];
  for (let index = 0; index < mask.cells.length; index += 1) {
    if (mask.cells[index]) {
      cells.push(index);
    }
  }
  return cells;
}

export function connectedLandComponents(mask: LandMask): LandComponent[] {
  const labels = new Int32Array(mask.cells.length);
  labels.fill(-1);
  const queue = new Uint32Array(mask.cells.length);
  const components: LandComponent[] = [];
  let componentId = 0;

  for (let start = 0; start < mask.cells.length; start += 1) {
    if (!mask.cells[start] || labels[start] >= 0) {
      continue;
    }

    let head = 0;
    let tail = 0;
    let totalX = 0;
    let totalY = 0;
    let minX = mask.width;
    let minY = mask.height;
    let maxX = 0;
    let maxY = 0;
    queue[tail++] = start;
    labels[start] = componentId;

    while (head < tail) {
      const current = queue[head++];
      const x = current % mask.width;
      const y = Math.floor(current / mask.width);
      totalX += x;
      totalY += y;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      const neighbors = [
        y > 0 ? current - mask.width : -1,
        x + 1 < mask.width ? current + 1 : -1,
        y + 1 < mask.height ? current + mask.width : -1,
        x > 0 ? current - 1 : -1,
      ];
      for (const neighbor of neighbors) {
        if (neighbor >= 0 && mask.cells[neighbor] && labels[neighbor] < 0) {
          labels[neighbor] = componentId;
          queue[tail++] = neighbor;
        }
      }
    }

    const indices = queue.slice(0, tail);
    let componentMask: LandMask | undefined;
    components.push({
      indices,
      labels,
      componentId,
      width: mask.width,
      height: mask.height,
      bounds: { minX, minY, maxX, maxY },
      area: tail,
      center: { x: totalX / tail, y: totalY / tail },
      get mask() {
        if (!componentMask) {
          const cells = new Uint8Array(mask.cells.length);
          for (const index of indices) {
            cells[index] = 1;
          }
          componentMask = { width: mask.width, height: mask.height, cells };
        }
        return componentMask;
      },
    });
    componentId += 1;
  }

  return components.sort((left, right) => right.area - left.area);
}

export function partitionLandComponent(
  component: LandMask,
  requestedCount: number,
): LandMask[] {
  const cells = getLandCells(component);
  if (
    cells.length === 0 ||
    !Number.isInteger(requestedCount) ||
    requestedCount < 1
  ) {
    return [];
  }

  const count = Math.min(requestedCount, cells.length);
  let centerX = 0;
  let centerY = 0;
  for (const index of cells) {
    centerX += index % component.width;
    centerY += Math.floor(index / component.width);
  }
  centerX /= cells.length;
  centerY /= cells.length;
  let first = cells[0];
  let firstDistance = Number.POSITIVE_INFINITY;
  for (const index of cells) {
    const x = index % component.width;
    const y = Math.floor(index / component.width);
    const distance = (x - centerX) ** 2 + (y - centerY) ** 2;
    if (distance < firstDistance) {
      first = index;
      firstDistance = distance;
    }
  }

  const seeds = [first];
  const nearestDistances = new Float64Array(cells.length);
  nearestDistances.fill(Number.POSITIVE_INFINITY);
  const assignments = new Uint8Array(cells.length);
  while (seeds.length < count) {
    const seedIndex = seeds.length - 1;
    const seed = seeds[seedIndex];
    const seedX = seed % component.width;
    const seedY = Math.floor(seed / component.width);
    let farthestCell = cells[0];
    let farthestDistance = -1;

    for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
      const index = cells[cellIndex];
      const dx = index % component.width - seedX;
      const dy = Math.floor(index / component.width) - seedY;
      const distance = dx * dx + dy * dy;
      if (distance < nearestDistances[cellIndex]) {
        nearestDistances[cellIndex] = distance;
        assignments[cellIndex] = seedIndex;
      }
      if (nearestDistances[cellIndex] > farthestDistance) {
        farthestCell = index;
        farthestDistance = nearestDistances[cellIndex];
      }
    }
    seeds.push(farthestCell);
  }

  const lastSeedIndex = seeds.length - 1;
  const lastSeed = seeds[lastSeedIndex];
  const lastSeedX = lastSeed % component.width;
  const lastSeedY = Math.floor(lastSeed / component.width);
  for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
    const index = cells[cellIndex];
    const dx = index % component.width - lastSeedX;
    const dy = Math.floor(index / component.width) - lastSeedY;
    const distance = dx * dx + dy * dy;
    if (distance < nearestDistances[cellIndex]) {
      assignments[cellIndex] = lastSeedIndex;
    }
  }

  const partitions = seeds.map(() => new Uint8Array(component.cells.length));
  for (let cellIndex = 0; cellIndex < cells.length; cellIndex += 1) {
    partitions[assignments[cellIndex]][cells[cellIndex]] = 1;
  }
  return partitions.map((cells) => ({
    width: component.width,
    height: component.height,
    cells,
  }));
}
