// The recordings behind everything that is not a blow: steps, voices, bows, the Hydra, the magic, the menus and the storm.
// All CC0 1.0, from archive.org, like those of `sources.mjs`.

const RED = 'USC Cinema / Sunset Editorial Collection';
const TDC = "Nicholas A. Judy (The Designer's Choice)";

/** By id: collection (archive.org/details/<collection>), path of the original in it, its author, and its SHA-1. */
export const WORLD_RECORDINGS = {
  r1907: { collection: 'Red_Library_Footsteps_4', path: 'R19-07-Footsteps on wood with Leather.wav', author: RED, sha1: '1c243c7c4213c46c4057cd8e6348c6984238f39f' },
  r1009: { collection: 'Red_Library_Footsteps_1', path: 'R10-09-Heavy Boots on Wooden Floor.wav', author: RED, sha1: '769f9f0d6415f367e4efabc00efcc4519c99ca29' },
  r1014: { collection: 'Red_Library_Footsteps_1', path: 'R10-14-Quick Steps on Wooden Floor.wav', author: RED, sha1: 'fac2fbad3c0d01648c7d4a9561c9548c19180dfa' },
  r1024: { collection: 'Red_Library_Footsteps_1', path: 'R10-24-Footsteps on Wooden Floor.wav', author: RED, sha1: '0fb14336fb2bef71eda2bd1cc4e9be99c84baa5c' },
  r2231: { collection: 'Red_Library_Footsteps_4', path: 'R22-31-Footsteps Wood Floor with Creaks.wav', author: RED, sha1: '0b4180a65d9c6ed76dba11f237c8cdeca0b5ccfd' },
  r2743: { collection: 'Red_Library_Foley_Props_5', path: 'R27-43-Metal Gear Rattles on Army.wav', author: RED, sha1: '8a1a28bfbdfbd3648a60dd843cbe64ea1cac7c87' },
  r2610: { collection: 'Red_Library_Foley_Props_3', path: 'R26-10-Shaking Heavy Cloth.wav', author: RED, sha1: 'acf24c876a0717d754bf6ef5180e100642e417df' },
  r2606: { collection: 'Red_Library_Foley_Props_3', path: 'R26-06-Large Wood Object Put onto Wood Floor.wav', author: RED, sha1: 'c296ab502da103e671e269b3752e41a0e624efb6' },
  r2607: { collection: 'Red_Library_Foley_Props_3', path: 'R26-07-Large Wooden Object Dragged on Wood Floor.wav', author: RED, sha1: 'fde3d9841facab4240abc228eb105c66b8f64805' },
  r2604: { collection: 'Red_Library_Doors', path: 'R26-04-Castle Door or Gate.wav', author: RED, sha1: '7db6dccd10c01a862be990cc70bcde1d0d63d2ca' },
  r1834: { collection: 'Red_Library_Foley_Props_2', path: 'R18-34-Drag Body Across Floor.wav', author: RED, sha1: '79e34909cb66620f10bf184627823e3e3f706905' },
  clothSwoosh: { collection: 'Designers-Choice-Collection-Swooshes', path: 'SWOOSHES/SWISH/SWSH-Samsung Galaxy Smartphone, MCU_Cloth, Swoosh_Nicholas Judy_TDC.wav', author: TDC, sha1: '9b3a26520552abf92d43b237cec4c378a551dc56' },
  manStrains: { collection: 'Red_Library_Voices_Men_2', path: 'R26-08-Man Grunts and Strains.wav', author: RED, sha1: '7babb15521a42a72be9d51c088696266666695cd' },
  manGrunts: { collection: 'Red_Library_Voices_Men_2', path: 'R19-16-Male Grunts.wav', author: RED, sha1: '63089a667f2c851c49dc0e10f0324721a6c4e610' },
  menGrowling: { collection: 'Red_Library_Crowds_Men', path: 'R16-08-Men Grunting and Growling.wav', author: RED, sha1: '36fa67507be28550858f430075394d524cb2fffc' },
  zombies: { collection: 'Red_Library_Voices_Mixed', path: 'R15-58-Zombies Moaning.wav', author: RED, sha1: 'f8bcf5e6e0e28eab2248aa3ec4894876853ec79f' },
  werewolf: { collection: 'SSE_Library_CREATURES', path: 'HUMANOID/CREAHmn-WEREWOLF_Werewolf growls; grunts_CS_USC.wav', author: RED, sha1: 'ab754d62b8432da93cfd66c2a2341746d054f74d' },
  mutant: { collection: 'SSE_Library_CREATURES', path: 'HUMANOID/CREAHmn_Mutant whispering; deep & growling_CS_USC.wav', author: RED, sha1: '7d3967aa32ad470ac976cc00d740df9197cffb0f' },
  crossbow: { collection: 'SSE_Library_WEAPONS', path: 'BOW/WEAPBow_Cross bow load and shot_CS_USC.wav', author: RED, sha1: '534bd8cad5b31e0ced10d65c04eb551a0143a25b' },
  bowIndoors: { collection: 'SSE_Library_WEAPONS', path: 'ARROW/WEAPArro_Shooting arrows from bow; indoors_CS_USC.wav', author: RED, sha1: 'ad3386ec1ff5fb0e9e0bb5a682a9a8db583270d7' },
  pluckedBow: { collection: 'Red_Library_Foley_Props_3', path: 'R25-12-Large Plucked Bow on Wood.wav', author: RED, sha1: 'ae1d974c57bf816a59ff9844c0150398a92f2c04' },
  arrowPerson: { collection: 'SSE_Library_WEAPONS', path: 'ARROW/WEAPArro_Shooting person with arrow_CS_USC.wav', author: RED, sha1: 'a5c40d8d12a0770e41b4f9404a39416307ec009b' },
  arrowsPast: { collection: 'SSE_Library_WEAPONS', path: 'ARROW/WEAPArro_Five arrows whoosh by_CS_USC.wav', author: RED, sha1: '0d33475c546ccce831e67a627ec00c90bdf75e1f' },
  arrowHard: { collection: 'SSE_Library_WEAPONS', path: 'ARROW/WEAPArro_Arrow being shot into hard wood_CS_USC.wav', author: RED, sha1: '45a5bb665ee3660f043959f3ac32970a32838584' },
  arrowSoft: { collection: 'SSE_Library_WEAPONS', path: 'ARROW/WEAPArro_Hard arrow thuds into soft wood_CS_USC.wav', author: RED, sha1: '19b1c3d83b5b1a0519add8639e5e1dec6690dffb' },
  bigSwishes: { collection: 'Designers-Choice-Collection-Swooshes', path: 'SWOOSHES/SWISH/SWSH-Blue Snowball Microphone, CU_Swishes, Big, Low_Nicholas Judy_TDC.wav', author: TDC, sha1: '2a76afcb4cb6d2677fe6e69e8dbfb1040e5ab2c2' },
  hugeSwoosh: { collection: 'Designers-Choice-Collection-Designed', path: 'DESIGNED/WHOOSH/DSGNWhsh-CU_Swoosh, Huge, Windy_Nicholas Judy_TDC.wav', author: TDC, sha1: 'a652941cded030c90c649435243c393f75503537' },
  torch: { collection: 'Red_Library_Fire', path: 'R27-33-Torch Pulled Back and Forth.wav', author: RED, sha1: '53445facc3179946e045c1e8fe5614669f209cc3' },
  torchLit: { collection: 'Red_Library_Fire', path: 'R09-72-Lighting of Torch.wav', author: RED, sha1: '83fcf5f7588cc03992844915c16c3035bd2221f4' },
  flare: { collection: 'SSE_Library_FIRE', path: 'WHOOSH/FIREWhsh_Flare whoosh_CS_USC.wav', author: RED, sha1: '08e778bcd1dca20329b5bc31f6c8797cb153799c' },
  teslaSparks: { collection: 'Designers-Choice-Collection-Electricity', path: 'ELECTRICITY/ARC/ELECArc-Samsung Galaxy Smartphone, CU_Tesla Coil, Sparking, Bursts_Nicholas Judy_TDC.wav', author: TDC, sha1: '504c605097f8b73add5fa1c25b0cb3fd6302c8d9' },
  arcs: { collection: 'Designers-Choice-Collection-Electricity', path: 'ELECTRICITY/MISC/ELECMisc-MCU_Electrical Arcs, Sparks, Zaps_Nicholas Judy_TDC.wav', author: TDC, sha1: 'f10f3d035e5f4598de0ff9450fb827c460d493bd' },
  teslaHum: { collection: 'SSE_Library_ELECTRICITY', path: 'BUZZ & HUM/ELECBuzz_Tesla coil hum_CHS_USC.wav', author: RED, sha1: '46e669943ed5ef543f2166e9ad165a29ff4de315' },
  thunderSharp: { collection: 'Designers-Choice-Collection-Weather', path: 'WEATHER/THUNDER/THUN-Samsung Galaxy Smartphone, CU_Thunder, Sharp, Crackle_Nicholas Judy_TDC.wav', author: TDC, sha1: '974107a67e03df1fe0f89f4dbe20622c06ece454' },
  thunderBig: { collection: 'Designers-Choice-Collection-Weather', path: 'WEATHER/THUNDER/THUN-Samsung Galaxy Smartphone, CU_Lightning, Big, Strike, Thunder, Boom, Rumble_Nicholas Judy_TDC.wav', author: TDC, sha1: '8ee050f27d093d78e558d7998ff7455a0a98891e' },
  thunderStrike: { collection: 'Designers-Choice-Collection-Weather', path: 'WEATHER/THUNDER/THUN-Samsung Galaxy Smartphone, CU_Lightning, Strike, Booming Thunder Roll_Nicholas Judy_TDC.wav', author: TDC, sha1: '2ab78d647af9f3075ac6480500e0b2b253de62e7' },
  thunderCrash: { collection: 'Designers-Choice-Collection-Weather', path: 'WEATHER/THUNDER/THUN-Samsung Galaxy Smartphone, CU_Thunder Crash, Loud, Distant Rain_Nicholas Judy_TDC.wav', author: TDC, sha1: 'e01c7b46014c99e434f29725c58c78de4ff086c0' },
  thunderPassing: { collection: 'Designers-Choice-Collection-Weather', path: 'WEATHER/THUNDER/THUN-Samsung Galaxy Smartphone, CU_Passing Thunder_Nicholas Judy_TDC.wav', author: TDC, sha1: 'e6f68292466c3a49b2f702d4f4571830edce216a' },
  bigCat: { collection: 'SSE_Library_CREATURES', path: 'MONSTER/CREAMnstr_Deep throated growls of a big cat slowed_CS_USC.wav', author: RED, sha1: 'd8596c2dedf16dac79d27b22d5af25973ec1ae76' },
  monster: { collection: 'SSE_Library_CREATURES', path: 'MONSTER/CREAMnstr_Monster Growls and roars; slowed animal growl_CS_USC.wav', author: RED, sha1: 'b77a641b85b5fc9d2321d274d33a294f8652b436' },
  dragons: { collection: 'SSE_Library_CREATURES', path: 'DRAGON/CREADrgn_Two dragons scream_CS_USC.wav', author: RED, sha1: '9bda26098181407dad5fd4e480ccb783ba78c1fe' },
  demon: { collection: 'Designers-Choice-Collection-Creatures', path: 'CREATURES/BEAST/CREABeast_Roars, Demonic_Nicholas Judy_TDC.wav', author: TDC, sha1: '2787a8ee0e4d9e72fc73afdc0fa7fb0e953084ed' },
  alligator: { collection: 'SSE_Library_CREATURES', path: 'DINOSAUR/CREADino_Large alligator hiss; twice_CS_USC.wav', author: RED, sha1: '61a432802e06a1be63addc88f98e15836b38088c' },
  explosion: { collection: 'Red_Library_Explosions', path: 'R09-48-Huge Explosion with Wood and Sand Debris.wav', author: RED, sha1: '58ba967be20efc955a9b50b051b4b70f0da57698' },
  deckSplash: { collection: 'Red_Library_Water_1', path: 'R23-08-Splashing on Deck.wav', author: RED, sha1: '4d6171eeeb4fb26bebdafa16d3c48a2e98f84d2d' },
  rocks: { collection: 'SSE_Library_NATURAL_DISASTER', path: 'AVALANCHE/NATDAval_Rocks falling_CS_USC.wav', author: RED, sha1: 'ad625442d79a06e1d6935b17770e58d689ef1045' },
  metalGong: { collection: 'Designers-Choice-Collection-Bells', path: 'BELLS/GONG/BELLGong-Blue Snowball Microphone, CU_Metal, Ringing, Various_The Designer\'s Choice_GNRL1.wav', author: TDC, sha1: 'a45535c2541db19728d843d8a4fe407cc69cfe77' },
  meditation: { collection: 'Designers-Choice-Collection-Bells', path: 'BELLS/MISC/BELLMisc-Blue Snowball Microphone, CU_Meditation Chime, Ring_Nicholas Judy_TDC.wav', author: TDC, sha1: '2e819a4d4b618a5f538b461307e49baeff89d12d' },
  windChimes: { collection: 'Designers-Choice-Collection-Musical', path: 'MUSICAL/CHIME/MUSCChim-Tascam DR05, CU_Wind Chimes, Large, Pentatonic, Ringing_Nicholas Judy_TDC.wav', author: TDC, sha1: '10d37e93d6a2eeceea6c191a919b537e06b9d95e' },
  bigDrum: { collection: 'Designers-Choice-Collection-Musical', path: 'MUSICAL/PERCUSSION/MUSCPerc-Blue Snowball Microphone, CU_Desktop Drums, Big Drum, Hits, Bangs, Soft, Hard_Nicholas Judy_TDC.wav', author: TDC, sha1: '66d288a3830ce752615483895b9f0e5dd8ed9440' },
  knives: { collection: 'Red_Library_Foley_Props_4', path: 'R27-04-Knives Hit and Slide.wav', author: RED, sha1: '178d7ee2ac4962b03bfc4d3448405dfe184f8af2' },
  shipCreak: { collection: 'Red_Library_Creaks', path: 'R28-03-Large Wood Ship Creaking.wav', author: RED, sha1: '519f1fdff0c357d4d89ccb60de4a6d040f3515e6' },
  shipWind: { collection: 'Red_Library_Nature_Wind', path: 'R03-03-Cold Wind on Ship.wav', author: RED, sha1: '42b50408d673c0e33eafc55e1003cd8ded1b7c6b' },
  winterWind: { collection: 'Red_Library_Nature_Wind', path: 'R27-28-Big Cold Winter Wind.wav', author: RED, sha1: '9def3fb09a05a4deaf4e87aee7f16f8e8890ef54' },
  rainWood: { collection: 'Designers-Choice-Collection-Rain', path: 'RAIN/WOOD/RAINWood-Samsung Galaxy Smartphone, CU_Heavy_Nicholas Judy_TDC.wav', author: TDC, sha1: '0ff8ed639bb189f29454efa566ccb99e9e6e7e2d' },
  surf: { collection: 'SSE_Library_WATER', path: 'SURF/WATRSurf_Surf; medium distance; loopable_CS_USC.wav', author: RED, sha1: 'd106cb098e7b30a1bc89aca8372d20ee533f6e56' },
  oceanWaves: { collection: 'Red_Library_Water_2', path: 'R25-03-Four Big Ocean Waves.wav', author: RED, sha1: '06fe4f3ea70eb9a562b0c890899b03b5cde0bdec' },
};

