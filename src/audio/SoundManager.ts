import { CONFIG } from '../config';
import type { ContactNotice } from '../sim/types';
import type { StrikeId } from '../sim/strike';
import type { AssetEntry } from '../assets/manifest';
import { MAX_VOICES, RELEASE_LEAD_TICKS, RIP_LEAD_TICKS, playedBlows, swingSound, type BlowVoice, type Sound } from './blowSound';
import { Music, type MusicLayer, type MusicMix } from './music';
import { SampleBank, panAt, type Cue, type Held } from './samples';
import { HELD_SOUNDS, STORM_BEDS, isStorm, type HeldSound, type WorldCue } from './worldSound';

export interface SoundStats {
  playCounts: Record<string, number>;
  lastPlayed: string | null;
  totalPlayed: number;
  muted: boolean;
  isReady: boolean;
  /** How many times each blow on each material, and each attack cutting the air, has sounded. */
  sounds: Partial<Record<Sound, number>>;
  lastSound: Sound | null;
  /** Of those, how many came from their recording; the rest were synthesised. */
  recorded: Partial<Record<Sound, number>>;
  /** Whether the music has loaded, and how loud each of its layers is asked to be. */
  music: { ready: boolean; mix: MusicMix };
}

export type StrikeSoundProfile = 'light' | 'heavy' | 'air';

/** The synthesised cues of a blow, for when its recording is not there; one on stone rings like a clash, except a body. */
type Synth = 'light' | 'heavy' | 'air' | 'slam' | 'clash' | 'parry' | 'stab' | 'rip';
const SYNTH: Readonly<Record<BlowVoice, Synth>> = {
  light: 'light', sixth: 'heavy', heavy: 'heavy', launcher: 'light', air: 'air', airHeavy: 'heavy', plume: 'heavy',
  harpoonBite: 'air', harpoonSlam: 'heavy', slam: 'slam', stab: 'stab', rip: 'rip', punch: 'light', counter: 'parry', block: 'clash',
};

/** Calls closer than this (s) are the same moment: one screen frame can ask for blows several times. */
const MOMENT_SECONDS = 0.01;
/** The same attack landing again within this time (s) goes a little under, as one long blow. */
const REPEAT_SECONDS = 0.12;
const REPEAT_DB = -3;
/** The blades cut the air just after the attack starts. */
const SWING_DELAY = 0.02;
const RELEASE_DB = 5;
const STORM_FADE_SECONDS = 2;
const HELD_FADE_SECONDS = 0.05;

