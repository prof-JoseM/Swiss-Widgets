const STORAGE_KEY = 'my_classroom_board_v1';
const HALL_PASS_OVERDUE_SECONDS = 300; // 5 minutes

const DEFAULT_STUDENTS = [
    'Sophia Martinez', 'Liam Carter', 'Olivia Brooks', 'Noah Patel',
    'Emma Wilson', 'Lucas Kim', 'Ava Morales', 'Ethan Wright',
    'Mia Chen', 'Mason Rivera', 'Chloe Davis', 'James Reed'
];

// Definition of the 10 Dock widgets
const WIDGET_CATALOG = [
    { type: 'clock',        label: 'Clock',         icon: 'clock',          color: 'text-slate-700',   defaultW: 290, defaultH: 230, minW: 220, minH: 180 },
    { type: 'timer',        label: 'Timer',         icon: 'timer',          color: 'text-orange-600',  defaultW: 320, defaultH: 310, minW: 260, minH: 260 },
    { type: 'workmood',     label: 'Work Mood',     icon: 'sparkles',       color: 'text-indigo-600',  defaultW: 380, defaultH: 310, minW: 280, minH: 240 },
    { type: 'instructions', label: 'Instructions',  icon: 'clipboard-list', color: 'text-emerald-600', defaultW: 400, defaultH: 340, minW: 280, minH: 240 },
    { type: 'hallpass',     label: 'Hall Pass',     icon: 'door-open',      color: 'text-cyan-600',    defaultW: 380, defaultH: 340, minW: 290, minH: 250 },
    { type: 'traffic',      label: 'Traffic Light', icon: 'traffic-cone',   color: 'text-amber-600',   defaultW: 220, defaultH: 340, minW: 180, minH: 260 },
    { type: 'names',        label: 'Names',         icon: 'shuffle',        color: 'text-rose-600',    defaultW: 330, defaultH: 300, minW: 260, minH: 240 },
    { type: 'dice',         label: 'Dice',          icon: 'dices',          color: 'text-violet-600',  defaultW: 290, defaultH: 250, minW: 230, minH: 210 },
    { type: 'teams',        label: 'Teams',         icon: 'users',          color: 'text-sky-600',     defaultW: 420, defaultH: 340, minW: 300, minH: 250 },
    { type: 'noise',        label: 'Noise',         icon: 'volume-2',       color: 'text-teal-600',    defaultW: 320, defaultH: 280, minW: 260, minH: 230 }
];

const WORK_MOODS = [
    { id: 'silence',   label: 'Silence',   sub: 'Independent work. No talking.', icon: 'volume-x',       bg: 'bg-rose-50',    border: 'border-rose-300',    activeBg: 'bg-rose-600',    text: 'text-rose-700' },
    { id: 'whisper',   label: 'Whisper',   sub: 'Low voice / Partners',            icon: 'message-circle', bg: 'bg-amber-50',   border: 'border-amber-300',   activeBg: 'bg-amber-500',   text: 'text-amber-700' },
    { id: 'team',      label: 'Team',      sub: 'Collaborate with your group.',    icon: 'users',          bg: 'bg-emerald-50', border: 'border-emerald-300', activeBg: 'bg-emerald-600', text: 'text-emerald-700' },
    { id: 'attention', label: 'Attention', sub: 'Pause and look at the teacher.',  icon: 'eye',            bg: 'bg-indigo-50',  border: 'border-indigo-300',  activeBg: 'bg-indigo-600',  text: 'text-indigo-700' }
];

let state = {
    screens: [],
    activeScreenId: null,
    topZ: 20
};

// Runtime states (timers, microphone, intervals) not serialized
const runtime = {
    timerIntervals: {},
    clockInterval: null,
    audioCtx: null,
    micStream: null,
    micAnalyser: null,
    micAnimId: null,
    micActiveWidgetId: null
};

function uid() {
    return 'w_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
}

function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function showToast(msg) {
    const c = document.getElementById('toast-container');
    if (!c) return;
    const el = document.createElement('div');
    el.className = 'bg-slate-900/90 text-white text-xs font-medium px-3.5 py-2.5 rounded-xl shadow-lg backdrop-blur-sm';
    el.textContent = msg;
    c.appendChild(el);
    setTimeout(() => {
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.25s';
        setTimeout(() => el.remove(), 250);
    }, 2400);
}

