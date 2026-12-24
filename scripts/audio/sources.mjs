// The recordings behind the blows: all CC0 1.0, from archive.org, and the second at which each chosen contact starts.

const RED = 'USC Cinema / Sunset Editorial Collection';
const TDC = "Nicholas A. Judy (The Designer's Choice)";

/** By id: collection (archive.org/details/<collection>), path of the original in it, its author, and its SHA-1. */
export const RECORDINGS = {
  ramCastle: { collection: 'SSE_Library_WOOD', path: 'IMPACT/WOODImpt_Battering ram hits castle door; big wooden_CS_USC.wav', author: RED, sha1: '8ff97211f11ca994d5c1443b065ca017ebc73ecb' },
  r2718: { collection: 'Red_Library_Impacts', path: 'R27-18-Axe Hits Wood Door.wav', author: RED, sha1: '4fc251d4b3a198b4763ac084a6a696efc4d8c3ac' },
  swordOnObject: { collection: 'SSE_Library_WEAPONS', path: 'SWORD/WEAPSwrd_Hitting large object with sword_CS_USC.wav', author: RED, sha1: '0e449777540beda2e35ff1e229212241156ac9d7' },
  machete: { collection: 'SSE_Library_WOOD', path: 'IMPACT/WOODImpt_Cutting or chopping with large knife or machete_CS_USC.wav', author: RED, sha1: 'e89678a1aa2130fd047cc24b0518133320e8523c' },
  ramDoor: { collection: 'SSE_Library_WOOD', path: 'IMPACT/WOODImpt_Battering ram bangs against heavy door_CS_USC.wav', author: RED, sha1: 'b4e4dfba2a691e70b57982f248f309527d94de66' },
  r2623: { collection: 'Red_Library_Foley_Props_4', path: 'R26-23-Smashing Wood on Wall.wav', author: RED, sha1: 'e8b7257c07ab03498c459996d01bc6b70070b362' },
  bodyFalls: { collection: 'SSE_Library_FIGHT', path: 'BODYFALL/FGHTBf_Two body falls on wood_CS_USC.wav', author: RED, sha1: '84482737bb45262841e6682e11f7aca1f7471c47' },
  anvil: { collection: 'SSE_Library_METAL', path: 'IMPACT/METLImpt_Shooting gallery or anvil_CS_USC.wav', author: RED, sha1: '3d312f3983c5b7bec668ef5787ea56e5af15e77d' },
  r2633: { collection: 'Red_Library_Weapons_Swords', path: 'R26-33-Single Large Sword Hits.wav', author: RED, sha1: '37c5146e73720be569ce18943619fbd24ed5a6ba' },
  r2702: { collection: 'Red_Library_Weapons_Swords', path: 'R27-02-Swords Taps and Hits Metal.wav', author: RED, sha1: 'cafb481fd0f1fe287d8e6cc74b3f9d2dbd79bed5' },
  metalOnMetal: { collection: 'SSE_Library_METAL', path: 'IMPACT/METLImpt_Metal hits against metal; foley_CS_USC.wav', author: RED, sha1: '63736d1a0f939e76d59f54aaf85de909f81368d0' },
  r2737: { collection: 'Red_Library_Metal', path: 'R27-37-Metal Clanks and Hits.wav', author: RED, sha1: '170df6636780d73aa4af725a124a0db785993e45' },
  heavyStone: { collection: 'SSE_Library_ROCKS', path: 'CRASH & DEBRIS/ROCKCrsh_Heavy stone falling onto stone_CS_USC.wav', author: RED, sha1: '097d4acbcbcbb18688ede145221015ffce0fd8b7' },
  r2621: { collection: 'Red_Library_Tools', path: 'R26-21-Metal Hand Tools on Stone.wav', author: RED, sha1: '292e7499f6d2c9a72021ac050c0d347e114b3d1f' },
  fallingRock: { collection: 'SSE_Library_DIRT_SAND', path: 'MOVEMENT/DIRTMvmt_Falling rock & dirt debris_CS_USC.wav', author: RED, sha1: 'cbabb5ba41953014e305f43331f6d3e7d925b564' },
  smallStones: { collection: 'Designers-Choice-Collection-Rocks', path: 'ROCKS/CRASH & DEBRIS/ROCKCrsh-Samsung Galaxy Smartphone, CU_Small Stones, Kicked, X4_Nicholas Judy_TDC.wav', author: TDC, sha1: '31fec93a2cd8c7589a1a25a5cebeb0413dd89f03' },
  r1927: { collection: 'Red_Library_Fights', path: 'R19-27-Big Fight Punches.wav', author: RED, sha1: '5beb6a662a6d093779621c4671d146a9670f359c' },
  r1514: { collection: 'Red_Library_Fights', path: 'R15-14-Soft Punches.wav', author: RED, sha1: '20a4cefb346b57341bfb7faf94db385fc58c5d67' },
  fleshCrunch: { collection: 'Designers-Choice-Collection-Gore', path: 'GORE/BONE/GOREBone-Samsung Galaxy Smartphone, CU_Breaking Bones, Flesh Crunching_Nicholas Judy_TDC.wav', author: TDC, sha1: '2b939d41e8f1b4997b2dd985452a8e9491486e40' },
  splat: { collection: 'Designers-Choice-Collection-Gore', path: 'GORE/BLOOD/GOREBlood_Water Bottle Spilling Hard, Bloody, Splash, Splat_Nicholas Judy_TDC.wav', author: TDC, sha1: '0da1d91d7c4db29d8bcb65fca7c46e135b2c7d43' },
  r2709: { collection: 'Red_Library_Foley_Props_4', path: 'R27-09-Sticks or Bones Break.wav', author: RED, sha1: '24b977567fedbe16ab8e6f971da56fd90738bddc' },
  celery: { collection: 'Designers-Choice-Collection-Gore', path: 'GORE/BONE/GOREBone-Blue Snowball Microphone, MCU_Breaking Bones, Simulated Using Celery Sticks_Nicholas Judy_TDC.wav', author: TDC, sha1: '2a5e56d322a963f9b847f980cc41219c08b1c0d2' },
  boxing: { collection: 'SSE_Library_FIGHT', path: 'IMPACT/FGHTImpt_Body hits; boxing punches; very noisy_CS_USC.wav', author: RED, sha1: '409369e23edc7deeedbe900aa06b31c484b75a76' },
  r2707: { collection: 'Red_Library_Weapons_Swords', path: 'R27-07-Sword Plunges and Retracts.wav', author: RED, sha1: '71238ae0c219e5e37e8d516bcd7edb03e2e77805' },
  r2804: { collection: 'Red_Library_Weapons_Swords', path: 'R28-04-Sword Hits ans Slides.wav', author: RED, sha1: '172c9d37291dd5a902a651fc148072046287e21c' },
  r2630: { collection: 'Red_Library_Weapons_Swords', path: 'R26-30-Sword Stabs or Scrapes.wav', author: RED, sha1: 'f5239725f39daa2ada15397664a64816df170567' },
  r2631: { collection: 'Red_Library_Weapons_Swords', path: 'R26-31-Large Sword Whooshes.wav', author: RED, sha1: '513a896c9b35b7c209de0f81f1789aa2671cbf04' },
  r2627: { collection: 'Red_Library_Weapons_Swords', path: 'R26-27-Sword Whooshes.wav', author: RED, sha1: '2d70204a3d53ba4c24cd381caa447f3ff82c2153' },
  r2619: { collection: 'Red_Library_Foley_Props_4', path: 'R26-19-Foley Chains.wav', author: RED, sha1: '31799a72cd3f8959cd3bec69f549c562237ea722' },
  r1633: { collection: 'Red_Library_Metal', path: 'R16-33-Chains Dragging.wav', author: RED, sha1: 'a48ed1a7cefbb2124d686d6264b01205e0cc22ec' },
};

