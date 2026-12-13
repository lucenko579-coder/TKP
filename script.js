'use strict';

const config = {
  // Telegram username без @, ссылки и пробелов.
  telegramUsername: '',
  // Утверждённые стартовые цены в рублях. null — цена уточняется.
  prices: { diagnostic: 50000, project: 50000, support: 50000 },
};

const tasks = {
  money: [
    'Спланировать платежи и заранее увидеть нехватку денег',
    'Платёжный календарь покажет, когда ожидаются поступления, что нужно оплатить и в какие дни может не хватить денег.',
  ],
  profit: [
    'Узнать, сколько зарабатывает бизнес и какие направления прибыльны',
    'Сопоставим доходы и расходы по направлениям, чтобы понять, из чего складывается прибыль.',
  ],
  reports: [
    'Получать понятные отчёты для принятия решений',
    'Определим, какие показатели нужны для ваших решений, и настроим управленческие отчёты под эти задачи.',
  ],
  planning: [
    'Спланировать развитие и оценить последствия финансовых решений',
    'Финансовый план поможет сравнить сценарии развития и оценить, как каждый повлияет на деньги и прибыль.',
  ],
  unknown: [
    'Оценить финансовое состояние бизнеса и определить, с чего начать',
    'Начнём с диагностики, чтобы понять текущее состояние финансов и определить, какие задачи стоит решать первыми.',
  ],
};

const formats = {
  diagnostic: {
    name: 'Финансовая диагностика бизнеса',
    purpose: 'Разобраться в текущей ситуации и определить приоритеты.',
    description: 'Изучение текущей финансовой картины, выявление основных вопросов и рекомендации по дальнейшим действиям. Результат: согласованное понимание приоритетов и возможных следующих шагов.',
  },
  project: {
    name: 'Проектная работа',
    purpose: 'Решить конкретную финансовую задачу.',
    description: 'Решение конкретной задачи: например, платёжный календарь, отчёт о движении денег, управленческая отчётность или финансовый план. Результат и объём согласуются под задачу.',
    summary: 'Решение конкретной задачи: платёжный календарь, отчёт о движении денег, управленческая отчётность или финансовый план. Результат и объём согласуются под задачу.',
  },
  support: {
    name: 'Финансовый директор на аутсорсе',
    purpose: 'Получать регулярное сопровождение в управлении финансами.',
    description: 'Регулярное сопровождение: деньги и платежи, управленческая отчётность, планирование и помощь собственнику в финансовых решениях. Состав и периодичность согласуются индивидуально.',
  },
};

const services = {
  service_diagnostic: {
    name: 'Финансовая диагностика бизнеса',
    description: 'Комплексный анализ финансового состояния компании, выявление проблем и резервов повышения эффективности.',
    result: 'Понимание текущей финансовой ситуации и перечень приоритетных мероприятий.',
    action: 'Обсудить услугу',
  },
  service_project: {
    name: 'Проектная работа',
    description: 'Для компаний, которым необходимо решить комплексную финансовую задачу или внедрить систему управления финансами.',
    items: ['Диагностика текущей ситуации', 'Согласование целей и объема работ', 'Разработка решения', 'Внедрение инструментов управления', 'Передача результатов заказчику'],
    action: 'Обсудить проект',
  },
  service_support: {
    name: 'Финансовый директор на аутсорсе',
    description: 'Для компаний, которым необходим регулярный финансовый контроль и профессиональная поддержка собственника.',
    items: ['Регулярный анализ финансовых результатов', 'Контроль управленческой отчетности', 'Финансовое планирование', 'Контроль денежных потоков', 'Рекомендации собственнику бизнеса'],
    action: 'Обсудить сотрудничество',
  },
};

const questions = [
  {
    title: 'Готовы рассматривать изменения, если анализ покажет проблемы?',
    answers: ['Да, готов(а) рассматривать изменения.', 'Готов(а) обсуждать, но решение зависит от ситуации.', 'Пока не готов(а).'],
    advice: 'На первой встрече определим, какие изменения вы готовы рассматривать и на какие показатели будете опираться при решении.',
    topic: 'решения на основе данных',
  },
  {
    title: 'Есть ли ответственный за своевременный сбор первичных данных?',
    answers: ['Да, ответственный есть.', 'Нет, нужно организовать этот процесс.'],
    advice: 'Обсудим, какие данные понадобятся и кто сможет помогать с их сбором.',
    topic: 'сбор данных',
  },
  {
    title: 'Понятно ли, что финансовый директор рекомендует, а решения принимает собственник или руководитель?',
    answers: ['Да, понимаю.', 'Нужно обсудить, кто за что отвечает.'],
    advice: 'На встрече обсудим, какие задачи берёт на себя финансовый директор и какие решения остаются за вами.',
    topic: 'распределение ответственности',
  },
];

