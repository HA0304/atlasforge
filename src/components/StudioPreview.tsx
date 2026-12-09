import { EditorWorkspace, type Skin } from './EditorWorkspace';

export function StudioPreview({ skin = 'aero' }: { skin?: Skin }) { return <EditorWorkspace preview skin={skin} />; }
