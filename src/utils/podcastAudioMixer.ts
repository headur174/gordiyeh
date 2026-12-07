import type { PodcastBackgroundSpace, SyntheticSoundProfile } from '../types/cms';

export interface SyntheticSoundPreset {
  id: SyntheticSoundProfile;
  label: string;
  description: string;
  defaultVoice: string;
  secondaryVoice: string;
  stylePrompt: string;
  secondStylePrompt: string;
}

export const SYNTHETIC_SOUND_PROFILES: SyntheticSoundPreset[] = [
  {
    id: 'editorial',
    label: 'تحریریه شفاف گُردیه',
    description: 'صدای متین، حرفه‌ای و دقیق برای بررسی‌های فنی و راهنمای خرید',
    defaultVoice: 'Kore',
    secondaryVoice: 'Puck',
    stylePrompt: 'گوینده مجله تخصصی گجت گُردیه، لحن متین، شفاف و صادقانه',
    secondStylePrompt: 'تحلیلگر فنی کنجکاو و دقیق',
  },
  {
    id: 'warm-radio',
    label: 'رادیویی گرم و صمیمی',
    description: 'اجرای خودمانی، گرم و شنیدنی شبیه پادکست‌های روزانه',
    defaultVoice: 'Zephyr',
    secondaryVoice: 'Kore',
    stylePrompt: 'مجری پادکست با لحن گرم، صمیمی، لبخند در صدا و بیان محاوره‌ای مؤدبانه',
    secondStylePrompt: 'هم‌صحبت صمیمی و پرسشگر',
  },
  {
    id: 'tech-brief',
    label: 'خبرنامه سریع تکنولوژی',
    description: 'پرانرژی، ریتم چابک و مناسب جمع‌بندی سریع نکات محصول',
    defaultVoice: 'Puck',
    secondaryVoice: 'Fenrir',
    stylePrompt: 'گوینده پرانرژی فناوری با بیان زنده، کوتاه و متمرکز بر نکات کلیدی',
    secondStylePrompt: 'کارشناس مقایسه عددها و بنچمارک‌ها',
  },
  {
    id: 'storyteller',
    label: 'راوی مستند و عمیق',
    description: 'صدای بم، آرام و داستان‌گو برای مقالات عمیق و آموزشی',
    defaultVoice: 'Charon',
    secondaryVoice: 'Zephyr',
    stylePrompt: 'راوی مستند فناوری با صدای بم، آرام، مکث‌های حساب‌شده و عمق بیان',
    secondStylePrompt: 'همکار روایت با بیان ملایم و روشن',
  },
  {
    id: 'analytical',
    label: 'تحلیلی و بدون تعارف',
    description: 'جدی و منطقی با تمرکز بر محدودیت‌ها و بخش «برای چه کسی نیست»',
    defaultVoice: 'Fenrir',
    secondaryVoice: 'Charon',
    stylePrompt: 'کارشناس جدی و بی‌پرده برای بیان مزایا و محدودیت‌های واقعی کالا',
    secondStylePrompt: 'پژوهشگر مستند و دقیق',
  },
];

export interface BackgroundSpacePreset {
  id: PodcastBackgroundSpace;
  label: string;
  shortLabel: string;
  description: string;
  reverbWet: number;
  reverbSeconds: number;
  padFreqs: number[];
  lowpassHz: number;
  padTone: OscillatorType;
}

