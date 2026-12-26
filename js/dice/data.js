// DICE MILK — data definitions: terrains, colonist generation tables,
// work types, buildings, research tree, storytellers, difficulties,
// scenarios and ending routes. (Sim engine lives in sim.js.)

export const GRID_W = 76;
export const GRID_H = 50;
export const TILE = {
  WATER: 0, SAND: 1, GRASS: 2, SOIL: 3, PUMPKIN_SOIL: 4, ROCKY: 5, MOUNTAIN: 6, FLOOR: 7,
};
export const TERRAIN_NAME = ['Open water', 'Sand', 'Grassland', 'Fertile soil', 'Pumpkin patch soil', 'Rocky ground', 'Impassable peaks', 'Packed ground'];

export const WORK_TYPES = [
  { id: 'construct', label: 'Construct' },
  { id: 'plants', label: 'Plants' },
  { id: 'cook', label: 'Cook' },
  { id: 'research', label: 'Research' },
  { id: 'craft', label: 'Craft' },
  { id: 'animals', label: 'Animals' },
  { id: 'medical', label: 'Medical' },
  { id: 'haul', label: 'Haul' },
  { id: 'firefight', label: 'Firefight' },
];

export const FIRST_NAMES = [
  'Ada', 'Bram', 'Cleo', 'Dario', 'Esme', 'Felix', 'Greta', 'Hugo', 'Ines', 'Jasper',
  'Kira', 'Leon', 'Mara', 'Nils', 'Odette', 'Pavel', 'Quinn', 'Rosa', 'Silas', 'Tessa',
  'Umar', 'Vera', 'Wendell', 'Xenia', 'Yorick', 'Zelda', 'Amos', 'Bianca', 'Caspian', 'Delia',
  'Emil', 'Freya', 'Gustav', 'Helena', 'Ivo', 'Juno', 'Kaspar', 'Lena', 'Milo', 'Nadia',
];
export const NICKNAMES = [
  'Sparrow', 'Biscuit', 'Comet', 'Dune', 'Ember', 'Fable', 'Gale', 'Harbor', 'Iris', 'Juniper',
  'Kestrel', 'Lantern', 'Maple', 'Nomad', 'Onyx', 'Pepper', 'Quill', 'Rowan', 'Saffron', 'Tide',
];

export const BACKGROUNDS = [
  { id: 'cook', title: 'Colony cook', desc: 'Ran a mess hall for a mining crew. Knows what hunger does to people.', skills: { cook: 8, plants: 3 }, incapable: ['research'] },
  { id: 'botanist', title: 'Botanist', desc: 'Raised in orbital greenhouses. Slightly feral, excellent with soil.', skills: { plants: 9, research: 2 }, incapable: [] },
  { id: 'builder', title: 'Void-frame builder', desc: 'Assembled station trusses in a hard suit. Hammers are philosophy.', skills: { construct: 9, haul: 3 }, incapable: ['research'] },
  { id: 'scholar', title: 'Librarian of the deep stacks', desc: 'Archivist of a dead starship library. Reads anything, lifts nothing.', skills: { research: 9, medical: 2 }, incapable: ['construct', 'haul'] },
  { id: 'hunter', title: 'Trail hunter', desc: 'Tracked beasts across three frontiers. Quiet, patient, devastatingly accurate.', skills: { animals: 5, plants: 4 }, incapable: ['research'] },
  { id: 'mechanic', title: 'Starship mechanic', desc: 'Kept one last freighter flying long past its funeral date.', skills: { construct: 6, craft: 6 }, incapable: [] },
  { id: 'medic', title: 'Field medic', desc: 'Patched up crews after drops. Calm hands, blunt bedside manner.', skills: { medical: 9, research: 3 }, incapable: [] },
  { id: 'tailor', title: 'Orbital tailor', desc: 'Sewed pressure-suit liners and dress uniforms. Standards are high.', skills: { craft: 9, cook: 2 }, incapable: [] },
  { id: 'brawler', title: 'Pit fighter', desc: 'Won the belt twice. Diplomacy was never the act.', skills: { animals: 2 }, incapable: ['research', 'craft'] },
  { id: 'rancher', title: 'Ranch hand', desc: 'Grew up talking to beasts more than people. The beasts listened.', skills: { animals: 9, plants: 5 }, incapable: [] },
  { id: 'noble', title: 'Displaced minor noble', desc: 'Escaped a palace coup with a suitcase and opinions of manual labor.', skills: { research: 4 }, incapable: ['construct', 'haul', 'craft'] },
  { id: 'drifter', title: 'Asteroid drifter', desc: 'Strange shipwreck survivor with oddly useful general skills.', skills: { cook: 3, construct: 3, plants: 3, haul: 3 }, incapable: [] },
  { id: 'engineer', title: 'Colony engineer', desc: 'Planned habitats for frontier worlds. Optimistic about shipbuilding.', skills: { construct: 7, research: 6 }, incapable: [] },
  { id: 'storyteller', title: 'Wandering talespinner', desc: 'Collects stories the way others collect tools. Good for morale.', skills: { plants: 3, cook: 4 }, incapable: ['research'] },
];

