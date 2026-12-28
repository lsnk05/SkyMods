'use strict';

// Kept separate from the one-shot soundscape previews and the trailer.
const GGRMusic = (() => {
  const control = document.querySelector('#music');
  const label = control.querySelector('.sound-label');
  const trailer = document.querySelector('#trailer');
  let context, master, source, download, timer;
  let enabled = false, preview = false;

  function reflect() {
    control.setAttribute('aria-pressed', String(enabled));
    control.setAttribute('aria-busy', String(enabled && !source));
    control.setAttribute('aria-label', (enabled ? 'Pause' : 'Play') + ' Coming Home');
    label.textContent = enabled ? 'Sound on' : 'Sound off';
  }

  function sync() {
    reflect();
    if (!context) return;
    clearTimeout(timer);
    const audible = enabled && !preview && !document.hidden && !trailer.open;
    const now = context.currentTime;
    const v = master.gain;
    if (v.cancelAndHoldAtTime) v.cancelAndHoldAtTime(now);
    else {
      const value = v.value;
      v.cancelScheduledValues(now);
      v.setValueAtTime(value, now);
    }
    if (audible) {
      context.resume().catch(failed);
      v.linearRampToValueAtTime(.92, now + .48);
    } else {
      v.linearRampToValueAtTime(0, now + .18);
      // Freeze the audio clock after the fade, including the current loop position.
      timer = setTimeout(() => context.suspend().catch(() => {}), 205);
    }
  }

  function failed() {
    enabled = false;
    if (download) download.remove();
    download = null;
    sync();
    notice('Could not start the music. Check your browser audio settings and try again.');
  }

  async function load(encoded) {
    try {
      const raw = atob(encoded);
      const bytes = new Uint8Array(raw.length);
      for (let i=0; i<raw.length; i++) bytes[i] = raw.charCodeAt(i);
      const data = await context.decodeAudioData(bytes.buffer);
      const rate = data.sampleRate;
      // 48 bars at 128 BPM. Play the intro once. The last six bars already
      // blend into the next pass. Match decoded samples across the join too.
      const end = Math.round(115.8 * rate);
      const start = end - 90 * rate;
      if (data.length < end) throw new Error('Incomplete loop');
      const feather = Math.round(.32 * rate);
      for (let c=0; c<data.numberOfChannels; c++) {
        const samples = data.getChannelData(c);
        for (let k=1; k<=feather; k++) {
          const weight = .5 + .5 * Math.cos(Math.PI * (k-1) / (feather-1));
          samples[end-k] += (samples[start-k] - samples[end-k]) * weight;
        }
      }
      source = context.createBufferSource();
      source.buffer = data;
      source.loop = true;
      source.loopStart = start / rate;
      source.loopEnd = end / rate;
      source.connect(master);
      source.start();
      download.remove();
      download = null;
      sync();
    } catch { failed(); }
  }

  control.addEventListener('click', () => {
    enabled = !enabled;
    if (enabled && preview) stopAudio();
    try {
      if (!context) {
        const AudioEngine = window.AudioContext || window.webkitAudioContext;
        context = new AudioEngine({latencyHint:'playback'});
        master = context.createGain();
        master.gain.value = 0;
        master.connect(context.destination);
      }
      sync();
      if (enabled && !source && !download) {
        download = document.createElement('script');
        download.src = 'assets/coming-home.js';
        download.onerror = failed;
        document.head.append(download);
      }
    } catch { failed(); }
  });
  reflect();
  document.addEventListener('visibilitychange',sync);
  trailer.addEventListener('close',sync);
  return {load, sync, setPreview(active) { preview = active; sync(); }};
})();