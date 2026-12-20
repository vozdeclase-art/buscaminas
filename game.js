(() => {
  'use strict';

  const DIFFICULTIES = {
    easy: { rows: 9, cols: 9, mines: 10, label: 'Fácil' },
    medium: { rows: 16, cols: 16, mines: 40, label: 'Medio' },
    expert: { rows: 16, cols: 30, mines: 99, label: 'Experto' },
  };

  const STORAGE = {
    sound: 'buscaminas.sound',
    bests: 'buscaminas.bests',
    stats: 'buscaminas.stats',
  };

  const state = {
    diff: 'easy',
    custom: null,
    rows: 9,
    cols: 9,
    mines: 10,
    grid: [],
    started: false,
    over: false,
    won: false,
    revealedCount: 0,
    flagCount: 0,
    startedAt: 0,
    elapsed: 0,
    timerId: null,
    mode: 'reveal',
    press: null,
    focusIndex: 0,
  };

  const cellEls = [];
  let contextMenuGuardUntil = 0;

  const dom = {};

  function $(id) {
    return document.getElementById(id);
  }

  function storageGet(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (error) {
      return fallback;
    }
  }

  function storageSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      /* El juego sigue funcionando sin almacenamiento. */
    }
  }

  function storageRemove(key) {
    try {
      localStorage.removeItem(key);
    } catch (error) {
      /* Ignorado. */
    }
  }

  function shuffle(items) {
    for (let i = items.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }

  function neighbors(index) {
    const r = Math.floor(index / state.cols);
    const c = index % state.cols;
    const result = [];
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const rr = r + dr;
        const cc = c + dc;
        if (rr >= 0 && rr < state.rows && cc >= 0 && cc < state.cols) {
          result.push(rr * state.cols + cc);
        }
      }
    }
    return result;
  }

  function configKey() {
    if (state.diff === 'custom') {
      return `custom:${state.custom.rows}x${state.custom.cols}:${state.custom.mines}`;
    }
    return state.diff;
  }

  function currentConfig() {
    if (state.diff === 'custom' && state.custom) return state.custom;
    return DIFFICULTIES[state.diff];
  }

  function loadBests() {
    try {
      const raw = JSON.parse(storageGet(STORAGE.bests, '{}') || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch (error) {
      return {};
    }
  }

  function saveBests(bests) {
    storageSet(STORAGE.bests, JSON.stringify(bests));
  }

  function getBest(key) {
    const value = Number(loadBests()[key]);
    return Number.isFinite(value) && value >= 0 ? value : null;
  }

  function saveBest(seconds) {
    const key = configKey();
    const bests = loadBests();
    const current = Number(bests[key]);
    const isRecord = !Number.isFinite(current) || seconds < current;
    if (isRecord) {
      bests[key] = seconds;
      saveBests(bests);
    }
    return isRecord;
  }

  function loadStats() {
    try {
      const raw = JSON.parse(storageGet(STORAGE.stats, '{}') || '{}');
      return {
        games: Math.max(0, Number(raw.games) || 0),
        wins: Math.max(0, Number(raw.wins) || 0),
      };
    } catch (error) {
      return { games: 0, wins: 0 };
    }
  }

  function saveStats(stats) {
    storageSet(STORAGE.stats, JSON.stringify(stats));
  }

  function formatTime(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(total / 60);
    const rest = total % 60;
    return minutes > 0 ? `${minutes}:${String(rest).padStart(2, '0')}` : `${total}s`;
  }

  function formatCounter(value) {
    if (value < 0) return `-${String(Math.min(99, -value)).padStart(2, '0')}`;
    return String(Math.min(999, value)).padStart(3, '0');
  }

  function describeCell(index) {
    const cell = state.grid[index];
    const row = Math.floor(index / state.cols) + 1;
    const col = (index % state.cols) + 1;
    const pos = `Fila ${row}, columna ${col}`;
    if (cell.revealed) {
      if (cell.exploded) return `${pos}: mina explotada`;
      if (cell.mine) return `${pos}: mina`;
      return cell.adjacent > 0 ? `${pos}: número ${cell.adjacent}` : `${pos}: casilla abierta`;
    }
    if (cell.flagged) return `${pos}: bandera${cell.wrongFlag ? ', bandera incorrecta' : ''}`;
    return `${pos}: sin revelar`;
  }

  function renderCell(index) {
    const cell = state.grid[index];
    const el = cellEls[index];
    if (!cell || !el) return;

    el.className = 'cell';
    el.classList.toggle('revealed', cell.revealed);
    el.classList.toggle('flagged', cell.flagged && !cell.revealed);
    el.classList.toggle('wrong-flag', Boolean(cell.wrongFlag));
    el.classList.toggle('exploded', Boolean(cell.exploded));
    el.classList.toggle('mine', Boolean(cell.mine));
    el.dataset.n = cell.revealed && !cell.mine && cell.adjacent > 0 ? String(cell.adjacent) : '';
    el.querySelector('.num').textContent =
      cell.revealed && !cell.mine && cell.adjacent > 0 ? String(cell.adjacent) : '';
    el.setAttribute('aria-label', describeCell(index));
    if (index === state.focusIndex) el.classList.add('focused');
  }

  function renderAll() {
    for (let i = 0; i < state.grid.length; i += 1) renderCell(i);
    updateFocusRing();
  }

  function updateFocusRing() {
    cellEls.forEach((el, i) => el.classList.toggle('focused', i === state.focusIndex));
    if (cellEls[state.focusIndex]) {
      board.setAttribute('aria-activedescendant', `cell-${state.focusIndex}`);
    }
  }

  function buildBoard() {
    board.textContent = '';
    cellEls.length = 0;

    board.dataset.diff = state.diff === 'custom' ? 'custom' : state.diff;
    board.style.setProperty('--cols', String(state.cols));
    board.setAttribute('aria-rowcount', String(state.rows));
    board.setAttribute('aria-colcount', String(state.cols));
    board.setAttribute('aria-label', `Tablero ${state.rows} por ${state.cols}, ${state.mines} minas`);

    const fragment = document.createDocumentFragment();

    for (let row = 0; row < state.rows; row += 1) {
      const rowEl = document.createElement('div');
      rowEl.setAttribute('role', 'row');
      rowEl.setAttribute('aria-rowindex', String(row + 1));

      for (let col = 0; col < state.cols; col += 1) {
        const index = row * state.cols + col;
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.id = `cell-${index}`;
        cell.dataset.index = String(index);
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('aria-colindex', String(col + 1));

        const inner = document.createElement('span');
        inner.className = 'inner';

        const flag = document.createElement('svg');
        flag.className = 'icon flag';
        flag.setAttribute('aria-hidden', 'true');
        flag.innerHTML = '<use href="#i-flag"></use>';

        const mine = document.createElement('svg');
        mine.className = 'icon mine';
        mine.setAttribute('aria-hidden', 'true');
        mine.innerHTML = '<use href="#i-mine"></use>';

        const num = document.createElement('span');
        num.className = 'num';

        inner.append(flag, mine, num);
        cell.append(inner);
        rowEl.append(cell);
        cellEls[index] = cell;
      }

      fragment.append(rowEl);
    }

    board.append(fragment);
    state.focusIndex = 0;
    updateFocusRing();
  }

  function createGrid() {
    return Array.from({ length: state.rows * state.cols }, () => ({
      mine: false,
      revealed: false,
      flagged: false,
      adjacent: 0,
      exploded: false,
      wrongFlag: false,
    }));
  }

  function placeMines(safeIndex) {
    const total = state.rows * state.cols;
    const safe = new Set([safeIndex]);
    neighbors(safeIndex).forEach((index) => safe.add(index));

    let candidates = [];
    for (let i = 0; i < total; i += 1) {
      if (!safe.has(i)) candidates.push(i);
    }

    // Configuraciones válidas siempre dejan al menos una mina fuera del 3x3 inicial.
    if (candidates.length < state.mines) {
      safe.clear();
      safe.add(safeIndex);
      candidates = [];
      for (let i = 0; i < total; i += 1) {
        if (!safe.has(i)) candidates.push(i);
      }
    }

    shuffle(candidates);
    for (let i = 0; i < state.mines; i += 1) {
      state.grid[candidates[i]].mine = true;
    }

    for (let i = 0; i < total; i += 1) {
      const cell = state.grid[i];
      if (cell.mine) continue;
      let count = 0;
      neighbors(i).forEach((n) => {
        if (state.grid[n].mine) count += 1;
      });
      cell.adjacent = count;
    }
  }

  function startTimer() {
    stopTimer();
    state.startedAt = Date.now();
    state.elapsed = 0;
    dom.timer.textContent = '000';
    state.timerId = window.setInterval(() => {
      state.elapsed = Math.floor((Date.now() - state.startedAt) / 1000);
      if (state.elapsed > 999) state.elapsed = 999;
      dom.timer.textContent = String(state.elapsed).padStart(3, '0');
    }, 200);
  }

  function stopTimer() {
    if (state.timerId !== null) {
      window.clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function updateMineCount() {
    dom.mineCount.textContent = formatCounter(state.mines - state.flagCount);
  }

  function updatePanelBest() {
    const best = getBest(configKey());
    dom.panelBest.textContent = best ? formatTime(best) : '—';
  }

  function updateDiffUI() {
    document.querySelectorAll('.diff-btn').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.diff === state.diff && state.diff !== 'custom');
    });
  }

  function updateHint() {
    if (state.over) return;
    if (!state.started) {
      dom.hint.textContent = state.diff === 'custom'
        ? 'Partida personalizada. La primera jugada es segura.'
        : 'Tocá una casilla para empezar. La primera jugada es segura.';
      return;
    }
    if (state.mode === 'flag') {
      dom.hint.textContent = 'Modo Bandera activo: tocá una casilla sin abrir para marcar.';
      return;
    }
    dom.hint.textContent = 'Clic para abrir · clic derecho o modo Bandera para marcar. Si un número tiene sus banderas, clic en él para desdoblar.';
  }

  function setMode(mode) {
    state.mode = mode;
    dom.modeReveal.classList.toggle('is-active', mode === 'reveal');
    dom.modeFlag.classList.toggle('is-active', mode === 'flag');
    dom.modeReveal.setAttribute('aria-pressed', String(mode === 'reveal'));
    dom.modeFlag.setAttribute('aria-pressed', String(mode === 'flag'));
    updateHint();
  }

  function setFace(stateName) {
    dom.faceBtn.dataset.state = stateName;
  }

  function showResult(type, title, text, badge) {
    dom.result.className = `result ${type}`;
    dom.resultBadge.textContent = badge;
    dom.resultTitle.textContent = title;
    dom.resultText.textContent = text;
    dom.result.hidden = false;
    dom.hint.textContent = 'Jugada terminada. Podés empezar otra vez con “Nueva” o “Jugar otra vez”.';
  }

  function hideResult() {
    dom.result.hidden = true;
    dom.result.className = 'result';
  }

  function recordEnd(won) {
    const stats = loadStats();
    stats.games += 1;
    if (won) stats.wins += 1;
    saveStats(stats);
  }

  function updateStats() {
    const stats = loadStats();
    const bests = loadBests();
    const values = Object.values(bests).filter((value) => Number.isFinite(Number(value)) && Number(value) >= 0);
    const best = values.length ? Math.min(...values.map(Number)) : null;
    const rate = stats.games > 0 ? Math.round((stats.wins / stats.games) * 100) : 0;

    dom.stats.innerHTML = `
      <div class="stat"><span>Partidas</span><strong>${stats.games}</strong></div>
      <div class="stat"><span>Victorias</span><strong>${stats.wins}</strong></div>
      <div class="stat"><span>Tasa</span><strong>${rate}%</strong></div>
      <div class="stat"><span>Mejor</span><strong>${best === null ? '—' : formatTime(best)}</strong></div>
    `;
  }

  function updateRecords() {
    const bests = loadBests();
    const current = configKey();
    const rows = ['easy', 'medium', 'expert'].map((key) => {
      const config = DIFFICULTIES[key];
      const best = getBest(key);
      const isCurrent = key === current;
      return `<div class="record-row${isCurrent && best !== null ? ' is-best' : ''}">
        <span>${config.label} · ${config.rows}×${config.cols}</span>
        <strong>${best === null ? '—' : formatTime(best)}</strong>
      </div>`;
    }).join('');

    let customHtml = '';
    if (state.diff === 'custom' && state.custom) {
      const best = getBest(current);
      customHtml = `<div class="record-row${best !== null ? ' is-best' : ''}">
        <span>Personalizado · ${state.custom.rows}×${state.custom.cols} · ${state.custom.mines}</span>
        <strong>${best === null ? '—' : formatTime(best)}</strong>
      </div>`;
    }

    dom.records.innerHTML = rows + customHtml;
  }

  function checkWin() {
    if (state.over) return;
    if (state.revealedCount === state.rows * state.cols - state.mines) {
      finishWin();
    }
  }

  function finishWin() {
    state.over = true;
    state.won = true;
    const seconds = state.started
      ? Math.min(999, Math.floor((Date.now() - state.startedAt) / 1000))
      : state.elapsed;
    stopTimer();
    state.elapsed = seconds;

    state.grid.forEach((cell) => {
      if (cell.mine && !cell.flagged) cell.flagged = true;
    });
    state.flagCount = 0;
    updateMineCount();
    renderAll();

    const isRecord = saveBest(seconds);
    recordEnd(true);
    updateStats();
    updateRecords();
    updatePanelBest();
    setFace('win');
    showResult(
      'win',
      '¡Ganaste!',
      `${formatTime(seconds)}. ${isRecord ? 'Nuevo récord.' : `Récord: ${formatTime(getBest(configKey()) ?? seconds)}.`}`,
      '✓'
    );
    playSound('win');
    confettiBurst();
  }

  function lose(explodedIndex) {
    if (state.over) return;
    state.over = true;
    state.won = false;
    stopTimer();

    state.grid[explodedIndex].exploded = true;
    state.grid.forEach((cell) => {
      if (cell.mine && !cell.flagged) cell.revealed = true;
      if (!cell.mine && cell.flagged) cell.wrongFlag = true;
    });
    renderAll();

    recordEnd(false);
    updateStats();
    updatePanelBest();
    setFace('dead');
    showResult('lose', '¡Boom!', 'Abriste una mina. Revisá el tablero y probá otra vez.', '✕');
    playSound('explode');

    board.classList.remove('shake');
    void board.offsetWidth;
    board.classList.add('shake');
  }

  function revealFlood(startIndex) {
    const stack = [startIndex];
    const newly = [];

    while (stack.length > 0) {
      const index = stack.pop();
      const cell = state.grid[index];
      if (cell.revealed || cell.flagged) continue;

      cell.revealed = true;
      state.revealedCount += 1;
      newly.push(index);

      if (cell.adjacent === 0) {
        neighbors(index).forEach((n) => {
          const next = state.grid[n];
          // Solo se expande por ceros: los números quedan tapados hasta que se abren.
          if (!next.revealed && !next.flagged && next.adjacent === 0) stack.push(n);
        });
      }
    }

    newly.forEach((index) => {
      renderCell(index);
      const el = cellEls[index];
      if (el) {
        el.classList.add('revealing');
        window.setTimeout(() => el.classList.remove('revealing'), 220);
      }
    });
    checkWin();
  }

  function chord(index) {
    const cell = state.grid[index];
    if (!cell.revealed || cell.adjacent === 0) return;

    const adjacent = neighbors(index);
    const flags = adjacent.filter((n) => state.grid[n].flagged).length;
    if (flags !== cell.adjacent) {
      const el = cellEls[index];
      if (el) {
        el.animate(
          [{ transform: 'translateX(0)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'translateX(0)' }],
          { duration: 180, easing: 'ease-in-out' }
        );
      }
      return;
    }

    const toReveal = adjacent.filter((n) => !state.grid[n].revealed && !state.grid[n].flagged);
    const mine = toReveal.find((n) => state.grid[n].mine);
    if (mine !== undefined) {
      lose(mine);
      return;
    }

    toReveal.forEach((n) => {
      if (!state.grid[n].revealed && !state.grid[n].flagged) revealFlood(n);
    });
    if (state.over) return;
    playSound('chord');
  }

  function toggleFlag(index) {
    if (state.over) return;
    const cell = state.grid[index];
    if (cell.revealed) {
      chord(index);
      return;
    }

    cell.flagged = !cell.flagged;
    state.flagCount += cell.flagged ? 1 : -1;
    updateMineCount();
    renderCell(index);
    const el = cellEls[index];
    if (el) {
      el.classList.add('flagging');
      window.setTimeout(() => el.classList.remove('flagging'), 240);
    }
    playSound('flag');
  }

  function reveal(index) {
    if (state.over) return;
    const cell = state.grid[index];
    if (cell.flagged) return;

    if (cell.revealed) {
      chord(index);
      return;
    }

    if (!state.started) {
      placeMines(index);
      state.started = true;
      startTimer();
    }

    if (cell.mine) {
      lose(index);
      return;
    }

    revealFlood(index);
    if (state.over) return;
    playSound('reveal');
  }

  function activate(index) {
    if (state.over) return;
    if (state.mode === 'flag' && !state.grid[index].revealed) {
      toggleFlag(index);
      return;
    }
    if (state.mode === 'flag' && state.grid[index].revealed) {
      chord(index);
      return;
    }
    reveal(index);
  }

  function startGame(config, key) {
    stopTimer();
    state.diff = key;
    state.custom = key === 'custom' ? config : null;
    state.rows = config.rows;
    state.cols = config.cols;
    state.mines = config.mines;
    state.grid = createGrid();
    state.started = false;
    state.over = false;
    state.won = false;
    state.revealedCount = 0;
    state.flagCount = 0;
    state.elapsed = 0;
    state.focusIndex = 0;
    state.press = null;
    clearConfetti();

    dom.timer.textContent = '000';
    dom.faceBtn.dataset.state = 'normal';
    hideResult();
    buildBoard();
    renderAll();
    updateDiffUI();
    updateMineCount();
    updatePanelBest();
    updateRecords();
    updateStats();
    setMode(state.mode);
    setFace('normal');
    updateHint();
  }

  function startCurrent() {
    if (state.diff === 'custom' && state.custom) startGame(state.custom, 'custom');
    else startGame(DIFFICULTIES[state.diff], state.diff);
  }

  function moveFocus(deltaRow, deltaCol) {
    const row = Math.floor(state.focusIndex / state.cols);
    const col = state.focusIndex % state.cols;
    const nextRow = Math.max(0, Math.min(state.rows - 1, row + deltaRow));
    const nextCol = Math.max(0, Math.min(state.cols - 1, col + deltaCol));
    state.focusIndex = nextRow * state.cols + nextCol;
    updateFocusRing();
  }

  function setSoundUI() {
    const muted = soundOn === false;
    dom.soundBtn.classList.toggle('is-muted', muted);
    dom.soundBtn.setAttribute('aria-pressed', String(!muted));
    dom.soundBtn.setAttribute('aria-label', muted ? 'Activar sonido' : 'Silenciar sonido');
  }

  let audioContext = null;
  let soundOn = storageGet(STORAGE.sound, 'on') !== 'off';

  function audio() {
    if (!soundOn) return null;
    try {
      if (!audioContext) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        audioContext = new Ctx();
      }
      if (audioContext.state === 'suspended') audioContext.resume();
      return audioContext;
    } catch (error) {
      return null;
    }
  }

  function tone(freq, duration, type = 'sine', volume = 0.03, slideTo = null, delay = 0) {
    const ctx = audio();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  function noise(duration = 0.3, volume = 0.08) {
    const ctx = audio();
    if (!ctx) return;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1400;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start();
  }

  function playSound(name) {
    if (!soundOn) return;
    switch (name) {
      case 'reveal':
        tone(520, 0.05, 'square', 0.014);
        break;
      case 'flag':
        tone(220, 0.06, 'square', 0.025);
        tone(330, 0.05, 'sine', 0.018, null, 0.045);
        break;
      case 'chord':
        tone(600, 0.05, 'sine', 0.028);
        tone(900, 0.07, 'sine', 0.022, null, 0.05);
        break;
      case 'explode':
        noise(0.45, 0.1);
        tone(180, 0.5, 'sawtooth', 0.055, 45);
        break;
      case 'lose':
        tone(220, 0.4, 'sawtooth', 0.04, 70);
        noise(0.3, 0.06);
        break;
      case 'win':
        [523, 659, 784, 1047].forEach((freq, i) => tone(freq, 0.18, 'triangle', 0.032, null, i * 0.09));
        break;
      case 'toggle':
        tone(660, 0.05, 'sine', 0.025);
        break;
      default:
        break;
    }
  }

  const confettiCanvas = $('confetti');
  const confettiCtx = confettiCanvas ? confettiCanvas.getContext('2d') : null;
  let particles = [];
  let confettiFrame = null;

  function resizeConfetti() {
    if (!confettiCanvas || !confettiCtx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    confettiCanvas.width = Math.floor(window.innerWidth * dpr);
    confettiCanvas.height = Math.floor(window.innerHeight * dpr);
    confettiCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function confettiBurst() {
    if (!confettiCanvas || !confettiCtx) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    resizeConfetti();
    const colors = ['#5ef2d6', '#ff6fb5', '#ffd166', '#8ecbff', '#ffffff'];
    const count = 140;
    particles = Array.from({ length: count }, () => ({
      x: Math.random() * window.innerWidth,
      y: -20 - Math.random() * window.innerHeight * 0.45,
      vx: (Math.random() - 0.5) * 3,
      vy: 1.4 + Math.random() * 3.4,
      size: 4 + Math.random() * 7,
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.22,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));

    if (confettiFrame) cancelAnimationFrame(confettiFrame);
    const start = performance.now();

    function frame(now) {
      const elapsed = now - start;
      if (elapsed > 4200) {
        confettiCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        confettiFrame = null;
        return;
      }

      confettiCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      for (const p of particles) {
        p.vy += 0.018;
        p.vx *= 0.995;
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.spin;
        if (p.y > window.innerHeight + 40) p.y = -20;

        confettiCtx.save();
        confettiCtx.translate(p.x, p.y);
        confettiCtx.rotate(p.rotation);
        confettiCtx.globalAlpha = Math.max(0, 1 - elapsed / 4200);
        confettiCtx.fillStyle = p.color;
        confettiCtx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        confettiCtx.restore();
      }
      confettiFrame = requestAnimationFrame(frame);
    }

    confettiFrame = requestAnimationFrame(frame);
  }

  function clearConfetti() {
    if (!confettiCanvas || !confettiCtx) return;
    if (confettiFrame) cancelAnimationFrame(confettiFrame);
    confettiFrame = null;
    particles = [];
    confettiCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }

  function bindEvents() {
    document.querySelectorAll('.diff-btn').forEach((button) => {
      button.addEventListener('click', () => {
        const key = button.dataset.diff;
        if (DIFFICULTIES[key]) startGame(DIFFICULTIES[key], key);
      });
    });

    dom.faceBtn.addEventListener('click', startCurrent);
    dom.newBtn.addEventListener('click', startCurrent);
    dom.resultBtn.addEventListener('click', startCurrent);

    dom.modeReveal.addEventListener('click', () => setMode('reveal'));
    dom.modeFlag.addEventListener('click', () => setMode('flag'));

    dom.soundBtn.addEventListener('click', () => {
      soundOn = !soundOn;
      storageSet(STORAGE.sound, soundOn ? 'on' : 'off');
      setSoundUI();
      if (soundOn) playSound('toggle');
    });

    dom.customBtn.addEventListener('click', () => {
      dom.customError.hidden = true;
      dom.customForm.reset();
      dom.customRows.value = 12;
      dom.customCols.value = 12;
      dom.customMines.value = 24;
      if (typeof dom.customDialog.showModal === 'function') dom.customDialog.showModal();
      else dom.customDialog.setAttribute('open', '');
    });

    dom.customClose.addEventListener('click', () => dom.customDialog.close());
    dom.customCancel.addEventListener('click', () => dom.customDialog.close());

    dom.customForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const rows = Number(dom.customRows.value);
      const cols = Number(dom.customCols.value);
      const mines = Number(dom.customMines.value);
      const maxMines = rows * cols - 9;

      if (!Number.isInteger(rows) || rows < 5 || rows > 30) {
        showCustomError('Las filas deben ser un número entero entre 5 y 30.');
        dom.customRows.focus();
        return;
      }
      if (!Number.isInteger(cols) || cols < 5 || cols > 40) {
        showCustomError('Las columnas deben ser un número entero entre 5 y 40.');
        dom.customCols.focus();
        return;
      }
      if (!Number.isInteger(mines) || mines < 1 || mines > maxMines) {
        showCustomError(`Las minas deben estar entre 1 y ${maxMines} para ese tamaño.`);
        dom.customMines.focus();
        return;
      }

      dom.customDialog.close();
      startGame({ rows, cols, mines }, 'custom');
    });

    dom.helpBtn.addEventListener('click', () => dom.helpDialog.showModal());
    dom.helpBtn2.addEventListener('click', () => dom.helpDialog.showModal());
    dom.helpClose.addEventListener('click', () => dom.helpDialog.close());
    dom.helpClose2.addEventListener('click', () => dom.helpDialog.close());

    [dom.helpDialog, dom.customDialog].forEach((dialog) => {
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
      });
    });

    dom.resetRecords.addEventListener('click', () => {
      storageRemove(STORAGE.bests);
      updateRecords();
      updatePanelBest();
      dom.hint.textContent = 'Récords borrados.';
    });

    board.addEventListener('pointerdown', (event) => {
      const target = event.target.closest('.cell');
      if (!target) return;
      if (event.button === 2) return;

      const index = Number(target.dataset.index);
      state.focusIndex = index;
      board.focus({ preventScroll: true });
      updateFocusRing();

      if (event.pointerType === 'touch') {
        contextMenuGuardUntil = Date.now() + 900;
        state.press = {
          index,
          x: event.clientX,
          y: event.clientY,
          moved: false,
          fired: false,
          timer: null,
        };
        state.press.timer = window.setTimeout(() => {
          if (!state.press || state.press.index !== index || state.press.moved) return;
          state.press.fired = true;
          if (state.grid[index].revealed) chord(index);
          else toggleFlag(index);
          if (navigator.vibrate) navigator.vibrate(12);
        }, 380);
      } else {
        state.press = { index, x: event.clientX, y: event.clientY, moved: false, fired: false, timer: null };
      }
    });

    board.addEventListener('pointermove', (event) => {
      if (!state.press) return;
      const dx = event.clientX - state.press.x;
      const dy = event.clientY - state.press.y;
      if (Math.hypot(dx, dy) > 10) {
        state.press.moved = true;
        if (state.press.timer) window.clearTimeout(state.press.timer);
      }
    });

    board.addEventListener('pointerup', (event) => {
      if (!state.press) return;
      const press = state.press;
      state.press = null;
      if (press.timer) window.clearTimeout(press.timer);
      if (press.moved || press.fired) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      activate(press.index);
    });

    board.addEventListener('pointercancel', () => {
      if (state.press && state.press.timer) window.clearTimeout(state.press.timer);
      state.press = null;
    });

    board.addEventListener('contextmenu', (event) => {
      const target = event.target.closest('.cell');
      if (!target) return;
      event.preventDefault();
      if (Date.now() < contextMenuGuardUntil) return;
      toggleFlag(Number(target.dataset.index));
    });

    board.addEventListener('keydown', (event) => {
      const keys = {
        ArrowUp: [-1, 0],
        ArrowDown: [1, 0],
        ArrowLeft: [0, -1],
        ArrowRight: [0, 1],
      };

      if (keys[event.key]) {
        event.preventDefault();
        moveFocus(keys[event.key][0], keys[event.key][1]);
        return;
      }

      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        activate(state.focusIndex);
        return;
      }

      if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        toggleFlag(state.focusIndex);
        return;
      }

      if (event.key === 'Home') {
        event.preventDefault();
        state.focusIndex = 0;
        updateFocusRing();
        return;
      }

      if (event.key === 'End') {
        event.preventDefault();
        state.focusIndex = state.rows * state.cols - 1;
        updateFocusRing();
      }
    });

    board.addEventListener('focus', updateFocusRing);
  }

  function showCustomError(message) {
    dom.customError.textContent = message;
    dom.customError.hidden = false;
  }

  function cacheDom() {
    dom.board = $('board');
    dom.faceBtn = $('faceBtn');
    dom.newBtn = $('newBtn');
    dom.mineCount = $('mineCount');
    dom.timer = $('timer');
    dom.result = $('result');
    dom.resultBadge = $('resultBadge');
    dom.resultTitle = $('resultTitle');
    dom.resultText = $('resultText');
    dom.resultBtn = $('resultBtn');
    dom.hint = $('hint');
    dom.modeReveal = $('modeReveal');
    dom.modeFlag = $('modeFlag');
    dom.soundBtn = $('soundBtn');
    dom.customBtn = $('customBtn');
    dom.customDialog = $('customDialog');
    dom.customForm = $('customForm');
    dom.customRows = $('customRows');
    dom.customCols = $('customCols');
    dom.customMines = $('customMines');
    dom.customError = $('customError');
    dom.customClose = $('customClose');
    dom.customCancel = $('customCancel');
    dom.helpBtn = $('helpBtn');
    dom.helpBtn2 = $('helpBtn2');
    dom.helpDialog = $('helpDialog');
    dom.helpClose = $('helpClose');
    dom.helpClose2 = $('helpClose2');
    dom.records = $('records');
    dom.stats = $('stats');
    dom.resetRecords = $('resetRecords');
    dom.panelBest = $('panelBest');
  }

  function init() {
    cacheDom();
    bindEvents();
    setSoundUI();
    startGame(DIFFICULTIES.easy, 'easy');
  }

  window.Buscaminas = {
    state,
    startGame,
    startCurrent,
    reveal,
    toggleFlag,
    get bests() {
      return loadBests();
    },
  };

  init();
})();
