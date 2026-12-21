(function () {
  'use strict';

  const Core = window.PP06Core;
  if (!Core) {
    document.body.innerHTML = '<p style="font:16px Arial;padding:24px">Ошибка загрузки js/core.js. Проверьте структуру каталога проекта.</p>';
    return;
  }

  const $ = (id) => document.getElementById(id);
  const STORAGE = { equipment: 'equipmentData', journal: 'movementLog', login: 'pp06LoginGuard' };
  const DEMO_USERS = Object.freeze({
    admin: {
      hash: '0f9981278d07c9dc8ff9d76f55d125a8a49e4b7b56b7adbdb39fe58897016ef0',
      role: 'admin', label: 'Администратор'
    },
    employee: {
      hash: 'fef01f4eea6ecf8abff4c780c5737efed44f620a3d0f7ad2af9e3da2c2138bdc',
      role: 'employee', label: 'Сотрудник'
    }
  });

  const state = {
    equipment: [],
    journal: [],
    role: null,
    username: null,
    activeView: 'equipmentView',
    storageFault: false,
    storageFaultText: '',
    storageAvailable: true,
    formMode: 'add',
    editInventoryNo: null,
    selectedBackup: null
  };

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function safeGetItem(key) {
    try { return localStorage.getItem(key); }
    catch (error) {
      state.storageAvailable = false;
      state.storageFault = true;
      state.storageFaultText = 'Браузер не предоставляет доступ к localStorage. Откройте проект в поддерживаемом браузере и проверьте настройки хранения.';
      return null;
    }
  }

  function writePair(equipment, journal, allowRepair) {
    if (state.storageFault && !allowRepair) {
      toast('Запись заблокирована из-за проблемы с локальными данными.', 'error');
      return false;
    }
    let previousEquipment = null;
    let previousJournal = null;
    try {
      previousEquipment = localStorage.getItem(STORAGE.equipment);
      previousJournal = localStorage.getItem(STORAGE.journal);
      localStorage.setItem(STORAGE.equipment, JSON.stringify(equipment));
      localStorage.setItem(STORAGE.journal, JSON.stringify(journal));
      state.equipment = equipment;
      state.journal = journal;
      state.storageFault = false;
      state.storageFaultText = '';
      updateStorageAlert();
      renderAll();
      return true;
    } catch (error) {
      try {
        if (previousEquipment === null) localStorage.removeItem(STORAGE.equipment);
        else localStorage.setItem(STORAGE.equipment, previousEquipment);
        if (previousJournal === null) localStorage.removeItem(STORAGE.journal);
        else localStorage.setItem(STORAGE.journal, previousJournal);
      } catch (rollbackError) {
        state.storageFault = true;
        state.storageFaultText = 'Не удалось сохранить данные и выполнить возврат к предыдущему состоянию. Не продолжайте ввод; проверьте резервную копию JSON.';
      }
      toast('Не удалось сохранить данные. Изменения не подтверждены.', 'error');
      updateStorageAlert();
      return false;
    }
  }

  function initializeData() {
    const equipmentRaw = safeGetItem(STORAGE.equipment);
    const journalRaw = safeGetItem(STORAGE.journal);

    if (!state.storageAvailable) {
      state.equipment = [];
      state.journal = [];
      updateStorageAlert();
      return;
    }

    let equipment;
    let journal;
    try {
      if (equipmentRaw === null) equipment = Core.seedEquipment();
      else equipment = JSON.parse(equipmentRaw);
      if (journalRaw === null) journal = [];
      else journal = JSON.parse(journalRaw);
    } catch (error) {
      state.storageFault = true;
      state.storageFaultText = 'Содержимое одного из ключей localStorage не является корректным JSON. Исходные данные не перезаписывались. Для восстановления требуется проверенный файл резервной копии.';
      state.equipment = [];
      state.journal = [];
      updateStorageAlert();
      return;
    }

    const equipmentValidation = Core.validateEquipmentList(equipment);
    const journalValidation = Core.validateJournal(journal);
    if (!equipmentValidation.ok || !journalValidation.ok) {
      state.storageFault = true;
      state.storageFaultText = 'Структура локальных данных не прошла проверку. Запись отключена, чтобы сохранить исходное содержимое. Выполните восстановление из проверенной копии на тестовом экземпляре.';
      state.equipment = [];
      state.journal = [];
      updateStorageAlert();
      return;
    }

    state.equipment = equipmentValidation.value;
    state.journal = journalValidation.value;

    if (equipmentRaw === null || journalRaw === null) {
      try {
        localStorage.setItem(STORAGE.equipment, JSON.stringify(state.equipment));
        localStorage.setItem(STORAGE.journal, JSON.stringify(state.journal));
      } catch (error) {
        state.storageFault = true;
        state.storageFaultText = 'Не удалось инициализировать localStorage. Проверьте настройки браузера и доступное место.';
      }
    }
    updateStorageAlert();
  }

  function updateStorageAlert() {
    const alert = $('storageAlert');
    if (!alert) return;
    alert.hidden = !state.storageFault;
    $('storageAlertText').textContent = state.storageFaultText;
    $('addEquipmentBtn').disabled = state.storageFault || state.role !== 'admin';
    $('exportCsvBtn').disabled = state.storageFault;
    $('createBackupBtn').disabled = state.storageFault;
  }

  function toast(message, type) {
    const item = document.createElement('div');
    item.className = `toast${type ? ` ${type}` : ''}`;
    item.textContent = message;
    $('toastRegion').appendChild(item);
    window.setTimeout(() => item.remove(), 3600);
  }

  function setFormMessage(element, message, type) {
    element.textContent = message || '';
    element.classList.toggle('success', type === 'success');
  }

  function getLoginGuard() {
    const raw = safeGetItem(STORAGE.login);
    if (!raw) return { attempts: 0, lockUntil: 0 };
    try {
      const parsed = JSON.parse(raw);
      return {
        attempts: Number.isInteger(parsed.attempts) && parsed.attempts >= 0 ? parsed.attempts : 0,
        lockUntil: Number.isFinite(parsed.lockUntil) ? parsed.lockUntil : 0
      };
    } catch (error) { return { attempts: 0, lockUntil: 0 }; }
  }

  function saveLoginGuard(guard) {
    try { localStorage.setItem(STORAGE.login, JSON.stringify(guard)); }
    catch (error) { /* Защита входа учебная; отсутствие ключа не блокирует просмотр. */ }
  }

  function constantTimeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    let difference = 0;
    for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return difference === 0;
  }

  function updateLoginLockMessage() {
    const guard = getLoginGuard();
    const remaining = Math.ceil((guard.lockUntil - Date.now()) / 1000);
    if (remaining > 0) {
      $('loginSubmit').disabled = true;
      setFormMessage($('loginMessage'), `Вход временно заблокирован. Повторите попытку через ${remaining} с.`);
      return true;
    }
    if (guard.lockUntil && remaining <= 0) {
      saveLoginGuard({ attempts: 0, lockUntil: 0 });
      setFormMessage($('loginMessage'), '');
    }
    $('loginSubmit').disabled = false;
    return false;
  }

  function handleLogin(event) {
    event.preventDefault();
    if (updateLoginLockMessage()) return;
    const username = $('loginName').value.trim().toLowerCase();
    const password = $('loginPassword').value;
    const account = DEMO_USERS[username];
    const passwordHash = Core.sha256Hex(password);
    const accepted = account && constantTimeEqual(passwordHash, account.hash);

    if (!accepted) {
      const guard = getLoginGuard();
      const nextAttempts = guard.attempts + 1;
      if (nextAttempts >= 3) {
        saveLoginGuard({ attempts: 3, lockUntil: Date.now() + 30000 });
        updateLoginLockMessage();
      } else {
        saveLoginGuard({ attempts: nextAttempts, lockUntil: 0 });
        setFormMessage($('loginMessage'), `Неверный логин или пароль. Осталось попыток до блокировки: ${3 - nextAttempts}.`);
      }
      $('loginPassword').value = '';
      return;
    }

    saveLoginGuard({ attempts: 0, lockUntil: 0 });
    state.username = username;
    state.role = account.role;
    state.activeView = 'equipmentView';
    $('loginPassword').value = '';
    $('loginScreen').hidden = true;
    $('appScreen').hidden = false;
    $('userChip').hidden = false;
    $('userName').textContent = username;
    $('userRole').textContent = account.label;
    $('userAvatar').textContent = username.slice(0, 1).toUpperCase();
    updateRoleVisibility();
    setView('equipmentView');
    renderAll();
    toast(`Выполнен вход: ${account.label.toLowerCase()}.`, 'success');
  }

  function logout() {
    state.role = null;
    state.username = null;
    state.activeView = 'equipmentView';
    $('appScreen').hidden = true;
    $('loginScreen').hidden = false;
    $('userChip').hidden = true;
    $('loginName').value = '';
    $('loginPassword').value = '';
    $('loginMessage').textContent = '';
    $('loginName').focus();
  }

  function isAdmin() { return state.role === 'admin'; }

  function updateRoleVisibility() {
    document.querySelectorAll('.admin-only').forEach((element) => { element.hidden = !isAdmin(); });
    document.querySelectorAll('.admin-column').forEach((element) => { element.hidden = !isAdmin(); });
    $('addEquipmentBtn').hidden = !isAdmin();
    $('exportCsvBtn').hidden = !isAdmin();
    $('equipmentActions').hidden = !isAdmin();
    updateStorageAlert();
  }

  function setView(viewId) {
    if (!$(viewId)) return;
    if (!isAdmin() && ['journalView', 'backupView'].includes(viewId)) viewId = 'equipmentView';
    state.activeView = viewId;
    document.querySelectorAll('.view-panel').forEach((panel) => { panel.hidden = panel.id !== viewId; });
    document.querySelectorAll('.nav-item').forEach((button) => {
      button.classList.toggle('active', button.dataset.view === viewId);
    });
    const heading = {
      equipmentView: ['Рабочая область', 'Оборудование', 'Просмотр и поиск демонстрационного перечня.'],
      journalView: ['Контроль операций', 'Журнал движения', 'История изменений демонстрационных записей.'],
      backupView: ['Сохранность данных', 'Резервирование', 'Экспорт и восстановление тестового набора.'],
      helpView: ['Информация', 'Справка', 'Порядок работы и ограничения учебного приложения.']
    }[viewId];
    $('pageEyebrow').textContent = heading[0];
    $('pageTitle').textContent = heading[1];
    $('pageSubtitle').textContent = heading[2];
    $('equipmentActions').hidden = viewId !== 'equipmentView' || !isAdmin();
  }

  function renderStats() {
    const items = state.equipment;
    $('statTotal').textContent = items.length;
    $('statActive').textContent = items.filter((item) => item.status === 'В эксплуатации').length;
    $('statWarehouse').textContent = items.filter((item) => item.status === 'На складе').length;
    $('statAttention').textContent = items.filter((item) => ['В ремонте', 'Списано'].includes(item.status)).length;
    $('backupEquipmentCount').textContent = items.length;
  }

  function statusClass(status) {
    return {
      'В эксплуатации': 'status-active',
      'На складе': 'status-warehouse',
      'В ремонте': 'status-repair',
      'Списано': 'status-retired'
    }[status] || '';
  }

  function renderEquipment() {
    const searchStarted = performance.now();
    const filtered = Core.filterEquipment(state.equipment, $('searchInput').value, $('statusFilter').value);
    const searchElapsed = (performance.now() - searchStarted).toFixed(2);
    const renderStarted = performance.now();
    const tbody = $('equipmentTbody');
    tbody.innerHTML = filtered.map((item) => {
      const action = isAdmin()
        ? `<button class="row-action" type="button" data-action="edit" data-inventory="${escapeHtml(item.inventoryNo)}" ${item.status === 'Списано' || state.storageFault ? 'disabled' : ''}>Изменить</button>`
        : '';
      return `<tr>
        <td>${escapeHtml(item.inventoryNo)}</td>
        <td>${escapeHtml(item.name)}</td>
        <td>${escapeHtml(item.type)}</td>
        <td>${escapeHtml(item.serialNo || '—')}</td>
        <td>${escapeHtml(item.location)}</td>
        <td>${escapeHtml(item.responsible)}</td>
        <td><span class="status-badge ${statusClass(item.status)}">${escapeHtml(item.status)}</span></td>
        <td>${escapeHtml(Core.formatDate(item.dateIn))}</td>
        ${isAdmin() ? `<td>${action}</td>` : ''}
      </tr>`;
    }).join('');
    $('resultCount').textContent = `Показано ${filtered.length} из ${state.equipment.length}`;
    $('emptyState').hidden = filtered.length !== 0;
    $('equipmentTable').hidden = filtered.length === 0;
    const renderElapsed = (performance.now() - renderStarted).toFixed(2);
    console.info(`SearchTime: ${searchElapsed} ms`);
    console.info(`RenderTime: ${renderElapsed} ms`);
  }

  function renderJournal() {
    const query = Core.normalizeText($('journalSearch').value);
    const records = state.journal.slice().sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)).filter((entry) => {
      const haystack = [entry.timestamp, entry.inventoryNo, entry.action, entry.actor, entry.comment].map(Core.normalizeText).join(' ');
      return !query || haystack.includes(query);
    });
    $('journalTbody').innerHTML = records.map((entry) => `<tr>
      <td>${escapeHtml(Core.formatDateTime(entry.timestamp))}</td>
      <td>${escapeHtml(entry.inventoryNo)}</td>
      <td>${escapeHtml(entry.action)}</td>
      <td>${escapeHtml(entry.actor)}</td>
      <td>${escapeHtml(entry.comment || '—')}</td>
    </tr>`).join('');
    $('journalCount').textContent = `${records.length} записей`;
    $('journalEmpty').hidden = records.length !== 0;
  }

  function renderAll() {
    renderStats();
    renderEquipment();
    renderJournal();
    updateStorageAlert();
  }

  function localDateInputValue(date) {
    const value = date || new Date();
    const pad = (number) => String(number).padStart(2, '0');
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }

  function populateSelects() {
    $('statusFilter').innerHTML = '<option>Все статусы</option>' + Core.STATUSES.map((status) => `<option>${escapeHtml(status)}</option>`).join('');
    $('equipmentType').innerHTML = '<option value="">Выберите тип</option>' + Core.TYPES.map((type) => `<option value="${escapeHtml(type)}">${escapeHtml(type)}</option>`).join('');
    $('equipmentStatus').innerHTML = Core.STATUSES.map((status) => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`).join('');
    $('dateIn').max = localDateInputValue();
  }

  function openAddDialog() {
    if (!isAdmin() || state.storageFault) return;
    state.formMode = 'add';
    state.editInventoryNo = null;
    $('equipmentForm').reset();
    $('dialogKicker').textContent = 'Новая запись';
    $('dialogTitle').textContent = 'Добавление оборудования';
    $('saveEquipmentBtn').textContent = 'Добавить';
    $('editNotice').hidden = true;
    ['inventoryNo', 'equipmentName', 'equipmentType', 'serialNo', 'equipmentLocation', 'equipmentResponsible', 'equipmentStatus', 'dateIn'].forEach((id) => { $(id).disabled = false; });
    $('inventoryNo').disabled = false;
    $('equipmentStatus').value = 'В эксплуатации';
    $('dateIn').value = localDateInputValue();
    setFormMessage($('dialogMessage'), '');
    $('equipmentDialog').showModal();
    $('inventoryNo').focus();
  }

  function openEditDialog(inventoryNo) {
    if (!isAdmin() || state.storageFault) return;
    const item = state.equipment.find((record) => record.inventoryNo === inventoryNo);
    if (!item || item.status === 'Списано') return;
    state.formMode = 'edit';
    state.editInventoryNo = item.inventoryNo;
    $('equipmentForm').reset();
    $('dialogKicker').textContent = 'Изменение записи';
    $('dialogTitle').textContent = `Оборудование ${item.inventoryNo}`;
    $('saveEquipmentBtn').textContent = 'Сохранить изменения';
    $('editNotice').hidden = false;
    $('inventoryNo').value = item.inventoryNo;
    $('equipmentName').value = item.name;
    $('equipmentType').value = item.type;
    $('serialNo').value = item.serialNo;
    $('equipmentLocation').value = item.location;
    $('equipmentResponsible').value = item.responsible;
    $('equipmentStatus').value = item.status;
    $('dateIn').value = item.dateIn;
    ['inventoryNo', 'equipmentName', 'equipmentType', 'serialNo', 'dateIn'].forEach((id) => { $(id).disabled = true; });
    ['equipmentLocation', 'equipmentResponsible', 'equipmentStatus'].forEach((id) => { $(id).disabled = false; });
    setFormMessage($('dialogMessage'), '');
    $('equipmentDialog').showModal();
  }

  function closeDialog() {
    if ($('equipmentDialog').open) $('equipmentDialog').close();
  }

  function createJournalEntry(inventoryNo, action, comment) {
    return {
      timestamp: new Date().toISOString(),
      inventoryNo,
      action,
      actor: state.username || 'unknown',
      comment: String(comment || '').trim().slice(0, 250)
    };
  }

  function handleEquipmentSubmit(event) {
    event.preventDefault();
    if (!isAdmin() || state.storageFault) return;
    const comment = $('changeComment').value.trim();
    if (comment.length > 250) {
      setFormMessage($('dialogMessage'), 'Комментарий не должен превышать 250 символов.');
      return;
    }

    if (state.formMode === 'add') {
      const input = {
        inventoryNo: $('inventoryNo').value,
        name: $('equipmentName').value,
        type: $('equipmentType').value,
        serialNo: $('serialNo').value,
        location: $('equipmentLocation').value,
        responsible: $('equipmentResponsible').value,
        status: $('equipmentStatus').value,
        dateIn: $('dateIn').value
      };
      const validation = Core.validateEquipmentInput(input, state.equipment);
      if (!validation.ok) {
        setFormMessage($('dialogMessage'), validation.errors.join(' '));
        return;
      }
      if (state.equipment.length >= Core.MAX_ITEMS) {
        setFormMessage($('dialogMessage'), `Достигнут предел ${Core.MAX_ITEMS} записей.`);
        return;
      }
      const nextEquipment = state.equipment.concat(validation.value);
      const nextJournal = state.journal.concat(createJournalEntry(validation.value.inventoryNo, 'Добавление', comment || 'Добавлена новая запись оборудования.'));
      if (writePair(nextEquipment, nextJournal)) {
        closeDialog();
        toast(`Запись ${validation.value.inventoryNo} добавлена.`, 'success');
      }
      return;
    }

    const current = state.equipment.find((item) => item.inventoryNo === state.editInventoryNo);
    if (!current || current.status === 'Списано') {
      setFormMessage($('dialogMessage'), 'Запись отсутствует или имеет статус «Списано». Изменение невозможно.');
      return;
    }
    const nextFields = {
      location: $('equipmentLocation').value.trim(),
      responsible: $('equipmentResponsible').value.trim(),
      status: $('equipmentStatus').value
    };
    const errors = [];
    if (!nextFields.location || nextFields.location.length > 50) errors.push('Место должно содержать от 1 до 50 символов.');
    if (!nextFields.responsible || nextFields.responsible.length > 60) errors.push('Ответственный должен содержать от 1 до 60 символов.');
    if (!Core.STATUSES.includes(nextFields.status)) errors.push('Выбран недопустимый статус.');
    if (errors.length) {
      setFormMessage($('dialogMessage'), errors.join(' '));
      return;
    }
    const changes = [];
    if (current.status !== nextFields.status) changes.push(`Статус: ${current.status} → ${nextFields.status}`);
    if (current.location !== nextFields.location) changes.push(`Место: ${current.location} → ${nextFields.location}`);
    if (current.responsible !== nextFields.responsible) changes.push(`Ответственный: ${current.responsible} → ${nextFields.responsible}`);
    if (!changes.length) {
      setFormMessage($('dialogMessage'), 'Изменения не обнаружены.');
      return;
    }
    const nextEquipment = state.equipment.map((item) => item.inventoryNo === state.editInventoryNo ? { ...item, ...nextFields } : item);
    const nextJournal = state.journal.concat(createJournalEntry(current.inventoryNo, 'Изменение', [changes.join('; '), comment].filter(Boolean).join('. ')));
    if (writePair(nextEquipment, nextJournal)) {
      closeDialog();
      toast(`Изменения по ${current.inventoryNo} сохранены.`, 'success');
    }
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  }

  function timestampForFilename() {
    const now = new Date();
    const pad = (number) => String(number).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
  }

  function exportCsv() {
    if (!isAdmin() || state.storageFault) return;
    const content = Core.toCsv(state.equipment);
    downloadFile(`equipment_${timestampForFilename()}.csv`, content, 'text/csv;charset=utf-8');
    toast('Файл CSV подготовлен. Проверьте кодировку UTF-8 и разделитель «;» при открытии.', 'success');
  }

  function exportBackup() {
    if (!isAdmin() || state.storageFault) return;
    const backup = Core.createBackup(state.equipment, state.journal);
    const content = JSON.stringify(backup, null, 2);
    downloadFile(`equipment_backup_${timestampForFilename()}.json`, content, 'application/json;charset=utf-8');
    toast('Резервная копия JSON сформирована.', 'success');
  }

  function handleBackupSelection(event) {
    state.selectedBackup = event.target.files && event.target.files[0] ? event.target.files[0] : null;
    $('restoreBtn').disabled = !state.selectedBackup;
    setFormMessage($('restoreMessage'), state.selectedBackup ? `Выбран файл: ${state.selectedBackup.name}` : '');
  }

  async function restoreBackup() {
    if (!isAdmin() || !state.selectedBackup) return;
    setFormMessage($('restoreMessage'), 'Проверка файла…');
    let text;
    let parsed;
    try {
      text = await state.selectedBackup.text();
      parsed = JSON.parse(text);
    } catch (error) {
      setFormMessage($('restoreMessage'), 'Файл не является корректным JSON. Текущие данные не изменены.');
      return;
    }
    const validation = Core.validateBackupPayload(parsed);
    if (!validation.ok) {
      setFormMessage($('restoreMessage'), validation.errors.slice(0, 6).join(' '));
      return;
    }
    const confirmText = `Будут заменены текущие данные: ${state.equipment.length} записей оборудования и ${state.journal.length} записей журнала.\n\nПродолжить восстановление в текущем тестовом профиле? Перед импортом сохраните текущую резервную копию.`;
    if (!window.confirm(confirmText)) {
      setFormMessage($('restoreMessage'), 'Восстановление отменено. Текущие данные не изменены.');
      return;
    }
    const previousEquipment = safeGetItem(STORAGE.equipment);
    const previousJournal = safeGetItem(STORAGE.journal);
    try {
      localStorage.setItem(STORAGE.equipment, JSON.stringify(validation.value.equipmentData));
      localStorage.setItem(STORAGE.journal, JSON.stringify(validation.value.movementLog));
      state.equipment = validation.value.equipmentData;
      state.journal = validation.value.movementLog;
      state.storageFault = false;
      state.storageFaultText = '';
      state.selectedBackup = null;
      $('backupFile').value = '';
      $('restoreBtn').disabled = true;
      setFormMessage($('restoreMessage'), 'Проверка пройдена. Данные восстановлены; сравните количество записей и контрольные значения.', 'success');
      updateStorageAlert();
      renderAll();
      toast('Восстановление завершено. Проведите контрольную сверку.', 'success');
    } catch (error) {
      try {
        if (previousEquipment === null) localStorage.removeItem(STORAGE.equipment);
        else localStorage.setItem(STORAGE.equipment, previousEquipment);
        if (previousJournal === null) localStorage.removeItem(STORAGE.journal);
        else localStorage.setItem(STORAGE.journal, previousJournal);
      } catch (rollbackError) {
        state.storageFault = true;
        state.storageFaultText = 'Ошибка восстановления и возврата данных. Не выполняйте новые операции; проверьте отдельную резервную копию.';
      }
      setFormMessage($('restoreMessage'), 'Не удалось записать восстановленные данные. Проверьте доступность хранилища.');
      updateStorageAlert();
    }
  }

  function bindEvents() {
    $('loginForm').addEventListener('submit', handleLogin);
    $('logoutBtn').addEventListener('click', logout);
    document.querySelectorAll('.nav-item').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
    $('searchInput').addEventListener('input', renderEquipment);
    $('statusFilter').addEventListener('change', renderEquipment);
    $('resetFiltersBtn').addEventListener('click', () => {
      $('searchInput').value = '';
      $('statusFilter').value = 'Все статусы';
      renderEquipment();
    });
    $('addEquipmentBtn').addEventListener('click', openAddDialog);
    $('equipmentTbody').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-action="edit"]');
      if (button && button.dataset.inventory) openEditDialog(button.dataset.inventory);
    });
    $('equipmentForm').addEventListener('submit', handleEquipmentSubmit);
    $('closeDialogBtn').addEventListener('click', closeDialog);
    $('cancelDialogBtn').addEventListener('click', closeDialog);
    $('exportCsvBtn').addEventListener('click', exportCsv);
    $('createBackupBtn').addEventListener('click', exportBackup);
    $('backupFile').addEventListener('change', handleBackupSelection);
    $('restoreBtn').addEventListener('click', restoreBackup);
    $('journalSearch').addEventListener('input', renderJournal);
    $('equipmentDialog').addEventListener('click', (event) => {
      if (event.target === $('equipmentDialog')) closeDialog();
    });
  }

  function start() {
    populateSelects();
    initializeData();
    bindEvents();
    updateLoginLockMessage();
    window.setInterval(() => {
      if (!$('loginScreen').hidden) updateLoginLockMessage();
    }, 1000);
    if (state.storageFault) {
      $('storageAlert').hidden = true; // Предупреждение показывается после авторизации.
    }
    console.info(`PP06 Equipment Tracker v${Core.APP_VERSION} initialized`);
  }

  document.addEventListener('DOMContentLoaded', start);
})();
