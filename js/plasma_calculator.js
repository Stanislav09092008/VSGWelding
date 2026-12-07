const ALLOWED_THICKNESSES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20];

// Стан калькулятора
let items = [createItem(4, 1)];

function createItem(thickness = 4, qty = 1) {
  return {
    id: crypto.randomUUID(),
    fileName: '',
    cutLengthMm: 0,
    piercesCount: 0,
    thickness,
    qty,
    unitPrice: 0,
    totalPrice: 0,
    error: '',
  };
}

function getTariffRates(thickness) {
  return {
    pricePerMeter: thickness * 10,
    pricePerPierce: thickness,
  };
}

// 1. Твій аналізатор DXF (адаптований під браузерний DxfParser)
function analyzeDxfForPlasma(dxfText, tolerance = 0.05) {
  const Parser = window.DxfParser;
  if (!Parser) throw new Error('Бібліотека DxfParser не підключена');

  const parser = new Parser();
  const dxf = parser.parseSync(dxfText);

  let totalLength = 0;
  let pierces = 0;
  const openSegments = [];

  function getBulgeSegmentLength(p1, p2, bulge) {
    const chord = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (!bulge || Math.abs(bulge) < 1e-6) return chord;
    const theta = 4 * Math.atan(Math.abs(bulge));
    const radius = chord / (2 * Math.sin(theta / 2));
    return radius * theta;
  }

  for (const ent of dxf.entities || []) {
    if (['TEXT', 'MTEXT', 'DIMENSION', 'POINT', 'LEADER'].includes(ent.type)) continue;

    if (ent.type === 'CIRCLE') {
      totalLength += 2 * Math.PI * ent.radius;
      pierces++;
    } else if (ent.type === 'LINE') {
      const [p1, p2] = ent.vertices;
      totalLength += Math.hypot(p2.x - p1.x, p2.y - p1.y);
      openSegments.push({ start: p1, end: p2 });
    } else if (ent.type === 'ARC') {
      let angle = ent.endAngle - ent.startAngle;
      if (angle <= 0) angle += 2 * Math.PI;
      totalLength += ent.radius * angle;

      openSegments.push({
        start: {
          x: ent.center.x + ent.radius * Math.cos(ent.startAngle),
          y: ent.center.y + ent.radius * Math.sin(ent.startAngle),
        },
        end: {
          x: ent.center.x + ent.radius * Math.cos(ent.endAngle),
          y: ent.center.y + ent.radius * Math.sin(ent.endAngle),
        },
      });
    } else if (ent.type === 'LWPOLYLINE' || ent.type === 'POLYLINE') {
      const verts = ent.vertices;
      if (!verts || verts.length < 2) continue;

      for (let i = 0; i < verts.length - 1; i++) {
        totalLength += getBulgeSegmentLength(verts[i], verts[i + 1], verts[i].bulge);
      }

      const first = verts[0];
      const last = verts[verts.length - 1];
      const isClosed = ent.shape || Math.hypot(first.x - last.x, first.y - last.y) <= tolerance;

      if (isClosed) {
        if (ent.shape && Math.hypot(first.x - last.x, first.y - last.y) > 1e-6) {
          totalLength += getBulgeSegmentLength(last, first, last.bulge);
        }
        pierces++;
      } else {
        openSegments.push({ start: first, end: last });
      }
    }
  }

  const visited = new Array(openSegments.length).fill(false);
  const isConnected = (p1, p2) => Math.hypot(p1.x - p2.x, p1.y - p2.y) <= tolerance;

  for (let i = 0; i < openSegments.length; i++) {
    if (visited[i]) continue;
    pierces++;
    visited[i] = true;
    const queue = [openSegments[i]];

    while (queue.length > 0) {
      const curr = queue.shift();
      for (let j = 0; j < openSegments.length; j++) {
        if (visited[j]) continue;
        const next = openSegments[j];
        if (
          isConnected(curr.start, next.start) ||
          isConnected(curr.start, next.end) ||
          isConnected(curr.end, next.start) ||
          isConnected(curr.end, next.end)
        ) {
          visited[j] = true;
          queue.push(next);
        }
      }
    }
  }

  return {
    cutLengthMm: Math.round(totalLength * 100) / 100,
    piercesCount: pierces,
  };
}

// 2. Функція додавання позиції (клонує товщину та кількість з останньої, очищає файл)
function addPosition() {
  const last = items[items.length - 1];
  const nextItem = last ? createItem(last.thickness, last.qty) : createItem(4, 1);
  items.push(nextItem);
  renderRows();
  recalculateAll();
}

// 3. Функція видалення позиції
function removePosition(id) {
  if (items.length === 1) {
    items[0] = createItem(items[0].thickness, 1);
  } else {
    items = items.filter((item) => item.id !== id);
  }
  renderRows();
  recalculateAll();
}