const cuts = (recording, ...seconds) => seconds.map((second) => [recording, second]);

/** What each layer of `recipes.mjs` can use, as [recording, second]. The order matters: recipes ask by index. */
export const BANKS = {
  knock: [...cuts('ramCastle', 0.353, 4.227, 1.206, 7.507), ...cuts('r2718', 1.238), ...cuts('swordOnObject', 2.508, 5.279, 3.064)],
  axe: [...cuts('r2718', 1.238), ...cuts('machete', 15.526, 18.907, 8.643, 0.478)],
  ram: cuts('ramDoor', 2.214, 5.352, 0.682, 3.777, 6.885, 8.4),
  plank: cuts('r2623', 6.11, 20.138, 13.345, 5.39, 5.624),
  fall: cuts('bodyFalls', 0.879, 4.311, 3.875),
  hall: cuts('ramCastle', 0.353, 4.227, 1.206),
  anvil: [...cuts('anvil', 17.029, 13.34, 14.794, 9.986), ...cuts('r2633', 18.553, 41.451)],
  edge: cuts('r2702', 24.003, 26.925, 5.991, 7.722, 11.163, 17.715, 13.382, 14.79),
  clash: cuts('metalOnMetal', 10.404, 15.3, 2.891, 8.055, 12.807, 5.13, 0.56),
  plate: cuts('r2737', 23.29, 25.143, 3.706, 21.626, 6.075, 25.906, 4.348),
  rock: cuts('heavyStone', 6.651, 2.63, 0.202, 4.531),
  chip: cuts('r2621', 0.981, 1.285, 1.802, 22.944, 0.073),
  rubble: cuts('fallingRock', 19.372, 6.148, 16.682, 22.684, 2.268),
  pebble: cuts('smallStones', 4.968, 2.696, 7.198),
  bodyPunch: cuts('r1927', 7.947, 5.483, 3.084, 0.758),
  dullPunch: cuts('r1514', 4.966, 6.942, 1.586, 5.481),
  crunch: cuts('fleshCrunch', 1.174, 4.108, 1.93, 4.323, 3.21, 2.424),
  wet: cuts('splat', 0.08, 4.099, 2.238),
  cut: cuts('fleshCrunch', 3.542, 3.732, 1.379),
  bone: [...cuts('r2709', 1.776, 2.749, 4.017, 1.417), ...cuts('celery', 13.048, 6.655)],
  fist: cuts('boxing', 6.504, 16.443, 8.045, 23.381, 20.061, 3.504, 4.446),
  blade: cuts('r2707', 16.676, 28.167, 9.435, 35.145, 54.013, 23.001, 43.371),
  greatsword: [...cuts('r2633', 18.553, 41.451), ...cuts('r2804', 8.005)],
  thrust: [...cuts('r2630', 16.556, 9.704, 21.035, 7.597, 23.199), ...cuts('r2707', 28.167)],
  whoosh: [...cuts('r2631', 9.939, 7.859, 11.894, 15.666), ...cuts('r2627', 11.904, 19.372, 5.512, 8.178)],
  chain: [...cuts('r2619', 1.157, 1.497, 1.699), ...cuts('r1633', 1.022, 1.398, 0.26)],
};