const byId = (id) => document.getElementById(id);
const storageKey = 'finance-proposal:v1';
const storageError = 'Не удалось сохранить ответы в этом браузере';
const wholeNumber = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const decimalNumber = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const rubles = (value) => wholeNumber.format(value).replace('-', '−') + ' ₽';
const textValue = (value) => typeof value === 'string' ? value : '';
const contactName = byId('contact-name');
const contactDetails = byId('contact-details');
const contactTask = byId('contact-task');
const message = byId('message');
const messageButton = byId('open-telegram');
const username = config.telegramUsername;
const telegramAvailable = typeof username === 'string' && /^[a-z0-9_]{5,32}$/i.test(username) && username === username.trim();

function emptyState() {
  return {
    task: '',
    format: '',
    serviceSelection: '',
    answers: questions.map(() => null),
    name: '',
    contact: '',
    description: '',
    source: 'current',
    manual: false,
    draft: '',
    draftBasis: '',
  };
}

function readState() {
  const defaults = emptyState();
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!saved || typeof saved !== 'object') return defaults;
    return {
      task: Object.hasOwn(tasks, saved.task) ? saved.task : '',
      format: Object.hasOwn(formats, saved.format) ? saved.format : '',
      serviceSelection: Object.hasOwn(services, saved.serviceSelection)
        ? saved.serviceSelection
        : Object.hasOwn(services, saved.source) ? saved.source : '',
      answers: defaults.answers.map((_, index) => {
        const answer = saved.answers?.[index];
        return Number.isInteger(answer) && answer >= 0 && answer < questions[index].answers.length ? answer : null;
      }),
      name: textValue(saved.name),
      contact: textValue(saved.contact),
      description: textValue(saved.description),
      source: ['current', 'tariff', ...Object.keys(formats), ...Object.keys(services)].includes(saved.source) ? saved.source : 'current',
      manual: saved.manual === true,
      draft: textValue(saved.draft),
      draftBasis: textValue(saved.draftBasis),
    };
  } catch {
    byId('storage-status').textContent = storageError;
    return defaults;
  }
}

let state = readState();

function saveState() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    byId('storage-status').textContent = '';
  } catch {
    byId('storage-status').textContent = storageError;
  }
}

function choice(name, value, title, { type = 'radio', detail, className = '' } = {}) {
  const label = document.createElement('label');
  label.className = 'choice ' + className;
  const input = document.createElement('input');
  Object.assign(input, { type, name, value });
  const text = document.createElement('span');
  const heading = document.createElement('span');
  heading.className = 'choice-title';
  heading.textContent = title;
  text.append(heading);
  if (detail) {
    const description = document.createElement('span');
    description.className = 'choice-detail';
    description.textContent = detail;
    text.append(description);
  }
  label.append(input, text);
  return label;
}

function heading(tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

function navigate(id) {
  const section = byId(id);
  if (location.hash !== '#' + id) history.pushState(null, '', '#' + id);
  section.querySelector('h2, h1, summary')?.focus({ preventScroll: true });
  section.scrollIntoView();
}

document.querySelectorAll('a[href^="#"]').forEach((link) => {
  link.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(link.hash.slice(1));
  });
});

function priceFor(format) {
  const price = config.prices[format];
  if (!Number.isFinite(price) || price <= 0) return 'Стоимость уточняется индивидуально';
  return 'от ' + rubles(price) + (format === 'diagnostic' ? ' разово' : '');
}

const taskChoices = byId('task-choices');
Object.entries(tasks).forEach(([key, [title]]) => {
  taskChoices.append(choice('task', key, title, { className: 'task-choice' }));
});