// 4. Функція перерахунку вартості всіх позицій
function recalculateAll() {
  let grandTotal = 0;
  let totalParts = 0;

  for (const item of items) {
    if (!item.fileName || item.error) {
      item.unitPrice = 0;
      item.totalPrice = 0;
      continue;
    }

    const { pricePerMeter, pricePerPierce } = getTariffRates(item.thickness);
    const lengthMeters = item.cutLengthMm / 1000;

    item.unitPrice = lengthMeters * pricePerMeter + item.piercesCount * pricePerPierce;
    item.totalPrice = item.unitPrice * item.qty;

    grandTotal += item.totalPrice;
    totalParts += item.qty;
  }

  renderResults(grandTotal, totalParts);
  renderTariffTables();
}

// Завантаження та парсинг DXF у рядок
async function handleFileSelect(id, file) {
  const item = items.find((el) => el.id === id);
  if (!item || !file) return;

  item.fileName = file.name;
  item.error = '';

  try {
    const text = await file.text();
    const { cutLengthMm, piercesCount } = analyzeDxfForPlasma(text);
    item.cutLengthMm = cutLengthMm;
    item.piercesCount = piercesCount;
  } catch {
    item.error = 'Не вдалося прочитати DXF';
    item.cutLengthMm = 0;
    item.piercesCount = 0;
  }

  renderRows();
  recalculateAll();
}

// Рендер лівих смужок вводу
function renderRows() {
  const container = document.getElementById('calc-rows');

  container.innerHTML = items
    .map(
      (item) => `
      <div class="calc-row p-3 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_110px_136px] items-center gap-2.5" data-id="${item.id}">
        
        <!-- 1. Завантаження файлу -->
        <label class="calc-dropzone px-3 flex items-center gap-2 min-w-0 ${item.fileName ? 'has-file' : ''}">
          <i data-lucide="${item.fileName ? 'file-check-2' : 'upload'}"></i>
          <span class="calc-file-name truncate">
            ${item.fileName || 'Оберіть або перетягніть .dxf'}
          </span>
          <input type="file" accept=".dxf" class="hidden" data-action="file">
        </label>

        <!-- 2. Товщина -->
        <select class="calc-control w-full" aria-label="Товщина металу, мм" data-action="thickness">
          ${ALLOWED_THICKNESSES.map(
            (t) => `<option value="${t}" ${t === item.thickness ? 'selected' : ''}>${t} мм</option>`
          ).join('')}
        </select>

        <!-- 3. Кількість (flex-1) + Смітничок (фіксований) в одному div -->
        <div class="flex items-center gap-2 w-full">
          <input
            type="number"
            min="1"
            max="1000"
            step="1"
            value="${item.qty}"
            aria-label="Кількість деталей"
            class="calc-control flex-1 min-w-0"
            data-action="qty"
          >
          <button
            type="button"
            class="calc-remove-btn inline-flex items-center justify-center shrink-0"
            aria-label="Видалити позицію"
            title="Видалити позицію"
            data-action="remove"
          >
            <i data-lucide="trash-2"></i>
          </button>
        </div>
      </div>
    `
    )
    .join('');

  if (window.lucide) lucide.createIcons();
}

// 5. Функція перерендеру правої картки результату
function renderResults(grandTotal, totalParts) {
  const list = document.getElementById('calc-result-list');
  const totalPriceEl = document.getElementById('calc-total-price');
  const totalMetaEl = document.getElementById('calc-total-meta');
  const badgeEl = document.getElementById('calc-items-badge');
  const copyButton = document.getElementById('calc-copy-btn');
  const submitButton = document.getElementById('calc-submit-btn');

  const calculatedItems = items.filter((item) => item.fileName);
  const hasValidItems = calculatedItems.some((item) => !item.error);
  copyButton.disabled = !hasValidItems;
  submitButton.disabled = !hasValidItems;

  const fileCount = calculatedItems.length;
  const lastDigit = fileCount % 10;
  const lastTwoDigits = fileCount % 100;
  const fileLabel =
    lastDigit === 1 && lastTwoDigits !== 11
      ? 'файл'
      : lastDigit >= 2 && lastDigit <= 4 && (lastTwoDigits < 12 || lastTwoDigits > 14)
        ? 'файли'
        : 'файлів';
  badgeEl.textContent = `${fileCount} ${fileLabel}`;

  if (calculatedItems.length === 0) {
    list.innerHTML = `
      <p class="calc-empty py-8 text-center">
        Завантажте хоча б один файл <strong>.dxf</strong>, щоб побачити вартість.
      </p>
    `;
  } else {
    list.innerHTML = calculatedItems
      .map(
        (item) => `
        <div class="grid grid-cols-[minmax(0,1fr)_72px_82px] items-center gap-2 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_88px_96px] sm:px-5">
          <div class="min-w-0">
            <p class="calc-result-title truncate" title="${item.fileName}">${item.fileName}</p>
            <p class="calc-result-meta">
              ${
                item.error
                  ? item.error
                    : `${item.thickness} мм • ${item.qty} шт. (${(item.cutLengthMm / 1000).toFixed(3)} м, ${item.piercesCount} проп.)`
              }
            </p>
          </div>
          <span class="calc-result-price text-right whitespace-nowrap">${formatMoney(item.unitPrice)}</span>
          <span class="calc-result-total text-right whitespace-nowrap">${formatMoney(item.totalPrice)}</span>
        </div>
      `
      )
      .join('');
  }

  totalPriceEl.textContent = formatMoney(grandTotal);
  totalMetaEl.textContent = `Загальна кількість деталей: ${totalParts} шт.`;
}

