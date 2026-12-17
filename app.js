// =========================================================================
// VKU STUDY HUB — MULTI-SUBJECT EXAM & PRACTICE CONTROLLER
// 3 Môn Lý Luận Chính Trị VKU: CNXHKH (SS1003), KTCT (SS1002), LSĐ (SS1005)
// =========================================================================

const SUBJECT_ORDER = ["cnxhkh", "ktct", "lsd"];
const STORAGE_KEYS = {
  activeSubject: "vku_study_active_subject",
  history: "vku_study_hub_history",
  legacyKtctHistory: "ktct_vku_exam_history",
  wrongBank: "vku_study_wrong_bank"
};

const state = {
  currentSubjectId: "cnxhkh",
  examTerm: "final", // 'final' (Cuối kỳ) | 'midterm' (Giữa kỳ)
  currentSetIndex: 0, // number | 'random' | 'wrong'
  currentExam: null,
  currentQuestionIndex: 0,
  userAnswers: [],
  flaggedQuestions: [],
  timeRemaining: 15 * 60,
  timerInterval: null,
  isSubmitted: false,
  studyMode: "exam", // 'exam' | 'practice'
  viewMode: "single", // 'single' | 'list'
  soundEnabled: true,
  filterReview: "all",
  searchQuery: "",
  historyFilter: "all",
  startTime: null,
  endTime: null,
  isQuestionFocus: false,
  isSidebarCollapsed: false,
  flashcards: [],
  flashcardIndex: 0,
  flashcardFlipped: false
};

// Web Audio API Synthesizer
class SoundFX {
  constructor() {
    this.ctx = null;
  }

  init() {
    if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
  }

  playTone(type, startFreq, endFreq, duration, volume, delay = 0) {
    if (!state.soundEnabled) return;
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playClick() { this.playTone("sine", 600, 300, 0.05, 0.08); }
  playFlag() { this.playTone("triangle", 440, 880, 0.08, 0.1); }
  playWarning() { this.playTone("sawtooth", 800, 800, 0.25, 0.12); }
  playFanfare() {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      this.playTone("triangle", freq, freq, 0.3, 0.14, idx * 0.12);
    });
  }
}

const sfx = new SoundFX();

function getSubject(id = state.currentSubjectId) {
  return window.VKU_SUBJECTS[id] || window.VKU_SUBJECTS.cnxhkh;
}

function getActiveExamSets(subject = getSubject()) {
  if (state.examTerm === "midterm" && Array.isArray(subject.midtermExamSets) && subject.midtermExamSets.length > 0) {
    return subject.midtermExamSets;
  }
  return subject.examSets || [];
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeQuestionKey(text) {
  return String(text || "").trim().toLowerCase().replace(/\s+/g, " ");
}

// ==========================================
// Khởi tạo ứng dụng
// ==========================================
document.addEventListener("DOMContentLoaded", () => {
  migrateLegacyHistory();
  const initialSubject = resolveInitialSubject();
  setupEventListeners();
  switchSubject(initialSubject, true);
});

function resolveInitialSubject() {
  const hash = (window.location.hash || "").replace("#", "").trim().toLowerCase();
  if (SUBJECT_ORDER.includes(hash) && window.VKU_SUBJECTS[hash]) {
    return hash;
  }
  const saved = localStorage.getItem(STORAGE_KEYS.activeSubject);
  if (SUBJECT_ORDER.includes(saved) && window.VKU_SUBJECTS[saved]) {
    return saved;
  }
  return "cnxhkh";
}

function migrateLegacyHistory() {
  try {
    const existing = JSON.parse(localStorage.getItem(STORAGE_KEYS.history) || "[]");
    const legacy = JSON.parse(localStorage.getItem(STORAGE_KEYS.legacyKtctHistory) || "[]");
    if (existing.length === 0 && legacy.length > 0) {
      const migrated = legacy.map((item) => ({
        ...item,
        subjectId: item.subjectId || "ktct",
        subjectName: item.subjectName || "Kinh tế chính trị Mác - Lênin"
      }));
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(migrated));
    }
  } catch (e) {}
}

// ==========================================
// Chuyển Môn Học Trực Tiếp
// ==========================================
function switchSubject(subjectId, skipConfirm = false) {
  if (!window.VKU_SUBJECTS[subjectId]) return;

  if (!skipConfirm && subjectId !== state.currentSubjectId && state.currentExam && !state.isSubmitted && state.studyMode === "exam") {
    const answered = state.userAnswers.filter((a) => a !== null).length;
    if (answered > 0) {
      const ok = confirm(`Em đang làm dở ${answered} câu ở môn ${getSubject().name}. Chuyển sang môn ${window.VKU_SUBJECTS[subjectId].name} sẽ đặt lại bài hiện tại. Tiếp tục?`);
      if (!ok) return;
    }
  }

  state.currentSubjectId = subjectId;
  localStorage.setItem(STORAGE_KEYS.activeSubject, subjectId);
  if (window.location.hash !== `#${subjectId}`) {
    history.replaceState(null, "", `#${subjectId}`);
  }

  document.body.setAttribute("data-subject", subjectId);
  const subject = getSubject(subjectId);

  document.title = `${subject.name} (${subject.code}) • VKU Study Hub`;
  document.getElementById("top-banner-title").textContent = `VKU ĐÀ NẴNG • ${subject.name.toUpperCase()} (${subject.code})`;
  document.getElementById("top-banner-code").textContent = subject.code;
  document.getElementById("top-banner-teacher").textContent = subject.teacher;

  document.getElementById("header-subject-name").textContent = subject.name;
  document.getElementById("header-subject-badge").textContent = subject.code;
  document.getElementById("header-subject-meta").textContent = `${subject.teacher} • ${subject.department} • ${subject.sourceNote}`;

  document.getElementById("confirm-submit-subtitle").textContent = `${subject.name} (${subject.code}) • ${subject.teacher}`;
  document.getElementById("cheatsheet-modal-title").textContent = `Sổ Tay Tri Thức Cốt Lõi — ${subject.shortName}`;
  document.getElementById("cheatsheet-modal-subtitle").textContent = `${subject.name} (${subject.code}) • ${subject.teacher} • VKU Đà Nẵng`;
  document.getElementById("cheatsheet-footer-note").textContent = `Biên soạn cho học phần ${subject.name} (${subject.code}) — VKU Đà Nẵng`;
  document.getElementById("zen-subject-label").textContent = `• ${subject.shortName} (${subject.teacher})`;

  renderSubjectSwitcher();
  renderExamTabs();
  renderSidebarTips();
  renderCheatSheet();
  updateHistoryBadge();
  initExam(0);

  if (!skipConfirm) {
    showToast(`Đã chuyển sang môn ${subject.name} (${subject.teacher})`, "info");
  }
}

function renderSubjectSwitcher() {
  const container = document.getElementById("subject-switcher-grid");
  container.innerHTML = "";
  const termLabel = state.examTerm === "midterm" ? "Giữa kỳ" : "Cuối kỳ";

  SUBJECT_ORDER.forEach((id) => {
    const subj = window.VKU_SUBJECTS[id];
    const isActive = id === state.currentSubjectId;
    const activeSets = getActiveExamSets(subj);
    const totalQs = activeSets.reduce((sum, s) => sum + s.questions.length, 0);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `subject-pill rounded-xl px-3.5 py-2.5 text-left flex items-center justify-between gap-3 ${isActive ? "active" : ""}`;
    btn.onclick = () => {
      if (id !== state.currentSubjectId) {
        sfx.playClick();
        switchSubject(id);
      }
    };

    btn.innerHTML = `
      <div class="min-w-0">
        <div class="flex items-center gap-1.5 mb-0.5 flex-wrap">
          <span class="px-1.5 py-0.5 rounded text-[10px] font-black ${isActive ? "subject-accent-bg text-white" : "bg-slate-100 text-slate-600"}">${escapeHtml(subj.code)}</span>
          <span class="text-xs sm:text-sm font-bold text-slate-900 truncate">${escapeHtml(subj.name)}</span>
        </div>
        <div class="text-[11px] text-slate-500 font-medium truncate">
          GV: <strong class="text-slate-700">${escapeHtml(subj.teacher)}</strong>
        </div>
      </div>
      <div class="text-right shrink-0">
        <div class="text-xs font-extrabold ${isActive ? "subject-accent-text" : "text-slate-700"}">${activeSets.length} đề ${termLabel}</div>
        <div class="text-[10px] text-slate-400 font-medium">${totalQs} câu</div>
      </div>
    `;
    container.appendChild(btn);
  });
}

