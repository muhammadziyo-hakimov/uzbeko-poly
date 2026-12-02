// Playing pieces. Each piece owns one colour + one engraved base symbol, so owners read by colour, shape and text.

export type PieceId = 'friend1' | 'friend2' | 'friend3' | 'friend4' | 'teapot' | 'rook';
export type SymbolId = 'star' | 'diamond' | 'triangle' | 'hexagon' | 'ring' | 'square';

export interface PieceInfo {
  id: PieceId;
  label: string;
  defaultName: string;
  color: string;
  colorName: string;
  symbol: SymbolId;
  symbolName: string;
  glyph: string; // text stand-in for the engraved symbol in HTML
  description: string;
}

export const PIECES: PieceInfo[] = [
  { id: 'friend1', label: 'Friend 1', defaultName: 'Friend 1', color: '#3c4fb4', colorName: 'Indigo', symbol: 'star', symbolName: 'Eight-point star', glyph: '✷', description: 'Curly hair, rectangular glasses, navy sweatshirt, thumbs up' },
  { id: 'friend2', label: 'Friend 2', defaultName: 'Friend 2', color: '#119c9f', colorName: 'Turquoise', symbol: 'diamond', symbolName: 'Diamond', glyph: '◆', description: 'Short side-swept fringe, straight brows, white tee, holding a rose' },
  { id: 'friend3', label: 'Friend 3', defaultName: 'Friend 3', color: '#e0843f', colorName: 'Apricot', symbol: 'triangle', symbolName: 'Triangle', glyph: '▲', description: 'Long curtain fringe, slim face, black suit and tie' },
  { id: 'friend4', label: 'Friend 4', defaultName: 'Friend 4', color: '#b0344a', colorName: 'Pomegranate', symbol: 'hexagon', symbolName: 'Hexagon', glyph: '⬢', description: 'Short swept-up hair, strong brows, burgundy polo' },
  { id: 'teapot', label: 'Teapot', defaultName: 'Guest', color: '#c99a17', colorName: 'Saffron', symbol: 'ring', symbolName: 'Ring', glyph: '◎', description: 'Blue-and-white choynak teapot for a guest' },
  { id: 'rook', label: 'Carved rook', defaultName: 'Guest', color: '#6e4a2e', colorName: 'Walnut', symbol: 'square', symbolName: 'Square', glyph: '■', description: 'Carved walnut rook for a guest' },
];

export const PIECE_BY_ID = Object.fromEntries(PIECES.map(p => [p.id, p])) as Record<PieceId, PieceInfo>;
export const isPieceId = (x: unknown): x is PieceId => typeof x === 'string' && x in PIECE_BY_ID;
