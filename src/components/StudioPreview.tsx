import { EditorWorkspace, type Skin } from './EditorWorkspace';

export function StudioPreview({ skin = 'sheet' }: { skin?: Skin }) { return <EditorWorkspace preview skin={skin} />; }
