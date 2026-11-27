/* editor.js — code editor for video.html + project.json editor */
(function () {
  var S = window.Studio;
  var area, nums, status, pj;

  function updateNums() {
    var n = area.value.split('\n').length, out = '';
    for (var i = 1; i <= n; i++) out += i + '\n';
    nums.textContent = out;
    nums.scrollTop = area.scrollTop;
  }
  function setCode(t) { area.value = t; updateNums(); status.textContent = area.value.length + ' chars'; }
  function setProjectJson() { pj.value = JSON.stringify(S.project || {}, null, 2); }

  S.applyCode = function () {
    S.html = area.value; S.dirty = true;
    S.player.load(true);
    status.textContent = 'Applied ' + new Date().toLocaleTimeString();
  };

  S.on('project-loaded', function () { setCode(S.html); setProjectJson(); });
  S.on('html-replaced', function () { setCode(S.html); S.player.load(true); });
  S.on('project-meta-changed', setProjectJson);

  document.addEventListener('DOMContentLoaded', function () {
    area = document.getElementById('codeArea'); nums = document.getElementById('lineNums');
    status = document.getElementById('codeStatus'); pj = document.getElementById('projectJson');

    area.addEventListener('input', function () { updateNums(); S.dirty = true; status.textContent = 'edited — Ctrl+Enter to apply'; });
    area.addEventListener('scroll', function () { nums.scrollTop = area.scrollTop; });
    area.addEventListener('keydown', function (e) {
      if (e.key === 'Tab') {
        e.preventDefault();
        var s = area.selectionStart, en = area.selectionEnd;
        area.value = area.value.slice(0, s) + '  ' + area.value.slice(en);
        area.selectionStart = area.selectionEnd = s + 2; updateNums();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); S.applyCode(); }
    });
    document.getElementById('btnApply').onclick = S.applyCode;
    document.getElementById('btnFormat').onclick = function () { area.focus(); };

    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (document.activeElement === area) S.applyCode();
        if (S.dirHandle) S.saveToFolder(); else S.exportProject();
      }
    });

    document.getElementById('btnApplyProject').onclick = function () {
      try {
        var p = JSON.parse(pj.value);
        S.project = p; S.dirty = true;
        S.emit('project-meta-changed', {});
        S.setStatus('project.json applied');
      } catch (e) { S.setStatus('Invalid project.json: ' + e.message); }
    };

    document.getElementById('tabs').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (x) { x.classList.toggle('active', x === b); });
      Array.prototype.forEach.call(document.querySelectorAll('.tabpane'), function (p) { p.classList.toggle('active', p.id === 'tab-' + b.dataset.tab); });
    });
  });
})();
