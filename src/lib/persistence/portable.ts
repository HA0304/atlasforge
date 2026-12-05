import { enforceDocumentLimits, migrateV1, preflightDocumentLimits, validateV2, verifyInlineTerrain } from '../map/v2';
import { parseMapDocument } from '../map/serialization';
import type { Workspace } from '../editor/workspace';

export const workspaceStorageKey = (workspace: Workspace, owner: string | null = null) => owner ? `atlasforge-private-${owner}-${workspace}` : workspace === 'sandbox' ? 'atlasforge-map-document' : 'atlasforge-studio-document';
export async function parsePortable(text: string) {
  if (new TextEncoder().encode(text).length > 4 * 1024 * 1024) throw new Error('Portable document exceeds 4 MiB.');
  const raw: unknown = JSON.parse(text); preflightDocumentLimits(raw, true);
  const doc = raw && typeof raw === 'object' && 'version' in raw && raw.version === 2 ? validateV2(raw) : await migrateV1(parseMapDocument(text));
  if (doc.terrain?.data.kind === 'asset') throw new Error('Portable documents require inline terrain. Open cloud maps from History.');
  enforceDocumentLimits(doc, true); await verifyInlineTerrain(doc);
  return doc;
}