function setExamTerm(term) {
  if (term !== "final" && term !== "midterm") return;
  if (term === state.examTerm) return;

  if (state.currentExam && !state.isSubmitted && state.studyMode === "exam") {
    const answered = state.userAnswers.filter((a) => a !== null).length;
    if (answered > 0) {
      const ok = confirm(`Em đang làm dở ${answered} câu. Chuyển sang kho đề ${term === "final" ? "Cuối kỳ" : "Giữa kỳ"} sẽ đặt lại bài hiện tại. Tiếp tục?`);
      if (!ok) return;
    }
  }

  sfx.playClick();
  state.examTerm = term;
  renderSubjectSwitcher();
  renderExamTabs();
  initExam(0);
  showToast(
    term === "final"
      ? "Đang hiển thị bộ Đề Cuối Kỳ (đầy đủ tất cả các chương)"
      : "Đang hiển thị bộ Đề Giữa Kỳ gốc",
    "info"
  );
}

function renderExamTabs() {
  const container = document.getElementById("exam-tabs-container");
  const subject = getSubject();
  const activeSets = getActiveExamSets(subject);
  const wrongCount = getWrongBankForSubject(subject.id).length;

  container.innerHTML = "";

  // Segmented switcher: Cuối Kỳ (mặc định) vs Giữa Kỳ
  const termSwitch = document.createElement("div");
  termSwitch.className = "inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 border border-slate-300 shrink-0 mr-1.5";
  termSwitch.innerHTML = `
    <button type="button" onclick="setExamTerm('final')" class="px-2.5 py-1 rounded-md text-[11px] font-bold smooth-transition ${
      state.examTerm === "final" ? "subject-accent-bg text-white shadow-sm" : "text-slate-700 hover:text-slate-900"
    }">Cuối kỳ</button>
    <button type="button" onclick="setExamTerm('midterm')" class="px-2.5 py-1 rounded-md text-[11px] font-bold smooth-transition ${
      state.examTerm === "midterm" ? "subject-accent-bg text-white shadow-sm" : "text-slate-700 hover:text-slate-900"
    }">Giữa kỳ</button>
  `;
  container.appendChild(termSwitch);

  activeSets.forEach((set, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("data-set", String(idx));
    btn.className = "exam-tab-btn px-2.5 py-1.5 rounded-lg text-xs font-bold shrink-0 smooth-transition flex items-center gap-1.5";
    btn.title = set.title;
    btn.onclick = () => initExam(idx);

    const prefix = state.examTerm === "final" ? "Đề CK" : "Đề GK";
    const shortLabel = `${prefix} ${String(idx + 1).padStart(2, "0")} (${set.questions.length}c)`;
    btn.innerHTML = `<span>${escapeHtml(shortLabel)}</span>`;
    container.appendChild(btn);
  });

  // Nút Trộn ngẫu nhiên
  const randCount = state.examTerm === "final" ? (subject.randomCount || 40) : 30;
  const randBtn = document.createElement("button");
  randBtn.type = "button";
  randBtn.setAttribute("data-set", "random");
  randBtn.className = "exam-tab-btn px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 smooth-transition flex items-center gap-1.5 bg-amber-100 text-amber-900 hover:bg-amber-200 border border-amber-300 ml-1";
  randBtn.title = `Rút ngẫu nhiên ${randCount} câu từ kho đề ${state.examTerm === "final" ? "Cuối kỳ" : "Giữa kỳ"} ${subject.shortName}`;
  randBtn.onclick = () => initExam("random");
  randBtn.innerHTML = `<i data-lucide="shuffle" class="w-3.5 h-3.5 text-amber-700"></i><span>Trộn ${randCount} Câu</span>`;
  container.appendChild(randBtn);

  // Nút Ôn câu làm sai (nếu có)
  if (wrongCount > 0) {
    const wrongBtn = document.createElement("button");
    wrongBtn.type = "button";
    wrongBtn.setAttribute("data-set", "wrong");
    wrongBtn.className = "exam-tab-btn px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 smooth-transition flex items-center gap-1.5 bg-rose-100 text-rose-900 hover:bg-rose-200 border border-rose-300";
    wrongBtn.title = "Ôn tập lại toàn bộ câu hỏi đã từng chọn sai ở môn này";
    wrongBtn.onclick = () => initExam("wrong");
    wrongBtn.innerHTML = `<i data-lucide="rotate-ccw" class="w-3.5 h-3.5 text-rose-700"></i><span>Ôn Câu Sai (${wrongCount})</span>`;
    container.appendChild(wrongBtn);
  }
}

function renderSidebarTips() {
  const subject = getSubject();
  const titleEl = document.getElementById("sidebar-tips-title");
  const listEl = document.getElementById("sidebar-tips-list");
  titleEl.innerHTML = `<i data-lucide="lightbulb" class="w-3.5 h-3.5 text-amber-600"></i><span>Chiến thuật phòng thi (${escapeHtml(subject.teacher)}):</span>`;
  listEl.innerHTML = subject.examTips.map((tip) => `<li>• ${escapeHtml(tip)}</li>`).join("");

  const sourcesEl = document.getElementById("vku-sources-list");
  if (sourcesEl) {
    const sources = Array.isArray(subject.vkuSources) ? subject.vkuSources : [];
    sourcesEl.innerHTML = sources
      .map((src) => `<li>• <strong>${escapeHtml(src.label)}:</strong> ${escapeHtml(src.detail)}</li>`)
      .join("");
  }
}

// ==========================================
// Khởi tạo Đề Thi
// ==========================================
function generateRandomExam(subject) {
  const pool = [];
  const seen = new Set();
  const sourceSets = getActiveExamSets(subject);

  sourceSets.forEach((set) => {
    set.questions.forEach((q) => {
      const key = normalizeQuestionKey(q.question);
      if (!seen.has(key)) {
        seen.add(key);
        pool.push(JSON.parse(JSON.stringify(q)));
      }
    });
  });

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const targetCount = state.examTerm === "final" ? (subject.randomCount || 40) : 30;
  const targetDur = state.examTerm === "final" ? (subject.randomDuration || 35) : 25;
  const count = Math.min(targetCount, pool.length);
  const termName = state.examTerm === "final" ? "Cuối Kỳ" : "Giữa Kỳ";
  return {
    id: `${subject.id}_${state.examTerm}_random`,
    code: "MÃ ĐỀ: 999",
    title: `Đề Ngẫu Nhiên ${termName} ${subject.name} (${count} Câu / ${targetDur} Phút)`,
    description: `Rút ngẫu nhiên ${count} câu hỏi không trùng lặp từ kho ${termName} (${pool.length} câu) môn ${subject.name} (${subject.teacher} • VKU).`,
    duration: targetDur,
    questions: pool.slice(0, count)
  };
}

function generateWrongReviewExam(subject) {
  const wrongKeys = new Set(getWrongBankForSubject(subject.id));
  const collected = [];
  const seen = new Set();

  [...(subject.examSets || []), ...(subject.midtermExamSets || [])].forEach((set) => {
    set.questions.forEach((q) => {
      const key = normalizeQuestionKey(q.question);
      if (wrongKeys.has(key) && !seen.has(key)) {
        seen.add(key);
        collected.push(JSON.parse(JSON.stringify(q)));
      }
    });
  });

  if (collected.length === 0) return null;

  return {
    id: `${subject.id}_wrong`,
    code: "ÔN CÂU SAI",
    title: `Ôn Tập Câu Từng Làm Sai — ${subject.name} (${collected.length} Câu)`,
    description: `Tổng hợp ${collected.length} câu hỏi em từng trả lời chưa chính xác ở môn ${subject.name}. Trả lời đúng khi nộp bài sẽ tự động xóa khỏi danh sách câu sai.`,
    duration: Math.max(10, Math.ceil(collected.length * 0.8)),
    questions: collected
  };
}