const formatChoices = byId('format-choices');
const serviceCards = byId('service-cards');
Object.entries(formats).forEach(([key, format]) => {
  formatChoices.append(choice('format', key, format.name, { detail: format.purpose }));
});
Object.entries(services).forEach(([key, service]) => {
  const card = document.createElement('article');
  card.className = 'card service';
  const selector = document.createElement('input');
  selector.type = 'radio';
  selector.name = 'service-selection';
  selector.id = key + '-selection';
  selector.value = key;
  selector.className = 'sr-only';
  const selectionLabel = document.createElement('label');
  selectionLabel.htmlFor = selector.id;
  selectionLabel.className = 'service-select';
  const selectionText = document.createElement('span');
  selectionText.className = 'sr-only';
  selectionText.textContent = 'Выбрать формат: ' + service.name;
  selectionLabel.append(selectionText);
  card.append(selector, selectionLabel);
  const button = heading('button', service.action);
  button.type = 'button';
  button.className = 'button primary';
  const arrow = heading('span', '↗');
  arrow.setAttribute('aria-hidden', 'true');
  button.append(' ', arrow);
  button.dataset.service = key;
  button.addEventListener('click', () => {
    selector.checked = true;
    state.serviceSelection = key;
    startInquiry(key);
  });
  card.append(heading('h3', service.name), heading('p', service.description));
  if (service.result) {
    const result = document.createElement('div');
    result.className = 'service-result';
    const label = heading('p', 'Результат для вас');
    label.className = 'service-result-label';
    const resultText = heading('p', service.result);
    resultText.className = 'service-result-text';
    result.append(label, resultText);
    card.append(result);
  }
  if (service.items) {
    const list = document.createElement('ul');
    list.className = 'service-list';
    service.items.forEach((item) => list.append(heading('li', item)));
    card.append(list);
  }
  card.append(button);
  serviceCards.append(card);
});

const compatibilityQuestions = byId('compatibility-questions');
questions.forEach(({ title, answers }, index) => {
  const card = document.createElement('div');
  card.className = 'question card';
  const group = document.createElement('fieldset');
  const legend = heading('legend', title);
  const choices = document.createElement('div');
  choices.className = 'answer-choices';
  answers.forEach((text, option) => choices.append(choice('question-' + index, option, text, { className: 'compact' })));
  group.append(legend, choices);
  card.append(group);
  compatibilityQuestions.append(card);
});

function showTask() {
  const advice = byId('task-advice');
  advice.textContent = state.task ? tasks[state.task][1] : '';
  advice.classList.toggle('advice', Boolean(state.task));
}

function showTariff() {
  byId('clear-format').disabled = !state.format;
  byId('summary-format').textContent = state.format ? formats[state.format].name : 'Формат обсудим на встрече';
  const description = byId('summary-description');
  description.hidden = !state.format;
  description.textContent = state.format ? formats[state.format].summary || formats[state.format].description : '';
  byId('summary-price').textContent = state.format ? priceFor(state.format) : 'Стоимость уточняется';
}

function compatibilityTopics() {
  if (state.answers.includes(null)) return [];
  return questions.filter((_, index) => state.answers[index] > 0);
}

function showCompatibility() {
  const answered = state.answers.filter((answer) => answer !== null).length;
  byId('progress').textContent = 'Отвечено: ' + answered + ' из ' + questions.length;
  const result = byId('compatibility-result');
  const announcement = byId('compatibility-announcement');
  result.replaceChildren();
  result.hidden = answered < questions.length;
  byId('compatibility-prompt').hidden = !result.hidden;
  if (result.hidden) {
    announcement.textContent = '';
    return;
  }

  const topics = compatibilityTopics();
  if (topics.length) {
    const list = document.createElement('ul');
    for (const question of topics) list.append(heading('li', question.advice));
    result.append(heading('h3', 'Перед стартом стоит обсудить несколько вопросов'), list);
  } else {
    result.append(heading('p', 'Вы готовы перейти к выбору формата работы. Состав услуг уточним вместе на встрече'));
  }
  announcement.textContent = [...result.children].map((element) => element.innerText).join(' ');
}

function automaticMessage() {
  const fromService = Object.hasOwn(formats, state.source);
  const format = fromService ? state.source : state.format;
  const formatName = services[state.source]?.name || (format ? formats[format].name : 'хочу обсудить');
  const lines = [
    'Здравствуйте! Меня интересуют услуги финансового директора',
    'Формат: ' + formatName,
  ];
  if (state.task) lines.push('Моя задача: ' + tasks[state.task][0]);
  if (state.name.trim()) lines.push('Имя: ' + state.name.trim());
  if (state.contact.trim()) lines.push('Контакт для обратной связи: ' + state.contact.trim());
  if (state.description.trim()) lines.push('Описание задачи: ' + state.description.trim());
  const topics = compatibilityTopics();
  if (topics.length) lines.push('Хотелось бы обсудить: ' + topics.map(({ topic }) => topic).join(', '));
  return lines.join('\n');
}

function draftBasis(text) {
  return JSON.stringify([state.source, text]);
}