export const BACKGROUND_SPACES: BackgroundSpacePreset[] = [
  {
    id: 'studio-dry',
    label: 'استودیو استاندارد (بدون صدای زمینه)',
    shortLabel: 'استودیو خشک',
    description: 'صدای خالص گوینده بدون اکوی محیط و بدون موسیقی پس‌زمینه',
    reverbWet: 0,
    reverbSeconds: 0.1,
    padFreqs: [],
    lowpassHz: 300,
    padTone: 'sine',
  },
  {
    id: 'warm-lounge',
    label: 'استودیو رادیویی گرم',
    shortLabel: 'رادیویی گرم',
    description: 'اکوی ملایم اتاق آکوستیک به همراه فضای هارمونیک گرم در پس‌زمینه',
    reverbWet: 0.14,
    reverbSeconds: 0.45,
    padFreqs: [130.81, 196.0, 246.94], // C3, G3, B3 (soft Cmaj7 warmth)
    lowpassHz: 340,
    padTone: 'triangle',
  },
  {
    id: 'ambient-lofi',
    label: 'پادکست ملایم و آرامش‌بخش',
    shortLabel: 'پادکست ملایم',
    description: 'فضای پادکستی نرم با آکوردهای سینت ملایم زیر صدای گوینده',
    reverbWet: 0.2,
    reverbSeconds: 0.72,
    padFreqs: [146.83, 220.0, 261.63, 329.63], // Dm9 warm ambient bed
    lowpassHz: 460,
    padTone: 'sine',
  },
  {
    id: 'deep-tech',
    label: 'فضای مدرن تکنولوژی',
    shortLabel: 'مدرن تکنولوژی',
    description: 'بستر صدای الکترونیک عمیق و فیلترشده مناسب بررسی گجت‌ها',
    reverbWet: 0.24,
    reverbSeconds: 0.9,
    padFreqs: [110.0, 164.81, 220.0, 293.66], // A minor futuristic bed
    lowpassHz: 540,
    padTone: 'sawtooth',
  },
  {
    id: 'airy-hall',
    label: 'سالن آکوستیک و باز',
    shortLabel: 'فضای باز',
    description: 'حس عمق سالن بزرگ و طنین آرامش‌بخش برای روایت‌های طولانی',
    reverbWet: 0.34,
    reverbSeconds: 1.35,
    padFreqs: [174.61, 261.63, 329.63], // Fmaj7 airy pad
    lowpassHz: 580,
    padTone: 'sine',
  },
];

export const PLAYBACK_SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4] as const;

const mediaElementSourceCache = new WeakMap<
  HTMLAudioElement,
  { ctx: AudioContext; source: MediaElementAudioSourceNode }
>();

function createSyntheticImpulse(ctx: AudioContext, seconds: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * seconds));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const channelData = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const decay = Math.pow(1 - i / length, 2.4);
      channelData[i] = (Math.random() * 2 - 1) * decay;
    }
  }
  return buffer;
}

export class PodcastAudioSpaceEngine {
  private ctx: AudioContext | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private padMasterGain: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private activeOscillators: OscillatorNode[] = [];
  private lfoOsc: OscillatorNode | null = null;
  private lfoGain: GainNode | null = null;
  private currentSpace: PodcastBackgroundSpace = 'warm-lounge';
  private currentVolume = 0.16;
  private bedPlaying = false;

  private ensureContext(audioEl?: HTMLAudioElement | null): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;

