(() => {
  'use strict';

  const DIFFICULTIES = {
    easy: { rows: 9, cols: 9, mines: 10, label: 'Fácil' },
    medium: { rows: 16, cols: 16, mines: 40, label: 'Medio' },
    expert: { rows: 16, cols: 30, mines: 99, label: 'Experto' },
  };

  const STORAGE = {
    bests: 'buscaminas.bests',
  };

  const LONG_PRESS_MS = 380;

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
      /* Sin almacenamiento local la partida sigue jugándose. */
    }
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

  function configKey() {
    if (state.diff === 'custom') {
      return `custom:${state.custom.rows}x${state.custom.cols}:${state.custom.mines}`;
    }
    return state.diff;
  }

  function shuffle(items) {
    for (let i = items.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }

  function neighbors(index) {
    const row = Math.floor(index / state.cols);
    const col = index % state.cols;
    const result = [];
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const rr = row + dr;
        const cc = col + dc;
        if (rr >= 0 && rr < state.rows && cc >= 0 && cc < state.cols) {
          result.push(rr * state.cols + cc);
        }
      }
    }
    return result;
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
      dom.board.setAttribute('aria-activedescendant', `cell-${state.focusIndex}`);
    }
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function makeIcon(className) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', `icon ${className}`);
    svg.setAttribute('aria-hidden', 'true');
    return svg;
  }

  function addPath(svg, d, attributes = {}) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    for (const [key, value] of Object.entries(attributes)) path.setAttribute(key, value);
    svg.append(path);
    return path;
  }

  function addCircle(svg, cx, cy, radius, fill) {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', String(cx));
    circle.setAttribute('cy', String(cy));
    circle.setAttribute('r', String(radius));
    circle.setAttribute('fill', fill);
    svg.append(circle);
    return circle;
  }

  function makeFlagIcon() {
    const svg = makeIcon('flag');
    addPath(svg, 'M6 21V3', {
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
    });
    addPath(svg, 'M6 4h12l-2.7 4L18 12H6z', { fill: 'currentColor' });
    return svg;
  }

  function makeMineIcon() {
    const svg = makeIcon('mine');
    const lines = [
      'M12 8V4',
      'M7 14H3',
      'M17 14h4',
      'M9 10l-4-4',
      'M15 10l4-4',
      'M9 18l-4 4',
      'M15 18l4 4',
    ];
    for (const d of lines) {
      addPath(svg, d, {
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.7',
        'stroke-linecap': 'round',
      });
    }
    addCircle(svg, 12, 14, 5, 'currentColor');
    addCircle(svg, 10, 12, 1.2, '#fff');
    return svg;
  }

  function makeExplosionIcon() {
    const svg = makeIcon('explosion');
    addPath(svg, 'M12 3l2.2 5.4L20 11l-5.8 2.6L12 19l-2.2-5.4L4 11l5.8-2.6L12 3z', { fill: 'currentColor' });
    addCircle(svg, 12, 11, 2, '#000');
    return svg;
  }

  function buildBoard() {
    dom.board.textContent = '';
    cellEls.length = 0;

    dom.board.dataset.diff = state.diff === 'custom' ? 'custom' : state.diff;
    dom.board.style.setProperty('--cols', String(state.cols));
    dom.board.setAttribute('aria-rowcount', String(state.rows));
    dom.board.setAttribute('aria-colcount', String(state.cols));
    dom.board.setAttribute('aria-label', `Tablero ${state.rows} por ${state.cols}, ${state.mines} minas`);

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
        cell.setAttribute('aria-rowindex', String(row + 1));
        cell.setAttribute('aria-colindex', String(col + 1));

        const inner = document.createElement('span');
        inner.className = 'inner';

        const flag = makeFlagIcon();
        const mine = makeMineIcon();
        const explosion = makeExplosionIcon();
        const num = document.createElement('span');
        num.className = 'num';

        inner.append(flag, mine, explosion, num);
        cell.append(inner);
        rowEl.append(cell);
        cellEls[index] = cell;
      }

      fragment.append(rowEl);
    }

    dom.board.append(fragment);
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

  function setFace(face) {
    dom.faceBtn.dataset.state = face;
  }

  function setMode(mode) {
    state.mode = mode;
    dom.modeReveal.classList.toggle('is-active', mode === 'reveal');
    dom.modeFlag.classList.toggle('is-active', mode === 'flag');
    dom.modeReveal.setAttribute('aria-pressed', String(mode === 'reveal'));
    dom.modeFlag.setAttribute('aria-pressed', String(mode === 'flag'));
  }

  function updateMenuState() {
    document.querySelectorAll('.menu-item[data-diff]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.diff === state.diff && state.diff !== 'custom');
    });
    dom.menuCustom.classList.toggle('is-active', state.diff === 'custom');
  }

  function closeMenus() {
    dom.gameMenu.hidden = true;
    dom.helpMenu.hidden = true;
    dom.gameMenuBtn.setAttribute('aria-expanded', 'false');
    dom.helpMenuBtn.setAttribute('aria-expanded', 'false');
  }

  function openMenu(which) {
    closeMenus();
    const dropdown = which === 'game' ? dom.gameMenu : dom.helpMenu;
    const button = which === 'game' ? dom.gameMenuBtn : dom.helpMenuBtn;
    dropdown.hidden = false;
    button.setAttribute('aria-expanded', 'true');
  }

  function toggleMenu(which) {
    const dropdown = which === 'game' ? dom.gameMenu : dom.helpMenu;
    const willOpen = dropdown.hidden;
    closeMenus();
    if (willOpen) openMenu(which);
  }

  function openDialog(dialog) {
    if (dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  function closeDialog(dialog) {
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  }

  function setLive(message) {
    dom.live.textContent = message;
  }

  function renderBestList() {
    const rows = ['easy', 'medium', 'expert'].map((key) => {
      const config = DIFFICULTIES[key];
      const best = getBest(key);
      return `<div class="best-row">
        <span>${config.label} · ${config.rows}×${config.cols}</span>
        <strong>${best === null ? '—' : formatTime(best)}</strong>
      </div>`;
    }).join('');

    let custom = '';
    if (state.diff === 'custom' && state.custom) {
      const best = getBest(configKey());
      custom = `<div class="best-row">
        <span>Personalizada · ${state.custom.rows}×${state.custom.cols} · ${state.custom.mines}</span>
        <strong>${best === null ? '—' : formatTime(best)}</strong>
      </div>`;
    }

    dom.bestList.innerHTML = rows + custom;
  }

  function showCustomError(message) {
    dom.customError.textContent = message;
    dom.customError.hidden = false;
  }

  function openCustom() {
    dom.customRows.value = '12';
    dom.customCols.value = '12';
    dom.customMines.value = '24';
    dom.customError.hidden = true;
    openDialog(dom.customDialog);
    dom.customRows.focus();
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
          if (!next.revealed && !next.flagged && next.adjacent === 0) stack.push(n);
        });
      }
    }

    newly.forEach((index) => renderCell(index));
    if (state.revealedCount === state.rows * state.cols - state.mines) finishWin();
  }

  function chord(index) {
    const cell = state.grid[index];
    if (!cell.revealed || cell.adjacent === 0) return;

    const adjacent = neighbors(index);
    const flags = adjacent.filter((n) => state.grid[n].flagged).length;
    if (flags !== cell.adjacent) return;

    const toReveal = adjacent.filter((n) => !state.grid[n].revealed && !state.grid[n].flagged);
    const mine = toReveal.find((n) => state.grid[n].mine);
    if (mine !== undefined) {
      lose(mine);
      return;
    }

    toReveal.forEach((n) => {
      if (!state.grid[n].revealed && !state.grid[n].flagged) revealFlood(n);
    });
  }

  function toggleFlag(index) {
    if (state.over) return;
    const cell = state.grid[index];
    if (cell.revealed) return;

    cell.flagged = !cell.flagged;
    state.flagCount += cell.flagged ? 1 : -1;
    updateMineCount();
    renderCell(index);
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
  }

  function activate(index) {
    if (state.over) return;
    if (state.mode === 'flag') {
      if (!state.grid[index].revealed) toggleFlag(index);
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

    dom.timer.textContent = '000';
    dom.faceBtn.dataset.state = 'normal';
    setLive('');
    buildBoard();
    renderAll();
    updateMenuState();
    updateMineCount();
    setMode(state.mode);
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

  function finishWin() {
    if (state.over) return;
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
    state.flagCount = state.grid.filter((cell) => cell.mine && cell.flagged).length;
    updateMineCount();
    renderAll();

    saveBest(seconds);
    setFace('win');
    setLive('Ganaste');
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
    setFace('dead');
    setLive('Perdiste');
  }

  function bindEvents() {
    dom.gameMenuBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      toggleMenu('game');
    });
    dom.helpMenuBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      toggleMenu('help');
    });

    dom.gameMenu.querySelectorAll('.menu-item[data-diff]').forEach((button) => {
      button.addEventListener('click', () => {
        closeMenus();
        startGame(DIFFICULTIES[button.dataset.diff], button.dataset.diff);
      });
    });

    dom.menuCustom.addEventListener('click', () => {
      closeMenus();
      openCustom();
    });
    dom.menuNew.addEventListener('click', () => {
      closeMenus();
      startCurrent();
    });
    dom.menuBest.addEventListener('click', () => {
      closeMenus();
      renderBestList();
      openDialog(dom.bestDialog);
    });
    dom.menuExit.addEventListener('click', () => {
      closeMenus();
      window.location.reload();
    });
    dom.menuHelp.addEventListener('click', () => {
      closeMenus();
      openDialog(dom.helpDialog);
    });
    dom.menuAbout.addEventListener('click', () => {
      closeMenus();
      openDialog(dom.aboutDialog);
    });

    document.addEventListener('click', (event) => {
      if (!event.target.closest('.menu')) closeMenus();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeMenus();
    });

    dom.faceBtn.addEventListener('click', startCurrent);
    dom.modeReveal.addEventListener('click', () => setMode('reveal'));
    dom.modeFlag.addEventListener('click', () => setMode('flag'));

    dom.helpClose.addEventListener('click', () => closeDialog(dom.helpDialog));
    dom.helpClose2.addEventListener('click', () => closeDialog(dom.helpDialog));
    dom.bestClose.addEventListener('click', () => closeDialog(dom.bestDialog));
    dom.bestClose2.addEventListener('click', () => closeDialog(dom.bestDialog));
    dom.customClose.addEventListener('click', () => closeDialog(dom.customDialog));
    dom.customCancel.addEventListener('click', () => closeDialog(dom.customDialog));
    dom.aboutClose.addEventListener('click', () => closeDialog(dom.aboutDialog));
    dom.aboutClose2.addEventListener('click', () => closeDialog(dom.aboutDialog));

    [dom.helpDialog, dom.bestDialog, dom.customDialog, dom.aboutDialog].forEach((dialog) => {
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) closeDialog(dialog);
      });
    });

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

      closeDialog(dom.customDialog);
      startGame({ rows, cols, mines }, 'custom');
    });

    dom.board.addEventListener('pointerdown', (event) => {
      const target = event.target.closest('.cell');
      if (!target) return;
      if (event.button === 2) return;

      const index = Number(target.dataset.index);
      state.focusIndex = index;
      dom.board.focus({ preventScroll: true });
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
          if (state.grid[index].revealed) return;
          toggleFlag(index);
          if (navigator.vibrate) navigator.vibrate(12);
        }, LONG_PRESS_MS);
      } else {
        state.press = { index, x: event.clientX, y: event.clientY, moved: false, fired: false, timer: null };
      }
    });

    dom.board.addEventListener('pointermove', (event) => {
      if (!state.press) return;
      const dx = event.clientX - state.press.x;
      const dy = event.clientY - state.press.y;
      if (Math.hypot(dx, dy) > 10) {
        state.press.moved = true;
        if (state.press.timer) window.clearTimeout(state.press.timer);
      }
    });

    dom.board.addEventListener('pointerup', (event) => {
      if (!state.press) return;
      const press = state.press;
      state.press = null;
      if (press.timer) window.clearTimeout(press.timer);
      if (press.moved || press.fired) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      activate(press.index);
    });

    dom.board.addEventListener('pointercancel', () => {
      if (state.press && state.press.timer) window.clearTimeout(state.press.timer);
      state.press = null;
    });

    dom.board.addEventListener('contextmenu', (event) => {
      const target = event.target.closest('.cell');
      if (!target) return;
      event.preventDefault();
      if (Date.now() < contextMenuGuardUntil) return;
      toggleFlag(Number(target.dataset.index));
    });

    dom.board.addEventListener('keydown', (event) => {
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

    dom.board.addEventListener('focus', updateFocusRing);
  }

  function cacheDom() {
    dom.board = $('board');
    dom.boardScroll = $('boardScroll');
    dom.faceBtn = $('faceBtn');
    dom.mineCount = $('mineCount');
    dom.timer = $('timer');
    dom.live = $('live');
    dom.modeReveal = $('modeReveal');
    dom.modeFlag = $('modeFlag');
    dom.gameMenuBtn = $('gameMenuBtn');
    dom.helpMenuBtn = $('helpMenuBtn');
    dom.gameMenu = $('gameMenu');
    dom.helpMenu = $('helpMenu');
    dom.menuCustom = $('menuCustom');
    dom.menuNew = $('menuNew');
    dom.menuBest = $('menuBest');
    dom.menuExit = $('menuExit');
    dom.menuHelp = $('menuHelp');
    dom.menuAbout = $('menuAbout');
    dom.helpDialog = $('helpDialog');
    dom.helpClose = $('helpClose');
    dom.helpClose2 = $('helpClose2');
    dom.bestDialog = $('bestDialog');
    dom.bestList = $('bestList');
    dom.bestClose = $('bestClose');
    dom.bestClose2 = $('bestClose2');
    dom.customDialog = $('customDialog');
    dom.customForm = $('customForm');
    dom.customRows = $('customRows');
    dom.customCols = $('customCols');
    dom.customMines = $('customMines');
    dom.customError = $('customError');
    dom.customClose = $('customClose');
    dom.customCancel = $('customCancel');
    dom.aboutDialog = $('aboutDialog');
    dom.aboutClose = $('aboutClose');
    dom.aboutClose2 = $('aboutClose2');
  }

  function init() {
    cacheDom();
    bindEvents();
    setMode('reveal');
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
