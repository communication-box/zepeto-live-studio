// 숨은 창에서 실행: 마이크를 열어 16kHz 소리를 메인 프로세스로 보낸다. 녹음하거나 저장하지 않는다.
(function () {
  const api = window.mic;
  const gate = new Gate();
  let opts = null, stream = null, ctx = null, timer = null, run = 0, ticks = 0;

  async function list() {
    const all = await navigator.mediaDevices.enumerateDevices();
    const mics = all.filter((d) => d.kind === 'audioinput' && !['default', 'communications'].includes(d.deviceId)).map((d) => ({ id: d.deviceId, label: d.label || '마이크' }));
    api.devices(mics);
    return mics;
  }

  function close() {
    clearTimeout(timer);
    if (stream) for (const t of stream.getTracks()) { t.onended = null; t.stop(); }
    if (ctx) ctx.close().catch(() => {});
    stream = ctx = null;
    gate.reset();
  }

  function again(code) { close(); api.state('error', code); timer = setTimeout(start, 4000); }

  async function start() {
    const my = ++run;
    close();
    try {
      const mics = await list();
      let device;
      if (opts.id) {
        device = mics.find((m) => m.id === opts.id) || mics.find((m) => m.label === opts.label);
        if (!device) return again(mics.length ? 'selected-missing' : 'NotFoundError');
      }
      const s = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: device ? { exact: device.id } : undefined, channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (my !== run) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s;
      stream.getAudioTracks()[0].onended = () => again('NotFoundError');
      const c = new AudioContext({ sampleRate: 16000 });
      ctx = c;
      await c.audioWorklet.addModule('mic-worklet.js');
      if (my !== run) return;
      const node = new AudioWorkletNode(c, 'chunker', { numberOfOutputs: 0 });
      node.port.onmessage = (e) => { if (my === run) onChunk(e.data); };
      c.createMediaStreamSource(s).connect(node);
      await c.resume();
      gate.setSensitivity(opts.sensitivity);
      api.state('on');
      list();
    } catch (e) { if (my === run) again(e.name || 'Error'); }
  }

  function onChunk(chunk) {
    const r = gate.push(chunk);
    for (const c of r.send) {
      const pcm = new Int16Array(c.length);
      for (let i = 0; i < c.length; i++) pcm[i] = Math.max(-1, Math.min(1, c[i])) * 32767;
      api.audio(pcm.buffer);
    }
    if (r.pause) api.pause();
    if (++ticks % 2 === 0) api.level(Math.round(r.db), r.open);
  }

  navigator.mediaDevices.addEventListener('devicechange', () => { if (opts && !stream) start(); else list().catch(() => {}); });
  api.on((cmd, arg) => {
    if (cmd === 'start') { opts = arg; start(); }
    if (cmd === 'configure') { if (opts) opts = { ...opts, ...arg }; gate.setSensitivity(arg.sensitivity); }
    if (cmd === 'devices') list().catch(() => {});
  });
})();