function initExam(setIndex) {
  const subject = getSubject();
  const activeSets = getActiveExamSets(subject);
  let examObj = null;

  if (setIndex === "random") {
    examObj = generateRandomExam(subject);
  } else if (setIndex === "wrong") {
    examObj = generateWrongReviewExam(subject);
    if (!examObj) {
      showToast("Chưa có câu làm sai nào cần ôn ở môn này!", "info");
      setIndex = 0;
      examObj = JSON.parse(JSON.stringify(activeSets[0]));
    }
  } else {
    const safeIdx = typeof setIndex === "number" && activeSets[setIndex] ? setIndex : 0;
    setIndex = safeIdx;
    examObj = JSON.parse(JSON.stringify(activeSets[safeIdx]));
  }

  state.currentSetIndex = setIndex;
  state.currentExam = examObj;
  state.currentQuestionIndex = 0;
  state.userAnswers = new Array(examObj.questions.length).fill(null);
  state.flaggedQuestions = new Array(examObj.questions.length).fill(false);
  state.timeRemaining = (examObj.duration || 25) * 60;
  state.isSubmitted = false;
  state.filterReview = "all";
  state.searchQuery = "";
  const searchInput = document.getElementById("question-search-input");
  if (searchInput) searchInput.value = "";
  const clearBtn = document.getElementById("clear-search-btn");
  if (clearBtn) clearBtn.classList.add("hidden");

  state.startTime = new Date();
  state.endTime = null;

  clearInterval(state.timerInterval);
  startTimer();

  updateExamHeader();
  renderQuestionPalette();
  renderQuestionContent();
  updateProgressStats();

  document.getElementById("results-panel").classList.add("hidden");
  document.getElementById("exam-active-panel").classList.remove("hidden");
  document.getElementById("review-filter-bar").classList.add("hidden");
  updateSearchBarVisibility();

  lucide.createIcons();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateExamHeader() {
  const subject = getSubject();
  document.getElementById("exam-code-badge").textContent = state.currentExam.code;
  document.getElementById("exam-title").textContent = state.currentExam.title;
  document.getElementById("exam-description").textContent = state.currentExam.description;
  document.getElementById("exam-teacher-inline").textContent = `(${subject.code} • ${subject.teacher})`;

  document.querySelectorAll(".exam-tab-btn").forEach((btn) => {
    const btnSet = btn.getAttribute("data-set");
    const active = btnSet === String(state.currentSetIndex);
    btn.classList.remove("subject-accent-bg", "text-white", "shadow-sm");
    if (active) {
      btn.classList.add("subject-accent-bg", "text-white", "shadow-sm");
    } else if (btnSet === "random") {
      btn.classList.add("bg-amber-100", "text-amber-900", "hover:bg-amber-200");
    } else if (btnSet === "wrong") {
      btn.classList.add("bg-rose-100", "text-rose-900", "hover:bg-rose-200");
    } else {
      btn.classList.add("text-slate-700", "hover:bg-slate-100");
    }
  });

  const modeBadge = document.getElementById("study-mode-badge");
  const modeLabel = document.getElementById("study-mode-label");
  if (state.studyMode === "exam") {
    modeBadge.textContent = "Chế độ: Thi Thật (Chuẩn Khảo Thí)";
    modeBadge.className = "px-3 py-0.5 text-xs font-semibold rounded-full bg-rose-100 text-rose-800 border border-rose-200";
    if (modeLabel) modeLabel.textContent = `Thi Thật (${state.currentExam.duration || 25}p)`;
  } else {
    modeBadge.textContent = "Chế độ: Luyện Tập (Hiện Giải Thích Ngay)";
    modeBadge.className = "px-3 py-0.5 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200";
    if (modeLabel) modeLabel.textContent = "Luyện Tập Tức Thì";
  }

  const viewLabel = document.getElementById("view-mode-label");
  if (viewLabel) {
    viewLabel.textContent = state.viewMode === "single" ? "Xem toàn bộ (Cuộn)" : "Xem từng câu (Focus)";
  }
}

// ==========================================
// Timer
// ==========================================
function startTimer() {
  updateTimerDisplay();
  state.timerInterval = setInterval(() => {
    state.timeRemaining--;
    updateTimerDisplay();

    if (state.timeRemaining === 300) {
      showToast("Lưu ý: Thời gian làm bài chỉ còn đúng 5 phút!", "warning");
      sfx.playWarning();
    }
    if (state.timeRemaining === 60) {
      showToast("Khẩn cấp: Chỉ còn 1 phút! Hãy kiểm tra các câu chưa làm.", "error");
      sfx.playWarning();
    }
    if (state.timeRemaining <= 0) {
      clearInterval(state.timerInterval);
      state.timeRemaining = 0;
      updateTimerDisplay();
      showToast("Đã hết thời gian làm bài! Hệ thống tự động thu bài và chấm điểm.", "info");
      submitExam(true);
    }
  }, 1000);
}

function updateTimerDisplay() {
  const minutes = Math.floor(state.timeRemaining / 60);
  const seconds = state.timeRemaining % 60;
  const timeStr = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

  const timerEl = document.getElementById("timer-display");
  const timerContainer = document.getElementById("timer-container");
  timerEl.textContent = timeStr;

  const zenTimerEl = document.getElementById("zen-timer-display");
  if (zenTimerEl) zenTimerEl.textContent = timeStr;

  if (state.timeRemaining <= 60) {
    timerContainer.className = "flex items-center gap-2 px-3 py-1.5 rounded-xl font-mono font-bold text-red-700 bg-red-100 border border-red-300 timer-urgent";
  } else if (state.timeRemaining <= 300) {
    timerContainer.className = "flex items-center gap-2 px-3 py-1.5 rounded-xl font-mono font-bold text-amber-700 bg-amber-50 border border-amber-300";
  } else {
    timerContainer.className = "flex items-center gap-2 px-3 py-1.5 rounded-xl font-mono font-bold text-slate-800 bg-slate-50 border border-slate-200 shadow-inner";
  }
}

// ==========================================
// Palette & Navigation
// ==========================================
function renderQuestionPalette() {
  const container = document.getElementById("palette-grid");
  container.innerHTML = "";

  state.currentExam.questions.forEach((_, idx) => {
    const btn = document.createElement("button");
    btn.className = getPaletteBtnClass(idx);
    btn.setAttribute("data-q-idx", idx);
    btn.onclick = () => {
      sfx.playClick();
      goToQuestion(idx);
    };

    const numSpan = document.createElement("span");
    numSpan.textContent = idx + 1;
    btn.appendChild(numSpan);

    if (state.flaggedQuestions[idx]) {
      const flagIcon = document.createElement("span");
      flagIcon.className = "absolute -top-1 -right-1 text-[10px] text-amber-500 font-bold";
      flagIcon.textContent = "★";
      btn.appendChild(flagIcon);
    }
    container.appendChild(btn);
  });
}

function getPaletteBtnClass(idx) {
  let base = "palette-btn relative w-9 h-9 rounded-md text-xs font-semibold flex items-center justify-center smooth-transition border ";
  const isCurrent = idx === state.currentQuestionIndex && state.viewMode === "single";
  const isAnswered = state.userAnswers[idx] !== null;
  const isFlagged = state.flaggedQuestions[idx];

  if (state.isSubmitted) {
    const isCorrect = state.userAnswers[idx] === state.currentExam.questions[idx].correct;
    base += isCorrect
      ? "bg-emerald-600 text-white border-emerald-700 shadow-sm "
      : "bg-red-600 text-white border-red-700 shadow-sm ";
  } else if (isFlagged) {
    base += "bg-amber-100 text-amber-800 border-amber-400 font-bold ";
  } else if (isAnswered) {
    base += "bg-blue-600 text-white border-blue-700 shadow-sm ";
  } else {
    base += "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200 ";
  }

  if (isCurrent) base += "ring-2 ring-slate-900 ring-offset-1 ";
  return base;
}

function goToQuestion(idx) {
  state.currentQuestionIndex = idx;
  if (state.viewMode === "single") {
    renderQuestionContent();
  } else {
    const targetEl = document.getElementById(`question-card-${idx}`);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
      targetEl.classList.add("ring-2", "ring-amber-500");
      setTimeout(() => targetEl.classList.remove("ring-2", "ring-amber-500"), 1200);
    }
  }
  renderQuestionPalette();
}

// ==========================================
// Render Câu Hỏi
// ==========================================
function renderQuestionContent() {
  const container = document.getElementById("question-display-area");
  const navBar = document.getElementById("single-nav-bar");
  container.innerHTML = "";

  if (state.viewMode === "single") {
    const q = state.currentExam.questions[state.currentQuestionIndex];
    container.appendChild(createQuestionCard(q, state.currentQuestionIndex));
    renderSingleNavControls();
    navBar.classList.remove("hidden");
  } else {
    navBar.innerHTML = "";
    navBar.classList.add("hidden");
    const query = state.searchQuery.trim().toLowerCase();
    let shown = 0;

    state.currentExam.questions.forEach((q, idx) => {
      if (query) {
        const hay = `${q.question} ${q.chapter} ${q.options.join(" ")}`.toLowerCase();
        if (!hay.includes(query)) return;
      }
      shown++;
      container.appendChild(createQuestionCard(q, idx));
    });

    if (shown === 0) {
      container.innerHTML = `
        <div class="bg-white rounded-xl p-8 border border-slate-200 text-center text-sm text-slate-500">
          Không tìm thấy câu hỏi nào khớp với từ khóa "<strong>${escapeHtml(state.searchQuery)}</strong>".
        </div>
      `;
    }
  }

  if (state.isSubmitted && state.filterReview !== "all") {
    filterReviewQuestions(state.filterReview);
  }
  lucide.createIcons();
}