export const TRAITS = [
  { id: 'kind', name: 'Kind', desc: 'Social interactions go smoothly. +mood around friends.', mood: 4 },
  { id: 'abrasive', name: 'Abrasive', desc: 'Blunt to the point of friction. Social mood suffers nearby.', mood: -3, social: -1 },
  { id: 'nightowl', name: 'Night owl', desc: 'Restores rest faster at night, slower by day.', nightOwl: true },
  { id: 'jogger', name: 'Jogger', desc: 'Moves 20% faster. Always.', speedMul: 1.2 },
  { id: 'industrious', name: 'Industrious', desc: 'Works 25% faster.', workMul: 1.25 },
  { id: 'lazy', name: 'Lazy', desc: 'Works 20% slower, gets little done.', workMul: 0.8 },
  { id: 'greenThumb', name: 'Green thumb', desc: 'Plants grow 30% faster under their care.', plantMul: 1.3 },
  { id: 'bloodlust', name: 'Bloodlust', desc: 'Happy after fighting. Mood drops when surroundings are safe too long.', bloodlust: true },
  { id: 'psychicCalm', name: 'Psychic calm', desc: 'Unshakeable. Mood swings are half as strong.', moodDamp: 0.5 },
  { id: 'fearless', name: 'Fearless', desc: 'Will not flee. Slightly too eager in a fight.', fearless: true },
  { id: 'brawler2', name: 'Trigger-happy', desc: 'Fires 30% faster, aims a little worse.', fireRateMul: 1.3, aimMul: 0.85 },
  { id: 'delicate', name: 'Delicate', desc: 'Slow and proud but sharp-witted.', speedMul: 0.9, workMul: 0.95 },
  { id: 'greedy', name: 'Greedy', desc: 'Wants a proper bed, a table, nice clothes — and says so.', greedy: true },
  { id: 'animalFriend', name: 'Animal friend', desc: 'Beasts like them. Taming is much easier.', tameMul: 1.6 },
  { id: 'nightmare', name: 'Haunted', desc: 'Bad dreams near old horrors. Mood suffers near the Lloyd crater.', haunted: true },
];

export const RESOURCE_LABELS = {
  wood: 'Wood', rawFood: 'Raw food', meals: 'Meals', components: 'Components',
  steel: 'Steel', cloth: 'Cloth', medicine: 'Medicine', garments: 'Garments',
};