    if (audioEl) {
      const existing = mediaElementSourceCache.get(audioEl);
      if (existing) {
        this.ctx = existing.ctx;
        if (!this.dryGain) {
          this.initGraph(existing.ctx, existing.source);
        }
        return existing.ctx;
      }
    }

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }

    if (audioEl && !mediaElementSourceCache.has(audioEl)) {
      const source = this.ctx.createMediaElementSource(audioEl);
      mediaElementSourceCache.set(audioEl, { ctx: this.ctx, source });
      this.initGraph(this.ctx, source);
    } else if (!this.dryGain) {
      this.initGraph(this.ctx, null);
    }

    return this.ctx;
  }

  private initGraph(ctx: AudioContext, source: MediaElementAudioSourceNode | null) {
    this.dryGain = ctx.createGain();
    this.dryGain.gain.value = 1;

    this.wetGain = ctx.createGain();
    this.wetGain.gain.value = 0;

    this.convolver = ctx.createConvolver();
    this.convolver.buffer = createSyntheticImpulse(ctx, 0.5);

    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 420;
    this.padFilter.Q.value = 0.7;

    this.padMasterGain = ctx.createGain();
    this.padMasterGain.gain.value = 0;

    this.dryGain.connect(ctx.destination);
    this.convolver.connect(this.wetGain);
    this.wetGain.connect(ctx.destination);

    this.padFilter.connect(this.padMasterGain);
    this.padMasterGain.connect(ctx.destination);
    this.padMasterGain.connect(this.convolver);

    if (source) {
      source.connect(this.dryGain);
      source.connect(this.convolver);
    }
  }

  public configure(
    space: PodcastBackgroundSpace,
    ambientVolume: number,
    audioEl?: HTMLAudioElement | null
  ) {
    this.currentSpace = space;
    this.currentVolume = Math.max(0, Math.min(0.6, ambientVolume));
    const ctx = this.ensureContext(audioEl);
    if (!ctx || !this.wetGain || !this.convolver || !this.padFilter || !this.padMasterGain) return;

    const preset = BACKGROUND_SPACES.find((s) => s.id === space) || BACKGROUND_SPACES[0];
    this.wetGain.gain.setTargetAtTime(preset.reverbWet, ctx.currentTime, 0.08);
    if (preset.reverbSeconds > 0.12) {
      this.convolver.buffer = createSyntheticImpulse(ctx, preset.reverbSeconds);
    }
    this.padFilter.frequency.setTargetAtTime(preset.lowpassHz, ctx.currentTime, 0.12);

    if (this.bedPlaying) {
      this.restartOscillators(preset);
    }
  }

  private stopOscillators() {
    for (const osc of this.activeOscillators) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {}
    }
    this.activeOscillators = [];
    if (this.lfoOsc) {
      try {
        this.lfoOsc.stop();
        this.lfoOsc.disconnect();
      } catch {}
      this.lfoOsc = null;
    }
    if (this.lfoGain) {
      try {
        this.lfoGain.disconnect();
      } catch {}
      this.lfoGain = null;
    }
  }

  private restartOscillators(preset: BackgroundSpacePreset) {
    this.stopOscillators();
    if (!this.ctx || !this.padFilter || !this.padMasterGain) return;
    if (preset.padFreqs.length === 0 || this.currentVolume <= 0.005) {
      this.padMasterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      return;
    }

    const now = this.ctx.currentTime;
    // Soft ambient level so AI speech remains crisp and foregrounded
    const targetGain = this.currentVolume * 0.28;
    this.padMasterGain.gain.setTargetAtTime(targetGain, now, 0.25);

    preset.padFreqs.forEach((freq, idx) => {
      if (!this.ctx || !this.padFilter) return;
      const osc = this.ctx.createOscillator();
      osc.type = preset.padTone;
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.setValueAtTime((idx % 2 === 0 ? 1 : -1) * (idx * 3.5), now);

      const voiceGain = this.ctx.createGain();
      voiceGain.gain.value = 1 / preset.padFreqs.length;

      osc.connect(voiceGain);
      voiceGain.connect(this.padFilter);
      osc.start(now);
      this.activeOscillators.push(osc);
    });

    // Subtle slow filter breathing LFO
    this.lfoOsc = this.ctx.createOscillator();
    this.lfoOsc.frequency.value = 0.14;
    this.lfoGain = this.ctx.createGain();
    this.lfoGain.gain.value = 95;
    this.lfoOsc.connect(this.lfoGain);
    this.lfoGain.connect(this.padFilter.frequency);
    this.lfoOsc.start(now);
  }

  public async startAmbientBed(
    space: PodcastBackgroundSpace,
    ambientVolume: number,
    audioEl?: HTMLAudioElement | null
  ) {
    const ctx = this.ensureContext(audioEl);
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    this.bedPlaying = true;
    this.configure(space, ambientVolume, audioEl);
    const preset = BACKGROUND_SPACES.find((s) => s.id === space) || BACKGROUND_SPACES[0];
    this.restartOscillators(preset);
  }

  public stopAmbientBed() {
    this.bedPlaying = false;
    if (this.ctx && this.padMasterGain) {
      this.padMasterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
    setTimeout(() => {
      if (!this.bedPlaying) {
        this.stopOscillators();
      }
    }, 180);
  }

  public dispose() {
    this.stopAmbientBed();
    this.stopOscillators();
  }
}
