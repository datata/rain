(() => {
  const colors = [
    { name: 'Rosa', value: '#e985a1', pale: '#f5c2cf' },
    { name: 'Amarillo', value: '#e6b94f', pale: '#f2d891' },
    { name: 'Coral', value: '#e98c69', pale: '#f3b99f' },
    { name: 'Lavanda', value: '#a590c9', pale: '#cbbde1' },
    { name: 'Rojo', value: '#d66d70', pale: '#e8a7a5' },
    { name: 'Violeta', value: '#ba7eb0', pale: '#dab2d1' },
    { name: 'Azul', value: '#72a9c5', pale: '#acd0df' },
    { name: 'Blanco', value: '#a8b8ae', pale: '#d2ded7' }
  ];
  const dirs = [{ key: 'n', dx: 0, dy: -1 }, { key: 'e', dx: 1, dy: 0 }, { key: 's', dx: 0, dy: 1 }, { key: 'w', dx: -1, dy: 0 }];
  const byPos = (x, y) => `${x},${y}`;
  const boardEl = document.querySelector('#board');
  const $ = (s) => document.querySelector(s);
  let tiles, deck, blooms, current, rotation, turn, gameOver, noticeTimer, bloomQueue, placementBloomStart;

  function shuffled(items) { for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [items[i], items[j]] = [items[j], items[i]]; } return items; }
  // Every physical tile has four different flower colors, one on each edge.
  function randomTile() { return { edges: shuffled(colors.map((_, i) => i)).slice(0, 4) }; }
  function edge(tile, dir) { return tile.edges[((dir % 4) + 4) % 4]; }
  function makeFlowerList() {
    $('#flower-list').innerHTML = colors.map((c, i) => `<span class="flower-token" data-color="${i}" title="${c.name}" style="color:${c.value};background:${c.pale}">✿</span>`).join('');
  }
  function newGame() {
    tiles = new Map(); blooms = new Map(); deck = shuffled(Array.from({ length: 28 }, randomTile));
    const starter = deck.pop(); tiles.set(byPos(0, 0), { x: 0, y: 0, edges: starter.edges });
    current = null; rotation = 0; turn = 0; gameOver = false; bloomQueue = []; placementBloomStart = 0;
    if ($('#bloom-dialog').open) $('#bloom-dialog').close();
    $('#empty-board').style.display = 'none'; $('#status-copy').textContent = 'La lluvia empieza cuando quieras.';
    $('#board-hint').textContent = 'Roba una loseta y encuentra dónde encaja';
    $('#placement-hint').textContent = 'Cada borde que toque el lago debe coincidir.';
    $('#draw-number').textContent = '—'; render(); updateStats();
  }
  function render() {
    boardEl.innerHTML = '';
    if (!tiles.size) return;
    let xs = [...tiles.values()].map(t => t.x), ys = [...tiles.values()].map(t => t.y);
    let minX = Math.min(...xs) - 1, maxX = Math.max(...xs) + 1, minY = Math.min(...ys) - 1, maxY = Math.max(...ys) + 1;
    for (const [k, t] of tiles) {
      const x = t.x - minX, y = t.y - minY;
      const cell = document.createElement('div'); cell.className = 'cell'; cell.style.gridColumn = x + 1; cell.style.gridRow = y + 1;
      cell.setAttribute('aria-label', 'Loseta del lago');
      const lake = document.createElement('div'); lake.className = 'lake-tile';
      lake.innerHTML = '<div class="water">⌁</div>' + dirs.map((d, i) => `<span class="edge ${d.key}" style="background:${colors[edge(t, i)].value}" title="${colors[edge(t, i)].name}"></span>`).join('');
      cell.append(lake); boardEl.append(cell);
    }
    const candidates = new Map();
    for (const t of tiles.values()) for (const d of dirs) {
      const x = t.x + d.dx, y = t.y + d.dy, k = byPos(x, y);
      if (!tiles.has(k)) candidates.set(k, { x, y });
    }
    for (const p of candidates.values()) {
      const cell = document.createElement('div'); cell.className = 'cell empty';
      cell.style.gridColumn = p.x - minX + 1; cell.style.gridRow = p.y - minY + 1;
      const valid = current && canPlace(p.x, p.y);
      if (current && !valid) cell.classList.add('invalid');
      cell.setAttribute('aria-label', valid ? 'Colocar loseta aquí' : 'Espacio del lago');
      if (valid) {
        cell.classList.add('valid');
        cell.setAttribute('role', 'button');
        cell.tabIndex = 0;
        cell.title = 'Colocar loseta aquí';
        cell.addEventListener('click', () => placeAt(p.x, p.y));
        cell.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            placeAt(p.x, p.y);
          }
        });
      }
      boardEl.append(cell);
    }
    // Blooms float at the junction between the four tiles.
    for (const [k, color] of blooms) {
      const [x, y] = k.split(',').map(Number);
      const mark = document.createElement('div'); mark.className = 'bloom'; mark.textContent = '✿';
      mark.title = `${colors[color].name} florecida`; mark.style.background = colors[color].value;
      const tileSize = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tile'));
      mark.style.left = `${(x - minX + 1) * tileSize - 11}px`;
      mark.style.top = `${(y - minY + 1) * tileSize - 11}px`;
      boardEl.append(mark);
    }
    boardEl.style.gridTemplateColumns = `repeat(${maxX - minX + 1}, var(--tile))`;
    boardEl.style.gridTemplateRows = `repeat(${maxY - minY + 1}, var(--tile))`;
    const tileSize = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tile'));
    boardEl.style.width = `${(maxX - minX + 1) * tileSize}px`;
    boardEl.style.height = `${(maxY - minY + 1) * tileSize}px`;
  }
  function canPlace(x, y) {
    if (!current || tiles.has(byPos(x, y))) return false;
    let connected = false;
    for (let i = 0; i < dirs.length; i++) {
      const d = dirs[i], neighbor = tiles.get(byPos(x + d.dx, y + d.dy));
      if (neighbor) { connected = true; const opposite = (i + 2) % 4; if (edge(current, (i - rotation + 4) % 4) !== edge(neighbor, opposite)) return false; }
    }
    return connected;
  }
  function orientedCurrent() { return { edges: current.edges.map((_, i) => current.edges[(i - rotation + 4) % 4]) }; }
  function draw() {
    if (gameOver || current) return;
    if (!deck.length) return endGame();
    current = deck.pop(); rotation = 0; turn++;
    $('#draw-number').textContent = `#${turn}`;
    $('#status-copy').textContent = 'Encuentra un lugar donde todos los bordes coincidan.';
    $('#board-hint').textContent = 'Toca un + junto al lago para colocar la loseta';
    $('#placement-hint').textContent = 'Puedes girarla; cada borde que toque debe coincidir.';
    $('#draw-button').disabled = true; $('#rotate-button').disabled = false; $('#tile-placeholder').style.display = 'none';
    renderCurrent(); render(); updateStats();
    const legalRotation = [0, 1, 2, 3].find(r => {
      rotation = r;
      return [...getCandidatePositions()].some(([x, y]) => canPlace(x, y));
    });
    if (legalRotation === undefined) {
      showToast('No hay ningún lugar donde encaje. La loseta se descarta.');
      current = null; rotation = 0; $('#draw-button').disabled = false; $('#rotate-button').disabled = true; renderCurrent(); render();
      updateStats();
      if (!deck.length) endGame();
    } else {
      // Keep the orientation that was just checked; resetting to zero hid every
      // legal placement whenever the tile only fitted after turning.
      rotation = legalRotation;
      $('#placement-hint').textContent = 'Toca uno de los + para colocarla. Al girarla, cambiarán los lugares disponibles.';
      renderCurrent(); render();
    }
  }
  function *getCandidatePositions() {
    const seen = new Set();
    for (const t of tiles.values()) for (const d of dirs) { const x = t.x + d.dx, y = t.y + d.dy, k = byPos(x, y); if (!tiles.has(k) && !seen.has(k)) { seen.add(k); yield [x, y]; } }
  }
  function renderCurrent() {
    const tileEl = $('#current-tile'); tileEl.innerHTML = '';
    tileEl.style.display = current ? 'grid' : 'none'; tileEl.style.transform = `rotate(${rotation * 90}deg)`;
    if (current) { tileEl.innerHTML = '<div class="water">⌁</div>' + dirs.map((d, i) => `<span class="edge ${d.key}" style="background:${colors[edge(current, i)].value}" title="${colors[edge(current, i)].name}"></span>`).join(''); }
    $('#tile-placeholder').style.display = current ? 'none' : 'block';
  }
  function placeAt(x, y) {
    if (!canPlace(x, y)) return;
    const tile = orientedCurrent(); tile.x = x; tile.y = y; tiles.set(byPos(x, y), tile); current = null;
    $('#draw-button').disabled = false; $('#rotate-button').disabled = true; renderCurrent();
    const completed = [];
    for (let sy = y - 1; sy <= y; sy++) for (let sx = x - 1; sx <= x; sx++) {
      const key = byPos(sx, sy);
      if (!blooms.has(key) && tiles.has(byPos(sx, sy)) && tiles.has(byPos(sx + 1, sy)) && tiles.has(byPos(sx, sy + 1)) && tiles.has(byPos(sx + 1, sy + 1))) completed.push({ sx, sy, key });
    }
    placementBloomStart = blooms.size;
    $('#draw-button').disabled = true;
    bloomQueue = completed;
    resolveNextBloom();
  }
  function resolveNextBloom() {
    while (bloomQueue.length) {
      const { sx, sy, key } = bloomQueue.shift();
      const topLeft = tiles.get(byPos(sx, sy)), topRight = tiles.get(byPos(sx + 1, sy)), bottomLeft = tiles.get(byPos(sx, sy + 1));
      const surrounding = [topLeft.edges[1], topLeft.edges[2], topRight.edges[2], bottomLeft.edges[1]];
      const available = [...new Set(surrounding)].filter(c => ![...blooms.values()].includes(c));
      if (!available.length) continue;
      $('#bloom-options').innerHTML = available.map(color => `<button class="bloom-option" type="button" data-color="${color}" style="--flower:${colors[color].value};--flower-pale:${colors[color].pale}"><span>✿</span>${colors[color].name}</button>`).join('');
      $('#bloom-square').textContent = `Cuadrado · flor ${blooms.size + 1} de 8`;
      $('#bloom-dialog').dataset.square = key;
      $('#bloom-dialog').showModal();
      return;
    }
    finishPlacement();
  }
  function finishPlacement() {
    $('#board-hint').textContent = 'Elige con calma dónde crecerá el lago';
    $('#status-copy').textContent = blooms.size > placementBloomStart ? 'Una nueva flor se abre bajo la lluvia.' : 'La lluvia sigue cayendo suavemente.';
    render(); updateStats();
    if (blooms.size === 8) endGame(); else if (!deck.length) endGame();
  }
  function updateStats() {
    $('#bloom-count').textContent = blooms.size; $('#progress-fill').style.width = `${blooms.size / 8 * 100}%`;
    $('#tiles-left').textContent = deck.length;
    document.querySelectorAll('.flower-token').forEach(el => { const i = Number(el.dataset.color); el.classList.toggle('open', [...blooms.values()].includes(i)); });
    $('#draw-button').textContent = current ? 'Coloca la loseta' : 'Robar loseta →';
    $('#draw-button').disabled = gameOver || !!current;
    $('#rotate-button').disabled = gameOver || !current;
  }
  function endGame() {
    gameOver = true; current = null; renderCurrent(); updateStats();
    const score = blooms.size + deck.length;
    $('#board-hint').textContent = 'La lluvia ha terminado';
    $('#status-copy').textContent = blooms.size === 8 ? `¡Todas florecieron! Tu puntuación: ${score}.` : `La lluvia se detuvo. Tu puntuación: ${score}.`;
    $('#placement-hint').textContent = 'Tómate un momento para admirar el lago.';
    $('#draw-button').textContent = `Partida terminada · ${score} puntos`;
    showToast(blooms.size === 8 ? `¡Plena floración! ${deck.length} losetas restantes · ${score} puntos` : `${blooms.size} flores · ${score} puntos`);
  }
  function showToast(message) {
    const el = $('#toast'); el.textContent = message; el.classList.add('show'); clearTimeout(noticeTimer); noticeTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }
  $('#draw-button').addEventListener('click', draw);
  $('#bloom-options').addEventListener('click', (event) => {
    const option = event.target.closest('.bloom-option');
    if (!option) return;
    blooms.set($('#bloom-dialog').dataset.square, Number(option.dataset.color));
    $('#bloom-dialog').close();
    showToast('¡Una flor se ha abierto!');
    render(); updateStats(); resolveNextBloom();
  });
  $('#bloom-dialog').addEventListener('cancel', (event) => event.preventDefault());
  $('#rotate-button').addEventListener('click', () => { if (!current) return; rotation = (rotation + 1) % 4; renderCurrent(); render(); });
  $('#new-game').addEventListener('click', newGame);
  $('#rules-button').addEventListener('click', () => $('#rules-dialog').showModal());
  makeFlowerList(); newGame();
})();

// Expand the game area while keeping every play control available.
(() => {
  const button = document.querySelector('#expand-button');
  const layout = document.querySelector('.game-layout');
  const label = button.querySelector('.expand-label');
  function toggle() {
    const expanded = layout.classList.toggle('is-expanded');
    button.setAttribute('aria-pressed', String(expanded));
    label.textContent = expanded ? 'Salir del tablero' : 'Ampliar tablero';
    document.body.classList.toggle('board-expanded', expanded);
  }
  button.addEventListener('click', toggle);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && layout.classList.contains('is-expanded')) toggle();
  });
})();