function showMessage() {
  const automatic = automaticMessage();
  const visible = state.manual ? state.draft : automatic;
  if (message.value !== visible) message.value = visible;
  const changed = state.manual && state.draftBasis !== draftBasis(automatic);
  byId('message-change').textContent = changed ? 'Данные изменились. Можно обновить сообщение или оставить свой текст' : '';
  byId('refresh-message').hidden = !changed;
  byId('copy-message-status').textContent = '';
  if (telegramAvailable) {
    const query = new URLSearchParams({ text: message.value });
    messageButton.href = 'https://t.me/' + username + '?' + query.toString().replaceAll('+', '%20');
  }
}

function startInquiry(source) {
  state.source = source;
  showMessage();
  saveState();
  navigate('contact');
}

function restoreControls() {
  taskChoices.querySelectorAll('input').forEach((input) => { input.checked = input.value === state.task; });
  formatChoices.querySelectorAll('input').forEach((input) => { input.checked = input.value === state.format; });
  serviceCards.querySelectorAll('input[name="service-selection"]').forEach((input) => { input.checked = input.value === state.serviceSelection; });
  compatibilityQuestions.querySelectorAll('input').forEach((input) => {
    const index = Number(input.name.split('-')[1]);
    input.checked = state.answers[index] === Number(input.value);
  });
  contactName.value = state.name;
  contactDetails.value = state.contact;
  contactTask.value = state.description;
  byId('task-error').textContent = '';
  showTask();
  showTariff();
  showCompatibility();
  showMessage();
}

serviceCards.addEventListener('change', (event) => {
  state.serviceSelection = event.target.value;
  saveState();
});

taskChoices.addEventListener('change', (event) => {
  state.task = event.target.value;
  byId('task-error').textContent = '';
  showTask();
  showMessage();
  saveState();
});
byId('choose-format').addEventListener('click', () => {
  if (state.task) {
    navigate('services');
    return;
  }
  byId('task-error').textContent = 'Выберите задачу, чтобы продолжить';
  taskChoices.querySelector('input').focus();
});
formatChoices.addEventListener('change', (event) => {
  state.format = event.target.value;
  showTariff();
  showMessage();
  saveState();
});
byId('clear-format').addEventListener('click', () => {
  const selection = formatChoices.querySelector('input:checked');
  state.format = '';
  selection.checked = false;
  selection.focus();
  showTariff();
  showMessage();
  saveState();
});
compatibilityQuestions.addEventListener('change', (event) => {
  const index = Number(event.target.name.split('-')[1]);
  state.answers[index] = Number(event.target.value);
  showCompatibility();
  showMessage();
  saveState();
});
byId('discuss-tariff').addEventListener('click', () => startInquiry('tariff'));

for (const [field, key] of [[contactName, 'name'], [contactDetails, 'contact'], [contactTask, 'description']]) {
  field.addEventListener('input', () => {
    state[key] = field.value;
    showMessage();
    saveState();
  });
}
message.addEventListener('input', () => {
  if (!state.manual) state.draftBasis = draftBasis(automaticMessage());
  state.manual = true;
  state.draft = message.value;
  showMessage();
  saveState();
});
byId('refresh-message').addEventListener('click', () => {
  state.manual = false;
  state.draft = '';
  state.draftBasis = '';
  showMessage();
  message.focus();
  saveState();
});

async function copyField(field, status, successText) {
  try {
    await navigator.clipboard.writeText(field.value);
    status.textContent = successText;
  } catch {
    field.focus();
    field.select();
    status.textContent = 'Скопируйте выделенный текст вручную.';
  }
}

byId('copy-message').addEventListener('click', () => copyField(message, byId('copy-message-status'), 'Текст скопирован.'));
messageButton.hidden = !telegramAvailable;
byId('telegram-placeholder').hidden = telegramAvailable;

const amountIds = ['revenue', 'inventory', 'receivables', 'payables'];
const calcIds = [...amountIds, 'rate'];
const calcModes = byId('calc-modes');

function readNumber(id) {
  const input = byId(id);
  const raw = input.value.trim();
  const isRate = id === 'rate';
  const pattern = isRate ? /^\d+(?:[,.]\d{1,2})?$/ : /^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)$/;
  const value = Number(raw.replace(/[ \u00a0\u202f]/g, '').replace(',', '.'));
  const invalid = Boolean(raw) && (!pattern.test(raw) || value > (isRate ? 100 : 1_000_000_000));
  input.setAttribute('aria-invalid', String(invalid));
  const error = isRate
    ? 'Укажите ставку от 0 до 100% с максимум двумя знаками после запятой или точки.'
    : 'Укажите целую сумму от 0 до 1 000 000 000 ₽, с пробелами между разрядами или без них.';
  byId(id + '-error').textContent = invalid ? error : '';
  if (!raw) return undefined;
  return invalid ? null : value;
}