function createQuestionCard(q, idx) {
  const card = document.createElement("div");
  card.id = `question-card-${idx}`;
  card.className = "bg-white rounded-xl p-5 md:p-6 border border-slate-200 shadow-sm mb-5 smooth-transition";

  const cardHeader = document.createElement("div");
  cardHeader.className = "flex items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-100 flex-wrap";

  const badgeGroup = document.createElement("div");
  badgeGroup.className = "flex flex-wrap items-center gap-2";

  const numBadge = document.createElement("span");
  numBadge.className = "px-2.5 py-1 text-xs font-bold rounded-md bg-slate-800 text-white";
  numBadge.textContent = `Câu ${idx + 1} / ${state.currentExam.questions.length}`;

  const chapBadge = document.createElement("span");
  chapBadge.className = "px-2.5 py-1 text-xs font-medium rounded-md bg-slate-100 text-slate-700 border border-slate-200";
  chapBadge.textContent = q.chapter;

  const levelBadge = document.createElement("span");
  let levelColor = "bg-slate-100 text-slate-700";
  if (q.level === "Thông hiểu") levelColor = "bg-blue-50 text-blue-700 border border-blue-100";
  if (q.level === "Vận dụng") levelColor = "bg-amber-50 text-amber-700 border border-amber-100";
  if (q.level === "Phân tích") levelColor = "bg-purple-50 text-purple-700 border border-purple-100";
  levelBadge.className = `px-2 py-0.5 text-[11px] font-semibold rounded-md ${levelColor}`;
  levelBadge.textContent = q.level;

  badgeGroup.append(numBadge, chapBadge, levelBadge);

  const actionGroup = document.createElement("div");
  actionGroup.className = "flex items-center gap-1.5";

  const cardFocusBtn = document.createElement("button");
  cardFocusBtn.type = "button";
  cardFocusBtn.className = "flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-50/80 text-amber-900 hover:bg-amber-100 border border-amber-200 smooth-transition";
  cardFocusBtn.innerHTML = `<i data-lucide="maximize-2" class="w-3.5 h-3.5 text-amber-700"></i><span class="hidden sm:inline">Toàn màn hình</span>`;
  cardFocusBtn.onclick = (e) => {
    e.stopPropagation();
    state.currentQuestionIndex = idx;
    toggleQuestionFocus();
  };

  const flagBtn = document.createElement("button");
  flagBtn.type = "button";
  flagBtn.className = `flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold smooth-transition border ${
    state.flaggedQuestions[idx]
      ? "bg-amber-100 text-amber-800 border-amber-300"
      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-amber-50 hover:text-amber-700"
  }`;
  flagBtn.innerHTML = `
    <i data-lucide="flag" class="w-3.5 h-3.5 ${state.flaggedQuestions[idx] ? "fill-amber-600 text-amber-600" : ""}"></i>
    <span>${state.flaggedQuestions[idx] ? "Đã cắm cờ" : "Cắm cờ"}</span>
  `;
  flagBtn.onclick = () => toggleFlag(idx);

  actionGroup.append(cardFocusBtn, flagBtn);
  cardHeader.append(badgeGroup, actionGroup);

  const questionTitle = document.createElement("h3");
  questionTitle.className = "text-base md:text-lg font-semibold text-slate-900 leading-relaxed mb-5";
  questionTitle.textContent = q.question;

  const optionsList = document.createElement("div");
  optionsList.className = "space-y-3";
  const optLabels = ["A", "B", "C", "D"];

  q.options.forEach((optText, optIdx) => {
    const optBtn = document.createElement("button");
    optBtn.type = "button";
    optBtn.className = getOptionBtnClass(idx, optIdx);
    optBtn.disabled = state.isSubmitted && state.studyMode === "exam";
    optBtn.onclick = () => {
      sfx.playClick();
      selectOption(idx, optIdx);
    };

    const optPrefix = document.createElement("span");
    optPrefix.className = getOptionPrefixClass(idx, optIdx);
    optPrefix.textContent = optLabels[optIdx];

    const optBody = document.createElement("span");
    optBody.className = "text-sm md:text-base text-slate-800 font-normal leading-snug";
    optBody.textContent = optText;

    optBtn.append(optPrefix, optBody);
    optionsList.appendChild(optBtn);
  });

  card.append(cardHeader, questionTitle, optionsList);

  if ((state.studyMode === "practice" && state.userAnswers[idx] !== null) || state.isSubmitted) {
    card.appendChild(createPedagogicalCommentaryBox(q, idx));
  }

  return card;
}

function getOptionBtnClass(qIdx, optIdx) {
  let base = "option-btn w-full text-left p-3.5 md:p-4 rounded-xl flex items-start gap-3 smooth-transition ";
  const isSelected = state.userAnswers[qIdx] === optIdx;
  const isCorrect = optIdx === state.currentExam.questions[qIdx].correct;

  if (state.isSubmitted || (state.studyMode === "practice" && state.userAnswers[qIdx] !== null)) {
    if (isCorrect) base += "is-correct-answer ";
    else if (isSelected) base += "is-wrong-answer ";
    else base += "bg-white opacity-60 border-slate-200 ";
  } else {
    base += isSelected ? "selected " : "bg-white ";
  }
  return base;
}

function getOptionPrefixClass(qIdx, optIdx) {
  let base = "w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 smooth-transition ";
  const isSelected = state.userAnswers[qIdx] === optIdx;
  const isCorrect = optIdx === state.currentExam.questions[qIdx].correct;

  if (state.isSubmitted || (state.studyMode === "practice" && state.userAnswers[qIdx] !== null)) {
    if (isCorrect) base += "bg-emerald-600 text-white ";
    else if (isSelected) base += "bg-red-600 text-white ";
    else base += "bg-slate-100 text-slate-600 ";
  } else {
    base += isSelected ? "subject-accent-bg text-white " : "bg-slate-100 text-slate-700 border border-slate-200 ";
  }
  return base;
}

function createPedagogicalCommentaryBox(q, qIdx) {
  const box = document.createElement("div");
  box.className = "mt-5 pt-4 border-t border-slate-200/80 bg-slate-50/70 p-4 rounded-xl space-y-3";

  const isCorrect = state.userAnswers[qIdx] === q.correct;
  const correctLabel = ["A", "B", "C", "D"][q.correct];

  box.innerHTML = `
    <div class="flex items-center gap-2">
      <div class="w-6 h-6 rounded-full flex items-center justify-center ${isCorrect ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}">
        <i data-lucide="${isCorrect ? "check-circle-2" : "alert-circle"}" class="w-4 h-4"></i>
      </div>
      <span class="text-xs md:text-sm font-bold uppercase tracking-wider ${isCorrect ? "text-emerald-800" : "text-red-800"}">
        ${isCorrect ? "ĐÁP ÁN CHÍNH XÁC" : "CHƯA CHÍNH XÁC - CẦN LƯU Ý"}
      </span>
    </div>
    <div class="text-xs md:text-sm text-slate-700">
      <strong>Đáp án đúng:</strong>
      <span class="font-semibold text-emerald-800">${correctLabel}. ${escapeHtml(q.options[q.correct])}</span>
    </div>
    <div class="text-xs md:text-sm text-slate-700 bg-white p-3 rounded-lg border border-slate-200/60 leading-relaxed">
      <div class="font-semibold text-slate-900 mb-1 flex items-center gap-1.5">
        <i data-lucide="book-open" class="w-4 h-4 subject-accent-text"></i>
        Luận giải chi tiết:
      </div>
      <div>${escapeHtml(q.explanation)}</div>
    </div>
    <div class="text-xs md:text-sm text-amber-900 bg-amber-50/80 p-3 rounded-lg border border-amber-200/70 leading-relaxed">
      <div class="font-semibold text-amber-950 mb-1 flex items-center gap-1.5">
        <i data-lucide="shield-alert" class="w-4 h-4 text-amber-700"></i>
        Nhận diện bẫy trắc nghiệm:
      </div>
      <div>${escapeHtml(q.trapAnalysis)}</div>
    </div>
  `;
  return box;
}

function renderSingleNavControls() {
  const container = document.getElementById("single-nav-bar");
  container.className = "flex items-center justify-between mt-6 pt-4 border-t border-slate-200";
  container.innerHTML = "";

  const totalQ = state.currentExam.questions.length;
  const isFirst = state.currentQuestionIndex === 0;
  const isLast = state.currentQuestionIndex === totalQ - 1;

  const prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.disabled = isFirst;
  prevBtn.className = `flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-semibold border smooth-transition ${
    isFirst ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed" : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
  }`;
  prevBtn.innerHTML = `<i data-lucide="arrow-left" class="w-4 h-4"></i><span>Câu trước</span>`;
  prevBtn.onclick = () => {
    if (!isFirst) {
      sfx.playClick();
      goToQuestion(state.currentQuestionIndex - 1);
    }
  };

  const statusLabel = document.createElement("span");
  statusLabel.className = "text-xs md:text-sm text-slate-500 font-medium";
  statusLabel.textContent = `Câu ${state.currentQuestionIndex + 1} / ${totalQ}`;

  const nextBtn = document.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = `flex items-center gap-1.5 px-5 py-2.5 rounded-lg text-sm font-semibold smooth-transition ${
    isLast ? "bg-slate-800 text-white hover:bg-slate-900" : "subject-accent-bg text-white hover:opacity-95 shadow-sm"
  }`;
  nextBtn.innerHTML = isLast
    ? `<span>Kiểm tra & Nộp bài</span><i data-lucide="check" class="w-4 h-4"></i>`
    : `<span>Câu tiếp theo</span><i data-lucide="arrow-right" class="w-4 h-4"></i>`;
  nextBtn.onclick = () => {
    sfx.playClick();
    if (!isLast) goToQuestion(state.currentQuestionIndex + 1);
    else promptSubmitModal();
  };

  container.append(prevBtn, statusLabel, nextBtn);
}

