// TypePhoon: kid-safe sentences, by grade band. Everything here was written for BYC kids K-12:
// simple, friendly, no names of real people, nothing scary or grown-up.
const BANDS = {
  k2: [
    'The cat sat on the mat.', 'I like to play chess with my dad.', 'The sun is big and hot.', 'We go to the park to play.',
    'My dog can run fast.', 'The king can move one step.', 'I see a red bird in the tree.', 'We eat lunch at noon.',
    'The frog can hop and jump.', 'I can read a book in bed.', 'Mom made a cake for me.', 'The pawn walks up the board.',
    'A fish can swim in the pond.', 'I have a blue hat.', 'We sing a song in class.', 'The rook moves in a line.',
    'The bus is big and yellow.', 'I like to draw a sun.', 'My friend and I play tag.', 'The moon is up at night.',
    'Ducks like to swim.', 'I can tie my shoes.', 'The queen is the best piece.', 'We plant a seed in a pot.',
    'Rain helps the grass grow.', 'I pet the soft cat.', 'We win and we smile.', 'A bee likes the flower.',
  ],
  g35: [
    'Every chess game starts with the same sixteen pieces on each side.', 'The knight jumps in the shape of the letter L.',
    'Our class planted a garden full of tomatoes and sunflowers.', 'A good player always thinks before making a move.',
    'The bishop slides along the diagonals of the board.', 'Penguins live in cold places and love to swim.',
    'We packed sandwiches, apples and water for the field trip.', 'Castling helps keep your king safe in the corner.',
    'The library has shelves full of adventure stories.', 'Practice a little every day and you will get better.',
    'A pawn that reaches the last row can become a queen.', 'The ocean is home to whales, dolphins and sea turtles.',
    'My team cheered when we won the tournament trophy.', 'Shake hands before and after every game.',
    'The scientist looked at the leaf with a magnifying glass.', 'Checkmate means the king has no safe square left.',
    'We built a tall tower out of wooden blocks.', 'The rocket flew high above the clouds.',
    'Try to control the center squares early in the game.', 'Our soccer practice is on Saturday morning.',
    'The museum had dinosaur bones as tall as a house.', 'Good sports say good game whether they win or lose.',
    'Snow covered the mountains like a white blanket.', 'Develop your knights and bishops before moving the queen.',
  ],
  g68: [
    'Strong players look for checks, captures and threats before every move.', 'The volcano erupted thousands of years ago and formed the island.',
    'A balanced breakfast gives your brain energy for the whole morning.', 'Opening principles help you build a solid position quickly.',
    'The astronauts spent six months living on the space station.', 'When you are ahead in material, trade pieces to simplify the game.',
    'Our robotics team designed a machine that could stack cups.', 'Patience is often the difference between a good move and a great one.',
    'Rainforests cover a small part of the planet but hold many of its species.', 'A fork is a tactic where one piece attacks two targets at once.',
    'The orchestra practiced the same song until every note was perfect.', 'Endgames reward players who know how to activate their king.',
    'Recycling paper and plastic helps keep our neighborhood clean.', 'A pin stops a piece from moving without exposing something more valuable.',
    'The hikers reached the top of the trail just as the sun came up.', 'Writing down your moves helps you learn from every game you play.',
    'Bridges are designed to carry heavy loads safely across rivers.', 'Before a big tournament, get plenty of sleep and drink water.',
    'The ancient city was built with stone walls and narrow streets.', 'A passed pawn has no enemy pawns blocking its path to promotion.',
  ],
  g912: [
    'Calculation improves when you visualize the position several moves ahead without moving the pieces.',
    'Renewable energy sources such as wind and solar power are becoming more affordable every year.',
    'A prophylactic move prevents your opponent from carrying out their plan before it begins.',
    'The debate team researched both sides of the argument before presenting their conclusions.',
    'Good decision makers weigh the risks and rewards before committing to a course of action.',
    'Photosynthesis allows plants to convert sunlight, water and carbon dioxide into energy.',
    'In a rook endgame, an active rook is usually worth more than an extra pawn.',
    'Consistent effort over many months builds skills that talent alone cannot provide.',
    'The architect sketched several designs before choosing the one that best fit the landscape.',
    'Pawn structure often determines which plans are possible for both sides in the middlegame.',
    'Clear communication and teamwork helped the group finish the project ahead of schedule.',
    'Time management matters in tournaments, so avoid spending too long on routine moves.',
    'Scientists collect data carefully and test their ideas before drawing conclusions.',
    'Studying classic games teaches strategic ideas that still apply in modern chess.',
    'The marine biologist measured how water temperature affected the growth of the coral reef.',
    'Converting a winning position requires precision, patience and a clear plan.',
  ],
};
const GRADES = ['K', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th', 'Coach'];
const band = (g) => { const i = GRADES.indexOf(g); return i <= 2 ? 'k2' : i <= 5 ? 'g35' : i <= 8 ? 'g68' : 'g912'; };
// one fixed passage for the player's grade band: usually a full written passage, sometimes a mix of short sentences.
// `seen` lists the passages this device typed recently so kids don't get the same one again.
const PASSAGES = require('./_typing_passages');
function words(g, seen) {
  const b = band(g); const avoid = new Set(Array.isArray(seen) ? seen.slice(-60).map(String) : []);
  const all = PASSAGES[b].map((t, i) => ({ id: b + i, t }));
  let pool = all.filter((p) => !avoid.has(p.id)); if (!pool.length) pool = all;
  if (Math.random() < 0.85) { const p = pool[Math.floor(Math.random() * pool.length)]; return { id: p.id, w: p.t.split(' ') }; }
  const sp = BANDS[b].slice(); const n = b === 'g912' ? 2 : 3;
  for (let i = sp.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [sp[i], sp[j]] = [sp[j], sp[i]]; }
  return { id: 'mix', w: sp.slice(0, n).join(' ').split(' ') };
}
module.exports = { GRADES, words };
