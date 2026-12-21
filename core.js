(function (root) {
  'use strict';

  const APP_ID = 'PP06_EQUIPMENT_TRACKER';
  const APP_VERSION = '0.4';
  const SCHEMA_VERSION = 1;
  const MAX_ITEMS = 1000;
  const MAX_LOG_ITEMS = 5000;

  const STATUSES = Object.freeze(['В эксплуатации', 'На складе', 'В ремонте', 'Списано']);
  const TYPES = Object.freeze([
    'Компьютерная техника',
    'Периферия',
    'Оргтехника',
    'Сетевое оборудование',
    'Прочее'
  ]);

  const CSV_COLUMNS = Object.freeze([
    ['inventoryNo', 'Инвентарный номер'],
    ['name', 'Наименование'],
    ['type', 'Тип'],
    ['serialNo', 'Серийный номер'],
    ['location', 'Место'],
    ['responsible', 'Ответственный'],
    ['status', 'Статус'],
    ['dateIn', 'Дата ввода']
  ]);

  function seedEquipment() {
    return [
      {
        inventoryNo: 'ПДН-0001', name: 'Системный блок', type: 'Компьютерная техника',
        serialNo: 'DEMO-SN-0001', location: 'Кабинет 12', responsible: 'Ответственный 1',
        status: 'В эксплуатации', dateIn: '2023-03-15'
      },
      {
        inventoryNo: 'ПДН-0002', name: 'Монитор 24 дюйма', type: 'Компьютерная техника',
        serialNo: 'DEMO-SN-0002', location: 'Кабинет 12', responsible: 'Ответственный 1',
        status: 'В эксплуатации', dateIn: '2023-03-15'
      },
      {
        inventoryNo: 'ПДН-0003', name: 'МФУ лазерное', type: 'Оргтехника',
        serialNo: 'DEMO-SN-0003', location: 'Кабинет 14', responsible: 'Ответственный 2',
        status: 'В эксплуатации', dateIn: '2022-09-01'
      },
      {
        inventoryNo: 'ПДН-0004', name: 'Принтер', type: 'Оргтехника',
        serialNo: 'DEMO-SN-0004', location: 'Склад', responsible: 'Ответственный 2',
        status: 'На складе', dateIn: '2021-06-20'
      },
      {
        inventoryNo: 'ПДН-0005', name: 'Источник бесперебойного питания', type: 'Периферия',
        serialNo: 'DEMO-SN-0005', location: 'Кабинет 12', responsible: 'Ответственный 1',
        status: 'В ремонте', dateIn: '2022-01-10'
      },
      {
        inventoryNo: 'ПДН-0006', name: 'Ноутбук', type: 'Компьютерная техника',
        serialNo: 'DEMO-SN-0006', location: 'Кабинет 15', responsible: 'Ответственный 3',
        status: 'Списано', dateIn: '2019-11-05'
      }
    ];
  }

  function normalizeText(value) {
    return String(value == null ? '' : value)
      .trim()
      .toLocaleLowerCase('ru-RU');
  }

  function normalizeInventoryNo(value) {
    return String(value == null ? '' : value).trim().toLocaleUpperCase('ru-RU');
  }

  function parseLocalIsoDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return null;
    const [year, month, day] = String(value).split('-').map(Number);
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return date;
  }

  function isRealIsoDate(value) {
    return parseLocalIsoDate(value) !== null;
  }

  function isFutureDate(value) {
    const candidate = parseLocalIsoDate(value);
    if (!candidate) return false;
    const today = new Date();
    const localToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return candidate.getTime() > localToday.getTime();
  }

  function hasControlChars(value) {
    return /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(String(value == null ? '' : value));
  }

  function validateEquipmentInput(input, existing, excludedInventoryNo) {
    const source = input || {};
    const value = {
      inventoryNo: normalizeInventoryNo(source.inventoryNo),
      name: String(source.name == null ? '' : source.name).trim(),
      type: String(source.type == null ? '' : source.type).trim(),
      serialNo: String(source.serialNo == null ? '' : source.serialNo).trim(),
      location: String(source.location == null ? '' : source.location).trim(),
      responsible: String(source.responsible == null ? '' : source.responsible).trim(),
      status: String(source.status == null ? '' : source.status).trim(),
      dateIn: String(source.dateIn == null ? '' : source.dateIn).trim()
    };
    const errors = [];

    if (!/^[А-ЯЁ0-9-]{3,20}$/u.test(value.inventoryNo)) {
      errors.push('Инвентарный номер: от 3 до 20 символов, только русские буквы, цифры и дефис.');
    }

    const duplicate = Array.isArray(existing) && existing.some((item) => {
      const current = normalizeInventoryNo(item.inventoryNo);
      return current === value.inventoryNo && current !== normalizeInventoryNo(excludedInventoryNo);
    });
    if (duplicate) errors.push('Оборудование с таким инвентарным номером уже существует.');

    if (value.name.length < 3 || value.name.length > 100) {
      errors.push('Наименование должно содержать от 3 до 100 символов.');
    }
    if (value.type && !TYPES.includes(value.type)) {
      errors.push('Выбран недопустимый тип оборудования.');
    }
    if (!TYPES.includes(value.type)) errors.push('Необходимо выбрать тип оборудования.');
    if (value.serialNo.length > 40) errors.push('Серийный номер не должен превышать 40 символов.');
    if (value.location.length < 1 || value.location.length > 50) {
      errors.push('Место размещения должно содержать от 1 до 50 символов.');
    }
    if (value.responsible.length < 1 || value.responsible.length > 60) {
      errors.push('Поле «Ответственный» должно содержать от 1 до 60 символов.');
    }
    if (!STATUSES.includes(value.status)) errors.push('Необходимо выбрать допустимый статус.');
    if (!isRealIsoDate(value.dateIn)) errors.push('Укажите существующую дату в формате ГГГГ-ММ-ДД.');
    else if (isFutureDate(value.dateIn)) errors.push('Дата ввода не может быть позже текущей даты.');

    Object.entries(value).forEach(([field, fieldValue]) => {
      if (hasControlChars(fieldValue)) errors.push(`Поле «${field}» содержит недопустимые управляющие символы.`);
    });

    return { ok: errors.length === 0, errors, value };
  }

  function validateEquipmentRecord(record, existing) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      return { ok: false, errors: ['Запись оборудования должна быть объектом.'] };
    }
    return validateEquipmentInput(record, existing || [], null);
  }

  function validateEquipmentList(records) {
    if (!Array.isArray(records)) return { ok: false, errors: ['Список оборудования должен быть массивом.'] };
    if (records.length > MAX_ITEMS) return { ok: false, errors: [`Количество записей превышает допустимый предел ${MAX_ITEMS}.`] };
    const normalized = [];
    const errors = [];
    records.forEach((record, index) => {
      const result = validateEquipmentRecord(record, normalized);
      if (!result.ok) errors.push(`Запись ${index + 1}: ${result.errors.join(' ')}`);
      else normalized.push(result.value);
    });
    return { ok: errors.length === 0, errors, value: normalized };
  }

  function filterEquipment(records, query, status) {
    const q = normalizeText(query);
    return (Array.isArray(records) ? records : []).filter((item) => {
      const statusMatches = !status || status === 'Все статусы' || item.status === status;
      if (!statusMatches) return false;
      if (!q) return true;
      const haystack = [item.inventoryNo, item.name, item.type, item.serialNo, item.location, item.responsible, item.status]
        .map(normalizeText)
        .join(' ');
      return haystack.includes(q);
    });
  }

  function csvCell(value) {
    let text = String(value == null ? '' : value);
    // Защита от CSV/formula injection для табличных редакторов.
    if (/^[\s\u0000-\u001F]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }

  function toCsv(records) {
    const rows = [CSV_COLUMNS.map((column) => csvCell(column[1])).join(';')];
    (Array.isArray(records) ? records : []).forEach((item) => {
      rows.push(CSV_COLUMNS.map(([key]) => csvCell(item[key])).join(';'));
    });
    return '\uFEFF' + rows.join('\r\n');
  }

  function createBackup(equipment, journal, now) {
    return {
      appId: APP_ID,
      schemaVersion: SCHEMA_VERSION,
      appVersion: APP_VERSION,
      exportedAt: (now instanceof Date ? now : new Date()).toISOString(),
      data: {
        equipmentData: Array.isArray(equipment) ? equipment : [],
        movementLog: Array.isArray(journal) ? journal : []
      }
    };
  }

  function validateJournal(records) {
    if (!Array.isArray(records)) return { ok: false, errors: ['Журнал движения должен быть массивом.'] };
    if (records.length > MAX_LOG_ITEMS) return { ok: false, errors: [`Количество записей журнала превышает ${MAX_LOG_ITEMS}.`] };
    const value = [];
    const errors = [];
    records.forEach((entry, index) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        errors.push(`Запись журнала ${index + 1} имеет неверный формат.`);
        return;
      }
      const normalized = {
        timestamp: String(entry.timestamp || ''),
        inventoryNo: normalizeInventoryNo(entry.inventoryNo),
        action: String(entry.action || '').trim(),
        actor: String(entry.actor || '').trim(),
        comment: String(entry.comment || '').trim()
      };
      if (!normalized.timestamp || Number.isNaN(Date.parse(normalized.timestamp))) errors.push(`Запись журнала ${index + 1}: неверная дата.`);
      if (!normalized.inventoryNo || normalized.inventoryNo.length > 20) errors.push(`Запись журнала ${index + 1}: неверный инвентарный номер.`);
      if (!normalized.action || normalized.action.length > 120) errors.push(`Запись журнала ${index + 1}: неверное описание действия.`);
      if (!normalized.actor || normalized.actor.length > 40) errors.push(`Запись журнала ${index + 1}: неверный пользователь.`);
      if (normalized.comment.length > 250) errors.push(`Запись журнала ${index + 1}: комментарий слишком длинный.`);
      if ([normalized.timestamp, normalized.inventoryNo, normalized.action, normalized.actor, normalized.comment].some(hasControlChars)) {
        errors.push(`Запись журнала ${index + 1}: обнаружены управляющие символы.`);
      }
      value.push(normalized);
    });
    return { ok: errors.length === 0, errors, value };
  }

  function validateBackupPayload(payload) {
    const errors = [];
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { ok: false, errors: ['Файл не является объектом JSON резервной копии.'] };
    }
    if (payload.appId !== APP_ID) errors.push('Файл создан не этой учебной системой.');
    if (payload.schemaVersion !== SCHEMA_VERSION) errors.push(`Неподдерживаемая версия структуры данных: ${payload.schemaVersion}.`);
    if (!payload.data || typeof payload.data !== 'object') errors.push('В резервной копии отсутствует раздел data.');
    const equipmentResult = validateEquipmentList(payload.data && payload.data.equipmentData);
    if (!equipmentResult.ok) errors.push(...equipmentResult.errors);
    const journalResult = validateJournal(payload.data && payload.data.movementLog);
    if (!journalResult.ok) errors.push(...journalResult.errors);
    return {
      ok: errors.length === 0,
      errors,
      value: errors.length === 0 ? {
        equipmentData: equipmentResult.value,
        movementLog: journalResult.value
      } : null
    };
  }

  function sha256Hex(message) {
    // Самодостаточная реализация SHA-256 для работы без внешних библиотек.
    const text = String(message);
    const bytes = new TextEncoder().encode(text);
    const bitLength = bytes.length * 8;
    const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
    const padded = new Uint8Array(paddedLength);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const view = new DataView(padded.buffer);
    view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000));
    view.setUint32(paddedLength - 4, bitLength >>> 0);

    const primes = [];
    for (let candidate = 2; primes.length < 64; candidate += 1) {
      let prime = true;
      for (let divisor = 2; divisor * divisor <= candidate; divisor += 1) {
        if (candidate % divisor === 0) { prime = false; break; }
      }
      if (prime) primes.push(candidate);
    }
    const constants = primes.map((prime) => Math.floor((Math.cbrt(prime) % 1) * 0x100000000) >>> 0);
    const hash = primes.slice(0, 8).map((prime) => Math.floor((Math.sqrt(prime) % 1) * 0x100000000) >>> 0);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));

    for (let offset = 0; offset < paddedLength; offset += 64) {
      const words = new Uint32Array(64);
      for (let i = 0; i < 16; i += 1) words[i] = view.getUint32(offset + i * 4);
      for (let i = 16; i < 64; i += 1) {
        const x = words[i - 15];
        const y = words[i - 2];
        const s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
        const s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
        words[i] = (words[i - 16] + s0 + words[i - 7] + s1) >>> 0;
      }

      let [a, b, c, d, e, f, g, h] = hash;
      for (let i = 0; i < 64; i += 1) {
        const sum1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const choice = (e & f) ^ (~e & g);
        const temp1 = (h + sum1 + choice + constants[i] + words[i]) >>> 0;
        const sum0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const majority = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (sum0 + majority) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      hash[0] = (hash[0] + a) >>> 0;
      hash[1] = (hash[1] + b) >>> 0;
      hash[2] = (hash[2] + c) >>> 0;
      hash[3] = (hash[3] + d) >>> 0;
      hash[4] = (hash[4] + e) >>> 0;
      hash[5] = (hash[5] + f) >>> 0;
      hash[6] = (hash[6] + g) >>> 0;
      hash[7] = (hash[7] + h) >>> 0;
    }
    return hash.map((part) => part.toString(16).padStart(8, '0')).join('');
  }

  function createId() {
    return `log-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  }

  function formatDate(dateString) {
    if (!dateString) return '—';
    const date = new Date(`${dateString}T00:00:00`);
    if (Number.isNaN(date.getTime())) return String(dateString);
    return new Intl.DateTimeFormat('ru-RU').format(date);
  }

  function formatDateTime(dateString) {
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return String(dateString || '—');
    return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'medium' }).format(date);
  }

  const api = {
    APP_ID, APP_VERSION, SCHEMA_VERSION, MAX_ITEMS, STATUSES, TYPES, CSV_COLUMNS,
    seedEquipment, normalizeText, normalizeInventoryNo, isRealIsoDate,
    validateEquipmentInput, validateEquipmentRecord, validateEquipmentList,
    filterEquipment, toCsv, createBackup, validateJournal, validateBackupPayload,
    sha256Hex, createId, formatDate, formatDateTime
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PP06Core = api;
})(typeof window !== 'undefined' ? window : globalThis);