function selectOption(qIdx, optIdx) {
  if (state.isSubmitted && state.studyMode === "exam") return;
  state.userAnswers[qIdx] = optIdx;

  // Nếu ở chế độ Luyện tập, ghi nhận ngay vào ngân hàng câu sai/đúng
  if (state.studyMode === "practice") {
    const q = state.currentExam.questions[qIdx];
    updateWrongBankSingle(state.currentSubjectId, q.question, optIdx === q.correct);
  }

  updateProgressStats();
  renderQuestionPalette();

  if (state.viewMode === "single") {
    renderQuestionContent();
  } else {
    const card = document.getElementById(`question-card-${qIdx}`);
    if (card) {
      card.replaceWith(createQuestionCard(state.currentExam.questions[qIdx], qIdx));
      lucide.createIcons();
    }
  }
}

function toggleFlag(qIdx) {
  state.flaggedQuestions[qIdx] = !state.flaggedQuestions[qIdx];
  sfx.playFlag();
  renderQuestionPalette();
  updateProgressStats();

  if (state.viewMode === "single") {
    renderQuestionContent();
  } else {
    const card = document.getElementById(`question-card-${qIdx}`);
    if (card) {
      card.replaceWith(createQuestionCard(state.currentExam.questions[qIdx], qIdx));
      lucide.createIcons();
    }
  }
}

function updateProgressStats() {
  const total = state.currentExam ? state.currentExam.questions.length : 0;
  const answered = state.userAnswers.filter((a) => a !== null).length;
  const flagged = state.flaggedQuestions.filter(Boolean).length;
  const remaining = Math.max(0, total - answered);

  document.getElementById("stat-answered").textContent = answered;
  document.getElementById("stat-remaining").textContent = remaining;
  document.getElementById("stat-flagged").textContent = flagged;

  const pct = total > 0 ? Math.round((answered / total) * 100) : 0;
  document.getElementById("progress-bar-fill").style.width = `${pct}%`;
  document.getElementById("progress-bar-text").textContent = `${pct}% (${answered}/${total})`;
}

// ==========================================
// Wrong Bank Management (LocalStorage)
// ==========================================
function loadWrongBankMap() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.wrongBank) || "{}");
  } catch (e) {
    return {};
  }
}

function getWrongBankForSubject(subjectId) {
  const map = loadWrongBankMap();
  return Array.isArray(map[subjectId]) ? map[subjectId] : [];
}

function updateWrongBankSingle(subjectId, questionText, isCorrect) {
  const map = loadWrongBankMap();
  const list = new Set(Array.isArray(map[subjectId]) ? map[subjectId] : []);
  const key = normalizeQuestionKey(questionText);
  if (isCorrect) list.delete(key);
  else list.add(key);
  map[subjectId] = [...list];
  localStorage.setItem(STORAGE_KEYS.wrongBank, JSON.stringify(map));
  renderExamTabs();
  updateExamHeader();
  lucide.createIcons();
}

function syncWrongBankAfterSubmit(subjectId) {
  const map = loadWrongBankMap();
  const list = new Set(Array.isArray(map[subjectId]) ? map[subjectId] : []);
  state.currentExam.questions.forEach((q, idx) => {
    const key = normalizeQuestionKey(q.question);
    if (state.userAnswers[idx] === q.correct) {
      list.delete(key);
    } else {
      list.add(key);
    }
  });
  map[subjectId] = [...list];
  localStorage.setItem(STORAGE_KEYS.wrongBank, JSON.stringify(map));
  renderExamTabs();
  updateExamHeader();
}

