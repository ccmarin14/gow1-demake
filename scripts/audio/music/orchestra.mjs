// The recorded players of the music, and where each one sits. `level` is in dB and `hall` is how much goes to the reverb.
// VSCO names its notes an octave under their pitch; the timpani have no name, and their note was measured.
const VSCO = { root: 'vsco', name: /_([A-G]#?\d)[_.]/, octave: 1 };
const voice = (part, vowel) => ({ root: 'choir', folder: `samples/${part}`, files: `^${part}_${vowel}_`, name: /_([A-G]s?\d)\.wav$/, octave: 0, dynamics: ['_p_', '_mf_', '_f_'], hall: 0.22 });

export const PLAYERS = {
  contrabass: { ...VSCO, folder: 'Strings/Solo Contrabass/SusVib', dynamics: ['_v1_', '_v3_'], level: -9, pan: 0.15, hall: 0.25 },
  cello: { ...VSCO, folder: 'Strings/Cello Section/susvib', dynamics: ['_v1_', '_v3_'], level: -12, pan: 0.3, hall: 0.35 },
  violaTrem: { ...VSCO, folder: 'Strings/Viola Section/trem', dynamics: ['_v1_', '_v2_'], level: -15, pan: 0.2, hall: 0.45 },
  violinTrem: { ...VSCO, folder: 'Strings/Violin Section/Trem', dynamics: ['_v1', '_v2'], level: -12, pan: -0.35, hall: 0.5 },
  celloSpic: { ...VSCO, folder: 'Strings/Cello Section/spic', dynamics: ['_v1_', '_v2_'], short: true, level: -10, pan: 0.3, hall: 0.25 },
  violaSpic: { ...VSCO, folder: 'Strings/Viola Section/spic', dynamics: ['_v1_', '_v2_'], short: true, level: -10, pan: -0.25, hall: 0.3 },
  bassSpic: { ...VSCO, folder: 'Strings/Solo Contrabass/Spic', dynamics: ['_v1_', '_v3_'], short: true, level: -10, pan: 0.1, hall: 0.2 },
  horn: { ...VSCO, folder: 'Brass/F Horn/sus', dynamics: ['_v1_', '_v2_', '_v3_'], level: -9.5, pan: -0.35, hall: 0.6 },
  trombone: { ...VSCO, folder: 'Brass/Tenor Trombone/sus', dynamics: ['_v1_', '_v2_', '_v3_'], level: -9.5, pan: 0.2, hall: 0.45 },
  tuba: { ...VSCO, folder: 'Brass/Tuba/sus', dynamics: ['_v1_', '_v2_', '_v3_'], level: -11, pan: 0.1, hall: 0.3 },
  choirOoB: { ...voice('B', 'oo'), level: -13, pan: 0.12 },
  choirOoT: { ...voice('T', 'oo'), level: -14, pan: -0.15 },
  choirOhB: { ...voice('B', 'oh'), level: -13, pan: 0.12 },
  choirOhT: { ...voice('T', 'oh'), level: -14, pan: -0.15 },
  choirAhB: { ...voice('B', 'ah'), level: -12, pan: 0.15 },
  choirAhT: { ...voice('T', 'ah'), level: -11, pan: -0.2 },
  choirEhB: { ...voice('B', 'eh'), level: -12, pan: 0.15 },
  choirEhT: { ...voice('T', 'eh'), level: -9.5, pan: -0.2 },
  bassDrum: { root: 'vsco', folder: 'VSCO 1 Percussion/drums/bass', takes: [['bdrum_p_1.wav', 'bdrum_mp_1.wav', 'bdrum_mp_2.wav'], ['bdrum_f_1.wav', 'bdrum_f_2.wav'], ['bdrum_ff_1.wav', 'bdrum_fff_1.wav', 'bdrum_fff_2.wav']], level: -4, pan: 0, hall: 0.3 },
  warDrum: { root: 'vsco', folder: 'VSCO 1 Percussion/drums/other/ethnic/giant/mallet', takes: [['EthnicLargeMallet_hit_mf_1.wav', 'EthnicLargeMallet_hit_f_1.wav'], ['EthnicLargeMallet_hit_ff_1.wav', 'EthnicLargeMallet_hit_ff_2.wav']], down: -3, level: -4, pan: -0.12, hall: 0.35 },
  tenorDrum: { root: 'vsco', folder: 'VSCO 1 Percussion/drums/tenor/tenor_lower', takes: [['tenor_mf_1.wav', 'tenor_mf_2.wav', 'tenor_mf_3.wav', 'tenor_mf_4.wav'], ['tenor_f_1.wav', 'tenor_f_2.wav', 'tenor_ff_1.wav', 'tenor_ff_2.wav']], down: -4, level: -9, pan: 0.35, hall: 0.35 },
  timpani: { root: 'vsco', folder: 'Percussion/Timpani', drums: 'Timpani$_Hit_', notes: [41.9, 46.7, 49.3, 52.1, 54.3], dynamics: ['_v1_', '_v3_'], level: -7, pan: -0.3, hall: 0.35 },
  timpaniRoll: { root: 'vsco', folder: 'Percussion/Timpani/Rolls', drums: 'Timpani$_Roll_', notes: [42, 46.8, 49], dynamics: ['_v3_'], sustained: true, level: -10, pan: -0.3, hall: 0.35 },
  gong: { root: 'vsco', folder: 'VSCO 1 Percussion/varMetal/Gong', takes: [['gong_hit_mf.wav']], down: -4, level: -10, pan: -0.4, hall: 0.4 },
  cymbalSwell: { root: 'vsco', folder: 'VSCO 1 Percussion/varMetal/Cymbals/susp', takes: [['susp_hit_softmall_roll2_cresc.wav']], down: -3, level: -25, pan: 0.4, hall: 0.35 },
};
