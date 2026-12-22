// Default Kharkiv team names: districts, streets, metro stations, markets + Deberz card slang.
// Hand-picked parts combined into a few thousand variants.

// Kharkiv places
const PLACES = [
  'Saltivka', 'North Saltivka', 'Kholodna Hora', 'Pavlove Pole', 'Oleksiivka', 'Zhuravlivka', 'Moskalivka', 'Shatylivka',
  'Nova Bavaria', 'Rohan', 'Sumska', 'Pushkinska', 'Klochkivska', 'Danylivka', 'Derzhprom', 'Barabashovo', 'Blagbaz',
  'Zaliutyne', 'Pomerky', 'Lysa Hora', 'Piatykhatky', 'Sokolnyky', 'Novi Budynky', 'KhTZ', 'Osnova', 'Nemyshlia', 'Lopan',
  'Horse Market', 'Sarzhyn Yar', 'Pavlivka', 'Pisky', 'Zhykhor', 'Kachanivka', 'Heroiv Pratsi', 'Akademika Pavlova',
  'Naukova', 'Botanical Garden', 'Kholodnohirska', 'Sportyvna', 'Freedom Square', 'Mirror Stream',
  'University', 'Polytech', 'Lypova Roshcha', 'Ivanivka', 'Derhachi', 'Pisochyn', 'Bezliudivka', 'Pechenihy',
];
// Plural nouns
const PL = [
  'Aces', 'Trumps', 'Jacks', 'Kings', 'Queens', 'Nines', 'Tens', 'Defenders', 'Deberzists', 'Tierces', 'Fifties',
  'Card Sharks', 'Gamblers', 'Professors', 'Grandmasters', 'Cheats', 'Tram Drivers', 'Metro Riders', 'Students',
  'Polytechs', 'Lads', 'Mates', 'Academics', 'Falcons', 'Wolves', 'Cats', 'Beavers', 'Bears',
  'Atamans', 'Cossacks', 'Pilots', 'Knights', 'Pirates',
];
// Singular: "Ace from Shatylivka"
const SG = ['Ace', 'Trump', 'Jack', 'King', 'Trump Jack', 'Bela', 'Nine', 'Fifty', 'Professor', 'Ataman', 'Last Tram', 'Night Tram'];
// Ready-made names
const FIXED = [
  'Derzhprom and Sons', 'Mirror Stream', 'Lords of Sumska', 'Night Blagbaz', 'Last Tram', 'Tram No. 27',
  'Metro to Saltivka', 'Barabashovo Till Noon', 'Trump on Sumska', 'Bela on Shatylivka', 'Kharkiv Last Trick',
  'Deberz on Kholodna', 'Sloboda Fail', 'Hanging Fail', 'Fifty from Pushkinska', 'KhTZ Aces', 'Shevchenko Garden',
  'Sarzhyn Yar', 'Feldman Ecopark', 'Kharkiv Sea', 'Danylivka Ring', 'Tea at the Market', 'Club Fifty',
  'Kharkiv the Capital', 'First Capital', 'Slobozhans', 'Kharkivites', 'KhTZ Forever', 'Piatykhatky FC',
  'Saltivka Tierce', 'Kholodna Hora Fifty', 'Pavlove Pole Club', 'Novi Budynky United', 'Derzhprom Team', 'Lopan Boys',
  'Kharkiv No Trumps', 'Shevchenko Boulevard', 'Pushkinska 1', 'Sumska 1', 'University Metro', 'Zoo on Sumska',
  'Coffee on Freedom Sq', 'Slovo House', 'Bridge over Lopan', 'Kharkiv Pie', 'Pies from Blagbaz',
];

let ALL = null;
export function teamNames() {
  if (ALL) return ALL;
  const out = new Set(FIXED);
  for (const p of PLACES) for (const n of PL) { out.add(`${p} ${n}`); out.add(`${n} of ${p}`); out.add(`${n} from ${p}`); }
  for (const n of SG) for (const p of PLACES) out.add(`${n} from ${p}`);
  ALL = [...out].filter((s) => s.length <= 24); // the name field holds up to 24 characters
  return ALL;
}

// A random name that is not already taken (case-insensitive).
export function randomTeamName(taken = [], rnd = Math.random) {
  const list = teamNames();
  const busy = new Set(taken.map((t) => String(t).trim().toLowerCase()));
  for (let k = 0; k < 50; k++) { const n = list[Math.floor(rnd() * list.length)]; if (!busy.has(n.toLowerCase())) return n; }
  return list[Math.floor(rnd() * list.length)];
}