// ==========================================
// Nộp Bài & Chấm Điểm
// ==========================================
function promptSubmitModal() {
  const total = state.currentExam.questions.length;
  const unAnswered = [];
  state.userAnswers.forEach((ans, idx) => {
    if (ans === null) unAnswered.push(idx + 1);
  });

  const modal = document.getElementById("confirm-submit-modal");
  const modalText = document.getElementById("confirm-submit-text");

  if (unAnswered.length > 0) {
    modalText.innerHTML = `
      <div class="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-sm mb-3">
        <strong>Nhắc nhở:</strong> Em còn <strong>${unAnswered.length} câu</strong> chưa chọn đáp án:
        <span class="font-mono text-red-600 font-bold">${unAnswered.join(", ")}</span>.
      </div>
      <p class="text-slate-600 text-sm">Em có chắc chắn muốn nộp bài ngay lúc này không?</p>
    `;
  } else {
    modalText.innerHTML = `<p class="text-slate-700 text-sm">Em đã hoàn thành đủ <strong>${total}/${total} câu hỏi</strong>. Bấm "Xác nhận nộp bài" để chấm điểm và xem phân tích chi tiết.</p>`;
  }

  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function closeSubmitModal() {
  const modal = document.getElementById("confirm-submit-modal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
}

function submitExam(isForced = false) {
  closeSubmitModal();
  clearInterval(state.timerInterval);
  if (state.isQuestionFocus) {
    state.isQuestionFocus = false;
    document.getElementById("zen-focus-overlay").classList.add("hidden");
    document.body.classList.remove("overflow-hidden");
  }

  state.isSubmitted = true;
  state.endTime = new Date();

  const totalQ = state.currentExam.questions.length;
  const totalDurationSec = (state.currentExam.duration || 25) * 60;
  const spentSec = Math.max(0, totalDurationSec - state.timeRemaining);
  const timeFormatted = `${Math.floor(spentSec / 60)} phút ${spentSec % 60} giây`;

  let correctCount = 0;
  const chapterBreakdown = {};

  state.currentExam.questions.forEach((q, idx) => {
    const chap = q.chapter || "Nội dung tổng hợp";
    if (!chapterBreakdown[chap]) chapterBreakdown[chap] = { total: 0, correct: 0 };
    chapterBreakdown[chap].total++;
    if (state.userAnswers[idx] === q.correct) {
      correctCount++;
      chapterBreakdown[chap].correct++;
    }
  });

  const finalScore = Number(((correctCount / totalQ) * 10).toFixed(2));
  const subject = getSubject();

  syncWrongBankAfterSubmit(subject.id);

  saveExamAttempt({
    date: new Date().toLocaleString("vi-VN"),
    subjectId: subject.id,
    subjectName: subject.name,
    subjectCode: subject.code,
    teacher: subject.teacher,
    examCode: state.currentExam.code,
    examTitle: state.currentExam.title,
    score: finalScore,
    correctCount,
    totalQuestions: totalQ,
    timeSpent: timeFormatted
  });

  renderResultsPanel(finalScore, correctCount, timeFormatted, chapterBreakdown);
  renderQuestionPalette();
  renderQuestionContent();

  if (finalScore >= 8.0) {
    sfx.playFanfare();
    triggerConfetti();
  }
}

function renderResultsPanel(score, correctCount, timeFormatted, breakdown) {
  document.getElementById("exam-active-panel").classList.add("hidden");
  const panel = document.getElementById("results-panel");
  panel.classList.remove("hidden");

  const subject = getSubject();
  document.getElementById("res-score-badge").textContent = `${score} / 10.0`;
  document.getElementById("res-correct-badge").textContent = `${correctCount} / ${state.currentExam.questions.length} câu đúng`;
  document.getElementById("res-time-badge").textContent = timeFormatted;
  document.getElementById("res-teacher-header").innerHTML = `<i data-lucide="user-check" class="w-4 h-4"></i><span>ĐÁNH GIÁ GIẢNG VIÊN • ${escapeHtml(subject.teacher.toUpperCase())}</span>`;

  const evaluation = getTeacherPedagogicalEvaluation(subject, score);
  const titleEl = document.getElementById("res-grade-title");
  titleEl.textContent = evaluation.title;
  titleEl.className = `text-xl sm:text-2xl font-bold ${evaluation.titleColor}`;
  document.getElementById("res-teacher-comment").textContent = evaluation.comment;

  const adviceList = document.getElementById("res-teacher-advice");
  adviceList.innerHTML = evaluation.advice.map((item) => `
    <li class="flex items-start gap-2 text-xs md:text-sm text-slate-700">
      <i data-lucide="check" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
      <span>${escapeHtml(item)}</span>
    </li>
  `).join("");

  const breakdownContainer = document.getElementById("res-chapter-breakdown");
  breakdownContainer.innerHTML = "";
  Object.entries(breakdown).forEach(([chap, data]) => {
    const pct = data.total > 0 ? Math.round((data.correct / data.total) * 100) : 0;
    const barColor = pct < 50 ? "bg-red-600" : pct < 75 ? "bg-amber-500" : "bg-emerald-600";
    const card = document.createElement("div");
    card.className = "p-3 bg-slate-50 rounded-lg border border-slate-200/80";
    card.innerHTML = `
      <div class="flex items-center justify-between gap-2 mb-1.5 text-xs">
        <span class="font-semibold text-slate-800">${escapeHtml(chap)}</span>
        <span class="font-bold text-slate-700 shrink-0">${data.correct}/${data.total} (${pct}%)</span>
      </div>
      <div class="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
        <div class="${barColor} h-2 rounded-full transition-all duration-500" style="width: ${pct}%"></div>
      </div>
    `;
    breakdownContainer.appendChild(card);
  });

  window.scrollTo({ top: 0, behavior: "smooth" });
  lucide.createIcons();
}

function getTeacherPedagogicalEvaluation(subject, score) {
  const p = subject.pedagogicalProfile;
  if (score >= 9.0) {
    return { title: p.excellentTitle, titleColor: "text-emerald-700", comment: p.excellentComment, advice: p.goodAdvice };
  }
  if (score >= 8.0) {
    return {
      title: `LOẠI GIỎI — NẮM VỮNG KIẾN THỨC ${subject.shortName}`,
      titleColor: "text-blue-700",
      comment: `Kết quả bài làm môn ${subject.name} rất tốt! Em đã nắm vững các nội dung cốt lõi trong chương trình của ${subject.teacher}. Cần chú ý thêm một vài câu vận dụng phân loại cao.`,
      advice: p.goodAdvice
    };
  }
  if (score >= 6.5) {
    return {
      title: "LOẠI KHÁ — CẦN CẢNH GIÁC CÁC BẪY TRẮC NGHIỆM",
      titleColor: "text-amber-700",
      comment: p.fairComment,
      advice: p.lowAdvice
    };
  }
  if (score >= 5.0) {
    return {
      title: "TRUNG BÌNH — CẦN HỆ THỐNG HÓA LẠI KIẾN THỨC",
      titleColor: "text-orange-700",
      comment: `Mức độ nắm bài môn ${subject.name} mới ở ngưỡng cơ bản. Em nên rà soát lại phần làm sai và ôn tập theo từng chương trước kỳ thi chính thức.`,
      advice: p.lowAdvice
    };
  }
  return {
    title: `CHƯA ĐẠT — CẦN ÔN TẬP CẤP TỐC THEO SỔ TAY ${subject.shortName}`,
    titleColor: "text-red-700",
    comment: `Kết quả cho thấy em đang bị hổng nhiều mảng kiến thức trọng tâm môn ${subject.name}. Hãy mở Sổ tay cốt lõi và làm lại ở chế độ Luyện Tập Tức Thì.`,
    advice: p.lowAdvice
  };
}

function triggerConfetti() {
  if (typeof confetti === "function") {
    confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
  }
}

function backToResultsPanel() {
  document.getElementById("results-panel").classList.remove("hidden");
  document.getElementById("exam-active-panel").classList.add("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function startReviewMode() {
  document.getElementById("results-panel").classList.add("hidden");
  document.getElementById("exam-active-panel").classList.remove("hidden");
  document.getElementById("review-filter-bar").classList.remove("hidden");

  state.viewMode = "list";
  updateExamHeader();
  updateSearchBarVisibility();
  renderQuestionContent();
  renderQuestionPalette();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function filterReviewQuestions(type) {
  state.filterReview = type;
  document.querySelectorAll(".filter-btn").forEach((btn) => {
    const active = btn.getAttribute("data-filter") === type;
    btn.classList.toggle("subject-accent-bg", active);
    btn.classList.toggle("text-white", active);
    btn.classList.toggle("bg-white", !active);
    btn.classList.toggle("text-slate-700", !active);
  });

  document.querySelectorAll("[id^='question-card-']").forEach((card) => {
    const idx = parseInt(card.id.replace("question-card-", ""), 10);
    const isCorrect = state.userAnswers[idx] === state.currentExam.questions[idx].correct;
    const isFlagged = state.flaggedQuestions[idx];
    const show =
      type === "all" ||
      (type === "wrong" && !isCorrect) ||
      (type === "flagged" && isFlagged);
    card.classList.toggle("hidden", !show);
  });
}

// ==========================================
// Sổ Tay Cốt Lõi
// ==========================================
function renderCheatSheet() {
  const container = document.getElementById("cheatsheet-content");
  const subject = getSubject();
  container.innerHTML = "";

  const sources = Array.isArray(subject.vkuSources) ? subject.vkuSources : [];
  if (sources.length > 0) {
    const srcBlock = document.createElement("div");
    srcBlock.className = "mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200/80";
    srcBlock.innerHTML = `
      <h4 class="text-xs md:text-sm font-bold text-emerald-950 mb-1.5 flex items-center gap-1.5">
        <i data-lucide="shield-check" class="w-4 h-4 text-emerald-700 shrink-0"></i>
        <span>Nguồn Học Liệu & Đề Cương Chính Thức VKU</span>
      </h4>
      <ul class="space-y-1">
        ${sources.map((src) => `
          <li class="text-xs text-emerald-900 leading-relaxed">• <strong>${escapeHtml(src.label)}:</strong> ${escapeHtml(src.detail)}</li>
        `).join("")}
      </ul>
    `;
    container.appendChild(srcBlock);
  }

  subject.cheatSheet.forEach((item) => {
    const block = document.createElement("div");
    block.className = "mb-5 pb-4 border-b border-slate-100 last:border-b-0";
    block.innerHTML = `
      <h4 class="text-sm md:text-base font-bold subject-accent-text mb-2.5 flex items-center gap-1.5">
        <i data-lucide="bookmark" class="w-4 h-4 shrink-0"></i>
        <span>${escapeHtml(item.chapter)}</span>
      </h4>
      <ul class="space-y-1.5">
        ${item.points.map((pt) => `
          <li class="text-xs md:text-sm text-slate-700 flex items-start gap-2 leading-relaxed">
            <span class="subject-accent-text font-bold">•</span>
            <span>${escapeHtml(pt)}</span>
          </li>
        `).join("")}
      </ul>
    `;
    container.appendChild(block);
  });
}

function openCheatSheetModal() {
  const modal = document.getElementById("cheatsheet-modal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  lucide.createIcons();
}

function closeCheatSheetModal() {
  const modal = document.getElementById("cheatsheet-modal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
}

// ==========================================
// Flashcard Ôn Nhanh
// ==========================================
function openFlashcardModal() {
  state.flashcards = state.currentExam.questions.map((q) => JSON.parse(JSON.stringify(q)));
  state.flashcardIndex = 0;
  state.flashcardFlipped = false;

  document.getElementById("flashcard-subtitle").textContent = `${getSubject().shortName} • ${state.currentExam.code} • Bấm vào thẻ để xem đáp án`;
  const modal = document.getElementById("flashcard-modal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  renderFlashcard();
}

function closeFlashcardModal() {
  const modal = document.getElementById("flashcard-modal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
}

function flipFlashcard() {
  state.flashcardFlipped = !state.flashcardFlipped;
  sfx.playClick();
  renderFlashcard();
}

function moveFlashcard(dir) {
  const total = state.flashcards.length;
  if (total === 0) return;
  state.flashcardIndex = (state.flashcardIndex + dir + total) % total;
  state.flashcardFlipped = false;
  sfx.playClick();
  renderFlashcard();
}

function shuffleFlashcards() {
  for (let i = state.flashcards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [state.flashcards[i], state.flashcards[j]] = [state.flashcards[j], state.flashcards[i]];
  }
  state.flashcardIndex = 0;
  state.flashcardFlipped = false;
  sfx.playFlag();
  renderFlashcard();
}

function renderFlashcard() {
  const card = state.flashcards[state.flashcardIndex];
  if (!card) return;
  document.getElementById("flashcard-counter").textContent = `Thẻ ${state.flashcardIndex + 1} / ${state.flashcards.length}`;
  const surface = document.getElementById("flashcard-surface");
  const optLabels = ["A", "B", "C", "D"];

  if (!state.flashcardFlipped) {
    surface.innerHTML = `
      <div class="space-y-3">
        <div class="flex items-center justify-between gap-2">
          <span class="px-2.5 py-0.5 rounded-md text-xs font-bold bg-slate-100 text-slate-700">${escapeHtml(card.chapter)}</span>
          <span class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800">Mặt trước • Câu hỏi</span>
        </div>
        <h4 class="text-base sm:text-lg font-bold text-slate-900 leading-relaxed pt-2">${escapeHtml(card.question)}</h4>
      </div>
      <div class="pt-6 text-xs text-slate-400 font-medium flex items-center gap-1.5">
        <i data-lucide="mouse-pointer-click" class="w-4 h-4"></i>
        <span>Nhấn vào thẻ để xem đáp án đúng và giải thích</span>
      </div>
    `;
  } else {
    surface.innerHTML = `
      <div class="space-y-3">
        <div class="flex items-center justify-between gap-2">
          <span class="px-2.5 py-0.5 rounded-md text-xs font-bold bg-emerald-100 text-emerald-800">Đáp án: ${optLabels[card.correct]}</span>
          <span class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-600">Mặt sau • Lời giải</span>
        </div>
        <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm sm:text-base font-bold text-emerald-900">
          ${optLabels[card.correct]}. ${escapeHtml(card.options[card.correct])}
        </div>
        <div class="text-xs sm:text-sm text-slate-700 leading-relaxed">
          <strong>Giải thích:</strong> ${escapeHtml(card.explanation)}
        </div>
        <div class="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
          <strong>Lưu ý bẫy:</strong> ${escapeHtml(card.trapAnalysis)}
        </div>
      </div>
    `;
  }
  lucide.createIcons();
}

// ==========================================
// Lịch Sử & Thống Kê 3 Môn
// ==========================================
function loadExamHistory() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.history) || "[]");
  } catch (e) {
    return [];
  }
}

function saveExamAttempt(attempt) {
  try {
    const history = loadExamHistory();
    history.unshift(attempt);
    if (history.length > 60) history.length = 60;
    localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history));
    updateHistoryBadge();
  } catch (e) {
    console.error("Lỗi lưu lịch sử", e);
  }
}

function updateHistoryBadge() {
  const countEl = document.getElementById("history-count-badge");
  if (countEl) countEl.textContent = loadExamHistory().length;
}

function setHistoryFilter(subjectId) {
  state.historyFilter = subjectId;
  renderHistoryModalBody();
}

function openHistoryModal() {
  const modal = document.getElementById("history-modal");
  renderHistoryModalBody();
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  lucide.createIcons();
}

function renderHistoryModalBody() {
  const history = loadExamHistory();
  const summaryEl = document.getElementById("history-subject-summary");
  summaryEl.innerHTML = SUBJECT_ORDER.map((id) => {
    const subj = window.VKU_SUBJECTS[id];
    const items = history.filter((h) => h.subjectId === id);
    const avg = items.length ? (items.reduce((a, b) => a + Number(b.score || 0), 0) / items.length).toFixed(1) : "--";
    const best = items.length ? Math.max(...items.map((b) => Number(b.score || 0))).toFixed(1) : "--";
    return `
      <div class="bg-white rounded-xl p-3 border border-slate-200">
        <div class="text-[11px] font-bold text-slate-500">${escapeHtml(subj.shortName)} • ${escapeHtml(subj.code)}</div>
        <div class="text-xs font-bold text-slate-900 truncate mt-0.5">${escapeHtml(subj.teacher)}</div>
        <div class="flex items-center justify-between text-[11px] text-slate-600 mt-2">
          <span>Số lượt: <strong>${items.length}</strong></span>
          <span>TB: <strong>${avg}</strong></span>
          <span>Cao nhất: <strong class="text-emerald-700">${best}</strong></span>
        </div>
      </div>
    `;
  }).join("");

  document.querySelectorAll(".hist-filter-btn").forEach((btn) => {
    const active = btn.getAttribute("data-hist-filter") === state.historyFilter;
    btn.className = `hist-filter-btn px-2.5 py-1 rounded-lg text-xs font-bold ${
      active ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
    }`;
  });

  const listContainer = document.getElementById("history-list");
  const filtered = state.historyFilter === "all"
    ? history
    : history.filter((item) => item.subjectId === state.historyFilter);

  if (filtered.length === 0) {
    listContainer.innerHTML = `
      <div class="text-center py-8 text-slate-500 text-sm">
        <i data-lucide="inbox" class="w-8 h-8 mx-auto text-slate-300 mb-2"></i>
        Chưa có lượt làm bài nào được lưu cho bộ lọc này.
      </div>
    `;
  } else {
    listContainer.innerHTML = filtered.map((item) => {
      const scoreColor = item.score >= 8 ? "text-emerald-700" : item.score >= 6.5 ? "text-blue-700" : "text-red-700";
      return `
        <div class="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 flex items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-2 mb-1 flex-wrap">
              <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-900 text-white">${escapeHtml(item.subjectCode || item.subjectId || "VKU")}</span>
              <span class="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-100 text-rose-800">${escapeHtml(item.examCode)}</span>
              <span class="text-xs text-slate-500">${escapeHtml(item.date)}</span>
            </div>
            <div class="text-xs md:text-sm font-semibold text-slate-800 truncate">${escapeHtml(item.examTitle)}</div>
            <div class="text-xs text-slate-500 mt-0.5">Thời gian: ${escapeHtml(item.timeSpent)}</div>
          </div>
          <div class="text-right shrink-0">
            <div class="text-base md:text-lg font-black ${scoreColor}">
              ${item.score} <span class="text-xs font-normal text-slate-500">/ 10</span>
            </div>
            <div class="text-xs text-slate-500 font-medium">${item.correctCount}/${item.totalQuestions} câu</div>
          </div>
        </div>
      `;
    }).join("");
  }
  lucide.createIcons();
}

function closeHistoryModal() {
  const modal = document.getElementById("history-modal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
}

function clearExamHistory() {
  if (confirm("Em có chắc chắn muốn xóa toàn bộ lịch sử thi đã lưu của cả 3 môn không?")) {
    localStorage.removeItem(STORAGE_KEYS.history);
    updateHistoryBadge();
    renderHistoryModalBody();
  }
}

function printExamSheet() {
  window.print();
}

function showToast(message, type = "info") {
  const toastContainer = document.getElementById("toast-container");
  const toast = document.createElement("div");

  let typeClasses = "bg-slate-900 text-white";
  if (type === "warning") typeClasses = "bg-amber-600 text-white";
  if (type === "error") typeClasses = "bg-red-700 text-white";
  if (type === "success") typeClasses = "bg-emerald-700 text-white";

  toast.className = `px-4 py-2.5 rounded-lg text-xs md:text-sm font-medium shadow-lg flex items-center gap-2 smooth-transition transform translate-y-2 opacity-0 ${typeClasses}`;
  toast.textContent = message;
  toastContainer.appendChild(toast);

  setTimeout(() => toast.classList.remove("translate-y-2", "opacity-0"), 10);
  setTimeout(() => {
    toast.classList.add("opacity-0", "translate-y-2");
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// ==========================================
// Zen Focus Mode & Sidebar Toggle
// ==========================================
function toggleQuestionFocus() {
  state.isQuestionFocus = !state.isQuestionFocus;
  const overlay = document.getElementById("zen-focus-overlay");

  if (state.isQuestionFocus) {
    overlay.classList.remove("hidden");
    document.body.classList.add("overflow-hidden");
    renderZenFocusContent();
    showToast("Đã bật Zen Focus Mode (nhấn Esc để thoát)", "info");
  } else {
    overlay.classList.add("hidden");
    document.body.classList.remove("overflow-hidden");
    document.getElementById("zen-palette-modal")?.classList.add("hidden");
    renderQuestionContent();
    renderQuestionPalette();
  }
}

function renderZenFocusContent() {
  const qIdx = state.currentQuestionIndex;
  const q = state.currentExam.questions[qIdx];
  const container = document.getElementById("zen-question-card-body");
  container.innerHTML = "";

  const card = document.createElement("div");
  card.className = "bg-white rounded-3xl p-6 sm:p-8 md:p-10 border border-slate-200 shadow-2xl";

  const badgesDiv = document.createElement("div");
  badgesDiv.className = "flex flex-wrap items-center gap-2 mb-4 pb-3 border-b border-slate-100";
  badgesDiv.innerHTML = `
    <span class="px-3 py-1 text-xs font-bold rounded-md bg-slate-900 text-white">Câu ${qIdx + 1} / ${state.currentExam.questions.length}</span>
    <span class="px-3 py-1 text-xs font-medium rounded-md bg-slate-100 text-slate-700 border border-slate-200">${escapeHtml(q.chapter)}</span>
    <span class="px-2.5 py-1 text-xs font-semibold rounded-md bg-blue-50 text-blue-700 border border-blue-100">${escapeHtml(q.level)}</span>
  `;

  const title = document.createElement("h2");
  title.className = "text-lg sm:text-xl md:text-2xl font-bold text-slate-900 leading-relaxed mb-6";
  title.textContent = q.question;

  const optionsDiv = document.createElement("div");
  optionsDiv.className = "space-y-3.5";
  const optLabels = ["A", "B", "C", "D"];

  q.options.forEach((optText, optIdx) => {
    const optBtn = document.createElement("button");
    optBtn.type = "button";
    optBtn.className = getOptionBtnClass(qIdx, optIdx) + " p-4 md:p-5 text-left";
    optBtn.disabled = state.isSubmitted && state.studyMode === "exam";
    optBtn.onclick = () => {
      sfx.playClick();
      selectOption(qIdx, optIdx);
      renderZenFocusContent();
    };

    const optPrefix = document.createElement("span");
    optPrefix.className = getOptionPrefixClass(qIdx, optIdx);
    optPrefix.textContent = optLabels[optIdx];

    const optBody = document.createElement("span");
    optBody.className = "text-sm sm:text-base md:text-lg text-slate-800 font-medium leading-snug";
    optBody.textContent = optText;

    optBtn.append(optPrefix, optBody);
    optionsDiv.appendChild(optBtn);
  });

  card.append(badgesDiv, title, optionsDiv);
  if (state.isSubmitted || (state.studyMode === "practice" && state.userAnswers[qIdx] !== null)) {
    card.appendChild(createPedagogicalCommentaryBox(q, qIdx));
  }

  container.appendChild(card);
  updateZenControls();
  lucide.createIcons();
}

function updateZenControls() {
  const qIdx = state.currentQuestionIndex;
  const total = state.currentExam.questions.length;

  document.getElementById("zen-exam-code").textContent = state.currentExam.code;
  document.getElementById("zen-question-num").textContent = `Câu ${qIdx + 1} / ${total}`;
  document.getElementById("zen-timer-display").textContent = document.getElementById("timer-display").textContent;

  const prevBtn = document.getElementById("zen-prev-btn");
  prevBtn.disabled = qIdx === 0;
  prevBtn.className = qIdx === 0
    ? "flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed"
    : "flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 smooth-transition";

  const nextBtn = document.getElementById("zen-next-btn");
  if (qIdx === total - 1) {
    nextBtn.innerHTML = `<span>Kiểm tra & Nộp bài</span><i data-lucide="check-circle" class="w-4 h-4"></i>`;
    nextBtn.className = "flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold bg-emerald-700 text-white hover:bg-emerald-800 shadow-md smooth-transition";
  } else {
    nextBtn.innerHTML = `<span>Câu tiếp theo (→)</span><i data-lucide="arrow-right" class="w-4 h-4"></i>`;
    nextBtn.className = "flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold subject-accent-bg text-white hover:opacity-95 shadow-md smooth-transition";
  }

  const isFlagged = state.flaggedQuestions[qIdx];
  const flagBtn = document.getElementById("zen-flag-btn");
  document.getElementById("zen-flag-text").textContent = isFlagged ? "Đã cắm cờ (F)" : "Cắm cờ (F)";
  flagBtn.className = isFlagged
    ? "flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300 shadow-sm smooth-transition"
    : "flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200 hover:bg-amber-50 hover:text-amber-800 smooth-transition";

  const answered = state.userAnswers.filter((a) => a !== null).length;
  document.getElementById("zen-progress-text").textContent = `Tiến độ: ${answered}/${total} câu`;
}

function goToZenQuestion(direction) {
  const newIdx = state.currentQuestionIndex + direction;
  if (newIdx >= 0 && newIdx < state.currentExam.questions.length) {
    sfx.playClick();
    state.currentQuestionIndex = newIdx;
    renderZenFocusContent();
  } else if (newIdx >= state.currentExam.questions.length) {
    promptSubmitModal();
  }
}

function toggleZenFlag() {
  toggleFlag(state.currentQuestionIndex);
  updateZenControls();
}

function toggleZenPaletteModal() {
  const modal = document.getElementById("zen-palette-modal");
  modal.classList.toggle("hidden");
  if (!modal.classList.contains("hidden")) {
    renderZenPaletteGrid();
    lucide.createIcons();
  }
}

function renderZenPaletteGrid() {
  const grid = document.getElementById("zen-palette-grid");
  grid.innerHTML = "";
  state.currentExam.questions.forEach((_, idx) => {
    const btn = document.createElement("button");
    btn.className = getPaletteBtnClass(idx) + " w-9 h-9 text-xs font-bold";
    btn.onclick = () => {
      sfx.playClick();
      state.currentQuestionIndex = idx;
      toggleZenPaletteModal();
      renderZenFocusContent();
    };
    const numSpan = document.createElement("span");
    numSpan.textContent = idx + 1;
    btn.appendChild(numSpan);
    if (state.flaggedQuestions[idx]) {
      const flagIcon = document.createElement("span");
      flagIcon.className = "absolute -top-1 -right-1 text-[10px] text-amber-500 font-bold";
      flagIcon.textContent = "★";
      btn.appendChild(flagIcon);
    }
    grid.appendChild(btn);
  });
}

function toggleSidebar() {
  state.isSidebarCollapsed = !state.isSidebarCollapsed;
  const qCol = document.getElementById("question-column");
  const pCol = document.getElementById("palette-column");
  const restoreBtn = document.getElementById("restore-sidebar-btn");

  qCol.classList.toggle("lg:col-span-8", !state.isSidebarCollapsed);
  qCol.classList.toggle("lg:col-span-12", state.isSidebarCollapsed);
  pCol.classList.toggle("hidden", state.isSidebarCollapsed);
  if (restoreBtn) {
    restoreBtn.classList.toggle("hidden", !state.isSidebarCollapsed);
    restoreBtn.classList.toggle("inline-flex", state.isSidebarCollapsed);
  }
  lucide.createIcons();
  showToast(state.isSidebarCollapsed ? "Đã mở rộng khung câu hỏi 100%" : "Đã hiện lại Bảng số câu", "info");
}

function updateSearchBarVisibility() {
  const bar = document.getElementById("list-search-bar");
  if (bar) bar.classList.toggle("hidden", state.viewMode !== "list");
}

function clearQuestionSearch() {
  state.searchQuery = "";
  const input = document.getElementById("question-search-input");
  if (input) input.value = "";
  document.getElementById("clear-search-btn")?.classList.add("hidden");
  renderQuestionContent();
}

// ==========================================
// Event Listeners & Keyboard Shortcuts
// ==========================================
function setupEventListeners() {
  window.addEventListener("keydown", (e) => {
    if (["INPUT", "TEXTAREA"].includes(e.target.tagName)) return;

    if (e.key === "Escape") {
      const pModal = document.getElementById("zen-palette-modal");
      if (pModal && !pModal.classList.contains("hidden")) {
        pModal.classList.add("hidden");
        return;
      }
      if (state.isQuestionFocus) {
        toggleQuestionFocus();
        return;
      }
      closeFlashcardModal();
      closeCheatSheetModal();
      closeHistoryModal();
      closeSubmitModal();
      return;
    }

    const flashcardOpen = !document.getElementById("flashcard-modal")?.classList.contains("hidden");
    if (flashcardOpen) {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        moveFlashcard(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        moveFlashcard(1);
      } else if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        flipFlashcard();
      }
      return;
    }

    const anyModalOpen = ["cheatsheet-modal", "history-modal", "confirm-submit-modal"]
      .some((id) => !document.getElementById(id)?.classList.contains("hidden"));
    if (anyModalOpen) return;

    if (e.key === "z" || e.key === "Z") {
      toggleQuestionFocus();
      return;
    }

    if ((state.viewMode === "single" || state.isQuestionFocus) && !state.isSubmitted) {
      const optionMap = { "1": 0, a: 0, A: 0, "2": 1, b: 1, B: 1, "3": 2, c: 2, C: 2, "4": 3, d: 3, D: 3 };
      if (e.key in optionMap) {
        selectOption(state.currentQuestionIndex, optionMap[e.key]);
        if (state.isQuestionFocus) renderZenFocusContent();
      } else if (e.key === "f" || e.key === "F") {
        if (state.isQuestionFocus) toggleZenFlag();
        else toggleFlag(state.currentQuestionIndex);
      } else if (e.key === "ArrowLeft") {
        if (state.isQuestionFocus) goToZenQuestion(-1);
        else if (state.currentQuestionIndex > 0) goToQuestion(state.currentQuestionIndex - 1);
      } else if (e.key === "ArrowRight") {
        if (state.isQuestionFocus) goToZenQuestion(1);
        else if (state.currentQuestionIndex < state.currentExam.questions.length - 1) {
          goToQuestion(state.currentQuestionIndex + 1);
        }
      }
    }
  });

  document.getElementById("view-mode-toggle").addEventListener("click", () => {
    state.viewMode = state.viewMode === "single" ? "list" : "single";
    updateExamHeader();
    updateSearchBarVisibility();
    renderQuestionContent();
    renderQuestionPalette();
  });

  document.getElementById("study-mode-toggle").addEventListener("click", () => {
    state.studyMode = state.studyMode === "exam" ? "practice" : "exam";
    updateExamHeader();
    renderQuestionContent();
    showToast(
      state.studyMode === "exam"
        ? "Đã chuyển sang Chế độ Thi Thật (Chuẩn khảo thí)"
        : "Đã chuyển sang Chế độ Luyện Tập Tức Thì",
      "info"
    );
  });

  document.getElementById("sound-toggle").addEventListener("click", () => {
    state.soundEnabled = !state.soundEnabled;
    const soundIcon = document.getElementById("sound-icon");
    soundIcon.setAttribute("data-lucide", state.soundEnabled ? "volume-2" : "volume-x");
    lucide.createIcons();
    showToast(state.soundEnabled ? "Đã bật âm thanh phản hồi" : "Đã tắt âm thanh", "info");
  });

  const searchInput = document.getElementById("question-search-input");
  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      const clearBtn = document.getElementById("clear-search-btn");
      if (clearBtn) clearBtn.classList.toggle("hidden", !state.searchQuery.trim());
      renderQuestionContent();
    });
  }
}
