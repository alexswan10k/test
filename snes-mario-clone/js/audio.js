'use strict';

/* Tiny WebAudio chiptune engine: square/triangle leads, noise percussion, no assets. */

const SONG_STEP = 0.155;

const SONG_MELODY = [
  76, 0, 79, 84, 83, 81, 79, 76,
  72, 76, 79, 76, 74, 72, 74, 76,
  77, 0, 81, 84, 83, 81, 79, 77,
  76, 74, 72, 76, 79, 83, 79, 76,
];

const SONG_BASS = [
  48, 0, 55, 0, 48, 0, 55, 0,
  48, 0, 55, 0, 43, 0, 50, 0,
  41, 0, 48, 0, 43, 0, 50, 0,
  48, 0, 43, 0, 48, 0, 43, 0,
];

const midiToFreq = (note) => 440 * Math.pow(2, (note - 69) / 12);

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.music = { playing: false, step: 0, next: 0, timer: null };
    this.volume = 0.28;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(this.ctx.destination);
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : this.volume;
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  tone(freq, start, dur, options = {}) {
    if (!this.ctx) return;
    const { type = 'square', gain = 0.15, slide = null } = options;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(24, slide), start + dur);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(gain, start + 0.006);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.03);
  }

  noise(start, dur, options = {}) {
    if (!this.ctx) return;
    const { gain = 0.12, frequency = 1400, q = 0.7 } = options;
    const frames = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, frames, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(gain, start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    src.start(start);
  }

  arp(notes, start, spacing, dur, options = {}) {
    notes.forEach((note, index) => {
      this.tone(midiToFreq(note), start + index * spacing, dur, options);
    });
  }

  sfx(name) {
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime + 0.01;

    switch (name) {
      case 'jump':
        this.tone(330, now, 0.16, { gain: 0.16, slide: 720 });
        break;
      case 'spin':
        this.tone(420, now, 0.22, { gain: 0.14, slide: 980 });
        this.tone(210, now, 0.22, { gain: 0.08, slide: 490, type: 'triangle' });
        break;
      case 'coin':
        this.tone(midiToFreq(88), now, 0.07, { gain: 0.13 });
        this.tone(midiToFreq(95), now + 0.07, 0.16, { gain: 0.13 });
        break;
      case 'stomp':
        this.tone(180, now, 0.1, { gain: 0.16, slide: 70 });
        this.noise(now, 0.08, { gain: 0.09, frequency: 500 });
        break;
      case 'kick':
        this.tone(260, now, 0.1, { gain: 0.14, slide: 90 });
        this.noise(now, 0.06, { gain: 0.08, frequency: 900 });
        break;
      case 'bump':
        this.tone(200, now, 0.07, { gain: 0.12, slide: 130 });
        break;
      case 'brick':
        this.noise(now, 0.22, { gain: 0.16, frequency: 900, q: 0.4 });
        this.tone(140, now, 0.16, { gain: 0.1, slide: 60 });
        break;
      case 'powerup':
        this.arp([72, 76, 79, 84, 88], now, 0.055, 0.12, { gain: 0.14, type: 'square' });
        break;
      case 'powerdown':
        this.arp([79, 74, 69, 64], now, 0.07, 0.14, { gain: 0.13, type: 'triangle' });
        break;
      case 'die':
        this.stopMusic();
        this.arp([76, 72, 69, 64, 60, 55], now, 0.13, 0.18, { gain: 0.15, type: 'square' });
        break;
      case 'oneup':
        this.arp([84, 88, 91, 96], now, 0.06, 0.14, { gain: 0.13 });
        break;
      case 'pause':
        this.tone(midiToFreq(84), now, 0.08, { gain: 0.1 });
        this.tone(midiToFreq(79), now + 0.08, 0.1, { gain: 0.1 });
        break;
      case 'flag':
        this.stopMusic();
        this.arp([72, 76, 79, 84, 79, 84, 88], now, 0.1, 0.2, { gain: 0.15 });
        break;
      case 'clear':
        this.stopMusic();
        this.arp([72, 76, 79, 84, 88, 84, 88, 91], now, 0.14, 0.26, { gain: 0.16 });
        break;
    }
  }

  startMusic() {
    this.unlock();
    if (!this.ctx) return;
    if (this.music.playing) return;
    this.music.playing = true;
    this.music.step = 0;
    this.music.next = this.ctx.currentTime + 0.12;
    this.music.timer = setInterval(() => this.scheduleMusic(), 40);
  }

  scheduleMusic() {
    if (!this.music.playing || !this.ctx) return;
    while (this.music.next < this.ctx.currentTime + 0.25) {
      const step = this.music.step;
      const when = this.music.next;
      const melody = SONG_MELODY[step];
      const bass = SONG_BASS[step];

      if (melody) {
        this.tone(midiToFreq(melody), when, SONG_STEP * 0.82, { gain: 0.055, type: 'square' });
        this.tone(midiToFreq(melody + 12), when, SONG_STEP * 0.5, { gain: 0.018, type: 'triangle' });
      }
      if (bass) {
        this.tone(midiToFreq(bass), when, SONG_STEP * 1.6, { gain: 0.07, type: 'triangle' });
      }
      if (step % 2 === 0) {
        this.noise(when, 0.03, { gain: 0.02, frequency: 5200, q: 1.2 });
      }

      this.music.step = (step + 1) % SONG_MELODY.length;
      this.music.next += SONG_STEP;
    }
  }

  stopMusic() {
    this.music.playing = false;
    if (this.music.timer) {
      clearInterval(this.music.timer);
      this.music.timer = null;
    }
  }
}