export const BUILDINGS = {
  wall:      { name: 'Wall', w: 1, h: 1, cost: { wood: 5 }, work: 0.7, hp: 220, blocks: true, cover: 0.55, flammable: true, desc: 'Blocks movement and gives strong cover (+55%).' },
  sandbag:   { name: 'Sandbags', w: 1, h: 1, cost: { wood: 2, cloth: 2 }, work: 0.5, hp: 120, blocks: false, cover: 0.4, flammable: false, desc: 'Walkable cover (+40%) for drafted shooters.' },
  bed:       { name: 'Bed', w: 2, h: 1, cost: { wood: 8, cloth: 3 }, work: 1.2, hp: 120, blocks: true, bed: true, quality: 1.6, flammable: true, desc: 'Two-person bed. Greatly improves rest and comfort.' },
  sleepSpot: { name: 'Sleep spot', w: 1, h: 1, cost: { wood: 1, cloth: 1 }, work: 0.25, hp: 60, blocks: false, bed: true, quality: 0.5, flammable: true, desc: 'A mat. Better than dirt. Barely.' },
  table:     { name: 'Dining table', w: 2, h: 1, cost: { wood: 10 }, work: 1.2, hp: 140, blocks: true, flammable: true, desc: 'Eating at a table counts as recreation too.' },
  stool:     { name: 'Stool', w: 1, h: 1, cost: { wood: 3 }, work: 0.4, hp: 80, blocks: false, flammable: true, desc: 'Somewhere to sit with a meal.' },
  torch:     { name: 'Torch', w: 1, h: 1, cost: { wood: 3 }, work: 0.3, hp: 40, blocks: false, light: 5, beauty: 1, flammable: true, desc: 'Light and warmth. Mood loves it at night.' },
  lamp:      { name: 'Electric lamp', w: 1, h: 1, cost: { wood: 2, components: 3 }, work: 0.6, hp: 60, blocks: false, light: 7, beauty: 2, requires: 'electricity', flammable: false, desc: 'Bright, steady light. Needs Electricity research.' },
  campfire:  { name: 'Campfire / cook spot', w: 1, h: 1, cost: { wood: 8 }, work: 0.8, hp: 80, blocks: false, cook: true, light: 4, beauty: 1, flammable: true, desc: 'Cooks raw food into meals (2 raw → 1 meal).' },
  researchBench: { name: 'Research bench', w: 2, h: 1, cost: { wood: 12, components: 4 }, work: 1.8, hp: 160, blocks: true, research: true, flammable: true, desc: 'Assign researchers here to unlock technology.' },
  tailorBench: { name: 'Tailor bench', w: 2, h: 1, cost: { wood: 10, cloth: 4 }, work: 1.4, hp: 140, blocks: true, craft: true, flammable: true, desc: 'Turns 2 cloth into a garment. Clothes keep mood up.' },
  turret:    { name: 'Auto-turret', w: 1, h: 1, cost: { steel: 10, components: 8 }, work: 2.2, hp: 260, blocks: false, turret: true, requires: 'smithing', flammable: false, desc: 'Shoots raiders automatically. Needs Smithing research.' },
  trap:      { name: 'Spike trap', w: 1, h: 1, cost: { wood: 6, steel: 2 }, work: 0.8, hp: 90, blocks: false, trap: true, flammable: false, desc: 'Hurts the first hostile (or wild beast) who steps on it, then needs rebuilding.' },
  hospitalBed: { name: 'Hospital bed', w: 2, h: 1, cost: { wood: 10, cloth: 4, medicine: 1 }, work: 1.6, hp: 140, blocks: true, bed: true, hospital: true, quality: 2.0, flammable: true, desc: 'Patients heal much faster here. Tended with medicine.' },
  throne:    { name: 'Stellarch dignity chair', w: 1, h: 1, cost: { wood: 8, components: 2, cloth: 4 }, work: 1.6, hp: 140, blocks: false, beauty: 4, flammable: true, desc: 'Required to host the High Stellarch of the Dunkening route.' },
  stabilizer: { name: 'Lloyd stabilizer pylon', w: 1, h: 1, cost: { steel: 10, components: 10 }, work: 2.5, hp: 220, blocks: false, requires: 'machining', flammable: false, desc: 'Contains Lloyd\u2019s awakening — if you dare. Needs Machining.' },
};

