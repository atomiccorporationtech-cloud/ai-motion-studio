/* voice.js — narration cues: browser TTS, attached/recorded audio files, captions, sync with player */
(function () {
  var S = window.Studio;
  var V = S.voiceCtl = {};
  var list, sel, rate, pitch, chkN, chkC, caption, fileAudio;
  var spoken = {}, audioEl = new Audio(), curId = null, selectedCue = null, voices = [];
  var rec = null; // { mr, chunks, cue }

  function cues() { return S.voice.cues; }
  function fmt(n) { return (+n).toFixed(2); }
  function activeCue(t) { var c = cues(); for (var i = 0; i < c.length; i++) if (t >= c[i].start && t < c[i].end) return c[i]; return null; }
  function nextId() { var n = 1, ids = {}; cues().forEach(function (c) { ids[c.id] = 1; }); while (ids['c' + n]) n++; return 'c' + n; }

  /* ---------- speaking ---------- */
  function loadVoices() {
    if (!window.speechSynthesis) return;
    voices = speechSynthesis.getVoices();
    sel.innerHTML = '';
    voices.forEach(function (v, i) { var o = document.createElement('option'); o.value = v.name; o.textContent = v.name + ' (' + v.lang + ')'; sel.appendChild(o); });
    var want = S.voice.voice && S.voice.voice.name;
    if (want) sel.value = want;
    else { var en = voices.filter(function (v) { return /^en/i.test(v.lang); })[0]; if (en) sel.value = en.name; }
  }

  V.stopAll = function () {
    if (window.speechSynthesis) speechSynthesis.cancel();
    try { audioEl.pause(); } catch (e) {}
    curId = null;
  };

  V.speak = function (cue, offset) {
    if (!cue) return;
    V.stopAll(); curId = cue.id;
    if (cue.audio && (S.files[cue.audio] || S.base)) {
      audioEl.src = S.resolve(cue.audio);
      audioEl.onloadedmetadata = function () { if (offset > 0) try { audioEl.currentTime = offset; } catch (e) {} };
      audioEl.play().catch(function () {});
      return;
    }
    if (!window.speechSynthesis) return;
    var u = new SpeechSynthesisUtterance(cue.text);
    var v = S.voice.voice || {};
    u.lang = v.lang || 'en-US'; u.rate = +rate.value; u.pitch = +pitch.value;
    var pick = voices.filter(function (x) { return x.name === sel.value; })[0];
    if (pick) u.voice = pick;
    // fit rate so narration ends near cue end
    var words = cue.text.split(/\s+/).length, dur = Math.max(0.5, cue.end - cue.start);
    var needed = words / 2.6 / dur; // relative to ~2.6 words/s at rate 1
    if (needed > u.rate) u.rate = Math.min(1.6, needed);
    speechSynthesis.speak(u);
  };

  /* ---------- sync with player ---------- */
  function onTime(t) {
    var c = activeCue(t);
    var showCap = chkC && chkC.checked;
    caption.textContent = (c && showCap) ? c.text : '';
    highlight(c);
    if (!S.player.playing || !chkN.checked || !c) return;
    if (!spoken[c.id]) {
      var off = t - c.start;
      if (c.audio) { spoken[c.id] = 1; V.speak(c, off); }
      else if (off < 0.6) { spoken[c.id] = 1; V.speak(c, 0); }
      else spoken[c.id] = 1; // joined mid-cue with TTS: skip
    }
  }
  S.on('time', onTime);
  S.on('play', function () {
    if (window.speechSynthesis && speechSynthesis.paused) speechSynthesis.resume();
    if (audioEl.src && audioEl.paused && curId && !audioEl.ended) audioEl.play().catch(function () {});
  });
  S.on('pause', function () { if (window.speechSynthesis) speechSynthesis.pause(); try { audioEl.pause(); } catch (e) {} });
  S.on('seek', function () { V.stopAll(); if (window.speechSynthesis) speechSynthesis.resume(); spoken = {}; });
  S.on('ended', function () { V.stopAll(); spoken = {}; });
  S.on('video-ready', function () { V.stopAll(); spoken = {}; });

  function highlight(c) {
    Array.prototype.forEach.call(list.children, function (el) { el.classList.toggle('active', !!c && el.dataset.id === c.id); });
  }

  /* ---------- UI ---------- */
  function render() {
    list.innerHTML = '';
    cues().forEach(function (c) {
      var el = document.createElement('div'); el.className = 'cue'; el.dataset.id = c.id;
      el.innerHTML =
        '<div class="row"><span class="tag">' + c.id + '</span>' +
        '<label>start <input type="number" step="0.1" min="0" data-f="start" value="' + fmt(c.start) + '"></label>' +
        '<label>end <input type="number" step="0.1" min="0" data-f="end" value="' + fmt(c.end) + '"></label>' +
        '<button data-a="play">▶</button><button data-a="seek">⌖</button>' +
        '<button data-a="rec">● Rec</button><button data-a="attach">Audio…</button>' +
        '<button data-a="del">✕</button>' +
        (c.audio ? '<span class="audioTag">♪ ' + c.audio + '</span>' : '<span class="muted">TTS</span>') + '</div>' +
        '<textarea data-f="text"></textarea>';
      el.querySelector('textarea').value = c.text;
      list.appendChild(el);
    });
    if (!cues().length) list.innerHTML = '<div class="muted" style="padding:12px">No cues yet. Add one at the playhead, or ask an AI to write voice-script.json.</div>';
  }

  function edited() { S.dirty = true; S.emit('voice-changed', { from: 'list' }); }

  function setCueAudio(cue, path, blob) {
    S.addAudio(path, blob); cue.audio = path; edited(); render();
    S.setStatus('Audio attached to ' + cue.id + ' → ' + path + ' (saved with Export / Save to folder)');
  }
  function ext(mime, name) {
    if (name && /\.[a-z0-9]+$/i.test(name)) return name.match(/\.([a-z0-9]+)$/i)[1].toLowerCase();
    if (/ogg/.test(mime)) return 'ogg'; if (/mp4|aac/.test(mime)) return 'm4a'; if (/wav/.test(mime)) return 'wav'; if (/mpeg/.test(mime)) return 'mp3'; return 'webm';
  }

  function toggleRecord(cue, btn) {
    if (rec) { rec.mr.stop(); return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) { S.setStatus('Recording is not supported in this browser'); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var mr = new MediaRecorder(stream), chunks = [];
      rec = { mr: mr, cue: cue };
      mr.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
      mr.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        var blob = new Blob(chunks, { type: mr.mimeType });
        rec = null; setCueAudio(cue, 'assets/voice/' + cue.id + '.' + ext(mr.mimeType), blob);
      };
      mr.start(); btn.textContent = '■ Stop'; S.setStatus('Recording ' + cue.id + '… click Stop when done');
      // play video along for timing
      S.player.seek(cue.start); S.player.play();
    }).catch(function (e) { S.setStatus('Mic error: ' + e.message); });
  }

  S.on('voice-changed', function (d) { if (!d || d.from !== 'list') render(); });
  S.on('project-loaded', function () {
    var v = S.voice.voice || {};
    rate.value = v.rate || 0.95; pitch.value = v.pitch || 0.9; loadVoices(); render(); spoken = {};
  });
  S.on('audio-dropped', function (d) {
    var cue = selectedCue || activeCue(S.player.time) || cues()[0];
    if (!cue) { S.setStatus('Add a cue first, then drop the audio'); return; }
    setCueAudio(cue, 'assets/voice/' + cue.id + '.' + ext(d.file.type, d.file.name), d.file);
  });

  document.addEventListener('DOMContentLoaded', function () {
    list = document.getElementById('cueList'); sel = document.getElementById('voiceSelect');
    rate = document.getElementById('voiceRate'); pitch = document.getElementById('voicePitch');
    chkN = document.getElementById('chkNarration'); chkC = document.getElementById('chkCaptions');
    caption = document.getElementById('caption'); fileAudio = document.getElementById('fileAudio');

    if (window.speechSynthesis) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
    function saveVoiceSettings() {
      S.voice.voice = Object.assign(S.voice.voice || {}, { rate: +rate.value, pitch: +pitch.value, name: sel.value, lang: ((voices.filter(function (v) { return v.name === sel.value; })[0] || {}).lang) || 'en-US' });
      S.dirty = true;
    }
    [sel, rate, pitch].forEach(function (el) { el.addEventListener('change', saveVoiceSettings); });
    chkN.addEventListener('change', function () { if (!chkN.checked) V.stopAll(); });

    list.addEventListener('input', function (e) {
      var el = e.target, card = el.closest('.cue'); if (!card) return;
      var cue = cues().filter(function (c) { return c.id === card.dataset.id; })[0]; if (!cue) return;
      var f = el.dataset.f; if (!f) return;
      cue[f] = (f === 'text') ? el.value : parseFloat(el.value) || 0;
      edited();
    });
    list.addEventListener('focusin', function (e) { var card = e.target.closest('.cue'); if (card) selectedCue = cues().filter(function (c) { return c.id === card.dataset.id; })[0]; });
    list.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var card = b.closest('.cue'), cue = cues().filter(function (c) { return c.id === card.dataset.id; })[0]; if (!cue) return;
      selectedCue = cue;
      var a = b.dataset.a;
      if (a === 'play') V.speak(cue, 0);
      if (a === 'seek') { S.player.seek(cue.start); }
      if (a === 'rec') toggleRecord(cue, b);
      if (a === 'attach') { fileAudio.onchange = function () { if (fileAudio.files[0]) { var f = fileAudio.files[0]; setCueAudio(cue, 'assets/voice/' + cue.id + '.' + ext(f.type, f.name), f); } fileAudio.value = ''; }; fileAudio.click(); }
      if (a === 'del') { S.voice.cues = cues().filter(function (c) { return c !== cue; }); edited(); render(); S.emit('voice-changed', { from: 'list-del' }); }
    });

    document.getElementById('btnAddCue').onclick = function () {
      var t = Math.round(S.player.time * 10) / 10;
      var c = { id: nextId(), start: t, end: Math.min(S.player.duration, t + 4), text: 'New narration line.' };
      S.voice.cues.push(c); S.voice.cues.sort(function (a, b) { return a.start - b.start; });
      edited(); render(); S.emit('voice-changed', { from: 'add' });
    };
    document.getElementById('btnPlayVoice').onclick = function () { V.speak(activeCue(S.player.time) || cues()[0], 0); };
  });
})();