const cuts = (recording, ...seconds) => seconds.map((second) => [recording, second]);

/** What each layer of `worldRecipes.mjs` can use besides the banks of the blows, as [recording, second]. */
export const WORLD_BANKS = {
  // steps, cloth and gear
  boot: cuts('r1009', 9.507, 20.667, 11.018, 19.66, 0.332, 3.707),
  leather: cuts('r1907', 37.558, 13.366, 31.15),
  deckStep: cuts('r1024', 7.579, 3.978, 1.884, 2.589, 6.864),
  quickStep: cuts('r1014', 3.085, 4.514, 5.432, 5.015, 8.67),
  creakStep: cuts('r2231', 2.663, 15.1, 9.832, 22.928),
  gear: cuts('r2743', 19.529, 7.21, 23.325, 10.381, 26.578, 22.756),
  cloth: cuts('r2610', 44.792, 0.409, 4.864, 6.003, 70.735),
  cape: cuts('clothSwoosh', 6.158, 1.756, 0.182, 4.285),
  thump: cuts('r2606', 72.886, 18.829, 54.154, 67.203, 50.039, 78.951),
  drag: cuts('r1834', 7.831, 14.932, 0.91, 2.906, 0.097),
  // voices
  hurtMan: cuts('manStrains', 16.079, 80.029, 105.627, 10.418, 74.538, 18.227),
  dyingMan: cuts('manStrains', 110.987, 26.464, 28.718),
  grunt: cuts('manGrunts', 1.979, 7.143, 4.432, 0.33),
  growl: cuts('menGrowling', 18.915, 16.536, 7.558, 5.873),
  longGrowl: [...cuts('menGrowling', 12.714, 9.264, 20.705, 15.393), ...cuts('zombies', 7.969)],
  beast: cuts('werewolf', 1.302, 22.7, 2.063, 30.899),
  whisper: cuts('mutant', 6.863, 9.024, 3.068),
  // bows and arrows
  bowLoad: cuts('crossbow', 10.481, 3.525, 13.443),
  bowThud: cuts('bowIndoors', 22.898, 28.626, 14.278),
  pluck: cuts('pluckedBow', 47.943, 41.89),
  arrowBody: cuts('arrowPerson', 7.559, 4.534, 2.371),
  arrowPast: cuts('arrowsPast', 2.649, 5.018, 3.57),
  arrowWood: [...cuts('arrowHard', 12.62, 7.96, 5.985, 2.57, 10.02), ...cuts('arrowSoft', 0.528)],
  // air, fire and sparks
  swish: cuts('bigSwishes', 1.318, 11.209, 6.205, 7.459, 8.655, 14.286),
  gust: cuts('hugeSwoosh', 0.02),
  torch: cuts('torch', 3.425, 15.892, 9.591, 12.261),
  hiss: cuts('torchLit', 45.768, 48.684),
  flare: cuts('flare', 0.231),
  spark: cuts('teslaSparks', 6.481, 12.436, 4.588, 8.838),
  arc: cuts('arcs', 49.09, 54.87, 53.378, 6.551),
  // thunder
  bolt: [...cuts('thunderPassing', 0.834), ...cuts('thunderStrike', 0.769), ...cuts('thunderSharp', 1.995), ...cuts('thunderBig', 1.813)],
  roll: [...cuts('thunderPassing', 2.5, 10), ...cuts('thunderBig', 14.8), ...cuts('thunderStrike', 6.302), ...cuts('thunderCrash', 4.29), ...cuts('thunderSharp', 9.8)],
  // the Hydra
  throat: cuts('bigCat', 50.75, 0.8, 33.4, 11.6),
  monster: cuts('monster', 16.15, 9.8, 11.3, 20.519, 1.4),
  dragon: cuts('dragons', 2.82, 11.645, 15.178),
  demon: cuts('demon', 37.39, 17.622),
  serpent: cuts('alligator', 1.295, 14.775),
  wreck: cuts('explosion', 1.146),
  splash: cuts('deckSplash', 8.281, 9.585, 6.574),
  // stone, doors and rubble
  gate: [...cuts('r2604', 13.154), ...cuts('r2607', 20.84, 32.834, 2.569)],
  slab: cuts('rocks', 28.8, 34.4, 32.748),
  collapse: cuts('rocks', 27.848, 19.238),
  grind: cuts('r2607', 27.2, 65.25),
  hull: cuts('shipCreak', 62.3, 20.053, 37.779, 51.537),
  // bronze, horn and drum
  gong: cuts('metalGong', 48.166, 38.93, 57.555),
  bowl: cuts('meditation', 0.03),
  chimes: cuts('windChimes', 7.009, 35.405, 16.864, 48.353),
  drum: cuts('bigDrum', 12.52, 19.115, 23.109, 32.591),
  sheath: cuts('knives', 40.375, 43.502, 35.211, 22.995),
  // beds, for the loops
  hum: cuts('teslaHum', 3, 9),
  sparkBed: cuts('arcs', 44, 2),
  windBed: [...cuts('shipWind', 5), ...cuts('winterWind', 22)],
  rainBed: cuts('rainWood', 20, 28),
  seaBed: [...cuts('surf', 3), ...cuts('oceanWaves', 4)],
};

/** Of those, the ones with no contact to line up with. */
export const WORLD_FREE = ['gust', 'roll', 'grind', 'slab', 'hum', 'sparkBed', 'windBed', 'rainBed', 'seaBed', 'hull', 'bowl', 'drag'];
