/* project-loader.js — shared state, event bus, loading projects from folder / local files */
(function () {
  var S = window.Studio = {
    project: null,        // project.json object
    html: '',             // current video.html source
    voice: { voice: { lang: 'en-US', rate: 0.95, pitch: 0.9 }, cues: [] },
    base: '',             // URL prefix for hosted projects, e.g. "projects/will-of-d/"
    files: {},            // relative path -> blob URL (local audio)
    blobs: {},            // relative path -> Blob/File (for export / save)
    dirHandle: null,      // File System Access folder handle (optional)
    dirty: false,
    _l: {}
  };

  S.on = function (e, fn) { (S._l[e] = S._l[e] || []).push(fn); };
  S.emit = function (e, d) { (S._l[e] || []).forEach(function (fn) { try { fn(d); } catch (err) { console.error(e, err); } }); };
  S.setStatus = function (m) { var el = document.getElementById('status'); if (el) el.textContent = m; };
  S.resolve = function (path) { return S.files[path] || (S.base + path); };

  S.defaultProject = function (id, title) {
    return {
      id: id || 'untitled', title: title || 'Untitled', description: '', duration: 20, fps: 24,
      width: 1920, height: 1080, video: 'video.html', voiceScript: 'voice-script.json',
      scenes: [{ name: 'SCENE 1', start: 0, end: 20 }]
    };
  };

  function getJSON(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(r.status + ' ' + url);
      return r.json();
    });
  }
  function getText(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(r.status + ' ' + url);
      return r.text();
    });
  }

  /* ---- hosted manifest: projects/index.json ---- */
  S.loadManifest = function () {
    return getJSON('projects/index.json').then(function (m) { return m.projects || m; })
      .catch(function () { return []; });
  };

  /* ---- hosted project ---- */
  S.loadProject = function (entry) {
    var base = entry.path.replace(/\/?$/, '/');
    S.setStatus('Loading ' + entry.title + '…');
    return getJSON(base + 'project.json').then(function (p) {
      return Promise.all([
        getText(base + (p.video || 'video.html')),
        getJSON(base + (p.voiceScript || 'voice-script.json')).catch(function () { return { cues: [] }; })
      ]).then(function (r) {
        S.releaseFiles();
        S.base = base; S.dirHandle = null;
        S.project = p; S.html = r[0];
        S.voice = normVoice(r[1]);
        S.dirty = false;
        S.emit('project-loaded', { source: 'host: ' + base });
        S.setStatus('Loaded ' + p.title);
      });
    }).catch(function (e) { S.setStatus('Load failed: ' + e.message); console.error(e); });
  };

  function normVoice(v) {
    v = v || {};
    v.voice = Object.assign({ lang: 'en-US', rate: 0.95, pitch: 0.9 }, v.voice || {});
    v.cues = (v.cues || []).slice().sort(function (a, b) { return a.start - b.start; });
    return v;
  }
  S.normVoice = normVoice;

  S.releaseFiles = function () {
    Object.keys(S.files).forEach(function (k) { try { URL.revokeObjectURL(S.files[k]); } catch (e) {} });
    S.files = {}; S.blobs = {};
  };

  /* ---- raw html pasted/added in editor ---- */
  S.loadHtmlText = function (text, name) {
    var id = (name || 'untitled').replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'untitled';
    S.releaseFiles();
    S.base = ''; S.dirHandle = null;
    S.project = S.defaultProject(id, name ? name.replace(/\.[^.]+$/, '') : 'Untitled');
    S.html = text;
    S.voice = normVoice({ cues: [] });
    S.dirty = true;
    S.emit('project-loaded', { source: 'local html: ' + (name || 'new'), probe: true });
  };

  /* ---- open a real folder (File System Access API, Chromium) ---- */
  function readFile(dir, name) { return dir.getFileHandle(name).then(function (h) { return h.getFile(); }); }
  S.openFolder = function () {
    if (!window.showDirectoryPicker) { S.setStatus('Open Folder needs Chrome/Edge. Use drag-and-drop instead.'); return Promise.resolve(); }
    return window.showDirectoryPicker({ mode: 'readwrite' }).then(function (dir) {
      return readFile(dir, 'project.json').then(function (f) { return f.text(); }).then(function (t) {
        var p = JSON.parse(t);
        return Promise.all([
          readFile(dir, p.video || 'video.html').then(function (f) { return f.text(); }),
          readFile(dir, p.voiceScript || 'voice-script.json').then(function (f) { return f.text(); }).then(JSON.parse).catch(function () { return { cues: [] }; })
        ]).then(function (r) {
          S.releaseFiles();
          S.base = ''; S.dirHandle = dir; S.project = p; S.html = r[0]; S.voice = normVoice(r[1]); S.dirty = false;
          return loadFolderAudio(dir).then(function () {
            S.emit('project-loaded', { source: 'folder: ' + dir.name });
            S.setStatus('Opened folder ' + dir.name + ' (Ctrl+S saves back to it)');
          });
        });
      });
    }).catch(function (e) { if (e && e.name !== 'AbortError') S.setStatus('Open failed: ' + e.message); });
  };

  function loadFolderAudio(dir) {
    var cues = S.voice.cues.filter(function (c) { return c.audio; });
    return cues.reduce(function (chain, c) {
      return chain.then(function () {
        var parts = c.audio.split('/'), cur = Promise.resolve(dir);
        parts.slice(0, -1).forEach(function (p) { cur = cur.then(function (d) { return d.getDirectoryHandle(p); }); });
        return cur.then(function (d) { return d.getFileHandle(parts[parts.length - 1]); })
          .then(function (h) { return h.getFile(); })
          .then(function (f) { S.addAudio(c.audio, f); }).catch(function () {});
      });
    }, Promise.resolve());
  }

  S.addAudio = function (path, blob) {
    if (S.files[path]) try { URL.revokeObjectURL(S.files[path]); } catch (e) {}
    S.files[path] = URL.createObjectURL(blob); S.blobs[path] = blob;
  };

  /* ---- save back to opened folder ---- */
  function writeFile(dir, pathParts, data) {
    var cur = Promise.resolve(dir);
    pathParts.slice(0, -1).forEach(function (p) { cur = cur.then(function (d) { return d.getDirectoryHandle(p, { create: true }); }); });
    return cur.then(function (d) { return d.getFileHandle(pathParts[pathParts.length - 1], { create: true }); })
      .then(function (h) { return h.createWritable(); })
      .then(function (w) { return w.write(data).then(function () { return w.close(); }); });
  }
  S.saveToFolder = function () {
    if (!S.dirHandle) return Promise.resolve(false);
    var p = S.project, d = S.dirHandle;
    var jobs = [
      writeFile(d, ['project.json'], JSON.stringify(p, null, 2)),
      writeFile(d, [p.video || 'video.html'], S.html),
      writeFile(d, [p.voiceScript || 'voice-script.json'], JSON.stringify(S.voice, null, 2))
    ];
    Object.keys(S.blobs).forEach(function (path) { jobs.push(writeFile(d, path.split('/'), S.blobs[path])); });
    return Promise.all(jobs).then(function () { S.dirty = false; S.setStatus('Saved to folder ' + d.name); return true; })
      .catch(function (e) { S.setStatus('Save failed: ' + e.message); return false; });
  };

  /* ---- drag & drop / file inputs ---- */
  S.handleFiles = function (list) {
    Array.prototype.forEach.call(list, function (f) {
      var n = f.name.toLowerCase();
      if (/\.html?$/.test(n)) {
        f.text().then(function (t) {
          if (S.project && S.html && S.project.id !== 'untitled' && confirm('Replace the video of the current project with ' + f.name + '?\n(Cancel = open as a new project)')) {
            S.html = t; S.dirty = true; S.emit('html-replaced', {});
          } else S.loadHtmlText(t, f.name);
        });
      } else if (/\.json$/.test(n)) {
        f.text().then(function (t) {
          try {
            var j = JSON.parse(t);
            if (j.cues) { S.voice = normVoice(j); S.dirty = true; S.emit('voice-changed', {}); S.setStatus('Voice script loaded'); }
            else if (j.video || j.scenes) { S.project = j; S.dirty = true; S.emit('project-meta-changed', {}); S.setStatus('project.json loaded'); }
            else S.setStatus('Unknown JSON shape');
          } catch (e) { S.setStatus('Invalid JSON: ' + e.message); }
        });
      } else if (/^audio\//.test(f.type) || /\.(mp3|wav|ogg|m4a|webm)$/.test(n)) {
        S.emit('audio-dropped', { file: f });
      } else S.setStatus('Unsupported file: ' + f.name);
    });
  };
})();