export const SHIP_PARTS = [
  { id: 'hull', name: 'Ship hull', cost: { steel: 25, wood: 15 }, work: 14 },
  { id: 'reactor', name: 'Ship reactor', cost: { steel: 20, components: 15 }, work: 16 },
  { id: 'engine', name: 'Ship engine', cost: { steel: 20, components: 12 }, work: 16 },
  { id: 'computer', name: 'Ship computer', cost: { components: 12, steel: 8 }, work: 12 },
  { id: 'pods', name: 'Cryptosleep pods', cost: { steel: 15, components: 10, cloth: 6 }, work: 12 },
];

export const RESEARCH = [
  { id: 'planting', name: 'Planting', cost: 250, desc: 'Farm plots, sowing and faster crops.', unlocks: 'Farm plots & sowing' },
  { id: 'carpentry', name: 'Carpentry', cost: 250, desc: 'Beds, tables and comfortable furniture.', unlocks: 'Beds & tables' },
  { id: 'cooking', name: 'Cooking', cost: 350, req: 'planting', desc: 'Proper meals from raw food. Big mood boost.', unlocks: 'Cooking at the campfire' },
  { id: 'tailoring', name: 'Tailoring', cost: 400, req: 'planting', desc: 'Garments from cloth. Colonists care how they look.', unlocks: 'Tailor bench' },
  { id: 'medicine', name: 'Medicine', cost: 600, req: 'planting', desc: 'Tending wounds and beating disease.', unlocks: 'Hospital beds & medicine use' },
  { id: 'smithing', name: 'Smithing & turrets', cost: 700, req: 'carpentry', desc: 'Steelwork, traps and automated defence.', unlocks: 'Turret & spike trap' },
  { id: 'electricity', name: 'Electricity', cost: 900, req: 'smithing', desc: 'Lamps and powered systems.', unlocks: 'Electric lamps' },
  { id: 'machining', name: 'Machining', cost: 800, req: 'smithing', desc: 'Precision parts for starships and containment.', unlocks: 'Ship parts & Lloyd stabilizer' },
  { id: 'shipbuilding', name: 'Shipbuilding', cost: 1300, req: 'machining', desc: 'The five great assemblies of a starship.', unlocks: 'Build your own spaceship' },
  { id: 'astrogation', name: 'Astrogation', cost: 1100, req: 'electricity', desc: 'Star charts — also useful for reading a certain AI\u2019s maps.', unlocks: 'Launch & Hotfudge route' },
];

export const STORYTELLERS = [
  { id: 'cassandra', name: 'Sister Cassandra', title: 'The Classic', desc: 'Rising and falling tension. Calm before the storm, storms with meaning.', intervalMul: 1.0, threatMul: 1.0, positiveMul: 1.0, pattern: 'classic' },
  { id: 'monica', name: 'Monica Meadows', title: 'The Gentle Hand', desc: 'Long quiet stretches between incidents. More gifts, fewer funerals.', intervalMul: 1.6, threatMul: 0.8, positiveMul: 1.5, pattern: 'gentle' },
  { id: 'randy', name: 'Randy Ramble', title: 'The Dice Roller', desc: 'No narrative. Pure chaos. A meteor, then a raid, then a birthday party.', intervalMul: 0.8, threatMul: 1.1, positiveMul: 1.1, pattern: 'random' },
];

