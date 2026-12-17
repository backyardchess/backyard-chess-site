// Shared helpers for the Fischer bot: used by the page and by scripts/build-fischer.mjs.

// Position key: the first four FEN fields (pieces, side, castling, en passant), hashed to a short string.
export function posKey(fen) {
  const s = fen.split(' ').slice(0, 4).join(' ');
  let h = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h = Math.imul(h ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
  }
  return h.toString(36) + h2.toString(36).slice(0, 3);
}

// ECO code -> opening family name. Ranges are inclusive; the first match wins, so specific lines come first.
const ECO = [
  ['A00', 'A00', 'Uncommon Opening'], ['A01', 'A01', 'Larsen Opening'], ['A02', 'A03', "Bird's Opening"],
  ['A04', 'A09', 'Réti / King\'s Indian Attack'], ['A10', 'A39', 'English Opening'], ['A40', 'A44', "Queen's Pawn sidelines"],
  ['A45', 'A49', "Indian Game sidelines"], ['A50', 'A50', 'Indian Game'], ['A51', 'A52', 'Budapest Gambit'],
  ['A53', 'A55', 'Old Indian Defense'], ['A56', 'A56', 'Benoni Defense'], ['A57', 'A59', 'Benko Gambit'],
  ['A60', 'A79', 'Modern Benoni'], ['A80', 'A99', 'Dutch Defense'],
  ['B00', 'B00', 'Uncommon King\'s Pawn'], ['B01', 'B01', 'Scandinavian Defense'], ['B02', 'B05', "Alekhine's Defense"],
  ['B06', 'B06', 'Modern Defense'], ['B07', 'B09', 'Pirc Defense'], ['B10', 'B19', 'Caro-Kann Defense'],
  ['B20', 'B29', 'Sicilian Defense'], ['B30', 'B39', 'Sicilian: Nc6 lines'], ['B40', 'B49', 'Sicilian: Taimanov / Kan'],
  ['B50', 'B59', 'Sicilian: Classical'], ['B60', 'B69', 'Sicilian: Richter-Rauzer'], ['B70', 'B79', 'Sicilian: Dragon'],
  ['B80', 'B85', 'Sicilian: Scheveningen'], ['B86', 'B89', 'Sicilian: Sozin (Fischer Attack)'], ['B90', 'B99', 'Sicilian: Najdorf'],
  ['C00', 'C19', 'French Defense'], ['C20', 'C20', "King's Pawn Game"], ['C21', 'C22', 'Center Game'], ['C23', 'C24', "Bishop's Opening"],
  ['C25', 'C29', 'Vienna Game'], ['C30', 'C39', "King's Gambit"], ['C40', 'C40', "King's Knight Opening"], ['C41', 'C41', 'Philidor Defense'],
  ['C42', 'C43', 'Petrov Defense'], ['C44', 'C45', 'Scotch Game'], ['C46', 'C49', 'Four Knights'], ['C50', 'C54', 'Italian Game'],
  ['C55', 'C59', 'Two Knights Defense'], ['C60', 'C67', 'Ruy Lopez'], ['C68', 'C69', 'Ruy Lopez: Exchange Variation'],
  ['C70', 'C99', 'Ruy Lopez: Closed / Morphy'],
  ['D00', 'D05', "Queen's Pawn Game"], ['D06', 'D06', "Queen's Gambit"], ['D07', 'D09', 'Chigorin / Albin'], ['D10', 'D19', 'Slav Defense'],
  ['D20', 'D29', "Queen's Gambit Accepted"], ['D30', 'D42', "Queen's Gambit Declined"], ['D43', 'D49', 'Semi-Slav Defense'],
  ['D50', 'D69', "Queen's Gambit Declined"], ['D70', 'D99', 'Grünfeld Defense'],
  ['E00', 'E09', 'Catalan Opening'], ['E10', 'E10', "Queen's Pawn: Indian"], ['E11', 'E11', 'Bogo-Indian Defense'],
  ['E12', 'E19', "Queen's Indian Defense"], ['E20', 'E59', 'Nimzo-Indian Defense'], ['E60', 'E99', "King's Indian Defense"],
];
export function openingName(eco) {
  if (!eco || !/^[A-E]\d\d$/.test(eco)) return '';
  for (const [a, b, n] of ECO) if (eco >= a && eco <= b) return n;
  return '';
}

export const PIECE_VAL = { p: 100, n: 310, b: 330, r: 500, q: 900, k: 0 };