function formatElapsed(totalSeconds) {
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ================= INITIAL STATE & LOCALSTORAGE =================

function createDefaultWidgetData(type) {
    switch (type) {
        case 'clock':
            return { mode: 'digital', format24: false };
        case 'timer':
            return { totalSeconds: 300, remainingSeconds: 300, running: false, sound: true };
        case 'workmood':
            return { active: 'team' };
        case 'instructions':
            return {
                text: 'Welcome! Today we will work in teams to solve the daily challenge.',
                fontSize: 16,
                items: [
                    { id: uid(), text: 'Open your notebook and write the date', done: true },
                    { id: uid(), text: 'Read the instructions silently', done: false },
                    { id: uid(), text: 'Share conclusions with the class', done: false }
                ]
            };
        case 'hallpass':
            return { passes: [] };
        case 'traffic':
            return {
                active: 'green',
                labels: { red: 'Stop / Silent', yellow: 'Wrap Up / Quiet', green: 'Go / Ready' }
            };
        case 'names':
            return { noRepeat: true, used: [], current: '' };
        case 'dice':
            return { count: 2, values: [4, 6] };
        case 'teams':
            return { groupCount: 3, groups: [] };
        case 'noise':
            return { threshold: 70, manualLevel: 30, mode: 'manual' };
        default:
            return {};
    }
}

function createInitialScreen(name = '1st Grade') {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 20;
    const topOffset = 72;
    const usableW = Math.max(640, vw - pad * 2);
    const usableH = Math.max(480, vh - topOffset - 105);

    const col1W = Math.min(340, Math.floor(usableW * 0.34));
    const col2W = Math.min(440, Math.floor(usableW * 0.44));
    const gap = 18;
    const startX = Math.max(pad, Math.floor((vw - (col1W + col2W + gap)) / 2));

    const row1H = Math.min(240, Math.floor(usableH * 0.44));
    const row2H = Math.min(310, Math.floor(usableH * 0.52));

    return {
        id: 'scr_' + uid(),
        name,
        theme: 'minimal',
        customBg: '',
        students: [...DEFAULT_STUDENTS],
        widgets: [
            { id: uid(), type: 'clock',        x: startX,               y: topOffset,                     w: col1W, h: row1H,                      z: 11, data: createDefaultWidgetData('clock') },
            { id: uid(), type: 'instructions', x: startX + col1W + gap, y: topOffset,                     w: col2W, h: row1H + 40,                 z: 12, data: createDefaultWidgetData('instructions') },
            { id: uid(), type: 'timer',        x: startX,               y: topOffset + row1H + gap,       w: col1W, h: row2H,                      z: 13, data: createDefaultWidgetData('timer') },
            { id: uid(), type: 'workmood',     x: startX + col1W + gap, y: topOffset + row1H + 40 + gap,  w: col2W, h: Math.max(240, row2H - 40),   z: 14, data: createDefaultWidgetData('workmood') }
        ]
    };
}

function loadState() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.screens) && parsed.screens.length > 0) {
                state.screens = parsed.screens;
                state.activeScreenId = parsed.activeScreenId || parsed.screens[0].id;
                state.screens.forEach(s => {
                    s.widgets.forEach(w => {
                        if (w.type === 'timer' && w.data) w.data.running = false;
                        if (w.z && w.z > state.topZ) state.topZ = Math.min(w.z, 8000);
                    });
                });
                return;
            }
        }
    } catch (e) {
        console.error('Error reading localStorage:', e);
    }
    const first = createInitialScreen('1st Grade');
    state.screens = [first];
    state.activeScreenId = first.id;
}

function saveState() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            screens: state.screens,
            activeScreenId: state.activeScreenId
        }));
    } catch (e) {
        console.warn('Could not save to localStorage (possible storage limit):', e);
    }
}

function getCurrentScreen() {
    return state.screens.find(s => s.id === state.activeScreenId) || state.screens[0];
}

function getWidget(widgetId) {
    const scr = getCurrentScreen();
    return scr ? scr.widgets.find(w => w.id === widgetId) : null;
}