function renderTariffTables() {
  const listBody = document.getElementById('calc-tariff-list');
  if (!listBody) return;

  const selectedThicknesses = new Set(items.map((item) => item.thickness));
  const tariffs = ALLOWED_THICKNESSES.map((thickness) => ({
    thickness,
    ...getTariffRates(thickness),
    isSelected: selectedThicknesses.has(thickness),
  }));
  const selectedClass = (isSelected) => (isSelected ? 'is-selected' : '');

  listBody.innerHTML = tariffs.map(({ thickness, pricePerMeter, pricePerPierce, isSelected }) => {
    return `
      <tr class="${selectedClass(isSelected)}">
        <th scope="row">${thickness} мм</th>
        <td>${pricePerMeter} ₴</td>
        <td>${pricePerPierce} ₴</td>
      </tr>
    `;
  }).join('');
}

function formatMoney(value) {
  return `${value.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₴`;
}

async function copyCalculation() {
  const status = document.getElementById('calc-copy-status');
  const calculatedItems = items.filter((item) => item.fileName && !item.error);

  if (calculatedItems.length === 0) {
    status.textContent = 'Додайте DXF-файл, щоб скопіювати розрахунок.';
    return;
  }

  const lines = calculatedItems.map(
    (item, index) =>
      `${index + 1}. ${item.fileName} — ${item.thickness} мм, ${item.qty} шт. (${(item.cutLengthMm / 1000).toFixed(3)} м, ${item.piercesCount} проп.) — ${formatMoney(item.totalPrice)}`
  );
  lines.push(`\nЗагальна вартість різки: ${formatMoney(calculatedItems.reduce((sum, item) => sum + item.totalPrice, 0))}`);
  lines.push('Без урахування вартості металу.');

  try {
    if (!navigator.clipboard) {
      status.textContent = 'Браузер не підтримує копіювання в буфер обміну.';
      return;
    }

    await navigator.clipboard.writeText(`Розрахунок плазмової різки (ТОВ «ВСГ Велдінг»)\n${lines.join('\n')}`);
    status.textContent = 'Розрахунок скопійовано в буфер обміну.';
  } catch (error) {
    status.textContent = 'Не вдалося скопіювати розрахунок. Перевірте дозвіл браузера на доступ до буфера обміну.';
  }
}

// Ініціалізація та делегування подій
function initPlasmaCalculator() {
  const rowsContainer = document.getElementById('calc-rows');
  const addBtn = document.getElementById('calc-add-btn');
  if (!rowsContainer || !addBtn) return;

  addBtn.addEventListener('click', addPosition);
  document.getElementById('calc-copy-btn').addEventListener('click', copyCalculation);
  document.getElementById('calc-submit-btn').addEventListener('click', () => {
    window.location.assign('order.html?service=plazmova-rizka');
  });

  rowsContainer.addEventListener('click', (e) => {
    const removeBtn = e.target.closest('[data-action="remove"]');
    if (!removeBtn) return;
    const row = removeBtn.closest('.calc-row');
    removePosition(row.dataset.id);
  });

  rowsContainer.addEventListener('change', (e) => {
    const row = e.target.closest('.calc-row');
    if (!row) return;
    const item = items.find((el) => el.id === row.dataset.id);
    if (!item) return;

    if (e.target.dataset.action === 'file') {
      handleFileSelect(item.id, e.target.files[0]);
    } else if (e.target.dataset.action === 'thickness') {
      item.thickness = Number(e.target.value);
      recalculateAll();
    }
  });

  rowsContainer.addEventListener('input', (e) => {
    if (e.target.dataset.action !== 'qty') return;
    const row = e.target.closest('.calc-row');
    const item = items.find((el) => el.id === row.dataset.id);
    if (!item) return;

    item.qty = Math.min(1000, Math.max(1, Math.floor(Number(e.target.value) || 1)));
    e.target.value = String(item.qty);
    recalculateAll();
  });

  // Drag & Drop на зону файлу
  rowsContainer.addEventListener('dragover', (e) => {
    const zone = e.target.closest('.calc-dropzone');
    if (!zone) return;
    e.preventDefault();
    zone.classList.add('is-dragover');
  });

  rowsContainer.addEventListener('dragleave', (e) => {
    const zone = e.target.closest('.calc-dropzone');
    if (zone) zone.classList.remove('is-dragover');
  });

  rowsContainer.addEventListener('drop', (e) => {
    const zone = e.target.closest('.calc-dropzone');
    if (!zone) return;
    e.preventDefault();
    zone.classList.remove('is-dragover');
    const row = zone.closest('.calc-row');
    const file = e.dataTransfer.files[0];
    if (file) handleFileSelect(row.dataset.id, file);
  });

  renderRows();
  recalculateAll();
}

initPlasmaCalculator();