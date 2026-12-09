// TypePhoon name filter: catches curse words, slurs and mean words typed as a name, even with l33t spelling or extra letters.
// The word lists are base64 so the source file itself stays clean to read.
const dec = (b) => Buffer.from(b, 'base64').toString('utf8').split(' ');
const STRONG = dec('ZnVjayBmdWsgZmNrIGZ1cSBzaGl0IHNodCBiaXRjaCBidGNoIGJpYXRjaCBiYXN0YXJkIGFzc2hvbGUgYXJzZWhvbGUgZHVtYmFzcyBqYWNrYXNzIGRpY2toZWFkIGN1bnQgdHdhdCB3YW5rZXIgd2hvcmUgc2x1dCBza2FuayBwdXNzeSBwZW5pcyB2YWdpbmEgYm9vYiBib290eSBwb3JuIHNleHkgaG9ybnkgbnVkZSBuYWtlZCByYXBlIG1vbGVzdCBuaWdnZXIgbmlnZ2EgbmlnZyBjaGluayBnb29rIHdldGJhY2sga2lrZSBiZWFuZXIgdHJhbm55IHJldGFyZCByZXRhcmRlZCBmYWdnb3QgZmFnb3QgZHlrZSBob21vIGxlc2JvIG5hemkgaGl0bGVyIGtrayB0ZXJyb3Jpc3Qgc3VpY2lkZSBraWxseW91cnNlbGYga3lzIG11cmRlciBoZW50YWkgbWlsZiBkaWxkbyB2aWJyYXRvciBvcmdhc20gY29jYWluZSBoZXJvaW4gZHJ1bmsgY3JhY2toZWFkIG1vdGhlcmYgcGlzc29mZiBwaXNzIGJ1bGxzaGl0IGdvZGRhbW4gZGFtbml0IGRvdWNoZSBzY3VtYmFnIHNoaXRoZWFk'); // blocked anywhere in the name
const WEAK = dec('YXNzIGFyc2UgaGVsbCBkYW1uIGNyYXAgZHVtYiBzdHVwaWQgaWRpb3QgbW9yb24gbG9zZXIgdWdseSBmYXQgaGF0ZSBraWxsIGRpZSBkZWFkIHNleCBwb29wIGJ1dHQgZmFydCBkaWNrIGNvY2sgdGl0IHRpdHMgY3VtIGZhZyBnYXkgamVyayBzdWNrIHN1Y2tzIGZyZWFrIHBpZyBjb3cgbmVyZCBkb3JrIGxhbWUgdHJhc2ggbm9vYiBzaHV0dXAgaWRpb3RpYyBoYXRlciBraWxsZXIgY29vbiBzcGljIHBlZG8gd2VlZCBuZWdybyBpc2lzIHN0b25lcg=='); // blocked as a whole word (so names like Cassie or Hello are fine)
const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i', '|': 'i', '+': 't' };
const squash = (t) => t.replace(/(.)\1+/g, '$1');
function isBad(name) {
  const low = String(name || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const leet = low.replace(/[0-9@$!|+]/g, (c) => LEET[c] || c);
  const letters = leet.replace(/[^a-z]/g, ''); const sq = squash(letters);
  if (STRONG.some((w) => letters.includes(w) || (squash(w).length >= 4 && sq.includes(squash(w))))) return true;
  const tokens = [...low.split(/[^a-z]+/), ...leet.split(/[^a-z]+/), letters].filter(Boolean).flatMap((t) => [t, t.replace(/^xx+|xx+$/g, '')]);
  return tokens.some((t) => WEAK.some((w) => t === w || squash(t) === squash(w)));
}
module.exports = { isBad };