// ================= LIVE DATE, BAR CLOCK & THEMES =================

function updateLiveDate() {
    const now = new Date();
    const str = now.toLocaleDateString('en-US', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });
    const formatted = str.charAt(0).toUpperCase() + str.slice(1);
    const el = document.getElementById('live-date-text');
    if (el) el.textContent = formatted;
    updateTopBarClock(now);
}

function updateTopBarClock(now = new Date()) {
    const clockEl = document.getElementById('live-clock-text');
    if (!clockEl) return;
    const h = now.getHours();
    const m = now.getMinutes();
    const h12 = h % 12 || 12;
    clockEl.textContent = `${h12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

function applyScreenTheme() {
    const scr = getCurrentScreen();
    const body = document.getElementById('app-body');
    body.className = 'h-screen w-screen overflow-hidden relative';
    body.style.background = '';
    body.style.backgroundImage = '';
    body.style.backgroundSize = '';
    body.style.backgroundPosition = '';
    body.style.backgroundRepeat = '';

    if (scr.theme === 'custom' && scr.customBg) {
        body.classList.add('bg-theme-custom');
        body.style.backgroundImage = `url("${scr.customBg}")`;
    } else {
        body.classList.add(`bg-theme-${scr.theme || 'minimal'}`);
    }
    updateActiveThemeHighlight();
}

function updateActiveThemeHighlight() {
    const scr = getCurrentScreen();
    document.querySelectorAll('.theme-option').forEach(btn => {
        const isSelected = btn.dataset.theme === (scr.theme || 'minimal');
        btn.classList.toggle('border-orange-500', isSelected);
        btn.classList.toggle('ring-2', isSelected);
        btn.classList.toggle('ring-orange-200', isSelected);
        btn.classList.toggle('border-slate-200', !isSelected);
    });
}

function openThemeModal() {
    closeAllPopovers();
    updateActiveThemeHighlight();
    const m = document.getElementById('theme-modal');
    if (!m) return;
    m.classList.remove('hidden');
    m.classList.add('flex');
}

function closeThemeModal() {
    const m = document.getElementById('theme-modal');
    if (!m) return;
    m.classList.add('hidden');
    m.classList.remove('flex');
}

function setTheme(themeName) {
    const scr = getCurrentScreen();
    scr.theme = themeName;
    scr.customBg = '';
    saveState();
    applyScreenTheme();
    closeThemeModal();
}

function handleUploadBg(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(evt) {
        const scr = getCurrentScreen();
        scr.theme = 'custom';
        scr.customBg = evt.target.result;
        saveState();
        applyScreenTheme();
        closeThemeModal();
        showToast('Custom background applied');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
}

// ================= SCREEN MANAGEMENT =================

function updateCurrentScreenName(val) {
    const scr = getCurrentScreen();
    scr.name = val;
    saveState();
    renderScreensList();
}

function openNewScreenModal() {
    closeAllPopovers();
    const inp = document.getElementById('new-screen-name-input');
    const m = document.getElementById('modal-new-screen');
    if (!inp || !m) return;
    inp.value = `Class ${state.screens.length + 1}`;
    m.classList.remove('hidden');
    m.classList.add('flex');
    setTimeout(() => { inp.focus(); inp.select(); }, 50);
}

function closeNewScreenModal() {
    const m = document.getElementById('modal-new-screen');
    if (!m) return;
    m.classList.add('hidden');
    m.classList.remove('flex');
}

function submitNewScreen(e) {
    e.preventDefault();
    const inp = document.getElementById('new-screen-name-input');
    const name = inp ? inp.value.trim() : `Class ${state.screens.length + 1}`;
    closeNewScreenModal();
    createNewScreen(name || `Class ${state.screens.length + 1}`);
}

function createNewScreen(customName) {
    const num = state.screens.length + 1;
    const newScr = createInitialScreen(customName || `Class ${num}`);
    state.screens.push(newScr);
    state.activeScreenId = newScr.id;
    if (typeof stopAllRuntime === 'function') stopAllRuntime();
    saveState();
    renderAll();
    closeAllPopovers();
    showToast(`"${newScr.name}" created`);
}

function switchScreen(id) {
    if (state.activeScreenId === id) return;
    if (typeof stopAllRuntime === 'function') stopAllRuntime();
    state.activeScreenId = id;
    saveState();
    renderAll();
    closeAllPopovers();
}

function deleteScreen(id) {
    if (state.screens.length <= 1) {
        showToast('At least one board must remain active');
        return;
    }
    if (typeof stopAllRuntime === 'function') stopAllRuntime();
    state.screens = state.screens.filter(s => s.id !== id);
    if (state.activeScreenId === id) {
        state.activeScreenId = state.screens[0].id;
    }
    saveState();
    renderAll();
    showToast('Board deleted');
}

function renderScreensList() {
    const list = document.getElementById('screens-list');
    const tabs = document.getElementById('topbar-screen-tabs');
    const badge = document.getElementById('screens-count-badge');
    if (badge) badge.textContent = state.screens.length;

    // Popover list (si existe en el HTML)
    if (list) {
        list.innerHTML = state.screens.map(s => {
            const active = s.id === state.activeScreenId;
            return `
                <div onclick="switchScreen('${s.id}')" class="group flex items-center justify-between px-3 py-2 rounded-xl cursor-pointer text-sm ${active ? 'bg-orange-50 text-orange-800 font-semibold' : 'text-slate-700 hover:bg-slate-100'}">
                    <span class="truncate pr-2">${esc(s.name || 'Untitled')}</span>
                    ${state.screens.length > 1 ? `
                        <button onclick="event.stopPropagation(); deleteScreen('${s.id}')" class="opacity-0 group-hover:opacity-100 p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="Delete board">
                            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                        </button>
                    ` : ''}
                </div>
            `;
        }).join('');
        lucide.createIcons({ root: list });
    }

    // Visible top-bar tabs (si existen en el HTML)
    if (tabs) {
        tabs.innerHTML = state.screens.map(s => {
            const active = s.id === state.activeScreenId;
            return `
                <div onclick="switchScreen('${s.id}')" class="group flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer text-xs font-semibold whitespace-nowrap transition-all ${active ? 'bg-slate-900 text-white shadow-sm' : 'bg-white/80 text-slate-600 hover:bg-white border border-slate-200/80'}">
                    <span class="max-w-[110px] truncate">${esc(s.name || 'Untitled')}</span>
                    ${state.screens.length > 1 ? `
                        <button onclick="event.stopPropagation(); deleteScreen('${s.id}')" class="p-0.5 rounded hover:bg-rose-500/20 ${active ? 'text-slate-300 hover:text-rose-300' : 'text-slate-400 hover:text-rose-600'}" title="Delete board">
                            <i data-lucide="x" class="w-3 h-3"></i>
                        </button>
                    ` : ''}
                </div>
            `;
        }).join('');
        lucide.createIcons({ root: tabs });
    }
}

// ================= STUDENT LIST MODAL =================

function openStudentsModal() {
    const scr = getCurrentScreen();
    const ta = document.getElementById('students-textarea');
    const m = document.getElementById('modal-students');
    if (!ta || !m) return;
    ta.value = (scr.students || []).join('\n');
    m.classList.remove('hidden');
    m.classList.add('flex');
}

function closeStudentsModal() {
    const m = document.getElementById('modal-students');
    if (!m) return;
    m.classList.add('hidden');
    m.classList.remove('flex');
}

function saveStudentsList() {
    const ta = document.getElementById('students-textarea');
    if (!ta) return;
    const scr = getCurrentScreen();
    scr.students = ta.value.split('\n').map(s => s.trim()).filter(Boolean);
    saveState();
    closeStudentsModal();
    renderCanvas();
    showToast(`Saved ${scr.students.length} students`);
}

// ================= POPOVERS & FULLSCREEN =================

function togglePopover(id) {
    const el = document.getElementById(id);
    if (!el) return;
    const isHidden = el.classList.contains('hidden');
    closeAllPopovers();
    if (isHidden) {
        el.classList.remove('hidden');
        if (id === 'popover-screens') renderScreensList();
    }
}

function closeAllPopovers() {
    document.getElementById('popover-screens')?.classList.add('hidden');
}

document.addEventListener('click', (e) => {
    if (!e.target.closest('#top-bar')) {
        closeAllPopovers();
    }
});

function toggleFullscreen() {
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
        document.exitFullscreen?.().catch(() => {});
    }
}

// ================= DOCK & WIDGET MANAGEMENT =================

function renderDock() {
    const scr = getCurrentScreen();
    const openTypes = new Set(scr.widgets.map(w => w.type));
    const container = document.getElementById('dock-buttons');
    if (!container) return;
    container.innerHTML = WIDGET_CATALOG.map(item => {
        const isOpen = openTypes.has(item.type);
        return `
            <button onclick="toggleWidget('${item.type}')" class="relative px-2.5 sm:px-3 py-1.5 rounded-full flex items-center gap-1.5 text-xs font-semibold transition-all whitespace-nowrap ${isOpen ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-900/10'}">
                <i data-lucide="${item.icon}" class="w-4 h-4 ${isOpen ? 'text-orange-400' : item.color}"></i>
                <span>${item.label}</span>
            </button>
        `;
    }).join('');
    lucide.createIcons({ root: container });
}

function toggleWidget(type) {
    const scr = getCurrentScreen();
    const existing = scr.widgets.find(w => w.type === type);
    if (existing) {
        closeWidget(existing.id);
        return;
    }
    const meta = WIDGET_CATALOG.find(c => c.type === type);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(meta.defaultW, vw - 32);
    const h = Math.min(meta.defaultH, vh - 160);
    const offset = (scr.widgets.length % 5) * 26;
    const x = Math.max(16, Math.min(vw - w - 16, Math.floor((vw - w) / 2) + offset - 40));
    const y = Math.max(70, Math.min(vh - h - 96, Math.floor((vh - h) / 2) + offset - 30));

    const newWidget = {
        id: uid(),
        type,
        x, y, w, h,
        z: Math.min(++state.topZ, 8500),
        data: createDefaultWidgetData(type)
    };
    scr.widgets.push(newWidget);
    saveState();
    renderCanvas();
    renderDock();
}

function closeWidget(widgetId) {
    const scr = getCurrentScreen();
    if (runtime.timerIntervals[widgetId]) {
        clearInterval(runtime.timerIntervals[widgetId]);
        delete runtime.timerIntervals[widgetId];
    }
    if (runtime.micActiveWidgetId === widgetId && typeof stopMicrophone === 'function') {
        stopMicrophone();
    }
    scr.widgets = scr.widgets.filter(w => w.id !== widgetId);
    saveState();
    renderCanvas();
    renderDock();
}

function bringToFront(widgetId) {
    const w = getWidget(widgetId);
    if (!w) return;
    w.z = Math.min(++state.topZ, 8500);
    const el = document.getElementById(`widget-${widgetId}`);
    if (el) el.style.zIndex = w.z;
}

function autoArrangeWidgets() {
    const scr = getCurrentScreen();
    const count = scr.widgets.length;
    if (count === 0) return;

    const pad = 18;
    const topY = 70;
    const bottomReserve = 96;
    const availW = window.innerWidth - pad * 2;
    const availH = window.innerHeight - topY - bottomReserve;

    const cols = count === 1 ? 1 : count <= 4 ? 2 : 3;
    const rows = Math.ceil(count / cols);
    const cellW = Math.floor((availW - pad * (cols - 1)) / cols);
    const cellH = Math.floor((availH - pad * (rows - 1)) / rows);

    scr.widgets.forEach((w, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        w.x = pad + col * (cellW + pad);
        w.y = topY + row * (cellH + pad);
        w.w = Math.max(220, cellW);
        w.h = Math.max(200, cellH);
    });

    saveState();
    renderCanvas();
    showToast('Widgets arranged');
}

// ================= DRAG & RESIZE (POINTER EVENTS) =================

function initDrag(e, widgetId) {
    if (e.target.closest('button') || e.target.closest('input')) return;
    e.preventDefault();
    bringToFront(widgetId);

    const w = getWidget(widgetId);
    const el = document.getElementById(`widget-${widgetId}`);
    if (!w || !el) return;

    el.classList.add('dragging');
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = w.x;
    const origY = w.y;

    function onMove(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const maxX = window.innerWidth - w.w - 8;
        const maxY = window.innerHeight - 90 - 48;
        w.x = Math.max(8, Math.min(maxX, origX + dx));
        w.y = Math.max(62, Math.min(maxY, origY + dy));
        el.style.left = w.x + 'px';
        el.style.top = w.y + 'px';
    }

    function onUp() {
        el.classList.remove('dragging');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        saveState();
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
}

function initResize(e, widgetId) {
    e.preventDefault();
    e.stopPropagation();
    bringToFront(widgetId);

    const w = getWidget(widgetId);
    const el = document.getElementById(`widget-${widgetId}`);
    const meta = WIDGET_CATALOG.find(c => c.type === w.type) || { minW: 220, minH: 180 };
    if (!w || !el) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const origW = w.w;
    const origH = w.h;

    function onMove(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const maxW = window.innerWidth - w.x - 10;
        const maxH = window.innerHeight - w.y - 88;
        w.w = Math.max(meta.minW, Math.min(maxW, origW + dx));
        w.h = Math.max(meta.minH, Math.min(maxH, origH + dy));
        el.style.width = w.w + 'px';
        el.style.height = w.h + 'px';
    }

    function onUp() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        saveState();
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
}

// ================= WIDGET RENDERING =================

function renderAll() {
    const scr = getCurrentScreen();
    const titleInput = document.getElementById('board-title-input');
    if (titleInput) titleInput.value = scr.name;
    applyScreenTheme();
    renderDock();
    renderCanvas();
    renderScreensList();
}

function renderCanvas() {
    const canvas = document.getElementById('board-canvas');
    if (!canvas) return;
    const scr = getCurrentScreen();
    canvas.innerHTML = scr.widgets.map(w => renderWidgetCard(w)).join('');
    lucide.createIcons({ root: canvas });
    updateAllClocks();
    if (typeof updateAllHallPasses === 'function') updateAllHallPasses();
}

function refreshWidgetBody(widgetId) {
    const w = getWidget(widgetId);
    const body = document.getElementById(`widget-body-${widgetId}`);
    if (!w || !body) return;
    body.innerHTML = renderWidgetInner(w);
    lucide.createIcons({ root: body });
    if (w.type === 'clock') updateAllClocks();
    if (w.type === 'hallpass' && typeof updateAllHallPasses === 'function') updateAllHallPasses();
}

function renderWidgetCard(w) {
    const meta = WIDGET_CATALOG.find(c => c.type === w.type) || { label: 'Widget', icon: 'box', color: 'text-slate-600' };
    return `
        <section id="widget-${w.id}"
            onpointerdown="bringToFront('${w.id}')"
            class="widget-card"
            style="left:${w.x}px; top:${w.y}px; width:${w.w}px; height:${w.h}px; z-index:${w.z};">
            <!-- Draggable title bar -->
            <div class="widget-header px-4 py-2.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0"
                onpointerdown="initDrag(event, '${w.id}')">
                <div class="flex items-center gap-2">
                    <i data-lucide="${meta.icon}" class="w-4 h-4 ${meta.color}"></i>
                    <span class="font-display font-bold text-xs uppercase tracking-wider text-slate-600">${meta.label}</span>
                </div>
                <button onclick="closeWidget('${w.id}')" class="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors" title="Close widget">
                    <i data-lucide="x" class="w-4 h-4"></i>
                </button>
            </div>
            <!-- Widget body -->
            <div id="widget-body-${w.id}" class="flex-1 overflow-y-auto widget-scroll p-4 flex flex-col">
                ${renderWidgetInner(w)}
            </div>
            <!-- Resize handle -->
            <div class="resize-handle" onpointerdown="initResize(event, '${w.id}')" title="Drag to resize">
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M11 1L1 11M11 5.5L5.5 11M11 10L10 11" stroke="#64748b" stroke-width="1.5" stroke-linecap="round"/>
                </svg>
            </div>
        </section>
    `;
}

function renderWidgetInner(w) {
    switch (w.type) {
        case 'clock':        return typeof renderClockInner === 'function' ? renderClockInner(w) : '';
        case 'timer':        return typeof renderTimerInner === 'function' ? renderTimerInner(w) : '';
        case 'workmood':     return typeof renderWorkMoodInner === 'function' ? renderWorkMoodInner(w) : '';
        case 'instructions': return typeof renderInstructionsInner === 'function' ? renderInstructionsInner(w) : '';
        case 'hallpass':     return typeof renderHallPassInner === 'function' ? renderHallPassInner(w) : '';
        case 'traffic':      return typeof renderTrafficInner === 'function' ? renderTrafficInner(w) : '';
        case 'names':        return typeof renderNamesInner === 'function' ? renderNamesInner(w) : '';
        case 'dice':         return typeof renderDiceInner === 'function' ? renderDiceInner(w) : '';
        case 'teams':        return typeof renderTeamsInner === 'function' ? renderTeamsInner(w) : '';
        case 'noise':        return typeof renderNoiseInner === 'function' ? renderNoiseInner(w) : '';
        default:             return '';
    }
}

// ---------- 1. CLOCK WIDGET ----------
function renderClockInner(w) {
    const isAnalog = w.data.mode === 'analog';
    return `
        <div class="flex-1 min-h-0 w-full flex flex-col items-center justify-center overflow-hidden" style="container-type: size;">
            ${isAnalog ? `
                <svg viewBox="0 0 120 120" class="w-full h-full max-w-full max-h-full">
                    <circle cx="60" cy="60" r="54" fill="#f8fafc" stroke="#cbd5e1" stroke-width="3"/>
                    ${[0,30,60,90,120,150,180,210,240,270,300,330].map(deg => `
                        <line x1="60" y1="11" x2="60" y2="${deg % 90 === 0 ? 18 : 14}" stroke="#64748b" stroke-width="${deg % 90 === 0 ? 2.5 : 1.5}" stroke-linecap="round" transform="rotate(${deg} 60 60)"/>
                    `).join('')}
                    <line id="clock-h-${w.id}" x1="60" y1="60" x2="60" y2="30" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>
                    <line id="clock-m-${w.id}" x1="60" y1="60" x2="60" y2="20" stroke="#334155" stroke-width="3" stroke-linecap="round"/>
                    <line id="clock-s-${w.id}" x1="60" y1="66" x2="60" y2="16" stroke="#ea580c" stroke-width="1.5" stroke-linecap="round"/>
                    <circle cx="60" cy="60" r="3.5" fill="#ea580c"/>
                </svg>
            ` : `
                <div class="text-center w-full flex flex-col items-center justify-center">
                    <div id="clock-dig-${w.id}"
                         class="font-display font-extrabold tracking-tight text-slate-900 tabular-nums leading-none"
                         style="font-size: clamp(1.75rem, min(26cqw, 55cqh), 9rem);">
                        --:--
                    </div>
                    <div id="clock-ampm-${w.id}"
                         class="font-bold uppercase tracking-widest text-orange-600 mt-1"
                         style="font-size: clamp(0.65rem, min(7cqw, 16cqh), 2rem);">
                    </div>
                </div>
            `}
        </div>
        <div class="mt-2 pt-2 border-t border-slate-100 flex items-center justify-center gap-2 shrink-0">
            <button onclick="toggleClockMode('${w.id}')" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition-colors">
                ${isAnalog ? 'Digital' : 'Analog'}
            </button>
            ${!isAnalog ? `
                <button onclick="toggleClockFormat('${w.id}')" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition-colors">
                    ${w.data.format24 ? '24h' : '12h'}
                </button>
            ` : ''}
        </div>
    `;
}

function toggleClockMode(id) {
    const w = getWidget(id);
    w.data.mode = w.data.mode === 'analog' ? 'digital' : 'analog';
    saveState();
    refreshWidgetBody(id);
}

function toggleClockFormat(id) {
    const w = getWidget(id);
    w.data.format24 = !w.data.format24;
    saveState();
    refreshWidgetBody(id);
}

function updateAllClocks() {
    const now = new Date();
    updateTopBarClock(now);

    const scr = getCurrentScreen();
    if (!scr) return;
    const h = now.getHours();
    const m = now.getMinutes();
    const s = now.getSeconds();

    scr.widgets.filter(w => w.type === 'clock').forEach(w => {
        if (w.data.mode === 'analog') {
            const hEl = document.getElementById(`clock-h-${w.id}`);
            const mEl = document.getElementById(`clock-m-${w.id}`);
            const sEl = document.getElementById(`clock-s-${w.id}`);
            if (hEl) hEl.setAttribute('transform', `rotate(${(h % 12) * 30 + m * 0.5} 60 60)`);
            if (mEl) mEl.setAttribute('transform', `rotate(${m * 6 + s * 0.1} 60 60)`);
            if (sEl) sEl.setAttribute('transform', `rotate(${s * 6} 60 60)`);
        } else {
            const digEl = document.getElementById(`clock-dig-${w.id}`);
            const apEl = document.getElementById(`clock-ampm-${w.id}`);
            if (digEl) {
                if (w.data.format24) {
                    digEl.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
                    if (apEl) apEl.textContent = `${String(s).padStart(2, '0')} sec`;
                } else {
                    const h12 = h % 12 || 12;
                    digEl.textContent = `${h12}:${String(m).padStart(2, '0')}`;
                    if (apEl) apEl.textContent = `${h >= 12 ? 'PM' : 'AM'} • ${String(s).padStart(2, '0')}s`;
                }
            }
        }
    });
}

// ---------- 2. TIMER WIDGET ----------
// [PLACEHOLDER] Insertar aquí el JS de Timer Widget:
// renderTimerInner(w), setTimerPreset(id, seconds), addTimerMinute(id),
// setTimerDirect(id, newMin, newSec), toggleTimerSound(id), resetTimer(id),
// stopTimerInterval(id), toggleTimerRun(id), playBellSound()

// ---------- 3. WORK MOOD WIDGET ----------
// [PLACEHOLDER] Insertar aquí el JS de Work Mood Widget:
// renderWorkMoodInner(w), setWorkMood(id, moodId)

// ---------- 4. INSTRUCTIONS / AGENDA WIDGET ----------
// [PLACEHOLDER] Insertar aquí el JS de Instructions / Agenda Widget:
// renderInstructionsInner(w), changeInstFont(id, delta), updateInstText(id, val),
// addInstItem(e, id), toggleInstItem(id, itemId), deleteInstItem(id, itemId)

// ---------- 5. HALL PASS MONITOR WIDGET ----------
// [PLACEHOLDER] Insertar aquí el JS de Hall Pass Monitor Widget:
// renderHallPassInner(w), assignHallPass(id), returnHallPass(id, passId), updateAllHallPasses()

// ---------- 6. TRAFFIC LIGHT WIDGET ----------
// [PLACEHOLDER] Insertar aquí el JS de Traffic Light Widget:
// renderTrafficInner(w), setTrafficLight(id, color), updateTrafficLabel(id, color, val)

// ---------- 7. RANDOM NAME PICKER WIDGET ----------
// [PLACEHOLDER] Insertar aquí el JS de Random Name Picker Widget:
// renderNamesInner(w), pickRandomStudent(id), toggleNoRepeat(id, checked), resetNamesRound(id)

// ---------- 8. DICE WIDGET ----------
// [PLACEHOLDER] Insertar aquí el JS de Dice Widget:
// renderDiceInner(w), setDiceCount(id, count), rollDice(id)

// ---------- 9. TEAM GENERATOR WIDGET ----------
// [PLACEHOLDER] Insertar aquí el JS de Team Generator Widget:
// renderTeamsInner(w), setTeamsCount(id, count), generateTeams(id)

// ---------- 10. NOISE METER WIDGET (BOUNCY BALLS) ----------
// [PLACEHOLDER] Insertar aquí el JS de Noise Meter Widget (Bouncy Balls):
// renderNoiseInner(w), startNoiseCanvas(widgetId), setNoiseThreshold(id, val),
// setNoiseManual(id, val), toggleMicrophone(widgetId), stopMicrophone(), stopAllRuntime()

// ================= INITIALIZATION =================
window.addEventListener('DOMContentLoaded', () => {
    loadState();
    updateLiveDate();
    renderAll();
    lucide.createIcons();
    runtime.clockInterval = setInterval(() => {
        updateAllClocks();
        if (typeof updateAllHallPasses === 'function') updateAllHallPasses();
    }, 1000);
});