function showCalculation() {
  const [revenue, inventory, receivables, payables, rate] = calcIds.map(readNumber);
  const potentialYield = calcModes.querySelector(':checked').value === 'yield';
  const values = [revenue, inventory, receivables, payables, rate];
  calcIds.forEach((id, index) => {
    const slider = byId(id + '-slider');
    const value = values[index];
    if (id !== 'rate') slider.max = String(Math.max(50_000_000, Math.ceil((value || 0) / 50_000_000) * 50_000_000));
    slider.value = String(value ?? 0);
    slider.setAttribute('aria-valuetext', value == null
      ? 'Значение не введено'
      : id === 'rate' ? decimalNumber.format(value) + '%' : rubles(value));
  });
  byId('rate-slider').setAttribute('aria-label', potentialYield ? 'Изменить годовую доходность' : 'Изменить годовую ставку по кредиту');
  const capitalInputs = [inventory, receivables, payables];
  const canCalculateCapital = (inventory !== undefined || receivables !== undefined) && !capitalInputs.includes(null);
  const rawCapital = canCalculateCapital ? (inventory ?? 0) + (receivables ?? 0) - (payables ?? 0) : null;
  const capital = rawCapital === null ? null : Math.max(0, rawCapital);
  const annual = capital === null || rate == null ? null : capital * Math.round(rate * 100) / 10_000;
  const share = capital === null || !revenue ? null : capital / revenue * 100;

  byId('rate-label').textContent = potentialYield ? 'Годовая доходность, %' : 'Годовая ставка по кредиту, %';
  byId('annual-label').textContent = potentialYield ? 'Потенциальный доход при высвобождении средств' : 'Ориентировочная стоимость финансирования';
  byId('annual-note').textContent = potentialYield
    ? 'Всю сумму удаётся высвободить и использовать в течение года по указанной доходности.'
    : 'Вся сумма финансируется в течение года без учёта комиссий и погашений.';
  const capitalNote = byId('capital-note');
  const partialCapital = canCalculateCapital && capitalInputs.includes(undefined);
  capitalNote.textContent = [
    partialCapital ? 'Пустые поля запасов и задолженности в расчёте приняты за ноль.' : '',
    rawCapital < 0 ? 'Кредиторская задолженность превышает сумму запасов и дебиторской задолженности, поэтому связанный капитал равен нулю.' : '',
  ].filter(Boolean).join(' ');
  capitalNote.hidden = !capitalNote.textContent;
  byId('capital-value').textContent = capital === null ? '—' : rubles(capital);
  byId('annual-value').textContent = annual === null ? '—' : rubles(annual) + ' в год';
  byId('share-result').hidden = share === null;
  byId('share-value').textContent = share === null ? '' : decimalNumber.format(share) + '%';
}

function clearCalculator() {
  calcIds.forEach((id) => { byId(id).value = ''; });
  calcModes.querySelector('[value="loan"]').checked = true;
  showCalculation();
}

calcIds.forEach((id) => byId(id).addEventListener('input', showCalculation));
calcIds.forEach((id) => {
  byId(id + '-slider').addEventListener('input', (event) => {
    const value = Number(event.target.value);
    byId(id).value = id === 'rate' ? String(value).replace('.', ',') : wholeNumber.format(value);
    showCalculation();
  });
});
calcModes.addEventListener('change', showCalculation);
byId('fill-example').addEventListener('click', () => {
  const example = ['10 000 000', '2 000 000', '3 000 000', '1 000 000', '20'];
  calcIds.forEach((id, index) => { byId(id).value = example[index]; });
  showCalculation();
});
byId('clear-calculator').addEventListener('click', clearCalculator);

const shortText = (value) => textValue(value).slice(0, 120).trim();

function showRecipient() {
  const params = new URLSearchParams(location.search);
  const name = shortText(params.get('client'));
  const context = shortText(params.get('context'));
  byId('recipient').hidden = !name && !context;
  byId('recipient-name').hidden = !name;
  byId('recipient-context').hidden = !context;
  byId('recipient-name').textContent = name ? 'Для ' + name : '';
  byId('recipient-context').textContent = context;
}

byId('reset').addEventListener('click', () => {
  if (!window.confirm('Начать заново и очистить данные этого КП в браузере?')) return;
  state = emptyState();
  try {
    localStorage.removeItem(storageKey);
    byId('storage-status').textContent = '';
  } catch {
    byId('storage-status').textContent = storageError;
  }
  restoreControls();
  clearCalculator();
});

restoreControls();
clearCalculator();
showRecipient();
