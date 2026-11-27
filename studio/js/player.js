/* player.js — iframe player. Drives window.MotionVideo.setTime(t) at the project fps. */
(function () {
  var S = window.Studio;
  var frame, scrub, timeLabel, fpsLabel, btnPlay, stageBox;
  var P = S.player = { time: 0, playing: false, duration: 20, fps: 24, ready: false };
  var raf = 0, last = 0, lastFrameIdx = -1;

  function fmt(t) { var m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); }
  function mv() { try { return frame.contentWindow && frame.contentWindow.MotionVideo; } catch (e) { return null; } }

  function draw(force) {
    var v = mv(); if (!v) return;
    var idx = Math.floor(P.time * P.fps + 1e-6);
    if (!force && idx === lastFrameIdx) return;
    lastFrameIdx = idx;
    try { v.setTime(idx / P.fps); } catch (e) { S.setStatus('Video error: ' + e.message); console.error(e); }
  }

  function updateUI() {
    scrub.value = P.duration ? Math.round(P.time / P.duration * 1000) : 0;
    timeLabel.textContent = fmt(P.time) + ' / ' + fmt(P.duration);
    btnPlay.textContent = P.playing ? '❚❚' : '▶';
  }

  function tick(now) {
    if (!P.playing) return;
    var dt = (now - last) / 1000; last = now;
    P.time += Math.min(dt, 0.1);
    if (P.time >= P.duration) { P.time = P.duration; draw(true); P.pause(); S.emit('ended', {}); updateUI(); S.emit('time', P.time); return; }
    draw(false); updateUI(); S.emit('time', P.time);
    raf = requestAnimationFrame(tick);
  }

  P.play = function () {
    if (!P.ready) return;
    if (P.time >= P.duration) P.time = 0;
    P.playing = true; last = performance.now();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
    S.emit('play', P.time); updateUI();
  };
  P.pause = function () { P.playing = false; cancelAnimationFrame(raf); S.emit('pause', P.time); updateUI(); };
  P.toggle = function () { P.playing ? P.pause() : P.play(); };
  P.stop = function () { P.pause(); P.seek(0); };
  P.seek = function (t, silent) {
    P.time = Math.max(0, Math.min(P.duration, t));
    draw(true); updateUI(); S.emit('time', P.time);
    if (!silent) S.emit('seek', P.time);
  };

  /* load current Studio.html into the iframe, preserving playhead on reload */
  P.load = function (keepTime) {
    var keep = keepTime ? P.time : 0;
    P.pause(); P.ready = false; lastFrameIdx = -1;
    frame.onload = function () {
      var v = mv();
      if (!v || typeof v.setTime !== 'function') {
        S.setStatus('⚠ video.html must define window.MotionVideo { duration, fps, width, height, setTime(t) } — see AI_RULES.md');
        return;
      }
      P.ready = true;
      P.duration = v.duration || S.project.duration || 20;
      P.fps = v.fps || S.project.fps || 24;
      var pr = S.project;
      if (pr && (pr.duration !== P.duration || pr.fps !== P.fps || pr.width !== v.width || pr.height !== v.height)) {
        pr.duration = P.duration; pr.fps = P.fps;
        if (v.width) pr.width = v.width; if (v.height) pr.height = v.height;
        if (pr.scenes && pr.scenes.length) {
          var lastS = pr.scenes[pr.scenes.length - 1];
          if (lastS.end > P.duration || pr.scenes.length === 1) lastS.end = P.duration;
        }
        S.emit('project-meta-changed', { fromVideo: true });
      }
      stageBox.style.aspectRatio = (pr.width || 1920) + ' / ' + (pr.height || 1080);
      fpsLabel.textContent = P.fps + ' fps · ' + (pr.width || 1920) + '×' + (pr.height || 1080);
      P.time = Math.min(keep, P.duration);
      draw(true); updateUI();
      S.emit('video-ready', P);
    };
    frame.srcdoc = S.html;
  };

  document.addEventListener('DOMContentLoaded', function () {
    frame = document.getElementById('frame'); scrub = document.getElementById('scrub');
    timeLabel = document.getElementById('timeLabel'); fpsLabel = document.getElementById('fpsLabel');
    btnPlay = document.getElementById('btnPlay'); stageBox = document.getElementById('stageBox');
    btnPlay.onclick = P.toggle;
    document.getElementById('btnStop').onclick = P.stop;
    var wasPlaying = false;
    scrub.addEventListener('pointerdown', function () { wasPlaying = P.playing; if (wasPlaying) P.pause(); });
    scrub.addEventListener('input', function () { P.seek(scrub.value / 1000 * P.duration); });
    scrub.addEventListener('pointerup', function () { if (wasPlaying) P.play(); });
    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'textarea' || tag === 'input' || tag === 'select') return;
      if (e.code === 'Space') { e.preventDefault(); P.toggle(); }
      if (e.code === 'ArrowLeft') P.seek(P.time - 1 / P.fps);
      if (e.code === 'ArrowRight') P.seek(P.time + 1 / P.fps);
    });
  });
})();
