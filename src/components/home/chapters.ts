/** The home story, in order. Section ids are the anchors every nav uses. */
export const CHAPTERS = [
    { id: 'top', index: '00', name: 'Overview' },
    { id: 'proof', index: '01', name: 'Impact' },
    { id: 'principle', index: '02', name: 'Philosophy' },
    { id: 'work', index: '03', name: 'Work' },
    { id: 'path', index: '04', name: 'Path' },
    { id: 'contact', index: '05', name: 'Connect' },
] as const;

export type ChapterId = (typeof CHAPTERS)[number]['id'];
