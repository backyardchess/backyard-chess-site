// Backyard Chess Club Host Venue Release and Waiver of Liability.
// Text from the attorney-drafted waiver; only the club name and four obvious typos were corrected.
// Shared by the registration page (display) and the checkout server (the signed copy).
const WAIVER_VERSION = 'BYC-HV-2026-12-06';
const VENUES = {
  'Winter Park · Monday': 'the owners and residents of the property at 1647 Barcelona Way, Winter Park, FL 32789',
  'Audubon Park · Tuesday': 'the owners and residents of the property at 1935 Lakeside Drive, Orlando, FL 32803',
  'Baldwin Park · Thursday': 'the owners and residents of the properties at 4537 Anson Lane and 4555 Anson Lane, Orlando, FL 32814',
  'Windermere · Thursday': 'the owners and residents of the property at 9135 Balmoral Mews Square, Windermere, FL 34786',
  'Dr. Phillips · Sunday': 'the owners and residents of the property at 8059 Chilton Drive, Orlando, FL 32836',
  'Millenia · Wednesday': 'the owners and residents of the property at 5089 Dove Tree Street, Orlando, FL',
};
const joinNames = (a) => a.length <= 1 ? (a[0] || '') : a.length === 2 ? a[0] + ' & ' + a[1] : a.slice(0, -1).join(', ') + ' & ' + a[a.length - 1];
function waiverText(parent, children, club) {
  const kids = joinNames(children), venue = VENUES[club] || '', many = children.length > 1;
  const child = many ? 'my children' : 'my child';
  const T = 'Backyard Chess Club Host Venue Release and Waiver of Liability';
  return {
    title: 'BACKYARD CHESS CLUB HOST VENUE RELEASE AND WAIVER OF LIABILITY',
    paragraphs: [
      `I, ${parent}, as parent and legal guardian of ${kids} (“${child}”), hereby release ${venue} (“Host Venue”) from any and all liability associated with ${child}’s participation in Backyard Chess Club as a result of the negligence whether passive or active of Host Venue or any other party. I understand that ${child} will attend meetings of Backyard Chess Club at the Host Venue. The meetings include but are not limited to chess instruction, physical activities and games during breaks from chess instruction, as well as meals. There is a substantial risk that ${child} may suffer injury during meetings of Backyard Chess Club at the Host Venue as a result of the negligence whether passive or active of the Host Venue or other parties. I understand that the ways ${child} may be injured include but are not limited to: slipping, tripping or falling at the Host Venue as a result of the Host Venue’s failure to properly maintain the premises or failure to warn of dangerous conditions on the premises, drowning or suffering injury in the swimming pool on the premises as a result of the Host Venue’s failure to properly maintain the swimming pool or warn of dangerous conditions in the swimming pool or supervise ${child} or other participants in the swimming pool, suffering injury or death during physical activities unrelated to chess instruction while at the Host Venue, suffering injury or death as a result of an allergic reaction to food consumed at the Host Venue, suffering injury or death by actions or inactions of participants, instructors, or guests of Backyard Chess Club.`,
      `I understand that the Host Venue does not supervise any of the participants, instructors, or guests at Backyard Chess Club. Consequently, there is a substantial risk that ${child} may be injured due to a lack of supervision at the Host Venue. I release the Host Venue from any and all liability due to the Host Venue’s failure to supervise ${child}. I further understand that ${child} may be injured by the negligent actions or inactions of instructors or participants in Backyard Chess Club. I release the Host Venue from any liability due to the negligent actions or inactions of participants or instructors at Backyard Chess Club.`,
      `I have consulted with an attorney prior to signing this “${T}.” I understand that this form contains examples of some but not all of the ways in which ${child} may be injured at the Host Venue. However, I also understand and agree that by signing this form, the Host Venue may not be held liable or responsible in any way for any injury, death, or other damages, HOWEVER CAUSED, to ${child}, ${child}’s family, heirs, or assigns that may occur as a result of ${child}’s participation in Backyard Chess Club at the Host Venue. I further understand that the term negligence as used in this release is not limited, and is intended to include all forms of negligence, simple or gross whether passive or active. I further understand that this “${T}” form is intended to be as broad and inclusive as permitted under Florida Law and that if any portion is held invalid, it is agreed that the balance shall continue in full force and effect.`,
      `The undersigned has read and voluntarily signs this “${T},” and further agrees that no oral representations, statements, or inducements apart from the foregoing agreement have been made.`,
    ],
    signLine: `As Parent and Legal Guardian of ${kids}.`,
  };
}
// A signed waiver covers one child at one host address. If a child changes clubs, or a club's host address changes,
// the key changes and the parent is asked to sign again for the new venue.
const waiverKey = (club) => club + ' @ ' + String(VENUES[club] || '').replace(/^the owners and residents of the propert(y|ies) at /, '');
module.exports = { WAIVER_VERSION, VENUES, waiverText, joinNames, waiverKey };
