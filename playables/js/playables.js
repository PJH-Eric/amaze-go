/* ===== playables.js — YouTube Playables SDK bridge =====
 * Playables 環境只透過 ytgame 存檔；本機開啟時使用記憶體 fallback，
 * 不使用任何瀏覽器持久化儲存。語言由 SDK 決定，永不寫入存檔。
 */
window.Playables = (function () {
  'use strict';
  var sdk = function () { return typeof window !== 'undefined' ? window.ytgame : undefined; };
  var inPlayables = function () { var api = sdk(); return !!api && api.IN_PLAYABLES_ENV !== false; };

  var initialized = false, firstFrameSent = false, gameReadySent = false;
  var paused = false, sdkAudioEnabled = true;
  var loadCompleted = false, loadPromise = null;
  var data = {};              // 目前存檔內容（版本化 JSON 的 data 欄位）
  var dirtyBeforeLoad = {};   // loadData 完成前先寫入的鍵，載入後覆蓋
  var memorySave = '';
  var pendingSave = null, saveTimer = 0, saveChain = Promise.resolve();
  var pauseHandlers = [], resumeHandlers = [], audioHandlers = [];

  function call(fn) {
    try { return fn(); } catch (err) { console.warn('Playables SDK call failed', err); return undefined; }
  }
  function emit(list, arg) {
    list.slice().forEach(function (handler) { call(function () { handler(arg); }); });
  }

  function serialize() {
    return JSON.stringify({ version: 1, data: data });
  }
  function parseSave(raw) {
    if (!raw || typeof raw !== 'string') return {};
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return {};
      var inner = (parsed.version === 1 && parsed.data && typeof parsed.data === 'object')
        ? parsed.data : parsed;
      if (!inner || typeof inner !== 'object' || Array.isArray(inner)) return {};
      var clean = {};
      Object.keys(inner).forEach(function (k) {
        if (k !== 'lang' && k !== 'language') clean[k] = inner[k];
      });
      return clean;
    } catch (e) { return {}; }
  }

  function scheduleSave(delay) {
    if (!loadCompleted || pendingSave == null) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { saveTimer = 0; flushSaveData(); }, delay == null ? 250 : delay);
  }
  function queueSave() {
    pendingSave = serialize();
    scheduleSave();
  }
  function flushSaveData() {
    clearTimeout(saveTimer); saveTimer = 0;
    if (!loadCompleted || pendingSave == null) return saveChain;
    var value = pendingSave; pendingSave = null;
    saveChain = saveChain.then(function () {
      if (inPlayables()) {
        return Promise.resolve(sdk().game.saveData(value)).catch(function (err) {
          console.warn('Playables saveData failed', err);
        });
      }
      memorySave = value;
      return undefined;
    });
    return saveChain;
  }

  function init() {
    if (initialized) return;
    initialized = true;
    if (!inPlayables()) return;
    var api = sdk();
    sdkAudioEnabled = call(function () { return api.system.isAudioEnabled(); }) !== false;
    call(function () {
      api.system.onPause(function () {
        if (paused) return;
        paused = true;
        document.body.classList.add('playables-paused');
        emit(pauseHandlers);
        flushSaveData(); // handlers 可能剛 queue 了最新進度，一併 flush
      });
    });
    call(function () {
      api.system.onResume(function () {
        if (!paused) return;
        paused = false;
        document.body.classList.remove('playables-paused');
        emit(resumeHandlers);
      });
    });
    call(function () {
      api.system.onAudioEnabledChange(function (enabled) {
        sdkAudioEnabled = !!enabled;
        emit(audioHandlers, isAudioEnabled());
      });
    });
  }

  function firstFrameReady() {
    if (firstFrameSent) return;
    firstFrameSent = true;
    if (inPlayables()) call(function () { sdk().game.firstFrameReady(); });
  }
  function gameReady() {
    if (gameReadySent) return;
    gameReadySent = true;
    if (inPlayables()) call(function () { sdk().game.gameReady(); });
  }
  function isPaused() { return paused; }
  function isAudioEnabled() { return sdkAudioEnabled && !paused; }
  function getLanguage() {
    if (!inPlayables()) return '';
    var value = call(function () { return sdk().system.getLanguage(); });
    return typeof value === 'string' ? value : '';
  }

  /* 必須完成 loadData 後，saveData 才會送出；解析失敗回預設值。 */
  function load() {
    if (loadPromise) return loadPromise;
    loadPromise = (async function () {
      var raw = '';
      if (inPlayables()) {
        try { raw = await sdk().game.loadData(); }
        catch (err) { console.warn('Playables loadData failed; using defaults', err); raw = ''; }
      } else {
        raw = memorySave;
      }
      data = parseSave(raw);
      var hadDirty = Object.keys(dirtyBeforeLoad).length > 0;
      Object.keys(dirtyBeforeLoad).forEach(function (k) { data[k] = dirtyBeforeLoad[k]; });
      dirtyBeforeLoad = {};
      loadCompleted = true;
      if (hadDirty) queueSave();
      else if (pendingSave != null) scheduleSave(0);
      return data;
    })();
    return loadPromise;
  }

  var store = {
    get: function (key, fallback) {
      var src = loadCompleted ? data : dirtyBeforeLoad;
      return Object.prototype.hasOwnProperty.call(src, key) ? src[key] : fallback;
    },
    set: function (key, value) {
      if (key === 'lang' || key === 'language') return; // 語言不入存檔
      if (!loadCompleted) { dirtyBeforeLoad[key] = value; return; }
      data[key] = value;
      queueSave();
    },
    setMany: function (obj) {
      Object.keys(obj || {}).forEach(function (key) {
        if (key === 'lang' || key === 'language') return;
        if (!loadCompleted) dirtyBeforeLoad[key] = obj[key];
        else data[key] = obj[key];
      });
      if (loadCompleted) queueSave();
    },
  };

  return {
    init: init,
    firstFrameReady: firstFrameReady,
    gameReady: gameReady,
    load: load,
    store: store,
    flush: flushSaveData,
    isPaused: isPaused,
    isAudioEnabled: isAudioEnabled,
    getLanguage: getLanguage,
    onPause: function (fn) { if (fn) pauseHandlers.push(fn); },
    onResume: function (fn) { if (fn) resumeHandlers.push(fn); },
    onAudioEnabledChange: function (fn) { if (fn) audioHandlers.push(fn); },
    _serialize: serialize,
    _parseSave: parseSave,
  };
})();

/* 本 script 放在 body 結尾、其他遊戲 script 之前：主畫面 HTML 已可見。 */
document.body.classList.add('playables-booting');
window.Playables.init();
window.Playables.firstFrameReady();
