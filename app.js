/**
 * 外研词伴 · 山东外研社 2019 新版高中英语背词网站
 * 纯静态分片加载 + 双引擎语音 + 精装书封 + 3D闪卡 + 星光连击拼写 + 艾宾浩斯复习调度
 */

(() => {
  'use strict';

  // ==================== 常量与配置 ====================
  const STORAGE_PROGRESS_KEY = 'fltrp_vocab_progress_v1';
  const STORAGE_SETTINGS_KEY = 'fltrp_vocab_settings_v1';
  const STORAGE_CHECKIN_KEY = 'fltrp_vocab_checkin_v1';
  const DAILY_GOAL = 20;
  const EBBINGHAUS_INTERVALS = [1, 2, 4, 7, 15]; // 天数间隔
  const DAY_MS = 24 * 60 * 60 * 1000;
  const YOUDAO_TIMEOUT_MS = 3500;
  const COVER_RING_CIRC = 2 * Math.PI * 15; // r=15 -> 94.25
  const HERO_RING_CIRC = 2 * Math.PI * 26;  // r=26 -> 163.36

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

    // 今日打卡热力统计
    checkin: {
      lastDate: '',
      todayCount: 0,
      streak: 1,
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
      sideAlwaysReveal: false,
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
      combo: 0,
      maxCombo: 0,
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
    confettiCanvas: $('confetti-canvas'),
    appMain: $('app-main'),
    accentUk: $('accent-uk'),
    accentUs: $('accent-us'),
    autoplayToggle: $('autoplay-toggle'),
    themeToggle: $('theme-toggle'),
    themeIconSun: $('theme-icon-sun'),
    themeIconMoon: $('theme-icon-moon'),
    toast: $('toast'),

    // 今日打卡热力条
    dailyCheckinBar: $('daily-checkin-bar'),
    dailyCountText: $('daily-count-text'),
    dailyStreakPill: $('daily-streak-pill'),
    dailyThermalTrack: $('daily-thermal-track'),
    dailyThermalFill: $('daily-thermal-fill'),

    // 选书/选单元 + 平板横屏 Master-Detail 右侧面板
    shelfTotalStat: $('shelf-total-stat'),
    bookSelector: $('book-selector'),
    bookHeroTag: $('book-hero-tag'),
    booksHeading: $('books-heading'),
    bookHeroSub: $('book-hero-sub'),
    bookHeroRingFill: $('book-hero-ring-fill'),
    bookMasteredPct: $('book-mastered-pct'),
    bookMasteredRatio: $('book-mastered-ratio'),
    bookProgressFill: $('book-progress-fill'),
    unitList: $('unit-list'),
    unitDetailPanel: $('unit-detail-panel'),
    udUnitBadge: $('ud-unit-badge'),
    udCnTitle: $('ud-cn-title'),
    udEnTitle: $('ud-en-title'),
    udProgressPill: $('ud-progress-pill'),
    udStartFc: $('ud-start-fc'),
    udStartSp: $('ud-start-sp'),
    udStartEar: $('ud-start-ear'),
    udKeyCount: $('ud-key-count'),
    udWordList: $('ud-word-list'),

    // 闪卡 + 平板横屏右侧伴学面板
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
    fcSideRevealToggle: $('fc-side-reveal-toggle'),
    fcSideGood: $('fc-side-good'),
    fcSideHard: $('fc-side-hard'),
    fcSideAgain: $('fc-side-again'),
    fcSideProgressLabel: $('fc-side-progress-label'),
    fcSideProgressPct: $('fc-side-progress-pct'),
    fcSideProgressFill: $('fc-side-progress-fill'),
    fcSideSyllables: $('fc-side-syllables'),
    fcSideAnswerWrap: $('fc-side-answer-wrap'),
    fcSidePos: $('fc-side-pos'),
    fcSideMeaning: $('fc-side-meaning'),
    fcSideCollocations: $('fc-side-collocations'),
    fcSidePlaySentence: $('fc-side-play-sentence'),
    fcSideExample: $('fc-side-example'),
    fcSideExampleCn: $('fc-side-example-cn'),
    fcSideMnemonic: $('fc-side-mnemonic'),

    // 拼写 + 平板横屏右侧伴学面板
    spContextBadge: $('sp-context-badge'),
    spCounter: $('sp-counter'),
    spComboBadge: $('sp-combo-badge'),
    spComboText: $('sp-combo-text'),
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
    spellingInputWrap: $('spelling-input-wrap'),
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
    spSideMaxCombo: $('sp-side-max-combo'),
    spSideProgressPct: $('sp-side-progress-pct'),
    spSideProgressFill: $('sp-side-progress-fill'),
    spSideWrongCount: $('sp-side-wrong-count'),
    spSessionWrongList: $('sp-session-wrong-list'),
    spSideRetryWrong: $('sp-side-retry-wrong'),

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

  // ==================== 零依赖轻量级星光/彩带粒子系统 (60fps Canvas) ====================
  const confettiState = {
    particles: [],
    rafId: null,
  };

  function resizeConfettiCanvas() {
    const canvas = dom.confettiCanvas;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawStar(ctx, size) {
    ctx.beginPath();
    for (let i = 0; i < 4; i += 1) {
      const angle = (i * Math.PI) / 2;
      const outerX = Math.cos(angle) * size;
      const outerY = Math.sin(angle) * size;
      const midAngle = angle + Math.PI / 4;
      const innerX = Math.cos(midAngle) * (size * 0.36);
      const innerY = Math.sin(midAngle) * (size * 0.36);
      if (i === 0) ctx.moveTo(outerX, outerY);
      else ctx.lineTo(outerX, outerY);
      ctx.lineTo(innerX, innerY);
    }
    ctx.closePath();
    ctx.fill();
  }

  function stepConfetti() {
    const canvas = dom.confettiCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    const alive = [];
    for (const p of confettiState.particles) {
      p.vy += p.gravity;
      p.vx *= p.drag;
      p.vy *= p.drag;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vRot;
      p.life -= 1;

      if (p.life > 0 && p.y < window.innerHeight + 30) {
        const alpha = Math.min(1, p.life / 24);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === 'star') {
          drawStar(ctx, p.size);
        } else if (p.shape === 'ribbon') {
          ctx.fillRect(-p.size * 0.75, -p.size * 0.32, p.size * 1.5, p.size * 0.64);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        alive.push(p);
      }
    }

    confettiState.particles = alive;
    if (alive.length > 0) {
      confettiState.rafId = requestAnimationFrame(stepConfetti);
    } else {
      confettiState.rafId = null;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  function launchCelebrationParticles(originEl) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    resizeConfettiCanvas();
    let ox = window.innerWidth * 0.5;
    let oy = window.innerHeight * 0.48;
    if (originEl && typeof originEl.getBoundingClientRect === 'function') {
      const rect = originEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        ox = rect.left + rect.width * 0.5;
        oy = rect.top + rect.height * 0.4;
      }
    }

    const palette = ['#6366f1', '#22d3ee', '#34d399', '#f59e0b', '#f472b6', '#a78bfa', '#fde047'];
    const shapes = ['star', 'ribbon', 'star', 'dot'];
    const count = 42;

    for (let i = 0; i < count; i += 1) {
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.35;
      const speed = 3.8 + Math.random() * 6.8;
      confettiState.particles.push({
        x: ox + (Math.random() - 0.5) * 44,
        y: oy + (Math.random() - 0.5) * 14,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.6,
        gravity: 0.21 + Math.random() * 0.08,
        drag: 0.985,
        size: 4.5 + Math.random() * 4.5,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.22,
        life: 44 + Math.floor(Math.random() * 26),
        color: palette[i % palette.length],
        shape: shapes[i % shapes.length],
      });
    }

    if (!confettiState.rafId) {
      confettiState.rafId = requestAnimationFrame(stepConfetti);
    }
  }

  window.addEventListener('resize', resizeConfettiCanvas, { passive: true });

  // ==================== 双引擎音频模块 ====================
  let audioSeq = 0;
  let activeAudioEl = null;

  function stopAllAudio() {
    audioSeq += 1;
    if (activeAudioEl) {
      try {
        activeAudioEl.pause();
        activeAudioEl.src = '';
      } catch (_) {}
      activeAudioEl = null;
    }
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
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

      audio.onplaying = () => clearTimeout(timeoutId);
      audio.onended = () => succeed();
      audio.onerror = () => fail(new Error('youdao-error'));

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise.catch((err) => {
          if (err && err.name === 'NotAllowedError') {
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
   */
  async function playWordAudio(word, accent = state.settings.accent) {
    const cleanWord = String(word || '').trim();
    if (!cleanWord) return { engine: 'none', cancelled: false };

    stopAllAudio();
    const mySeq = audioSeq;

    try {
      return await playYoudaoUrl(cleanWord, accent, mySeq);
    } catch (_) {
      if (mySeq !== audioSeq) return { engine: 'cancelled', cancelled: true };
      return speakWithSynthesis(cleanWord, accent, 0.95, mySeq);
    }
  }

  /**
   * 封装例句发音：优先有道在线语音，失败或离线自动降级浏览器 speechSynthesis
   */
  async function playSentenceAudio(text, accent = state.settings.accent) {
    const cleanText = String(text || '').trim();
    if (!cleanText) return { engine: 'none', cancelled: false };

    stopAllAudio();
    const mySeq = audioSeq;

    try {
      return await playYoudaoUrl(cleanText, accent, mySeq);
    } catch (_) {
      if (mySeq !== audioSeq) return { engine: 'cancelled', cancelled: true };
      return speakWithSynthesis(cleanText, accent, 0.92, mySeq);
    }
  }

  window.playWordAudio = playWordAudio;
  window.playSentenceAudio = playSentenceAudio;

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

  function getTodayKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getYesterdayKey() {
    const d = new Date(Date.now() - DAY_MS);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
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
    const minVisual = sleep(520);
    return Promise.all([Promise.resolve(promise), minVisual]).then(([res]) => {
      btnEl.classList.remove('playing');
      return res;
    });
  }

  function triggerShake(el) {
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth; // 强制重排以重复触发抖动动画
    el.classList.add('shake');
  }

  // ==================== 本地存储、今日打卡与艾宾浩斯调度 ====================
  function loadLocalData() {
    try {
      const rawSettings = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (rawSettings) {
        const parsed = JSON.parse(rawSettings);
        state.settings = { ...state.settings, ...parsed };
      } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        state.settings.theme = 'dark';
      }
    } catch (_) {}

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

    const today = getTodayKey();
    const yesterday = getYesterdayKey();
    try {
      const rawCheckin = localStorage.getItem(STORAGE_CHECKIN_KEY);
      if (rawCheckin) {
        const parsed = JSON.parse(rawCheckin);
        if (parsed.lastDate === today) {
          state.checkin = {
            lastDate: today,
            todayCount: Number(parsed.todayCount) || 0,
            streak: Math.max(1, Number(parsed.streak) || 1),
          };
        } else if (parsed.lastDate === yesterday) {
          state.checkin = {
            lastDate: today,
            todayCount: 0,
            streak: (Number(parsed.streak) || 1) + 1,
          };
        } else {
          state.checkin = { lastDate: today, todayCount: 0, streak: 1 };
        }
      } else {
        state.checkin = { lastDate: today, todayCount: 0, streak: 1 };
      }
    } catch (_) {
      state.checkin = { lastDate: today, todayCount: 0, streak: 1 };
    }

    state.selectedBookId = state.settings.lastBook || 'b1';
    state.selectedUnit = Number(state.settings.lastUnit) || 1;
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(state.settings));
    } catch (_) {}
  }

  function saveCheckin() {
    try {
      localStorage.setItem(STORAGE_CHECKIN_KEY, JSON.stringify(state.checkin));
    } catch (_) {}
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_PROGRESS_KEY, JSON.stringify(state.progress));
    } catch (_) {}
    updateReviewBadge();
  }

  function incrementDailyCheckin() {
    const today = getTodayKey();
    if (state.checkin.lastDate !== today) {
      const wasYesterday = state.checkin.lastDate === getYesterdayKey();
      state.checkin.lastDate = today;
      state.checkin.todayCount = 0;
      state.checkin.streak = wasYesterday ? state.checkin.streak + 1 : 1;
    }
    state.checkin.todayCount += 1;
    saveCheckin();
    renderDailyCheckin();
  }

  function renderDailyCheckin() {
    const count = state.checkin.todayCount || 0;
    const pct = Math.min(100, Math.round((count / DAILY_GOAL) * 100));
    dom.dailyCountText.textContent = `${count} / ${DAILY_GOAL}`;
    dom.dailyStreakPill.textContent = count >= DAILY_GOAL
      ? `🎉 今日达成 · 连续 ${state.checkin.streak} 天`
      : `连续 ${state.checkin.streak} 天`;
    dom.dailyThermalFill.style.width = `${pct}%`;
    dom.dailyThermalTrack.setAttribute('aria-valuenow', String(Math.min(count, DAILY_GOAL)));
    dom.dailyCheckinBar.classList.toggle('is-hot', count >= DAILY_GOAL * 0.6);
  }

  function getWordRecord(wordId) {
    return state.progress[wordId] || null;
  }

  function isWordMastered(wordId) {
    const rec = getWordRecord(wordId);
    return Boolean(rec && rec.stage >= 1 && !rec.inWrongBook);
  }

  function getBookMasteredCount(bookId) {
    const cachedWords = state.bookCache.get(bookId);
    if (cachedWords && cachedWords.length > 0) {
      return cachedWords.filter((w) => isWordMastered(w.id)).length;
    }
    // 尚未懒加载该册时，依据本地进度中已存的 book 字段统计
    let count = 0;
    for (const [id, rec] of Object.entries(state.progress)) {
      if (rec && rec.book === bookId && isWordMastered(id)) {
        count += 1;
      }
    }
    return count;
  }

  function getNextGoodDays(wordId) {
    const rec = getWordRecord(wordId);
    const currentStage = rec?.stage || 0;
    const nextStage = Math.min(currentStage + 1, EBBINGHAUS_INTERVALS.length);
    return EBBINGHAUS_INTERVALS[nextStage - 1];
  }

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
      next.nextReviewAt = now;
      next.wrongCount = (prev.wrongCount || 0) + 1;
      next.inWrongBook = true;
    } else if (rating === 'hard') {
      next.stage = 1;
      next.nextReviewAt = now + EBBINGHAUS_INTERVALS[0] * DAY_MS;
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
    incrementDailyCheckin();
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
      renderBookSelector();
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

  // ==================== 页面 1：立体精装书封 + 选单元 ====================
  function renderBookSelector() {
    if (!state.manifest) return;
    const totalAll = state.manifest.books.reduce((acc, b) => acc + (b.wordCount || 120), 0);
    if (dom.shelfTotalStat) {
      dom.shelfTotalStat.textContent = `全 ${state.manifest.books.length} 册 · ${totalAll} 词`;
    }

    dom.bookSelector.innerHTML = state.manifest.books
      .map((book) => {
        const isActive = book.id === state.selectedBookId;
        const cached = state.bookCache.get(book.id);
        const totalWords = cached ? cached.length : (book.wordCount || 120);
        const mastered = getBookMasteredCount(book.id);
        const pct = totalWords > 0 ? Math.min(100, Math.round((mastered / totalWords) * 100)) : 0;
        const dashOffset = (COVER_RING_CIRC * (1 - pct / 100)).toFixed(2);
        const coverTheme = book.coverTheme || 'ocean';
        const seriesLabel = book.seriesLabel || book.id.toUpperCase();

        return `
          <button
            type="button"
            class="hardcover-book ${isActive ? 'active' : ''}"
            data-book="${escapeHtml(book.id)}"
            data-theme-cover="${escapeHtml(coverTheme)}"
            role="tab"
            aria-selected="${isActive}"
          >
            <div class="book-cover-top">
              <span class="book-cover-series">${escapeHtml(seriesLabel)}</span>
              <span class="book-cover-title">${escapeHtml(book.shortTitle)}</span>
              <span class="book-cover-sub">${escapeHtml(book.title)}</span>
            </div>
            <div class="book-cover-bottom">
              <span class="book-cover-words tabular-num">${mastered}/${totalWords}词<br/>6 Units</span>
              <span class="cover-ring-wrap" aria-hidden="true">
                <svg class="cover-ring-svg" viewBox="0 0 38 38">
                  <circle class="cover-ring-bg" cx="19" cy="19" r="15" />
                  <circle
                    class="cover-ring-fg"
                    cx="19"
                    cy="19"
                    r="15"
                    stroke-dasharray="${COVER_RING_CIRC.toFixed(2)}"
                    stroke-dashoffset="${dashOffset}"
                  />
                </svg>
                <span class="cover-ring-pct tabular-num">${pct}%</span>
              </span>
            </div>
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

    const activeEl = dom.bookSelector.querySelector(`.hardcover-book[data-book="${bookId}"]`);
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }

    dom.unitList.innerHTML = '<div class="wrong-empty">正在按册懒加载词库…</div>';
    try {
      await loadBookData(bookId);
    } catch (_) {
      showToast('词库加载失败，请检查网络');
    }
    renderBookSelector();
    renderUnitsView();
  }

  function renderUnitsView() {
    const bookMeta = getBookMeta(state.selectedBookId);
    if (!bookMeta) return;

    const bookWords = state.bookCache.get(bookMeta.id) || [];
    const totalWords = bookWords.length;
    const masteredWords = bookWords.filter((w) => isWordMastered(w.id)).length;
    const bookPct = totalWords > 0 ? Math.round((masteredWords / totalWords) * 100) : 0;

    dom.bookHeroTag.textContent = bookMeta.seriesLabel || bookMeta.id.toUpperCase();
    dom.booksHeading.textContent = bookMeta.title;
    dom.bookHeroSub.textContent = `${bookMeta.subtitle} · 6 个单元 · 已录入 ${totalWords} 词`;
    dom.bookMasteredPct.textContent = `${bookPct}%`;
    dom.bookMasteredRatio.textContent = `${masteredWords}/${totalWords}`;
    dom.bookProgressFill.style.width = `${bookPct}%`;

    const heroOffset = HERO_RING_CIRC * (1 - bookPct / 100);
    dom.bookHeroRingFill.style.strokeDasharray = HERO_RING_CIRC.toFixed(2);
    dom.bookHeroRingFill.style.strokeDashoffset = heroOffset.toFixed(2);

    dom.unitList.innerHTML = bookMeta.units
      .map((u) => {
        const words = bookWords.filter((w) => w.unit === u.unit);
        const count = words.length;
        const mastered = words.filter((w) => isWordMastered(w.id)).length;
        const pct = count > 0 ? Math.round((mastered / count) * 100) : 0;
        const isEarHere = state.ear.active && state.ear.bookId === bookMeta.id && state.ear.unit === u.unit;
        const isSelected = state.selectedUnit === u.unit;

        return `
          <article class="unit-card ${count === 0 ? 'is-empty' : ''} ${isEarHere ? 'is-playing' : ''} ${isSelected ? 'is-selected' : ''}" data-select-unit="${u.unit}" data-select-book="${escapeHtml(bookMeta.id)}">
            <div class="unit-card-head">
              <div>
                <div class="unit-label-row">
                  <span class="unit-num-badge">Unit ${u.unit}</span>
                  <span class="unit-cn-title">${escapeHtml(u.titleCn || '')}</span>
                </div>
                <h3 class="unit-en-title">${escapeHtml(u.title)}</h3>
              </div>
              <span class="unit-count-pill tabular-num">${count > 0 ? `${count} 词` : '待录入'}</span>
            </div>

            <div class="unit-progress-row">
              <div class="progress-track">
                <div class="progress-fill" style="width: ${pct}%"></div>
              </div>
              <span class="unit-progress-text tabular-num">掌握 ${mastered}/${count} (${pct}%)</span>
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

    renderUnitDetailPanel();
  }

  function renderUnitDetailPanel() {
    if (!dom.unitDetailPanel) return;
    const bookMeta = getBookMeta(state.selectedBookId);
    if (!bookMeta) return;

    const unitNum = Math.min(6, Math.max(1, Number(state.selectedUnit) || 1));
    const unitMeta = bookMeta.units.find((u) => u.unit === unitNum) || bookMeta.units[0];
    const words = getUnitWords(bookMeta.id, unitMeta.unit);
    const mastered = words.filter((w) => isWordMastered(w.id)).length;
    const keyCount = words.filter((w) => w.isKey).length;
    const isEarHere = state.ear.active && state.ear.bookId === bookMeta.id && state.ear.unit === unitMeta.unit;

    dom.udUnitBadge.textContent = `${bookMeta.shortTitle} · Unit ${unitMeta.unit}`;
    dom.udCnTitle.textContent = unitMeta.titleCn || '';
    dom.udEnTitle.textContent = unitMeta.title;
    dom.udProgressPill.textContent = `掌握 ${mastered}/${words.length}`;
    dom.udKeyCount.textContent = `高频重点 ${keyCount} 词`;

    dom.udStartFc.disabled = words.length === 0;
    dom.udStartSp.disabled = words.length === 0;
    dom.udStartEar.disabled = words.length === 0;
    dom.udStartEar.textContent = isEarHere ? '● 连播中' : '🎧 磨耳朵';

    if (!words.length) {
      dom.udWordList.innerHTML = '<div class="wrong-empty">该单元词库正在加载或尚未录入。</div>';
      return;
    }

    dom.udWordList.innerHTML = words
      .map((w) => {
        const rec = getWordRecord(w.id);
        let statusTag = '';
        if (rec?.inWrongBook) {
          statusTag = '<span class="ud-status-dot wrong">错词</span>';
        } else if (isWordMastered(w.id)) {
          statusTag = '<span class="ud-status-dot mastered">已掌握</span>';
        } else if (w.isKey) {
          statusTag = '<span class="ud-status-dot key">★ 重点</span>';
        }

        return `
          <div class="ud-word-row">
            <div class="ud-word-main">
              <div class="ud-word-line1">
                <span class="ud-word-en">${escapeHtml(w.word)}</span>
                <span class="ud-word-syl">${escapeHtml(w.syllables)}</span>
                <span class="ud-word-phon">${escapeHtml(getPhonetic(w))}</span>
                ${statusTag}
              </div>
              <p class="ud-word-cn">${escapeHtml(w.pos)} ${escapeHtml(w.meaning)}</p>
            </div>
            <button type="button" class="audio-mini-btn" data-ud-play="${escapeHtml(w.word)}" aria-label="试听 ${escapeHtml(w.word)}">
              <span class="sound-ripple" aria-hidden="true"></span>
              <svg class="audio-speaker-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
              <span class="eq-bars" aria-hidden="true"><i></i><i></i><i></i></span>
            </button>
          </div>
        `;
      })
      .join('');
  }

  // ==================== 页面 2：3D 闪卡 + 彩色音节胶囊 ====================
  function renderSyllableCapsules(syllablesText) {
    const parts = String(syllablesText || '')
      .split(/[·•]/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (!parts.length) return '';
    return parts
      .map((part, idx) => {
        const pill = `<span class="syl-pill syl-${idx % 5}">${escapeHtml(part)}</span>`;
        return idx < parts.length - 1 ? `${pill}<span class="syl-sep" aria-hidden="true">·</span>` : pill;
      })
      .join('');
  }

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

  function renderFlashcardSidePanel() {
    if (!dom.fcSideGood) return;
    const fc = state.flashcard;
    const total = fc.queue.length;
    const done = Math.min(fc.index, total);
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    dom.fcSideGood.textContent = String(fc.stats.good);
    dom.fcSideHard.textContent = String(fc.stats.hard);
    dom.fcSideAgain.textContent = String(fc.stats.again);
    dom.fcSideProgressLabel.textContent = `本轮进度 (${done}/${total})`;
    dom.fcSideProgressPct.textContent = `${pct}%`;
    dom.fcSideProgressFill.style.width = `${pct}%`;

    dom.fcSideRevealToggle.classList.toggle('active', fc.sideAlwaysReveal);
    dom.fcSideRevealToggle.setAttribute('aria-pressed', String(fc.sideAlwaysReveal));

    const item = fc.queue[fc.index];
    if (!item) {
      dom.fcSideSyllables.innerHTML = '';
      dom.fcSideAnswerWrap.classList.remove('revealed');
      return;
    }

    dom.fcSideSyllables.innerHTML = renderSyllableCapsules(item.syllables);
    dom.fcSidePos.textContent = item.pos;
    dom.fcSideMeaning.textContent = item.meaning;
    dom.fcSideCollocations.innerHTML = (item.collocations || [])
      .map((c) => `<li>${escapeHtml(c)}</li>`)
      .join('');
    dom.fcSideExample.textContent = item.example;
    dom.fcSideExampleCn.textContent = item.exampleCn;
    dom.fcSideMnemonic.textContent = item.mnemonic;

    const shouldReveal = fc.flipped || fc.sideAlwaysReveal;
    dom.fcSideAnswerWrap.classList.toggle('revealed', shouldReveal);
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
        : '请前往「选书单元」选择教材单元开始学习。';
      renderFlashcardSidePanel();
      return;
    }

    dom.fcEmpty.classList.add('hidden');

    if (fc.index >= fc.queue.length) {
      dom.fcCounter.textContent = `${fc.queue.length} / ${fc.queue.length}`;
      dom.fcProgressFill.style.width = '100%';
      dom.fcStage.classList.add('hidden');
      dom.fcComplete.classList.remove('hidden');
      const { good, hard, again } = fc.stats;
      dom.fcCompleteStats.textContent = `本轮共完成 ${fc.queue.length} 词：秒杀 ${good} 词 · 模糊 ${hard} 词 · 不认识 ${again} 词。`;
      renderFlashcardSidePanel();
      launchCelebrationParticles(dom.fcComplete);
      return;
    }

    dom.fcComplete.classList.add('hidden');
    dom.fcStage.classList.remove('hidden');

    const item = fc.queue[fc.index];
    dom.fcCounter.textContent = `${fc.index + 1} / ${fc.queue.length}`;
    dom.fcProgressFill.style.width = `${Math.round((fc.index / fc.queue.length) * 100)}%`;

    dom.flashcard.classList.toggle('flipped', fc.flipped);
    dom.fcKeyBadge.classList.toggle('hidden', !item.isKey);

    // 正面内容：衬线大字 + 彩色音节胶囊
    dom.fcWord.textContent = item.word;
    dom.fcSyllables.innerHTML = renderSyllableCapsules(item.syllables);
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

    const nextDays = getNextGoodDays(item.id);
    dom.fcNextInterval.textContent = `${nextDays} 天后复习`;

    renderFlashcardSidePanel();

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

  // ==================== 页面 3：拼写特训（星光粒子 + 连击火焰 + 弹性抖动） ====================
  function renderComboBadge(shouldPop = false) {
    const combo = state.spelling.combo;
    dom.spComboText.textContent = `×${combo}`;
    dom.spComboBadge.classList.toggle('lit', combo >= 1);
    dom.spComboBadge.classList.toggle('blazing', combo >= 3);
    if (shouldPop && combo >= 1) {
      dom.spComboBadge.classList.remove('pop');
      void dom.spComboBadge.offsetWidth;
      dom.spComboBadge.classList.add('pop');
    }
  }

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
    state.spelling.combo = 0;
    state.spelling.maxCombo = 0;
    state.spelling.wrongInSession = [];
    renderComboBadge(false);
    switchTab('spelling');
  }

  function buildClozeSentence(example, word) {
    if (!example || !word) return '';
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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

  function renderSpellingSidePanel() {
    if (!dom.spSideMaxCombo) return;
    const sp = state.spelling;
    const total = sp.queue.length;
    const done = Math.min(sp.index + (sp.checked ? 1 : 0), total);
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    dom.spSideMaxCombo.textContent = `最高连击 ×${sp.maxCombo}`;
    dom.spSideProgressPct.textContent = `${pct}%`;
    dom.spSideProgressFill.style.width = `${pct}%`;
    dom.spSideWrongCount.textContent = `${sp.wrongInSession.length} 词`;
    dom.spSideRetryWrong.classList.toggle('hidden', sp.wrongInSession.length === 0);

    if (sp.wrongInSession.length === 0) {
      dom.spSessionWrongList.innerHTML = '<div class="wrong-empty">本轮目前零失误，继续冲击高连击！</div>';
      return;
    }

    dom.spSessionWrongList.innerHTML = sp.wrongInSession
      .map(
        (w) => `
        <div class="sp-side-wrong-item">
          <div>
            <div class="sp-side-wrong-word">${escapeHtml(w.word)}</div>
            <div class="sp-side-wrong-cn">${escapeHtml(w.pos)} ${escapeHtml(w.meaning)}</div>
          </div>
          <button type="button" class="audio-mini-btn" data-sp-side-play="${escapeHtml(w.word)}" aria-label="重播 ${escapeHtml(w.word)}">
            <span class="sound-ripple" aria-hidden="true"></span>
            <svg class="audio-speaker-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
            <span class="eq-bars" aria-hidden="true"><i></i><i></i><i></i></span>
          </button>
        </div>
      `
      )
      .join('');
  }

  function triggerSpellingSyllableHint() {
    const item = state.spelling.queue[state.spelling.index];
    if (!item) return;
    state.spelling.hintType = 'syllables';
    dom.spHintSyllables.classList.add('active');
    dom.spHintEdges.classList.remove('active');
    dom.spHintOutput.textContent = buildSyllableHint(item);
    dom.spHintOutput.classList.remove('hidden');
  }

  function renderSpelling() {
    const sp = state.spelling;
    dom.spContextBadge.textContent = sp.label;
    renderComboBadge(false);

    dom.spModeListen.classList.toggle('active', sp.mode === 'listen');
    dom.spModeListen.setAttribute('aria-selected', String(sp.mode === 'listen'));
    dom.spModeMeaning.classList.toggle('active', sp.mode === 'meaning');
    dom.spModeMeaning.setAttribute('aria-selected', String(sp.mode === 'meaning'));

    if (sp.totalAttempts > 0) {
      const acc = Math.round((sp.correctAttempts / sp.totalAttempts) * 100);
      dom.spAccuracy.textContent = `${acc}%`;
    } else {
      dom.spAccuracy.textContent = '--';
    }

    if (!sp.queue.length) {
      dom.spCounter.textContent = '0 / 0';
      dom.spProgressFill.style.width = '0%';
      dom.spStage.classList.add('hidden');
      dom.spComplete.classList.add('hidden');
      dom.spEmpty.classList.remove('hidden');
      renderSpellingSidePanel();
      return;
    }

    dom.spEmpty.classList.add('hidden');

    if (sp.index >= sp.queue.length) {
      dom.spCounter.textContent = `${sp.queue.length} / ${sp.queue.length}`;
      dom.spProgressFill.style.width = '100%';
      dom.spStage.classList.add('hidden');
      dom.spComplete.classList.remove('hidden');
      const acc = sp.totalAttempts > 0 ? Math.round((sp.correctAttempts / sp.totalAttempts) * 100) : 100;
      dom.spCompleteStats.textContent = `共完成 ${sp.queue.length} 词，正确率 ${acc}%，最高连击 ×${sp.maxCombo}，本轮错词 ${sp.wrongInSession.length} 个。`;
      dom.spRetryWrong.classList.toggle('hidden', sp.wrongInSession.length === 0);
      renderSpellingSidePanel();
      launchCelebrationParticles(dom.spComplete);
      return;
    }

    dom.spComplete.classList.add('hidden');
    dom.spStage.classList.remove('hidden');

    const item = sp.queue[sp.index];
    dom.spCounter.textContent = `${sp.index + 1} / ${sp.queue.length}`;
    dom.spProgressFill.style.width = `${Math.round((sp.index / sp.queue.length) * 100)}%`;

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

    sp.hintType = null;
    dom.spHintEdges.classList.remove('active');
    dom.spHintSyllables.classList.remove('active');
    dom.spHintOutput.classList.add('hidden');
    dom.spHintOutput.textContent = '';

    sp.checked = false;
    dom.spellingInput.value = '';
    dom.spellingInput.classList.remove('is-correct', 'is-wrong');
    dom.spellingInputWrap.classList.remove('shake');
    dom.spellingInput.readOnly = false;
    dom.spSubmitBtn.textContent = '提交';
    dom.spellingFeedback.classList.add('hidden');

    renderSpellingSidePanel();

    if (state.activeTab === 'spelling' && !state.ear.playing && (isListen || state.settings.autoPlay)) {
      pulseButton(dom.spPlayAudio, playWordAudio(item.word, state.settings.accent));
    }

    setTimeout(() => {
      if (state.activeTab === 'spelling' && !sp.checked) {
        dom.spellingInput.focus({ preventScroll: true });
      }
    }, 80);
  }

  function submitSpellingCheck() {
    const sp = state.spelling;
    if (sp.index >= sp.queue.length) return;

    if (sp.checked) {
      advanceSpelling();
      return;
    }

    const item = sp.queue[sp.index];
    const userText = dom.spellingInput.value.trim();
    if (!userText) {
      triggerShake(dom.spellingInputWrap);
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
      sp.combo += 1;
      if (sp.combo > sp.maxCombo) sp.maxCombo = sp.combo;
      renderComboBadge(true);
      launchCelebrationParticles(dom.spellingInputWrap);

      dom.spellingInput.classList.add('is-correct');
      const wasWrong = Boolean(getWordRecord(item.id)?.inWrongBook);
      recordWordReview(item, 'good', { clearWrongOnGood: true });

      dom.spFeedbackBanner.className = 'sp-feedback-banner ok';
      dom.spFeedbackBanner.textContent = matchRes.isVariant
        ? `✨ 拼写正确！连击 ×${sp.combo}（外研社教材拼写为 ${item.word}）`
        : wasWrong
          ? `✨ 拼写过关！连击 ×${sp.combo} · 已自动移出错词本`
          : `✨ 拼写完全正确！连击 ×${sp.combo}`;
      dom.spRetryBtn.classList.add('hidden');
    } else {
      sp.combo = 0;
      renderComboBadge(false);
      triggerShake(dom.spellingInputWrap);

      dom.spellingInput.classList.add('is-wrong');
      recordWordReview(item, 'again');
      if (!sp.wrongInSession.some((w) => w.id === item.id)) {
        sp.wrongInSession.push(item);
      }

      dom.spFeedbackBanner.className = 'sp-feedback-banner err';
      dom.spFeedbackBanner.textContent = '✕ 拼写有误（绿=正确，红划=错/多余，橙框=漏写），已收录错词本';
      dom.spRetryBtn.classList.remove('hidden');
    }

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
    renderSpellingSidePanel();

    requestAnimationFrame(() => {
      dom.spNextBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    const acc = Math.round((sp.correctAttempts / sp.totalAttempts) * 100);
    dom.spAccuracy.textContent = `${acc}%`;

    if (state.settings.autoPlay && !state.ear.playing) {
      pulseButton(dom.spAnswerPlay, playWordAudio(item.word, state.settings.accent));
    }
  }

  function retryCurrentSpelling() {
    const sp = state.spelling;
    sp.checked = false;
    dom.spellingInput.value = '';
    dom.spellingInput.readOnly = false;
    dom.spellingInput.classList.remove('is-correct', 'is-wrong');
    dom.spellingInputWrap.classList.remove('shake');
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
          <span class="eb-stage-count tabular-num">${count}</span>
          <div class="eb-stage-bar"><div class="eb-stage-bar-fill" style="width:${count > 0 ? Math.max(18, pct) : 0}%"></div></div>
          <span class="eb-stage-label">${days}天</span>
        </div>
      `;
    }).join('');

    dom.rvStartDueFc.disabled = dueIds.length === 0;
    dom.rvStartDueSp.disabled = dueIds.length === 0;
    dom.rvSpellWrong.disabled = wrongIds.length === 0;

    if (wrongIds.length === 0) {
      dom.wrongWordList.innerHTML = '<div class="wrong-empty">暂无错词，继续保持！遇到生词选“不认识”或拼错时会自动收录到这里。</div>';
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
                <span class="wrong-count-tag tabular-num">错 ${rec?.wrongCount || 1} 次</span>
              </div>
              <p class="wrong-word-cn">${escapeHtml(w.pos)} ${escapeHtml(w.meaning)}</p>
            </div>
            <div class="wrong-word-actions">
              <button type="button" class="audio-mini-btn" data-wrong-play="${escapeHtml(w.word)}" aria-label="朗读 ${escapeHtml(w.word)}">
                <span class="sound-ripple" aria-hidden="true"></span>
                <svg class="audio-speaker-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
                <span class="eq-bars" aria-hidden="true"><i></i><i></i><i></i></span>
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
      version: 2,
      exportedAt: new Date().toISOString(),
      settings: state.settings,
      checkin: state.checkin,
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

      state.progress = { ...state.progress, ...data.progress };
      if (data.settings && typeof data.settings === 'object') {
        state.settings = { ...state.settings, ...data.settings };
      }
      if (data.checkin && typeof data.checkin === 'object') {
        state.checkin = { ...state.checkin, ...data.checkin };
      }

      saveSettings();
      saveCheckin();
      saveProgress();
      applyTheme();
      applyHeaderControls();
      renderDailyCheckin();
      await ensureBooksWithProgressLoaded();
      renderBookSelector();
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

  // ==================== 软键盘可视区自适应保护（平板横屏与手机） ====================
  function setupVisualViewportKeyboardGuard() {
    const vv = window.visualViewport;
    if (!vv) return;

    const updateInset = () => {
      const kbHeight = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const isOpen = kbHeight > 120;
      document.documentElement.style.setProperty('--kb-inset', `${isOpen ? kbHeight : 0}px`);
      document.body.classList.toggle('keyboard-open', isOpen);

      if (isOpen && state.activeTab === 'spelling') {
        requestAnimationFrame(() => {
          const target = state.spelling.checked ? dom.spellingFeedback : dom.spellingInputWrap;
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      }
    };

    vv.addEventListener('resize', updateInset, { passive: true });
    vv.addEventListener('scroll', updateInset, { passive: true });
  }

  function flipCurrentFlashcard() {
    state.flashcard.flipped = !state.flashcard.flipped;
    dom.flashcard.classList.toggle('flipped', state.flashcard.flipped);
    renderFlashcardSidePanel();
  }

  function replayCurrentSpellingAudio() {
    const item = state.spelling.queue[state.spelling.index];
    if (!item) return;
    const btn = state.spelling.mode === 'listen' ? dom.spPlayAudio : dom.spMeaningAudio;
    pulseButton(btn, playWordAudio(item.word, state.settings.accent));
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
        if (state.activeTab === 'books') renderUnitDetailPanel();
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

    // 浅色极光 / 暗黑星云切换
    dom.themeToggle.addEventListener('click', () => {
      state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
      saveSettings();
      applyTheme();
      showToast(state.settings.theme === 'dark' ? '已切换深空星云模式' : '已切换浅色极光模式');
    });

    // 底部悬浮胶囊 Dock / 平板左侧导航栏
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchTab(btn.dataset.tab);
      });
    });

    // 精装书封书架点击切册
    dom.bookSelector.addEventListener('click', (e) => {
      const btn = e.target.closest('.hardcover-book');
      if (!btn) return;
      selectBook(btn.dataset.book);
    });

    // 单元列表：按钮启动学习 或 点击单元卡在平板横屏右侧预览词表
    dom.unitList.addEventListener('click', (e) => {
      const btn = e.target.closest('.unit-btn');
      if (btn) {
        if (btn.disabled) return;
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
        return;
      }

      const card = e.target.closest('.unit-card[data-select-unit]');
      if (card) {
        const unitNum = Number(card.dataset.selectUnit);
        if (unitNum && unitNum !== state.selectedUnit) {
          state.selectedUnit = unitNum;
          state.settings.lastUnit = unitNum;
          saveSettings();
          renderUnitsView();
        }
      }
    });

    // 平板横屏 Master-Detail 右侧面板操作
    if (dom.unitDetailPanel) {
      const launchCurrentDetailUnit = (mode) => {
        const bookId = state.selectedBookId;
        const unitNum = Math.min(6, Math.max(1, Number(state.selectedUnit) || 1));
        const bookMeta = getBookMeta(bookId);
        const words = getUnitWords(bookId, unitNum);
        if (!words.length) return;
        const label = `${bookMeta?.shortTitle || bookId} · Unit ${unitNum}`;
        if (mode === 'fc') startFlashcardSession(words, label, 'unit');
        else if (mode === 'sp') startSpellingSession(words, label, 'unit');
        else if (mode === 'ear') {
          if (state.ear.active && state.ear.bookId === bookId && state.ear.unit === unitNum) {
            toggleEarPlayPause();
          } else {
            startEarPlayer(bookId, unitNum, words, label);
          }
        }
      };

      dom.udStartFc.addEventListener('click', () => launchCurrentDetailUnit('fc'));
      dom.udStartSp.addEventListener('click', () => launchCurrentDetailUnit('sp'));
      dom.udStartEar.addEventListener('click', () => launchCurrentDetailUnit('ear'));

      dom.udWordList.addEventListener('click', (e) => {
        const playBtn = e.target.closest('[data-ud-play]');
        if (playBtn) {
          pulseButton(playBtn, playWordAudio(playBtn.dataset.udPlay, state.settings.accent));
        }
      });
    }

    // 闪卡 3D 翻面与发音
    dom.flashcard.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      flipCurrentFlashcard();
    });

    dom.flashcard.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        flipCurrentFlashcard();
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

    if (dom.fcSideRevealToggle) {
      dom.fcSideRevealToggle.addEventListener('click', () => {
        state.flashcard.sideAlwaysReveal = !state.flashcard.sideAlwaysReveal;
        renderFlashcardSidePanel();
      });
    }

    if (dom.fcSidePlaySentence) {
      dom.fcSidePlaySentence.addEventListener('click', () => {
        const item = state.flashcard.queue[state.flashcard.index];
        if (item) pulseButton(dom.fcSidePlaySentence, playSentenceAudio(item.example, state.settings.accent));
      });
    }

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

    dom.spHintSyllables.addEventListener('click', triggerSpellingSyllableHint);

    dom.spellingInput.addEventListener('focus', () => {
      setTimeout(() => {
        dom.spellingInputWrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 220);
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

    if (dom.spSessionWrongList) {
      dom.spSessionWrongList.addEventListener('click', (e) => {
        const playBtn = e.target.closest('[data-sp-side-play]');
        if (playBtn) {
          pulseButton(playBtn, playWordAudio(playBtn.dataset.spSidePlay, state.settings.accent));
        }
      });
    }

    if (dom.spSideRetryWrong) {
      dom.spSideRetryWrong.addEventListener('click', () => {
        if (!state.spelling.wrongInSession.length) return;
        startSpellingSession(state.spelling.wrongInSession, '本轮错词重拼', 'wrong');
      });
    }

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
      state.checkin.todayCount = 0;
      saveCheckin();
      saveProgress();
      renderDailyCheckin();
      renderBookSelector();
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

    // 外接键盘快捷键支持（适配平板键盘保护套与桌面端）
    document.addEventListener('keydown', (e) => {
      const keyLower = e.key.toLowerCase();
      const tag = document.activeElement?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA';

      // 拼写模式快捷键：Enter 提交/下一题、Tab 音节提示、Ctrl+R 重播发音
      if (state.activeTab === 'spelling' && state.spelling.index < state.spelling.queue.length) {
        if (e.ctrlKey && !e.metaKey && keyLower === 'r') {
          e.preventDefault();
          replayCurrentSpellingAudio();
          return;
        }
        if (e.key === 'Tab') {
          e.preventDefault();
          triggerSpellingSyllableHint();
          return;
        }
        if (e.key === 'Enter') {
          if (e.repeat) return;
          if (state.spelling.checked) {
            e.preventDefault();
            e.stopPropagation();
            advanceSpelling();
            return;
          }
          if (inInput) {
            // 交给 form submit 处理，避免重复触发
            return;
          }
          e.preventDefault();
          submitSpellingCheck();
          return;
        }
        if (inInput) return;
      }

      if (inInput) return;

      // 闪卡模式快捷键：Space 翻卡、R 重播发音、1/2/3 对应不认识/模糊/秒杀
      if (state.activeTab === 'flashcard' && state.flashcard.index < state.flashcard.queue.length) {
        if (e.key === ' ') {
          e.preventDefault();
          flipCurrentFlashcard();
        } else if (e.key === '1') {
          e.preventDefault();
          handleFlashcardRate('again');
        } else if (e.key === '2') {
          e.preventDefault();
          handleFlashcardRate('hard');
        } else if (e.key === '3') {
          e.preventDefault();
          handleFlashcardRate('good');
        } else if (keyLower === 'r' && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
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
    renderDailyCheckin();
    resizeConfettiCanvas();
    setupVisualViewportKeyboardGuard();
    bindEvents();

    try {
      await loadManifest();
      renderBookSelector();
      await loadBookData(state.selectedBookId);
      await ensureBooksWithProgressLoaded();

      const defaultBook = state.bookCache.get(state.selectedBookId)?.length ? state.selectedBookId : 'b1';
      if (!state.bookCache.has(defaultBook)) await loadBookData(defaultBook);
      const unitWords = getUnitWords(defaultBook, state.selectedUnit);
      const defaultWords = unitWords.length ? unitWords : getUnitWords(defaultBook, 1);
      const defaultUnit = unitWords.length ? state.selectedUnit : 1;
      const bookMeta = getBookMeta(defaultBook);
      const defaultLabel = `${bookMeta?.shortTitle || defaultBook} · Unit ${defaultUnit}`;

      state.flashcard.label = defaultLabel;
      state.flashcard.rawWords = [...defaultWords];
      resetFlashcardQueue(false);

      state.spelling.label = defaultLabel;
      state.spelling.queue = [...defaultWords];

      updateReviewBadge();
      renderBookSelector();
      renderUnitsView();
    } catch (err) {
      dom.unitList.innerHTML = `<div class="empty-state glass-card"><h3>词库初始化失败</h3><p>${escapeHtml(err.message)}。请通过本地静态服务器或 GitHub Pages 打开页面。</p></div>`;
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