export const DIFFICULTIES = [
  { id: 'peaceful', name: 'Peaceful', desc: 'No raids. Learn the ropes.', threatMul: 0.0, eventMul: 0.7, positiveMul: 1.6, lootMul: 1.3 },
  { id: 'builder', name: 'Builder', desc: 'A story about building more than fighting.', threatMul: 0.45, eventMul: 0.85, positiveMul: 1.3, lootMul: 1.15 },
  { id: 'strive', name: 'Strive to Survive', desc: 'The intended struggle. Fair and sharp.', threatMul: 1.0, eventMul: 1.0, positiveMul: 1.0, lootMul: 1.0 },
  { id: 'rough', name: 'Rough', desc: 'Shorter margins, longer odds.', threatMul: 1.45, eventMul: 1.15, positiveMul: 0.85, lootMul: 0.95 },
  { id: 'savage', name: 'Savage', desc: 'The frontier does not negotiate.', threatMul: 2.0, eventMul: 1.3, positiveMul: 0.7, lootMul: 0.9 },
  { id: 'losing', name: 'Losing is Fun', desc: 'Descend into glory. Bring extra colonists.', threatMul: 2.8, eventMul: 1.45, positiveMul: 0.6, lootMul: 0.85 },
  { id: 'custom', name: 'Custom', desc: 'Tune threat and event frequency yourself.', threatMul: 1.0, eventMul: 1.0, positiveMul: 1.0, lootMul: 1.0, custom: true },
];

export const SCENARIOS = [
  {
    id: 'crashlanded', name: 'Crashlanded', desc: 'Three survivors crawl from the wreck of the courier Milkdrop.',
    pawns: 3, resources: { wood: 25, rawFood: 30, meals: 6, components: 8, steel: 12, cloth: 6, medicine: 3, garments: 0 },
    researchDone: [],
  },
  {
    id: 'tribal', name: 'Tribal Beginnings', desc: 'Five wanderers, strong backs, no machines. The planet remembers older ways.',
    pawns: 5, resources: { wood: 60, rawFood: 45, meals: 4, components: 0, steel: 0, cloth: 12, medicine: 0, garments: 3 },
    researchDone: [],
  },
  {
    id: 'rich', name: 'Rich Explorers', desc: 'Two veteran specialists with a shuttle\u2019s worth of parts and opinions.',
    pawns: 2, resources: { wood: 40, rawFood: 20, meals: 18, components: 30, steel: 35, cloth: 10, medicine: 8, garments: 2 },
    researchDone: ['planting', 'carpentry'],
    guaranteedSkills: ['engineer', 'medic'],
  },
];

export const WEAPONS = {
  fists: { name: 'Fists', range: 1.7, dmg: 5, cooldown: 0.09, accuracy: 0.8 },
  pistol: { name: 'Old pistol', range: 7.5, dmg: 9, cooldown: 0.14, accuracy: 0.78 },
  rifle: { name: 'Long rifle', range: 10, dmg: 15, cooldown: 0.22, accuracy: 0.82 },
  shotgun: { name: 'Scattergun', range: 5.5, dmg: 17, cooldown: 0.3, accuracy: 0.7 },
  blade: { name: 'Machete', range: 1.7, dmg: 13, cooldown: 0.11, accuracy: 0.85 },
};

export const ENDINGS = [
  { id: 'ship', name: 'Build a spaceship', hint: 'Research Shipbuilding, assemble hull/reactor/engine/computer/pods, then survive the 15-day launch sequence.' },
  { id: 'cookie', name: 'Cookie\u2019s broken ship', hint: 'Find the wreck in the east, befriend Cookie, haul components and repair her ship. Launch takes only 5 days to start.' },
  { id: 'stellarch', name: 'The Dunkening visit', hint: 'Build the dignity chair, a fine bed and a lamp, stock 20 meals, then invite the High Stellarch to stay 3 days.' },
  { id: 'hotfudge', name: 'The Hotfudge maps', hint: 'Collect 3 map pieces (trade / events), reach the northern terminal, offer 30 components and defend the upload for 2 days.' },
  { id: 'lloyd', name: 'Awaken Lloyd', hint: 'Build a stabilizer by the southern monolith, offer 25 components, then hold the crater for 2 days while He wakes.' },
];
