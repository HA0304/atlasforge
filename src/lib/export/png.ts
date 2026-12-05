import type { MapDocument } from '../map/types';
import { serializeMapToSvg } from './mapSvg';

export function pngDimensions(width: number, height: number, scale = 1) {
  const w = Math.ceil(width * scale), h = Math.ceil(height * scale);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1 || ![1, 2, 4].includes(scale) || w * h > 16777216) throw new Error('PNG exceeds the 16,777,216 pixel limit. Choose a smaller export scale.');
  return { width: w, height: h };
}
export async function renderPng(doc: MapDocument, scale = 1): Promise<Blob> {
  const dimensions = pngDimensions(doc.width, doc.height, scale);
  const url = URL.createObjectURL(new Blob([serializeMapToSvg(doc)], { type: 'image/svg+xml' }));
  try {
    const image = new Image(); image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = dimensions.width; canvas.height = dimensions.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('PNG canvas is unavailable.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed.')), 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}