export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private muted = false;
  private isReady = false;

  private readonly playCounts: Record<string, number> = {
    strikeHit: 0,
    strikeHitLight: 0,
    strikeHitHeavy: 0,
    strikeHitAir: 0,
    strikeWhoosh: 0,
    parry: 0,
    stab: 0,
    boneBreak: 0,
    throwRelease: 0,
    slamImpact: 0,
  };
  private lastPlayed: string | null = null;
  private totalPlayed = 0;
  private readonly sounds: SoundStats['sounds'] = {};
  private lastSound: SoundStats['lastSound'] = null;
  private readonly recorded: SoundStats['recorded'] = {};
  private samples: SampleBank | null = null;
  private music: Music | null = null;
  private moment = { at: -1, sounds: new Set<Sound>() };
  private readonly lastBlow = new Map<string, number>();
  private readonly holding = new Map<HeldSound, Held | null>();
  /** Left edge of the camera, to place each blow on its side. */
  private viewX = 0;

  constructor() {
    this.initAudioContext();
  }

  private initAudioContext(): void {
    if (typeof window === 'undefined') {
      return;
    }
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    if (!AudioContextClass) {
      return;
    }

    try {
      this.ctx = new AudioContextClass();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(CONFIG.audio.masterVolume, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.setValueAtTime(CONFIG.audio.sfxVolume, this.ctx.currentTime);
      this.sfxGain.connect(this.masterGain);
      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.connect(this.masterGain); // the mute key silences the storm too
      this.samples = new SampleBank(this.ctx, this.sfxGain, this.ambienceGain);
      // with the storm: both are what surrounds the fight, and share their volume in Opciones
      this.music = new Music(this.ctx, this.ambienceGain, 1 / CONFIG.audio.masterVolume);
      this.isReady = true;

      // Autoplay policy: a phone does not accept the finger going down, only its release, so it listens until one
      // gesture works
      const gestures = ['keydown', 'pointerdown', 'pointerup', 'touchend'] as const;
      const unlock = () => {
        if (this.ctx?.state === 'suspended') {
          this.unlock();
          return;
        }
        for (const gesture of gestures) window.removeEventListener(gesture, unlock);
      };
      for (const gesture of gestures) window.addEventListener(gesture, unlock, { passive: true });
    } catch {
      this.ctx = null;
      this.isReady = false;
    }
  }

  unlock(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  /** Loads the recordings behind the game. Until one is ready a blow has its synthesised sound, and the rest is silent. */
  async loadRecordings(entries: readonly AssetEntry[]): Promise<void> {
    await this.samples?.load(entries, (sound) => {
      // the storm grows as its files arrive, and never stops
      if ((STORM_BEDS as readonly string[]).includes(sound)) this.samples?.hold(sound, STORM_FADE_SECONDS);
    });
  }

  /** Loads the music, which starts by itself at the level that `playMusic` has asked for. */
  async loadMusic(paths: Readonly<Record<MusicLayer, string>>): Promise<void> {
    await this.music?.load(paths);
  }

  /** How loud each layer of the music has to be from now on. */
  playMusic(mix: MusicMix): void {
    this.music?.set(mix);
  }

  setView(scrollX: number): void {
    this.viewX = scrollX;
  }

  private recordSound(name: string): void {
    this.playCounts[name] = (this.playCounts[name] || 0) + 1;
    this.lastPlayed = name;
    this.totalPlayed += 1;
  }

  /** Volumes over the designed mix: 0 is silence, 1 the mix. */
  setVolumes({ effects, ambience }: { effects: number; ambience: number }): void {
    if (!this.ctx) return;
    if (this.samples) this.samples.volume = effects;
    this.sfxGain?.gain.setValueAtTime(CONFIG.audio.sfxVolume * effects, this.ctx.currentTime);
    this.ambienceGain?.gain.setValueAtTime(ambience, this.ctx.currentTime);
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      const vol = this.muted ? 0 : CONFIG.audio.masterVolume;
      this.masterGain.gain.setValueAtTime(vol, this.ctx.currentTime);
    }
    return this.muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  getStats(): SoundStats {
    return {
      playCounts: { ...this.playCounts },
      lastPlayed: this.lastPlayed,
      totalPlayed: this.totalPlayed,
      muted: this.muted,
      isReady: this.isReady && Boolean(this.ctx && this.ctx.state !== 'closed'),
      sounds: { ...this.sounds },
      lastSound: this.lastSound,
      recorded: { ...this.recorded },
      music: { ready: this.music?.ready ?? false, mix: this.music?.mix ?? { base: 0, combat: 0 } },
    };
  }

  private tell(sound: Sound): void {
    this.sounds[sound] = (this.sounds[sound] ?? 0) + 1;
    this.lastSound = sound;
  }

  /** Plays the recording of `sound`; false if it is not there and the synthesised one has to play. */
  private playRecording(sound: Sound, cue: Cue): boolean {
    if (!this.samples?.has(sound)) return false;
    if (this.muted) return true;
    try {
      if (!this.samples.play(sound, cue)) return false;
    } catch {
      return false;
    }
    this.recorded[sound] = (this.recorded[sound] ?? 0) + 1;
    return true;
  }

  /** Whether there is room for one more blow at this moment: each pair once, and no more than `MAX_VOICES`. */
  private admit(sound: Sound): boolean {
    if (!this.ctx) return true;
    const now = this.ctx.currentTime;
    if (this.moment.at < 0 || now - this.moment.at > MOMENT_SECONDS) this.moment = { at: now, sounds: new Set() };
    const { sounds } = this.moment;
    if (sounds.has(sound) || sounds.size >= MAX_VOICES) return false;
    sounds.add(sound);
    return true;
  }

  /** A strike starts at `x`: the blades cut the air, or the chain of the Harpoon runs out. */
  playSwing(id: StrikeId, profile: StrikeSoundProfile = 'light', x?: number): void {
    const sound = swingSound(id);
    this.tell(sound);
    const pan = x === undefined ? 0 : panAt(x, this.viewX);
    if (!this.playRecording(sound, { pan, delay: id === 'harpoon' ? 0 : SWING_DELAY })) this.playStrikeWhoosh(profile);
  }

  /** The blows that land on this frame, each by its attack and by what it meets. A rip is asked for `RIP_LEAD_TICKS` early. */
  playBlows(contacts: readonly ContactNotice[]): void {
    if (contacts.length > 0) this.music?.duck();
    const cues = new Set<Synth>();
    const now = this.ctx?.currentTime ?? 0;
    for (const { sound, db, x, leads } of playedBlows(contacts)) {
      if (!this.admit(sound)) continue;
      this.tell(sound);
      const [voice, material] = sound.split('-') as [BlowVoice, string];
      const before = this.lastBlow.get(voice);
      const again = before !== undefined && before < now && now - before < REPEAT_SECONDS;
      this.lastBlow.set(voice, now);
      if (this.playRecording(sound, { db: db + (again ? REPEAT_DB : 0), pan: panAt(x, this.viewX), ducks: leads })) continue;
      cues.add(material === 'stone' && voice !== 'slam' && voice !== 'harpoonSlam' ? 'clash' : SYNTH[voice]);
    }
    for (const cue of cues) this.playSynth(cue);
  }

  /** The soldier leaves the chains of the Toss at `x`. Asked for `RELEASE_LEAD_TICKS` early. */
  playTossRelease(x: number): void {
    this.tell('swing-plume');
    if (this.playRecording('swing-plume', { db: RELEASE_DB, pan: panAt(x, this.viewX) })) return;
    this.playThrowRelease(RELEASE_LEAD_TICKS / 60);
    this.playStrikeHit('heavy', RELEASE_LEAD_TICKS / 60);
  }

  /** Everything that is not a blow. Without its recording there is no sound. */
  playWorld(cues: readonly WorldCue[]): void {
    // before the first gesture nothing is heard, and what is asked for then would all sound at once with it
    const asleep = this.ctx?.state === 'suspended';
    for (const { sound, x, db, delay } of cues) {
      if (asleep && !sound.startsWith('menu')) continue;
      this.tell(sound);
      this.playRecording(sound, { db, delay, pan: x === undefined || isStorm(sound) ? 0 : panAt(x, this.viewX) });
    }
  }

  /** What has to be sounding now, for as long as it is in `wanted`. */
  holdWorld(wanted: ReadonlySet<HeldSound>): void {
    for (const sound of Object.keys(HELD_SOUNDS) as HeldSound[]) {
      const holding = this.holding.get(sound);
      if (wanted.has(sound) && holding === undefined) {
        this.tell(sound);
        const held = this.samples?.hold(sound, HELD_FADE_SECONDS) ?? null;
        if (held) this.recorded[sound] = (this.recorded[sound] ?? 0) + 1;
        this.holding.set(sound, held);
      } else if (!wanted.has(sound) && holding !== undefined) {
        holding?.stop(HELD_SOUNDS[sound]);
        this.holding.delete(sound);
      }
    }
  }

  private playSynth(cue: Synth): void {
    switch (cue) {
      case 'slam': this.playSlamImpact(); return;
      case 'clash': this.playGuardClash(); return;
      case 'parry': this.playParry(); return;
      case 'stab': this.playStab(); return;
      case 'rip': this.playBoneBreak(RIP_LEAD_TICKS / 60); return;
      default: this.playStrikeHit(cue);
    }
  }

  // ========================================================
  // SYNTHESISED BLOWS, only for when a recording is not there
  // ========================================================

  playStrikeWhoosh(profile: StrikeSoundProfile): void {
    this.recordSound('strikeWhoosh');
    if (!this.ctx || !this.sfxGain || this.muted) return;

    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const start = profile === 'heavy' ? 180 : profile === 'air' ? 520 : 360;
      const end = profile === 'heavy' ? 70 : profile === 'air' ? 180 : 110;
      const length = profile === 'heavy' ? 0.16 : profile === 'air' ? 0.11 : 0.09;
      osc.type = profile === 'air' ? 'sine' : 'sawtooth';
      osc.frequency.setValueAtTime(start, now);
      osc.frequency.exponentialRampToValueAtTime(end, now + length);
      gain.gain.setValueAtTime(profile === 'heavy' ? 0.16 : 0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + length);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + length);
    } catch {}
  }

  /** Blade impact, with a distinct weight for light, heavy and aerial attacks. */
  playStrikeHit(profile: StrikeSoundProfile, delay = 0): void {
    this.recordSound('strikeHit');
    this.recordSound(`strikeHit${profile[0].toUpperCase()}${profile.slice(1)}`);
    if (!this.ctx || !this.sfxGain || this.muted) return;

    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      const heavy = profile === 'heavy';
      const air = profile === 'air';
      const length = heavy ? 0.18 : air ? 0.12 : 0.09;
      osc.type = air ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(heavy ? 120 : air ? 260 : 170, now);
      osc.frequency.exponentialRampToValueAtTime(heavy ? 32 : air ? 90 : 45, now + length - 0.01);

      gain.gain.setValueAtTime(heavy ? 0.6 : air ? 0.32 : 0.4, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + length);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + length);
    } catch {
      // Audio error safety
    }
  }

  playGuardClash(): void {
    this.recordSound('guardClash');
    if (!this.ctx || !this.sfxGain || this.muted) return;

    try {
      const now = this.ctx.currentTime;
      for (const [frequency, volume] of [[710, 0.16], [1510, 0.08]]) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = frequency;
        gain.gain.setValueAtTime(volume, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.07);
      }
    } catch {}
  }

  playParry(): void {
    this.recordSound('parry');
    if (!this.ctx || !this.sfxGain || this.muted) return;

    try {
      const now = this.ctx.currentTime;
      const harmonics = [880, 1320, 1760];

      for (let i = 0; i < harmonics.length; i += 1) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(harmonics[i], now);

        const amp = 0.35 / (i + 1);
        gain.gain.setValueAtTime(amp, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.35);
      }
    } catch {}
  }

  /** Blade plunge into victim's torso during Grab 1 (TAP ○ REPEATEDLY). */
  playStab(): void {
    this.recordSound('stab');
    if (!this.ctx || !this.sfxGain || this.muted) return;

    try {
      const now = this.ctx.currentTime;

      // 1. Sharp metallic plunge / scrape
      const metalOsc = this.ctx.createOscillator();
      const metalGain = this.ctx.createGain();
      metalOsc.type = 'sawtooth';
      metalOsc.frequency.setValueAtTime(880, now);
      metalOsc.frequency.exponentialRampToValueAtTime(140, now + 0.08);
      metalGain.gain.setValueAtTime(0.4, now);
      metalGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      metalOsc.connect(metalGain);
      metalGain.connect(this.sfxGain);
      metalOsc.start(now);
      metalOsc.stop(now + 0.08);

      // 2. Visceral meat puncture thud
      const bodyOsc = this.ctx.createOscillator();
      const bodyGain = this.ctx.createGain();
      bodyOsc.type = 'triangle';
      bodyOsc.frequency.setValueAtTime(180, now);
      bodyOsc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
      bodyGain.gain.setValueAtTime(0.65, now);
      bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      bodyOsc.connect(bodyGain);
      bodyGain.connect(this.sfxGain);
      bodyOsc.start(now);
      bodyOsc.stop(now + 0.14);
    } catch {}
  }

  /** Brutal overhead bone crack / spine snap during Grab 2 (△ Break). */
  playBoneBreak(delay = 0): void {
    this.recordSound('boneBreak');
    if (!this.ctx || !this.sfxGain || this.muted) return;

    try {
      const now = this.ctx.currentTime + delay;

      const snapOsc = this.ctx.createOscillator();
      const snapGain = this.ctx.createGain();
      snapOsc.type = 'sawtooth';
      snapOsc.frequency.setValueAtTime(240, now);
      snapOsc.frequency.exponentialRampToValueAtTime(25, now + 0.22);
      snapGain.gain.setValueAtTime(0.7, now);
      snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      snapOsc.connect(snapGain);
      snapGain.connect(this.sfxGain);
      snapOsc.start(now);
      snapOsc.stop(now + 0.22);
    } catch {}
  }

  /** Heavy projectile whoosh on throwing victim (Grab 3 □ Throw). */
  playThrowRelease(delay = 0): void {
    this.recordSound('throwRelease');
    if (!this.ctx || !this.sfxGain || this.muted) return;

    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(70, now + 0.18);
      gain.gain.setValueAtTime(0.35, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.18);
    } catch {}
  }

  /** Deck slam impact on ○ final slam or finisher. */
  playSlamImpact(): void {
    this.recordSound('slamImpact');
    if (!this.ctx || !this.sfxGain || this.muted) return;

    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(130, now);
      osc.frequency.exponentialRampToValueAtTime(28, now + 0.24);
      gain.gain.setValueAtTime(0.75, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.24);
    } catch {}
  }

  destroy(): void {
    if (this.ctx && this.ctx.state !== 'closed') {
      this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }
}
