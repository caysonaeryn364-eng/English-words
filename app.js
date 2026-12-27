/**
 * 外研词伴 · 山东外研社 2019 新版高中英语背词网站
 * 纯静态分片加载 + 双引擎语音 + 闪卡记忆 + 拼写特训 + 艾宾浩斯复习调度
 */

(() => {
  'use strict';

  // ==================== 常量与配置 ====================
  const STORAGE_PROGRESS_KEY = 'fltrp_vocab_progress_v1';
  const STORAGE_SETTINGS_KEY = 'fltrp_vocab_settings_v1';
  const EBBINGHAUS_INTERVALS = [1, 2, 4, 7, 15]; // 天数间隔
  const DAY_MS = 24 * 60 * 60 * 1000;
  const YOUDAO_TIMEOUT_MS = 3500;

  // 英美拼写等价白名单（教材用英式拼写时友好兼容美式拼写）
  const SPELLING_VARIANTS = {
    organise: ['organize'],
    organisation: ['organization'],
    organised: ['organized'],
    colour: ['color'],
    favourite: ['favorite'],
    behaviour: ['behavior'],
    centre: ['center'],
    realise: ['realize'],
    recognise: ['recognize'],
    apologise: ['apologize'],
    practise: ['practice'],
    programme: ['program'],
    theatre: ['theater'],
    traveller: ['traveler'],
  };

  // ==================== 应用状态 ====================
  const state = {
    manifest: null,
    bookCache: new Map(), // bookId -> Word[]
    wordIndex: new Map(), // wordId -> Word
    activeTab: 'books',
    selectedBookId: 'b1',
    selectedUnit: 1,

    settings: {
      accent: 'uk', // 'uk' | 'us'
      autoPlay: true,
      theme: 'light', // 'light' | 'dark'
      showSyllables: true,
      lastBook: 'b1',
      lastUnit: 1,
    },

    // { [wordId]: { book, unit, stage, nextReviewAt, lastReviewedAt, correctCount, wrongCount, inWrongBook } }
    progress: {},

    // 闪卡会话
    flashcard: {
      label: '必修一 · Unit 1',
      sourceType: 'unit', // 'unit' | 'due'
      rawWords: [],
      queue: [],
      index: 0,
      flipped: false,
      onlyKey: false,
      stats: { good: 0, hard: 0, again: 0 },
    },

    // 拼写会话
    spelling: {
      label: '必修一 · Unit 1',
      sourceType: 'unit', // 'unit' | 'due' | 'wrong'
      mode: 'listen', // 'listen' | 'meaning'
      queue: [],
      index: 0,
      checked: false,
      lastCorrect: false,
      hintType: null, // null | 'edges' | 'syllables'
      totalAttempts: 0,
      correctAttempts: 0,
      wrongInSession: [],
    },

    // 随身磨耳朵状态
    ear: {
      active: false,
      playing: false,
      bookId: null,
      unit: null,
      label: '',
      words: [],
      index: 0,
      repeatTwice: true,
      includeExample: true,
      loopToken: 0,
    },
  };

  // ==================== DOM 引用缓存 ====================
  const $ = (id) => document.getElementById(id);

  const dom = {
    appMain: $('app-main'),
    accentUk: $('accent-uk'),
    accentUs: $('accent-us'),
    autoplayToggle: $('autoplay-toggle'),
    themeToggle: $('theme-toggle'),
    themeIconSun: $('theme-icon-sun'),
    themeIconMoon: $('theme-icon-moon'),
    toast: $('toast'),

    // 选书/选单元
    bookSelector: $('book-selector'),
    booksHeading: $('books-heading'),
    bookHeroSub: $('book-hero-sub'),
    bookMasteredRatio: $('book-mastered-ratio'),
    bookProgressFill: $('book-progress-fill'),
    unitList: $('unit-list'),

    // 闪卡
    fcContextBadge: $('fc-context-badge'),
    fcCounter: $('fc-counter'),
    fcFilterKey: $('fc-filter-key'),
    fcShuffleBtn: $('fc-shuffle-btn'),
    fcProgressFill: $('fc-progress-fill'),
    fcEmpty: $('fc-empty'),
    fcEmptyTitle: $('fc-empty-title'),
    fcEmptyDesc: $('fc-empty-desc'),
    fcGoBooks: $('fc-go-books'),
    fcStage: $('fc-stage'),
    flashcard: $('flashcard'),
    fcKeyBadge: $('fc-key-badge'),
    fcSyllableToggle: $('fc-syllable-toggle'),
    fcWord: $('fc-word'),
    fcSyllables: $('fc-syllables'),
    fcPhonetic: $('fc-phonetic'),
    fcPlayWord: $('fc-play-word'),
    fcAudioSource: $('fc-audio-source'),
    fcBackWord: $('fc-back-word'),
    fcBackPos: $('fc-back-pos'),
    fcBackPlayWord: $('fc-back-play-word'),
    fcMeaning: $('fc-meaning'),
    fcFormsBlock: $('fc-forms-block'),
    fcFormsList: $('fc-forms-list'),
    fcCollocationsBlock: $('fc-collocations-block'),
    fcCollocationsList: $('fc-collocations-list'),
    fcPlaySentence: $('fc-play-sentence'),
    fcExample: $('fc-example'),
    fcExampleCn: $('fc-example-cn'),
    fcMnemonic: $('fc-mnemonic'),
    fcRatingBar: $('fc-rating-bar'),
    fcNextInterval: $('fc-next-interval'),
    fcComplete: $('fc-complete'),
    fcCompleteStats: $('fc-complete-stats'),
    fcToSpelling: $('fc-to-spelling'),
    fcRestart: $('fc-restart'),

    // 拼写
    spContextBadge: $('sp-context-badge'),
    spCounter: $('sp-counter'),
    spAccuracy: $('sp-accuracy'),
    spModeListen: $('sp-mode-listen'),
    spModeMeaning: $('sp-mode-meaning'),
    spProgressFill: $('sp-progress-fill'),
    spEmpty: $('sp-empty'),
    spEmptyTitle: $('sp-empty-title'),
    spEmptyDesc: $('sp-empty-desc'),
    spGoBooks: $('sp-go-books'),
    spStage: $('sp-stage'),
    spPromptListen: $('sp-prompt-listen'),
    spPlayAudio: $('sp-play-audio'),
    spListenPos: $('sp-listen-pos'),
    spPeekMeaning: $('sp-peek-meaning'),
    spListenMeaning: $('sp-listen-meaning'),
    spPromptMeaning: $('sp-prompt-meaning'),
    spMeaningPos: $('sp-meaning-pos'),
    spMeaningAudio: $('sp-meaning-audio'),
    spMeaningText: $('sp-meaning-text'),
    spClozeText: $('sp-cloze-text'),
    spHintEdges: $('sp-hint-edges'),
    spHintSyllables: $('sp-hint-syllables'),
    spHintOutput: $('sp-hint-output'),
    spellingForm: $('spelling-form'),
    spellingInput: $('spelling-input'),
    spSubmitBtn: $('sp-submit-btn'),
    spellingFeedback: $('spelling-feedback'),
    spFeedbackBanner: $('sp-feedback-banner'),
    spDiffTiles: $('sp-diff-tiles'),
    spAnswerWord: $('sp-answer-word'),
    spAnswerSyllables: $('sp-answer-syllables'),
    spAnswerPlay: $('sp-answer-play'),
    spAnswerMeaning: $('sp-answer-meaning'),
    spRetryBtn: $('sp-retry-btn'),
    spNextBtn: $('sp-next-btn'),
    spComplete: $('sp-complete'),
    spCompleteStats: $('sp-complete-stats'),
    spRetryWrong: $('sp-retry-wrong'),
    spRestart: $('sp-restart'),

    // 复习与错词本
    rvDueCount: $('rv-due-count'),
    rvWrongCount: $('rv-wrong-count'),
    rvMasteredCount: $('rv-mastered-count'),
    rvStageBars: $('rv-stage-bars'),
    rvStartDueFc: $('rv-start-due-fc'),
    rvStartDueSp: $('rv-start-due-sp'),
    rvSpellWrong: $('rv-spell-wrong'),
    wrongWordList: $('wrong-word-list'),
    btnExportJson: $('btn-export-json'),
    btnImportJson: $('btn-import-json'),
    importJsonInput: $('import-json-input'),
    btnResetProgress: $('btn-reset-progress'),

    // 随身磨耳朵
    earPlayer: $('ear-player'),
    earTitle: $('ear-title'),
    earClose: $('ear-close'),
    earWord: $('ear-word'),
    earSyllables: $('ear-syllables'),
    earMeaning: $('ear-meaning'),
    earRepeatToggle: $('ear-repeat-toggle'),
    earExampleToggle: $('ear-example-toggle'),
    earIndex: $('ear-index'),
    earPrev: $('ear-prev'),
    earPlayPause: $('ear-play-pause'),
    earIconPause: $('ear-icon-pause'),
    earIconPlay: $('ear-icon-play'),
    earNext: $('ear-next'),

    // 导航徽标
    navReviewBadge: $('nav-review-badge'),
  };

  // ==================== 双引擎音频模块 ====================
  let audioSeq = 0;
  let activeAudioEl = null;

  function stopAllAudio() {
    audioSeq += 1;
    if (activeAudioEl) {
      try {
        activeAudioEl.pause();
        activeAudioEl.src = '';
      } catch (_) {
        // 忽略清理异常
      }
      activeAudioEl = null;
    }
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {
        // 忽略语音停止异常
      }
    }
  }

  function pickSpeechVoice(accent) {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const targetLang = accent === 'uk' ? 'en-GB' : 'en-US';
    return (
      voices.find((v) => v.lang && v.lang.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('en')) ||
      null
    );
  }

  function speakWithSynthesis(text, accent, rate, seq) {
    return new Promise((resolve) => {
      if (seq !== audioSeq || !('speechSynthesis' in window) || !text) {
        resolve({ engine: 'none', cancelled: seq !== audioSeq });
        return;
      }

      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = accent === 'uk' ? 'en-GB' : 'en-US';
        utter.rate = rate;
        const voice = pickSpeechVoice(accent);
        if (voice) utter.voice = voice;

        let settled = false;
        const finish = (engine) => {
          if (settled) return;
          settled = true;
          clearTimeout(fallbackTimer);
          resolve({ engine, cancelled: seq !== audioSeq });
        };

        // 防止部分移动浏览器 speechSynthesis 不触发 onend
        const estMs = Math.max(2500, Math.min(18000, text.length * 140));
        const fallbackTimer = setTimeout(() => finish('tts'), estMs);

        utter.onend = () => finish('tts');
        utter.onerror = () => finish('none');

        window.speechSynthesis.speak(utter);
      } catch (_) {
        resolve({ engine: 'none', cancelled: false });
      }
    });
  }

  function playYoudaoUrl(text, accent, seq) {
    return new Promise((resolve, reject) => {
      if (seq !== audioSeq) {
        resolve({ engine: 'cancelled', cancelled: true });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        reject(new Error('offline'));
        return;
      }

      const type = accent === 'uk' ? 1 : 2;
      const url = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(text)}&type=${type}`;
      const audio = new Audio();
      audio.preload = 'auto';
      audio.src = url;
      activeAudioEl = audio;

      let settled = false;
      const cleanup = () => {
        clearTimeout(timeoutId);
        audio.onended = null;
        audio.onerror = null;
        audio.oncanplaythrough = null;
        audio.onplaying = null;
      };

      const fail = (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (activeAudioEl === audio) activeAudioEl = null;
        reject(err);
      };

      const succeed = () => {
        if (settled) return;
        settled = true;
        cleanup();
        if (activeAudioEl === audio) activeAudioEl = null;
        resolve({ engine: 'youdao', cancelled: seq !== audioSeq });
      };

      const timeoutId = setTimeout(() => {
        try {
          audio.pause();
        } catch (_) {}
        fail(new Error('youdao-timeout'));
      }, YOUDAO_TIMEOUT_MS);

      audio.onplaying = () => {
        // 开始播放后放宽超时，等待正常结束
        clearTimeout(timeoutId);
      };
      audio.onended = () => succeed();
      audio.onerror = () => fail(new Error('youdao-error'));

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise.catch((err) => {
          if (err && err.name === 'NotAllowedError') {
            // 浏览器限制自动播放时不要报错死循环，静默结束
            if (settled) return;
            settled = true;
            cleanup();
            if (activeAudioEl === audio) activeAudioEl = null;
            resolve({ engine: 'blocked', cancelled: false });
          } else {
            fail(err);
          }
        });
      }
    });
  }

  /**
   * 封装单词发音：优先有道在线语音，失败或离线自动降级浏览器 speechSynthesis
   * @param {string} word
   * @param {'uk'|'us'} [accent]
   */
  async function playWordAudio(word, accent = state.settings.accent) {
    const cleanWord = String(word || '').trim();
    if (!cleanWord) return { engine: 'none', cancelled: false };

    stopAllAudio();
    const mySeq = audioSeq;

    try {
      const res = await playYoudaoUrl(cleanWord, accent, mySeq);
      return res;
    } catch (_) {
      if (mySeq !== audioSeq) return { engine: 'cancelled', cancelled: true };
      return speakWithSynthesis(cleanWord, accent, 0.95, mySeq);
    }
  }

  /**
   * 封装例句发音：优先有道语音，失败或离线自动降级浏览器 speechSynthesis
   * @param {string} text
   * @param {'uk'|'us'} [accent]
   */
  async function playSentenceAudio(text, accent = state.settings.accent) {
    const cleanText = String(text || '').trim();
    if (!cleanText) return { engine: 'none', cancelled: false };

    stopAllAudio();
    const mySeq = audioSeq;

    try {
      const res = await playYoudaoUrl(cleanText, accent, mySeq);
      return res;
    } catch (_) {
      if (mySeq !== audioSeq) return { engine: 'cancelled', cancelled: true };
      return speakWithSynthesis(cleanText, accent, 0.92, mySeq);
    }
  }

  // 暴露到全局便于调试与外部调用
  window.playWordAudio = playWordAudio;
  window.playSentenceAudio = playSentenceAudio;

  // 预热部分浏览器语音列表
  if ('speechSynthesis' in window && typeof window.speechSynthesis.onvoiceschanged !== 'undefined') {
    window.speechSynthesis.onvoiceschanged = () => {
      window.speechSynthesis.getVoices();
    };
  }

  // ==================== 工具函数 ====================
  let toastTimer = null;
  function showToast(msg, duration = 2200) {
    dom.toast.textContent = msg;
    dom.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.classList.add('hidden');
    }, duration);
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function shuffleArray(list) {
    const arr = [...list];
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getPhonetic(wordObj) {
    return state.settings.accent === 'uk' ? wordObj.phoneticUK : wordObj.phoneticUS;
  }

  function getBookMeta(bookId) {
    return state.manifest?.books?.find((b) => b.id === bookId) || null;
  }

  function pulseButton(btnEl, promise) {
    if (!btnEl) return promise;
    btnEl.classList.add('playing');
    return Promise.resolve(promise).finally(() => {
      btnEl.classList.remove('playing');
    });
  }

  // ==================== 本地存储与艾宾浩斯调度 ====================
  function loadLocalData() {
    try {
      const rawSettings = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (rawSettings) {
        const parsed = JSON.parse(rawSettings);
        state.settings = { ...state.settings, ...parsed };
      } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        state.settings.theme = 'dark';
      }
    } catch (_) {
      // 使用默认设置
    }

    try {
      const rawProgress = localStorage.getItem(STORAGE_PROGRESS_KEY);
      if (rawProgress) {
        const parsed = JSON.parse(rawProgress);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          state.progress = parsed;
        }
      }
    } catch (_) {
      state.progress = {};
    }

    state.selectedBookId = state.settings.lastBook || 'b1';
    state.selectedUnit = Number(state.settings.lastUnit) || 1;
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(state.settings));
    } catch (_) {}
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_PROGRESS_KEY, JSON.stringify(state.progress));
    } catch (_) {}
    updateReviewBadge();
  }

  function getWordRecord(wordId) {
    return state.progress[wordId] || null;
  }

  function isWordMastered(wordId) {
    const rec = getWordRecord(wordId);
    return Boolean(rec && rec.stage >= 1 && !rec.inWrongBook);
  }

  function getNextGoodDays(wordId) {
    const rec = getWordRecord(wordId);
    const currentStage = rec?.stage || 0;
    const nextStage = Math.min(currentStage + 1, EBBINGHAUS_INTERVALS.length);
    return EBBINGHAUS_INTERVALS[nextStage - 1];
  }

  /**
   * 依据艾宾浩斯遗忘曲线更新词汇记忆调度 (1 / 2 / 4 / 7 / 15 天)
   * @param {object} wordObj
   * @param {'again'|'hard'|'good'} rating
   * @param {{ clearWrongOnGood?: boolean }} [opts]
   */
  function recordWordReview(wordObj, rating, opts = {}) {
    const now = Date.now();
    const prev = state.progress[wordObj.id] || {
      book: wordObj.book,
      unit: wordObj.unit,
      stage: 0,
      nextReviewAt: now,
      lastReviewedAt: null,
      correctCount: 0,
      wrongCount: 0,
      inWrongBook: false,
    };

    const next = {
      ...prev,
      book: wordObj.book,
      unit: wordObj.unit,
      lastReviewedAt: now,
    };

    if (rating === 'again') {
      next.stage = 0;
      next.nextReviewAt = now; // 立即可复习
      next.wrongCount = (prev.wrongCount || 0) + 1;
      next.inWrongBook = true;
    } else if (rating === 'hard') {
      next.stage = 1;
      next.nextReviewAt = now + EBBINGHAUS_INTERVALS[0] * DAY_MS; // 1天后
    } else if (rating === 'good') {
      const nextStage = Math.min((prev.stage || 0) + 1, EBBINGHAUS_INTERVALS.length);
      const intervalDays = EBBINGHAUS_INTERVALS[nextStage - 1];
      next.stage = nextStage;
      next.nextReviewAt = now + intervalDays * DAY_MS;
      next.correctCount = (prev.correctCount || 0) + 1;
      if (opts.clearWrongOnGood) {
        next.inWrongBook = false;
      }
    }

    state.progress[wordObj.id] = next;
    saveProgress();
    return next;
  }

  function getDueWordIds() {
    const now = Date.now();
    const ids = [];
    for (const [id, rec] of Object.entries(state.progress)) {
      if (!rec || !state.wordIndex.has(id)) continue;
      if (rec.inWrongBook || (rec.nextReviewAt && rec.nextReviewAt <= now)) {
        ids.push(id);
      }
    }
    return ids;
  }

  function getWrongWordIds() {
    const ids = [];
    for (const [id, rec] of Object.entries(state.progress)) {
      if (rec && rec.inWrongBook && state.wordIndex.has(id)) {
        ids.push(id);
      }
    }
    ids.sort((a, b) => (state.progress[b]?.wrongCount || 0) - (state.progress[a]?.wrongCount || 0));
    return ids;
  }

  function updateReviewBadge() {
    const dueCount = getDueWordIds().length;
    if (dueCount > 0) {
      dom.navReviewBadge.textContent = dueCount > 99 ? '99+' : String(dueCount);
      dom.navReviewBadge.classList.remove('hidden');
    } else {
      dom.navReviewBadge.classList.add('hidden');
    }
  }

  // ==================== 分片懒加载数据模块 ====================
  async function loadManifest() {
    const resp = await fetch('data/manifest.json', { cache: 'no-cache' });
    if (!resp.ok) throw new Error(`加载教材清单失败 (${resp.status})`);
    state.manifest = await resp.json();
    return state.manifest;
  }

  async function loadBookData(bookId) {
    if (state.bookCache.has(bookId)) {
      return state.bookCache.get(bookId);
    }
    const meta = getBookMeta(bookId);
    if (!meta) return [];

    const resp = await fetch(meta.dataFile, { cache: 'no-cache' });
    if (!resp.ok) throw new Error(`加载分片 ${meta.dataFile} 失败 (${resp.status})`);
    const payload = await resp.json();
    const words = Array.isArray(payload.words) ? payload.words : [];

    state.bookCache.set(bookId, words);
    words.forEach((w) => state.wordIndex.set(w.id, w));
    return words;
  }

  async function ensureBooksWithProgressLoaded() {
    const bookIds = new Set();
    for (const rec of Object.values(state.progress)) {
      if (rec && rec.book) bookIds.add(rec.book);
    }
    await Promise.all([...bookIds].map((id) => loadBookData(id).catch(() => [])));
  }

  function getUnitWords(bookId, unitNum) {
    const words = state.bookCache.get(bookId) || [];
    return words.filter((w) => w.unit === unitNum);
  }

  // ==================== 主题与顶部控制 ====================
  function applyTheme() {
    const isDark = state.settings.theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    dom.themeIconSun.classList.toggle('hidden', isDark);
    dom.themeIconMoon.classList.toggle('hidden', !isDark);
  }

  function applyHeaderControls() {
    const isUk = state.settings.accent === 'uk';
    dom.accentUk.classList.toggle('active', isUk);
    dom.accentUs.classList.toggle('active', !isUk);

    dom.autoplayToggle.classList.toggle('active', state.settings.autoPlay);
    dom.autoplayToggle.setAttribute('aria-pressed', String(state.settings.autoPlay));
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.view').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${tabName}`);
    });
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    if (tabName === 'books') {
      renderUnitsView();
    } else if (tabName === 'flashcard') {
      renderFlashcard();
    } else if (tabName === 'spelling') {
      renderSpelling();
    } else if (tabName === 'review') {
      renderReviewView();
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // ==================== 页面 1：选书 / 选单元 ====================
  function renderBookSelector() {
    if (!state.manifest) return;
    dom.bookSelector.innerHTML = state.manifest.books
      .map((book) => {
        const isActive = book.id === state.selectedBookId;
        return `
          <button type="button" class="book-tab-btn ${isActive ? 'active' : ''}" role="tab" aria-selected="${isActive}" data-book="${escapeHtml(book.id)}">
            <span>${escapeHtml(book.shortTitle)}</span>
          </button>
        `;
      })
      .join('');
  }

  async function selectBook(bookId) {
    state.selectedBookId = bookId;
    state.settings.lastBook = bookId;
    saveSettings();
    renderBookSelector();

    dom.unitList.innerHTML = '<div class="wrong-empty">正在按册懒加载词库…</div>';
    try {
      await loadBookData(bookId);
    } catch (err) {
      showToast('词库加载失败，请检查网络');
    }
    renderUnitsView();
  }

  function renderUnitsView() {
    const bookMeta = getBookMeta(state.selectedBookId);
    if (!bookMeta) return;

    const bookWords = state.bookCache.get(bookMeta.id) || [];
    const totalWords = bookWords.length;
    const masteredWords = bookWords.filter((w) => isWordMastered(w.id)).length;
    const bookPct = totalWords > 0 ? Math.round((masteredWords / totalWords) * 100) : 0;

    dom.booksHeading.textContent = bookMeta.title;
    dom.bookHeroSub.textContent = `${bookMeta.subtitle} · 6 个单元 · 已录入 ${totalWords} 词`;
    dom.bookMasteredRatio.textContent = `${masteredWords} / ${totalWords}`;
    dom.bookProgressFill.style.width = `${bookPct}%`;

    dom.unitList.innerHTML = bookMeta.units
      .map((u) => {
        const words = bookWords.filter((w) => w.unit === u.unit);
        const count = words.length;
        const mastered = words.filter((w) => isWordMastered(w.id)).length;
        const pct = count > 0 ? Math.round((mastered / count) * 100) : 0;
        const isEarHere = state.ear.active && state.ear.bookId === bookMeta.id && state.ear.unit === u.unit;

        return `
          <article class="unit-card ${count === 0 ? 'is-empty' : ''} ${isEarHere ? 'is-playing' : ''}">
            <div class="unit-card-head">
              <div>
                <div class="unit-label-row">
                  <span class="unit-num-badge">Unit ${u.unit}</span>
                  <span class="unit-cn-title">${escapeHtml(u.titleCn || '')}</span>
                </div>
                <h3 class="unit-en-title">${escapeHtml(u.title)}</h3>
              </div>
              <span class="unit-count-pill">${count > 0 ? `${count} 词` : '待录入'}</span>
            </div>

            <div class="unit-progress-row">
              <div class="progress-track">
                <div class="progress-fill" style="width: ${pct}%"></div>
              </div>
              <span class="unit-progress-text">掌握 ${mastered}/${count} (${pct}%)</span>
            </div>

            <div class="unit-actions">
              <button type="button" class="unit-btn unit-btn-primary" data-action="fc" data-book="${escapeHtml(bookMeta.id)}" data-unit="${u.unit}" ${count === 0 ? 'disabled' : ''}>
                闪卡记忆
              </button>
              <button type="button" class="unit-btn unit-btn-secondary" data-action="sp" data-book="${escapeHtml(bookMeta.id)}" data-unit="${u.unit}" ${count === 0 ? 'disabled' : ''}>
                拼写特训
              </button>
              <button type="button" class="unit-btn unit-btn-ear ${isEarHere ? 'playing' : ''}" data-action="ear" data-book="${escapeHtml(bookMeta.id)}" data-unit="${u.unit}" ${count === 0 ? 'disabled' : ''} title="随身磨耳朵循环连播">
                ${isEarHere ? '● 连播中' : '🎧 磨耳朵'}
              </button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  // ==================== 页面 2：闪卡记忆 ====================
  function startFlashcardSession(words, label, sourceType = 'unit') {
    state.flashcard.label = label;
    state.flashcard.sourceType = sourceType;
    state.flashcard.rawWords = [...words];
    state.flashcard.onlyKey = false;
    dom.fcFilterKey.classList.remove('active');
    dom.fcFilterKey.setAttribute('aria-pressed', 'false');
    resetFlashcardQueue(false);
    switchTab('flashcard');
  }

  function resetFlashcardQueue(shouldShuffle = false) {
    let list = state.flashcard.onlyKey
      ? state.flashcard.rawWords.filter((w) => w.isKey)
      : [...state.flashcard.rawWords];
    if (shouldShuffle) list = shuffleArray(list);

    state.flashcard.queue = list;
    state.flashcard.index = 0;
    state.flashcard.flipped = false;
    state.flashcard.stats = { good: 0, hard: 0, again: 0 };
  }

  function renderFlashcard() {
    const fc = state.flashcard;
    dom.fcContextBadge.textContent = fc.label;

    if (!fc.queue.length) {
      dom.fcCounter.textContent = '0 / 0';
      dom.fcProgressFill.style.width = '0%';
      dom.fcStage.classList.add('hidden');
      dom.fcComplete.classList.add('hidden');
      dom.fcEmpty.classList.remove('hidden');
      dom.fcEmptyTitle.textContent = fc.onlyKey ? '当前范围没有标注“高频重点”的词' : '当前单元暂无词条';
      dom.fcEmptyDesc.textContent = fc.onlyKey
        ? '点击右上角「仅重点」可切换回全部词汇。'
        : '请前往「选书单元」选择已录入词库的单元开始学习。';
      return;
    }

    dom.fcEmpty.classList.add('hidden');

    if (fc.index >= fc.queue.length) {
      dom.fcCounter.textContent = `${fc.queue.length} / ${fc.queue.length}`;
      dom.fcProgressFill.style.width = '100%';
      dom.fcStage.classList.add('hidden');
      dom.fcComplete.classList.remove('hidden');
      const { good, hard, again } = fc.stats;
      dom.fcCompleteStats.textContent = `本轮共完成 ${fc.queue.length} 词：认识 ${good} 词 · 模糊 ${hard} 词 · 不认识 ${again} 词。`;
      return;
    }

    dom.fcComplete.classList.add('hidden');
    dom.fcStage.classList.remove('hidden');

    const item = fc.queue[fc.index];
    dom.fcCounter.textContent = `${fc.index + 1} / ${fc.queue.length}`;
    dom.fcProgressFill.style.width = `${Math.round((fc.index / fc.queue.length) * 100)}%`;

    dom.flashcard.classList.toggle('flipped', fc.flipped);
    dom.fcKeyBadge.classList.toggle('hidden', !item.isKey);

    // 正面内容
    dom.fcWord.textContent = item.word;
    dom.fcSyllables.textContent = item.syllables;
    dom.fcSyllables.classList.toggle('masked', !state.settings.showSyllables);
    dom.fcSyllableToggle.classList.toggle('active', state.settings.showSyllables);
    dom.fcSyllableToggle.setAttribute('aria-pressed', String(state.settings.showSyllables));

    const accentLabel = state.settings.accent === 'uk' ? '英' : '美';
    dom.fcPhonetic.textContent = `${accentLabel} ${getPhonetic(item)}`;
    dom.fcAudioSource.textContent = '';

    // 背面内容
    dom.fcBackWord.textContent = item.word;
    dom.fcBackPos.textContent = item.pos;
    dom.fcMeaning.textContent = item.meaning;

    if (item.forms && item.forms.length > 0) {
      dom.fcFormsBlock.classList.remove('hidden');
      dom.fcFormsList.innerHTML = item.forms.map((f) => `<li>${escapeHtml(f)}</li>`).join('');
    } else {
      dom.fcFormsBlock.classList.add('hidden');
    }

    if (item.collocations && item.collocations.length > 0) {
      dom.fcCollocationsBlock.classList.remove('hidden');
      dom.fcCollocationsList.innerHTML = item.collocations.map((c) => `<li>${escapeHtml(c)}</li>`).join('');
    } else {
      dom.fcCollocationsBlock.classList.add('hidden');
    }

    dom.fcExample.textContent = item.example;
    dom.fcExampleCn.textContent = item.exampleCn;
    dom.fcMnemonic.textContent = item.mnemonic;

    // 动态展示「认识」对应的艾宾浩斯下一次复习间隔
    const nextDays = getNextGoodDays(item.id);
    dom.fcNextInterval.textContent = `${nextDays} 天后复习`;

    // 自动发音（未开启磨耳朵时）
    if (state.settings.autoPlay && !fc.flipped && !state.ear.playing && state.activeTab === 'flashcard') {
      triggerFlashcardWordAudio(item.word);
    }
  }

  function triggerFlashcardWordAudio(word) {
    pulseButton(dom.fcPlayWord, playWordAudio(word, state.settings.accent)).then((res) => {
      if (!res || res.cancelled || state.activeTab !== 'flashcard') return;
      if (res.engine === 'youdao') {
        dom.fcAudioSource.textContent = '有道在线语音';
      } else if (res.engine === 'tts') {
        dom.fcAudioSource.textContent = '离线降级：浏览器合成语音';
      } else if (res.engine === 'blocked') {
        dom.fcAudioSource.textContent = '点击喇叭按钮播放读音';
      }
    });
  }

  function handleFlashcardRate(rating) {
    const fc = state.flashcard;
    if (fc.index >= fc.queue.length) return;
    const item = fc.queue[fc.index];

    recordWordReview(item, rating);
    fc.stats[rating] += 1;

    if (rating === 'again') {
      showToast(`「${item.word}」已收录至错词本`);
    }

    fc.index += 1;
    fc.flipped = false;
    renderFlashcard();
  }

  // ==================== 页面 3：拼写特训 ====================
  function startSpellingSession(words, label, sourceType = 'unit') {
    state.spelling.label = label;
    state.spelling.sourceType = sourceType;
    state.spelling.queue = [...words];
    state.spelling.index = 0;
    state.spelling.checked = false;
    state.spelling.lastCorrect = false;
    state.spelling.hintType = null;
    state.spelling.totalAttempts = 0;
    state.spelling.correctAttempts = 0;
    state.spelling.wrongInSession = [];
    switchTab('spelling');
  }

  function buildClozeSentence(example, word) {
    if (!example || !word) return '';
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // 匹配词根常见变形（如 breathe -> breathed, challenge -> challenges）
    const stem = word.length > 4 ? escaped.slice(0, -1) : escaped;
    const regex = new RegExp(`\\b${stem}[a-z]*\\b`, 'gi');
    if (regex.test(example)) {
      return example.replace(regex, ' ________ ');
    }
    return example;
  }

  function buildEdgesHint(word) {
    if (!word) return '';
    if (word.length <= 2) return `${word[0]} _ (${word.length} 字母)`;
    const middle = '_ '.repeat(word.length - 2).trim();
    return `${word[0]} ${middle} ${word[word.length - 1]}  （共 ${word.length} 字母）`;
  }

  function buildSyllableHint(wordObj) {
    const parts = wordObj.syllables.split(/[·•]/).filter(Boolean);
    return `音节拆分（${parts.length} 音节）：${parts.join(' · ')}`;
  }

  /**
   * 基于编辑距离回溯的逐字母比对，准确标注正确(match) / 错误多余(wrong) / 漏写(missing)
   */
  function computeLetterDiff(rawInput, rawTarget) {
    const a = rawInput.toLowerCase();
    const b = rawTarget.toLowerCase();
    const m = a.length;
    const n = b.length;

    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i += 1) dp[i][0] = i;
    for (let j = 0; j <= n; j += 1) dp[0][j] = j;

    for (let i = 1; i <= m; i += 1) {
      for (let j = 1; j <= n; j += 1) {
        if (a[i - 1] === b[j - 1]) {
          dp[i][j] = dp[i - 1][j - 1];
        } else {
          dp[i][j] = 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
        }
      }
    }

    const tiles = [];
    let i = m;
    let j = n;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
        tiles.push({ char: b[j - 1], type: 'match' });
        i -= 1;
        j -= 1;
      } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
        // 拼错字母：先显示错字母(红)，紧接显示正确字母(漏/纠)
        tiles.push({ char: b[j - 1], type: 'missing', title: `应为 ${b[j - 1]}` });
        tiles.push({ char: a[i - 1], type: 'wrong', title: `误写为 ${a[i - 1]}` });
        i -= 1;
        j -= 1;
      } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
        tiles.push({ char: a[i - 1], type: 'wrong', title: `多余字母 ${a[i - 1]}` });
        i -= 1;
      } else {
        tiles.push({ char: b[j - 1], type: 'missing', title: `漏写字母 ${b[j - 1]}` });
        j -= 1;
      }
    }

    return tiles.reverse();
  }

  function isSpellingMatch(input, target) {
    const cleanIn = input.trim().toLowerCase();
    const cleanTarget = target.trim().toLowerCase();
    if (cleanIn === cleanTarget) return { ok: true, isVariant: false };
    const variants = SPELLING_VARIANTS[cleanTarget] || [];
    if (variants.includes(cleanIn)) return { ok: true, isVariant: true };
    return { ok: false, isVariant: false };
  }

  function renderSpelling() {
    const sp = state.spelling;
    dom.spContextBadge.textContent = sp.label;

    dom.spModeListen.classList.toggle('active', sp.mode === 'listen');
    dom.spModeListen.setAttribute('aria-selected', String(sp.mode === 'listen'));
    dom.spModeMeaning.classList.toggle('active', sp.mode === 'meaning');
    dom.spModeMeaning.setAttribute('aria-selected', String(sp.mode === 'meaning'));

    if (sp.totalAttempts > 0) {
      const acc = Math.round((sp.correctAttempts / sp.totalAttempts) * 100);
      dom.spAccuracy.textContent = `正确率 ${acc}%`;
    } else {
      dom.spAccuracy.textContent = '正确率 --';
    }

    if (!sp.queue.length) {
      dom.spCounter.textContent = '0 / 0';
      dom.spProgressFill.style.width = '0%';
      dom.spStage.classList.add('hidden');
      dom.spComplete.classList.add('hidden');
      dom.spEmpty.classList.remove('hidden');
      return;
    }

    dom.spEmpty.classList.add('hidden');

    if (sp.index >= sp.queue.length) {
      dom.spCounter.textContent = `${sp.queue.length} / ${sp.queue.length}`;
      dom.spProgressFill.style.width = '100%';
      dom.spStage.classList.add('hidden');
      dom.spComplete.classList.remove('hidden');
      const acc = sp.totalAttempts > 0 ? Math.round((sp.correctAttempts / sp.totalAttempts) * 100) : 100;
      dom.spCompleteStats.textContent = `共完成 ${sp.queue.length} 词，提交正确率 ${acc}%，本轮错词 ${sp.wrongInSession.length} 个。`;
      dom.spRetryWrong.classList.toggle('hidden', sp.wrongInSession.length === 0);
      return;
    }

    dom.spComplete.classList.add('hidden');
    dom.spStage.classList.remove('hidden');

    const item = sp.queue[sp.index];
    dom.spCounter.textContent = `${sp.index + 1} / ${sp.queue.length}`;
    dom.spProgressFill.style.width = `${Math.round((sp.index / sp.queue.length) * 100)}%`;

    // 切换听音 / 看义模式提示区
    const isListen = sp.mode === 'listen';
    dom.spPromptListen.classList.toggle('hidden', !isListen);
    dom.spPromptMeaning.classList.toggle('hidden', isListen);

    if (isListen) {
      dom.spListenPos.textContent = item.pos;
      dom.spListenMeaning.textContent = item.meaning;
      dom.spListenMeaning.classList.add('hidden');
      dom.spPeekMeaning.textContent = '查看中文释义';
    } else {
      dom.spMeaningPos.textContent = item.pos;
      dom.spMeaningText.textContent = item.meaning;
      dom.spClozeText.textContent = buildClozeSentence(item.example, item.word);
    }

    // 重置提示与输入区
    sp.hintType = null;
    dom.spHintEdges.classList.remove('active');
    dom.spHintSyllables.classList.remove('active');
    dom.spHintOutput.classList.add('hidden');
    dom.spHintOutput.textContent = '';

    sp.checked = false;
    dom.spellingInput.value = '';
    dom.spellingInput.classList.remove('is-correct', 'is-wrong');
    dom.spellingInput.readOnly = false;
    dom.spSubmitBtn.textContent = '提交';
    dom.spellingFeedback.classList.add('hidden');

    // 自动播放（听音拼写模式下优先播报，或开启自动发音时）
    if (state.activeTab === 'spelling' && !state.ear.playing && (isListen || state.settings.autoPlay)) {
      pulseButton(dom.spPlayAudio, playWordAudio(item.word, state.settings.accent));
    }

    // 轻微延迟聚焦，避免移动端切页卡顿
    setTimeout(() => {
      if (state.activeTab === 'spelling' && !sp.checked) {
        dom.spellingInput.focus({ preventScroll: true });
      }
    }, 80);
  }

  function submitSpellingCheck() {
    const sp = state.spelling;
    if (sp.index >= sp.queue.length) return;

    // 已经检查过时，再次回车直接进入下一题
    if (sp.checked) {
      advanceSpelling();
      return;
    }

    const item = sp.queue[sp.index];
    const userText = dom.spellingInput.value.trim();
    if (!userText) {
      showToast('请先输入单词拼写，或点击上方提示按钮');
      dom.spellingInput.focus();
      return;
    }

    const matchRes = isSpellingMatch(userText, item.word);
    sp.checked = true;
    sp.lastCorrect = matchRes.ok;
    sp.totalAttempts += 1;

    dom.spellingInput.readOnly = true;
    dom.spSubmitBtn.textContent = '下一题';

    if (matchRes.ok) {
      sp.correctAttempts += 1;
      dom.spellingInput.classList.add('is-correct');
      const wasWrong = Boolean(getWordRecord(item.id)?.inWrongBook);
      recordWordReview(item, 'good', { clearWrongOnGood: true });

      dom.spFeedbackBanner.className = 'sp-feedback-banner ok';
      dom.spFeedbackBanner.textContent = matchRes.isVariant
        ? `✓ 拼写正确！（外研社教材采用英式拼写 ${item.word}）`
        : wasWrong
          ? '✓ 拼写完全正确！已自动移出错词本'
          : '✓ 拼写完全正确！继续保持';
      dom.spRetryBtn.classList.add('hidden');
    } else {
      dom.spellingInput.classList.add('is-wrong');
      recordWordReview(item, 'again');
      if (!sp.wrongInSession.some((w) => w.id === item.id)) {
        sp.wrongInSession.push(item);
      }

      dom.spFeedbackBanner.className = 'sp-feedback-banner err';
      dom.spFeedbackBanner.textContent = '✕ 拼写有误（绿=正确，红划=错/多余，橙框=漏写），已加入错词本';
      dom.spRetryBtn.classList.remove('hidden');
    }

    // 渲染逐字母绿/红比对
    const diffTarget = matchRes.ok && matchRes.isVariant ? userText : item.word;
    const tiles = computeLetterDiff(userText, diffTarget);
    dom.spDiffTiles.innerHTML = tiles
      .map(
        (t) =>
          `<span class="diff-tile ${t.type}" ${t.title ? `title="${escapeHtml(t.title)}"` : ''}>${escapeHtml(t.char)}</span>`
      )
      .join('');

    dom.spAnswerWord.textContent = item.word;
    dom.spAnswerSyllables.textContent = `${item.syllables}  ${getPhonetic(item)}`;
    dom.spAnswerMeaning.textContent = `${item.pos} ${item.meaning}`;
    dom.spellingFeedback.classList.remove('hidden');
    requestAnimationFrame(() => {
      dom.spNextBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    const acc = Math.round((sp.correctAttempts / sp.totalAttempts) * 100);
    dom.spAccuracy.textContent = `正确率 ${acc}%`;

    if (state.settings.autoPlay && !state.ear.playing) {
      playWordAudio(item.word, state.settings.accent);
    }
  }

  function retryCurrentSpelling() {
    const sp = state.spelling;
    sp.checked = false;
    dom.spellingInput.value = '';
    dom.spellingInput.readOnly = false;
    dom.spellingInput.classList.remove('is-correct', 'is-wrong');
    dom.spSubmitBtn.textContent = '提交';
    dom.spellingFeedback.classList.add('hidden');
    dom.spellingInput.focus();
  }

  function advanceSpelling() {
    state.spelling.index += 1;
    renderSpelling();
  }

  // ==================== 页面 4：复习与错词本 ====================
  function renderReviewView() {
    const dueIds = getDueWordIds();
    const wrongIds = getWrongWordIds();
    const allRecords = Object.entries(state.progress).filter(([id]) => state.wordIndex.has(id));
    const masteredCount = allRecords.filter(([id]) => isWordMastered(id)).length;

    dom.rvDueCount.textContent = String(dueIds.length);
    dom.rvWrongCount.textContent = String(wrongIds.length);
    dom.rvMasteredCount.textContent = String(masteredCount);

    // 艾宾浩斯 5 阶段柱状分布
    const stageCounts = [0, 0, 0, 0, 0];
    allRecords.forEach(([, rec]) => {
      if (rec.stage >= 1 && rec.stage <= 5) {
        stageCounts[rec.stage - 1] += 1;
      }
    });
    const maxStageCount = Math.max(1, ...stageCounts);

    dom.rvStageBars.innerHTML = EBBINGHAUS_INTERVALS.map((days, idx) => {
      const count = stageCounts[idx];
      const pct = Math.round((count / maxStageCount) * 100);
      return `
        <div class="eb-stage">
          <span class="eb-stage-count">${count}</span>
          <div class="eb-stage-bar"><div class="eb-stage-bar-fill" style="width:${count > 0 ? Math.max(18, pct) : 0}%"></div></div>
          <span class="eb-stage-label">${days}天</span>
        </div>
      `;
    }).join('');

    dom.rvStartDueFc.disabled = dueIds.length === 0;
    dom.rvStartDueSp.disabled = dueIds.length === 0;
    dom.rvSpellWrong.disabled = wrongIds.length === 0;

    if (wrongIds.length === 0) {
      dom.wrongWordList.innerHTML = '<div class="wrong-empty">暂无错词，太棒了！遇到生词选“不认识”或拼错时会自动收录到这里。</div>';
      return;
    }

    dom.wrongWordList.innerHTML = wrongIds
      .map((id) => {
        const w = state.wordIndex.get(id);
        const rec = state.progress[id];
        return `
          <div class="wrong-word-item">
            <div class="wrong-word-info">
              <div class="wrong-word-top">
                <span class="wrong-word-en">${escapeHtml(w.word)}</span>
                <span class="wrong-word-phonetic">${escapeHtml(getPhonetic(w))}</span>
                <span class="wrong-count-tag">错 ${rec?.wrongCount || 1} 次</span>
              </div>
              <p class="wrong-word-cn">${escapeHtml(w.pos)} ${escapeHtml(w.meaning)}</p>
            </div>
            <div class="wrong-word-actions">
              <button type="button" class="audio-mini-btn" data-wrong-play="${escapeHtml(w.word)}" aria-label="朗读 ${escapeHtml(w.word)}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
              </button>
              <button type="button" class="remove-wrong-btn" data-wrong-remove="${escapeHtml(w.id)}">移出</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function exportProgressJson() {
    const payload = {
      app: 'fltrp-vocab-2019',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: state.settings,
      progress: state.progress,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `waiyan-vocab-progress-${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('学习进度 JSON 已导出');
  }

  async function importProgressJson(file) {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object' || typeof data.progress !== 'object' || Array.isArray(data.progress)) {
        throw new Error('JSON 格式不合法，缺少 progress 字段');
      }

      // 合并导入记录
      state.progress = { ...state.progress, ...data.progress };
      if (data.settings && typeof data.settings === 'object') {
        state.settings = { ...state.settings, ...data.settings };
      }

      saveSettings();
      saveProgress();
      applyTheme();
      applyHeaderControls();
      await ensureBooksWithProgressLoaded();
      renderReviewView();
      renderUnitsView();
      showToast(`导入成功，当前共 ${Object.keys(state.progress).length} 条学习记录`);
    } catch (err) {
      showToast(`导入失败：${err.message || '文件解析异常'}`, 3000);
    }
  }

  // ==================== 随身磨耳朵（循环连播） ====================
  function renderEarPlayer() {
    const ear = state.ear;
    dom.earPlayer.classList.toggle('hidden', !ear.active);
    dom.appMain.classList.toggle('has-ear-player', ear.active);

    if (!ear.active || !ear.words.length) return;

    const current = ear.words[ear.index];
    dom.earPlayer.classList.toggle('paused', !ear.playing);
    dom.earTitle.textContent = `随身磨耳朵 · ${ear.label}（循环连播）`;
    dom.earWord.textContent = current.word;
    dom.earSyllables.textContent = current.syllables;
    dom.earMeaning.textContent = `${current.pos} ${current.meaning}`;
    dom.earIndex.textContent = `${ear.index + 1}/${ear.words.length}`;

    dom.earRepeatToggle.textContent = ear.repeatTwice ? '读2遍' : '读1遍';
    dom.earRepeatToggle.classList.toggle('active', ear.repeatTwice);
    dom.earExampleToggle.classList.toggle('active', ear.includeExample);
    dom.earExampleToggle.setAttribute('aria-pressed', String(ear.includeExample));

    dom.earIconPause.classList.toggle('hidden', !ear.playing);
    dom.earIconPlay.classList.toggle('hidden', ear.playing);
  }

  async function runEarLoop(token) {
    const ear = state.ear;
    while (ear.active && ear.playing && ear.loopToken === token && ear.words.length > 0) {
      const current = ear.words[ear.index];
      renderEarPlayer();

      const repeats = ear.repeatTwice ? 2 : 1;
      for (let r = 0; r < repeats; r += 1) {
        if (!ear.active || !ear.playing || ear.loopToken !== token) return;
        await playWordAudio(current.word, state.settings.accent);
        if (!ear.active || !ear.playing || ear.loopToken !== token) return;
        await sleep(650);
      }

      if (ear.includeExample && current.example) {
        if (!ear.active || !ear.playing || ear.loopToken !== token) return;
        await playSentenceAudio(current.example, state.settings.accent);
        if (!ear.active || !ear.playing || ear.loopToken !== token) return;
      }

      await sleep(1100);
      if (!ear.active || !ear.playing || ear.loopToken !== token) return;
      ear.index = (ear.index + 1) % ear.words.length;
    }
  }

  function startEarPlayer(bookId, unitNum, words, label) {
    if (!words.length) return;
    stopAllAudio();
    state.ear.active = true;
    state.ear.playing = true;
    state.ear.bookId = bookId;
    state.ear.unit = unitNum;
    state.ear.label = label;
    state.ear.words = [...words];
    state.ear.index = 0;
    state.ear.loopToken += 1;

    renderEarPlayer();
    renderUnitsView();
    runEarLoop(state.ear.loopToken);
  }

  function toggleEarPlayPause() {
    if (!state.ear.active) return;
    if (state.ear.playing) {
      state.ear.playing = false;
      state.ear.loopToken += 1;
      stopAllAudio();
      renderEarPlayer();
    } else {
      state.ear.playing = true;
      state.ear.loopToken += 1;
      renderEarPlayer();
      runEarLoop(state.ear.loopToken);
    }
  }

  function stepEarWord(delta) {
    if (!state.ear.active || !state.ear.words.length) return;
    const len = state.ear.words.length;
    state.ear.index = (state.ear.index + delta + len) % len;
    state.ear.loopToken += 1;
    stopAllAudio();
    renderEarPlayer();
    if (state.ear.playing) {
      runEarLoop(state.ear.loopToken);
    }
  }

  function closeEarPlayer() {
    state.ear.active = false;
    state.ear.playing = false;
    state.ear.loopToken += 1;
    stopAllAudio();
    renderEarPlayer();
    renderUnitsView();
  }

  // ==================== 事件绑定 ====================
  function bindEvents() {
    // 顶部口音切换
    [dom.accentUk, dom.accentUs].forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextAccent = btn.dataset.accent;
        if (state.settings.accent === nextAccent) return;
        state.settings.accent = nextAccent;
        saveSettings();
        applyHeaderControls();
        showToast(nextAccent === 'uk' ? '已切换为英式发音 (UK)' : '已切换为美式发音 (US)');
        if (state.activeTab === 'flashcard') renderFlashcard();
        if (state.activeTab === 'review') renderReviewView();
      });
    });

    // 自动发音开关
    dom.autoplayToggle.addEventListener('click', () => {
      state.settings.autoPlay = !state.settings.autoPlay;
      saveSettings();
      applyHeaderControls();
      showToast(state.settings.autoPlay ? '自动发音已开启' : '自动发音已关闭');
    });

    // 暗黑模式切换
    dom.themeToggle.addEventListener('click', () => {
      state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
      saveSettings();
      applyTheme();
      showToast(state.settings.theme === 'dark' ? '已切换深夜护眼模式' : '已切换清新浅色模式');
    });

    // 底部 4 大 Tab 导航
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchTab(btn.dataset.tab);
      });
    });

    // 选书条
    dom.bookSelector.addEventListener('click', (e) => {
      const btn = e.target.closest('.book-tab-btn');
      if (!btn) return;
      selectBook(btn.dataset.book);
    });

    // 单元操作按钮（事件委托）
    dom.unitList.addEventListener('click', (e) => {
      const btn = e.target.closest('.unit-btn');
      if (!btn || btn.disabled) return;

      const bookId = btn.dataset.book;
      const unitNum = Number(btn.dataset.unit);
      const action = btn.dataset.action;
      const bookMeta = getBookMeta(bookId);
      const words = getUnitWords(bookId, unitNum);
      if (!words.length) return;

      const label = `${bookMeta?.shortTitle || bookId} · Unit ${unitNum}`;
      state.selectedUnit = unitNum;
      state.settings.lastBook = bookId;
      state.settings.lastUnit = unitNum;
      saveSettings();

      if (action === 'fc') {
        startFlashcardSession(words, label, 'unit');
      } else if (action === 'sp') {
        startSpellingSession(words, label, 'unit');
      } else if (action === 'ear') {
        if (state.ear.active && state.ear.bookId === bookId && state.ear.unit === unitNum) {
          toggleEarPlayPause();
        } else {
          startEarPlayer(bookId, unitNum, words, label);
        }
      }
    });

    // 闪卡交互
    dom.flashcard.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      state.flashcard.flipped = !state.flashcard.flipped;
      dom.flashcard.classList.toggle('flipped', state.flashcard.flipped);
    });

    dom.flashcard.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        state.flashcard.flipped = !state.flashcard.flipped;
        dom.flashcard.classList.toggle('flipped', state.flashcard.flipped);
      }
    });

    dom.fcSyllableToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      state.settings.showSyllables = !state.settings.showSyllables;
      saveSettings();
      dom.fcSyllables.classList.toggle('masked', !state.settings.showSyllables);
      dom.fcSyllableToggle.classList.toggle('active', state.settings.showSyllables);
      dom.fcSyllableToggle.setAttribute('aria-pressed', String(state.settings.showSyllables));
    });

    dom.fcPlayWord.addEventListener('click', (e) => {
      e.stopPropagation();
      const item = state.flashcard.queue[state.flashcard.index];
      if (item) triggerFlashcardWordAudio(item.word);
    });

    dom.fcBackPlayWord.addEventListener('click', (e) => {
      e.stopPropagation();
      const item = state.flashcard.queue[state.flashcard.index];
      if (item) pulseButton(dom.fcBackPlayWord, playWordAudio(item.word, state.settings.accent));
    });

    dom.fcPlaySentence.addEventListener('click', (e) => {
      e.stopPropagation();
      const item = state.flashcard.queue[state.flashcard.index];
      if (item) pulseButton(dom.fcPlaySentence, playSentenceAudio(item.example, state.settings.accent));
    });

    dom.fcRatingBar.addEventListener('click', (e) => {
      const btn = e.target.closest('.rate-btn');
      if (!btn) return;
      handleFlashcardRate(btn.dataset.rate);
    });

    dom.fcFilterKey.addEventListener('click', () => {
      state.flashcard.onlyKey = !state.flashcard.onlyKey;
      dom.fcFilterKey.classList.toggle('active', state.flashcard.onlyKey);
      dom.fcFilterKey.setAttribute('aria-pressed', String(state.flashcard.onlyKey));
      resetFlashcardQueue(false);
      renderFlashcard();
    });

    dom.fcShuffleBtn.addEventListener('click', () => {
      resetFlashcardQueue(true);
      renderFlashcard();
      showToast('已打乱本轮闪卡顺序');
    });

    dom.fcGoBooks.addEventListener('click', () => switchTab('books'));
    dom.fcRestart.addEventListener('click', () => {
      resetFlashcardQueue(false);
      renderFlashcard();
    });
    dom.fcToSpelling.addEventListener('click', () => {
      startSpellingSession(state.flashcard.queue, state.flashcard.label, state.flashcard.sourceType);
    });

    // 拼写特训交互
    [dom.spModeListen, dom.spModeMeaning].forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.mode;
        if (state.spelling.mode === nextMode) return;
        state.spelling.mode = nextMode;
        renderSpelling();
      });
    });

    dom.spPlayAudio.addEventListener('click', () => {
      const item = state.spelling.queue[state.spelling.index];
      if (item) pulseButton(dom.spPlayAudio, playWordAudio(item.word, state.settings.accent));
    });

    dom.spMeaningAudio.addEventListener('click', () => {
      const item = state.spelling.queue[state.spelling.index];
      if (item) pulseButton(dom.spMeaningAudio, playWordAudio(item.word, state.settings.accent));
    });

    dom.spAnswerPlay.addEventListener('click', () => {
      const item = state.spelling.queue[state.spelling.index];
      if (item) pulseButton(dom.spAnswerPlay, playWordAudio(item.word, state.settings.accent));
    });

    dom.spPeekMeaning.addEventListener('click', () => {
      const isHidden = dom.spListenMeaning.classList.toggle('hidden');
      dom.spPeekMeaning.textContent = isHidden ? '查看中文释义' : '隐藏中文释义';
    });

    dom.spHintEdges.addEventListener('click', () => {
      const item = state.spelling.queue[state.spelling.index];
      if (!item) return;
      state.spelling.hintType = 'edges';
      dom.spHintEdges.classList.add('active');
      dom.spHintSyllables.classList.remove('active');
      dom.spHintOutput.textContent = buildEdgesHint(item.word);
      dom.spHintOutput.classList.remove('hidden');
    });

    dom.spHintSyllables.addEventListener('click', () => {
      const item = state.spelling.queue[state.spelling.index];
      if (!item) return;
      state.spelling.hintType = 'syllables';
      dom.spHintSyllables.classList.add('active');
      dom.spHintEdges.classList.remove('active');
      dom.spHintOutput.textContent = buildSyllableHint(item);
      dom.spHintOutput.classList.remove('hidden');
    });

    dom.spellingForm.addEventListener('submit', (e) => {
      e.preventDefault();
      submitSpellingCheck();
    });

    dom.spRetryBtn.addEventListener('click', retryCurrentSpelling);
    dom.spNextBtn.addEventListener('click', advanceSpelling);
    dom.spGoBooks.addEventListener('click', () => switchTab('books'));

    dom.spRestart.addEventListener('click', () => {
      startSpellingSession(state.spelling.queue, state.spelling.label, state.spelling.sourceType);
    });

    dom.spRetryWrong.addEventListener('click', () => {
      if (!state.spelling.wrongInSession.length) return;
      startSpellingSession(state.spelling.wrongInSession, '本轮错词重拼', 'wrong');
    });

    // 复习与错词本交互
    dom.rvStartDueFc.addEventListener('click', () => {
      const words = getDueWordIds().map((id) => state.wordIndex.get(id)).filter(Boolean);
      if (!words.length) {
        showToast('今日待复习词汇已全部清空！');
        return;
      }
      startFlashcardSession(words, `今日待复习 (${words.length}词)`, 'due');
    });

    dom.rvStartDueSp.addEventListener('click', () => {
      const words = getDueWordIds().map((id) => state.wordIndex.get(id)).filter(Boolean);
      if (!words.length) {
        showToast('今日待复习词汇已全部清空！');
        return;
      }
      startSpellingSession(words, `今日待复习 (${words.length}词)`, 'due');
    });

    dom.rvSpellWrong.addEventListener('click', () => {
      const words = getWrongWordIds().map((id) => state.wordIndex.get(id)).filter(Boolean);
      if (!words.length) {
        showToast('错词本为空');
        return;
      }
      startSpellingSession(words, `错词集中重拼 (${words.length}词)`, 'wrong');
    });

    dom.wrongWordList.addEventListener('click', (e) => {
      const playBtn = e.target.closest('[data-wrong-play]');
      if (playBtn) {
        pulseButton(playBtn, playWordAudio(playBtn.dataset.wrongPlay, state.settings.accent));
        return;
      }
      const removeBtn = e.target.closest('[data-wrong-remove]');
      if (removeBtn) {
        const id = removeBtn.dataset.wrongRemove;
        if (state.progress[id]) {
          state.progress[id].inWrongBook = false;
          saveProgress();
          renderReviewView();
          showToast('已移出错词本');
        }
      }
    });

    dom.btnExportJson.addEventListener('click', exportProgressJson);
    dom.btnImportJson.addEventListener('click', () => {
      dom.importJsonInput.value = '';
      dom.importJsonInput.click();
    });
    dom.importJsonInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) importProgressJson(file);
    });

    dom.btnResetProgress.addEventListener('click', () => {
      const ok = window.confirm('确定要清空全部本地学习进度与错词本记录吗？建议先导出 JSON 备份。');
      if (!ok) return;
      state.progress = {};
      saveProgress();
      renderReviewView();
      renderUnitsView();
      showToast('已清空本地学习记录');
    });

    // 随身磨耳朵控制
    dom.earClose.addEventListener('click', closeEarPlayer);
    dom.earPlayPause.addEventListener('click', toggleEarPlayPause);
    dom.earPrev.addEventListener('click', () => stepEarWord(-1));
    dom.earNext.addEventListener('click', () => stepEarWord(1));
    dom.earRepeatToggle.addEventListener('click', () => {
      state.ear.repeatTwice = !state.ear.repeatTwice;
      renderEarPlayer();
    });
    dom.earExampleToggle.addEventListener('click', () => {
      state.ear.includeExample = !state.ear.includeExample;
      renderEarPlayer();
    });

    // 桌面快捷键支持（输入时不拦截）
    document.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (state.activeTab === 'spelling' && state.spelling.checked && e.key === 'Enter') {
          e.preventDefault();
          advanceSpelling();
        }
        return;
      }
      if (state.activeTab === 'flashcard' && state.flashcard.index < state.flashcard.queue.length) {
        if (e.key === ' ') {
          e.preventDefault();
          state.flashcard.flipped = !state.flashcard.flipped;
          dom.flashcard.classList.toggle('flipped', state.flashcard.flipped);
        } else if (e.key === '1') {
          handleFlashcardRate('again');
        } else if (e.key === '2') {
          handleFlashcardRate('hard');
        } else if (e.key === '3') {
          handleFlashcardRate('good');
        } else if (e.key.toLowerCase() === 'r') {
          const item = state.flashcard.queue[state.flashcard.index];
          if (item) triggerFlashcardWordAudio(item.word);
        }
      }
    });
  }

  // ==================== 初始化引导 ====================
  async function init() {
    loadLocalData();
    applyTheme();
    applyHeaderControls();
    bindEvents();

    try {
      await loadManifest();
      renderBookSelector();
      await loadBookData(state.selectedBookId);
      await ensureBooksWithProgressLoaded();

      // 默认预加载 b1 Unit 1 到闪卡与拼写会话，确保直接点底栏 Tab 即可开练
      const defaultBook = state.bookCache.get('b1')?.length ? 'b1' : state.selectedBookId;
      const defaultWords = getUnitWords(defaultBook, state.selectedUnit).length
        ? getUnitWords(defaultBook, state.selectedUnit)
        : getUnitWords('b1', 1);
      const defaultUnit = getUnitWords(defaultBook, state.selectedUnit).length ? state.selectedUnit : 1;
      const bookMeta = getBookMeta(defaultBook);
      const defaultLabel = `${bookMeta?.shortTitle || defaultBook} · Unit ${defaultUnit}`;

      state.flashcard.label = defaultLabel;
      state.flashcard.rawWords = [...defaultWords];
      resetFlashcardQueue(false);

      state.spelling.label = defaultLabel;
      state.spelling.queue = [...defaultWords];

      updateReviewBadge();
      renderUnitsView();
    } catch (err) {
      dom.unitList.innerHTML = `<div class="empty-state"><h3>词库初始化失败</h3><p>${escapeHtml(err.message)}。请通过本地静态服务器或 GitHub Pages 打开页面。</p></div>`;
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
