'use strict';

const config = {
  // Telegram username без @, ссылки и пробелов.
  telegramUsername: '',
  // Утверждённые стартовые цены в рублях. null — цена уточняется.
  prices: { diagnostic: null, project: null, support: null },
};

const tasks = {
  money: [
    'Сложно планировать платежи и понимать, хватит ли денег',
    'Можно начать с анализа движения денег и платёжного календаря. Это поможет заранее видеть предстоящие платежи и возможные периоды нехватки средств.',
  ],
  profit: [
    'Непонятно, сколько бизнес зарабатывает и какие направления прибыльны',
    'Можно разобраться в доходах, расходах и результатах направлений, чтобы видеть, из чего складывается прибыль.',
  ],
  reports: [
    'Отчёты не дают понятной картины для решений',
    'Можно определить нужные показатели и настроить управленческую отчётность, которая отвечает на вопросы собственника.',
  ],
  planning: [
    'Сложно планировать развитие и финансовые решения',
    'Можно подготовить финансовый план и рассматривать последствия решений на основе понятных показателей.',
  ],
  unknown: [
    'Хочу разобраться в финансовой ситуации в целом',
    'Можно начать с диагностики: изучить текущую картину и определить приоритеты.',
  ],
};

const formats = {
  diagnostic: {
    name: 'Диагностика финансов',
    purpose: 'Разобраться в текущей ситуации и определить приоритеты.',
    description: 'Изучение текущей финансовой картины, выявление основных вопросов и рекомендации по дальнейшим действиям. Результат: согласованное понимание приоритетов и возможных следующих шагов.',
  },
  project: {
    name: 'Отдельный проект',
    purpose: 'Решить конкретную финансовую задачу.',
    description: 'Решение конкретной задачи: например, платёжный календарь, отчёт о движении денег, управленческая отчётность или финансовый план. Результат и объём согласуются под задачу.',
  },
  support: {
    name: 'Финансовый директор на аутсорсе',
    purpose: 'Получать регулярное сопровождение в управлении финансами.',
    description: 'Регулярное сопровождение: деньги и платежи, управленческая отчётность, планирование и помощь собственнику в финансовых решениях. Состав и периодичность согласуются индивидуально.',
  },
};

const directions = [
  'Деньги и платежи',
  'Прибыль и себестоимость',
  'Управленческая отчётность',
  'Финансовое планирование',
  'Регулярное обсуждение решений с собственником',
];

const questions = [
  {
    title: 'Готовы ли вы принимать непростые управленческие решения, если финансовые данные покажут убыточность направления или продукта?',
    answers: ['Да, готов рассматривать изменения на основе данных.', 'Пока сложно сказать — хочу сначала разобраться в ситуации.'],
    advice: 'На первой встрече определим, какие изменения вы готовы рассматривать и на какие показатели будете опираться при решении.',
    topic: 'решения на основе данных',
  },
  {
    title: 'Сможет ли сотрудник вашей компании регулярно собирать и вносить необходимые финансовые данные?',
    answers: ['Да, у нас есть такой сотрудник или мы готовы организовать эту работу.', 'Пока нет — нужна помощь в определении процесса.'],
    advice: 'Обсудим, какие данные понадобятся и кто сможет помогать с их сбором.',
    topic: 'сбор данных',
  },
  {
    title: 'Понимаете ли вы, что финансовый директор помогает анализировать ситуацию и предлагает решения, а окончательные управленческие решения остаются за собственником?',
    answers: ['Да, понимаю и готов участвовать в принятии решений.', 'Хочу подробнее обсудить распределение ответственности.'],
    advice: 'На встрече обсудим, какие задачи берёт на себя финансовый директор и какие решения остаются за вами.',
    topic: 'распределение ответственности',
  },
  {
    title: 'Готовы ли вы обеспечить прозрачность финансовых операций бизнеса для специалиста, с которым заключите соглашение о конфиденциальности?',
    answers: ['Да, готов предоставить необходимые данные.', 'Пока есть вопросы о доступах и конфиденциальности.'],
    advice: 'До начала работы согласуем, какие данные нужны, кто получит к ним доступ и как будут защищены сведения о бизнесе.',
    topic: 'доступы и конфиденциальность',
  },
  {
    title: 'Готовы ли вы поддержать согласованные изменения в финансовых процессах и объяснить их значение команде?',
    answers: ['Да, готов поддержать внедрение изменений.', 'Сначала хочу понять, какие изменения могут потребоваться.'],
    advice: 'Сначала определим необходимые изменения и обсудим, как внедрять их с учётом загрузки сотрудников.',
    topic: 'внедрение изменений',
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
const contactTask = byId('contact-task');
const message = byId('message');
const messageButton = byId('open-telegram');
const username = config.telegramUsername;
const telegramAvailable = typeof username === 'string' && /^[a-z0-9_]{5,32}$/i.test(username) && username === username.trim();

function emptyState() {
  return {
    task: '',
    format: '',
    directions: directions.map(() => false),
    answers: questions.map(() => null),
    name: '',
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
      directions: defaults.directions.map((_, index) => saved.directions?.[index] === true),
      answers: defaults.answers.map((_, index) => {
        const answer = saved.answers?.[index];
        return answer === 0 || answer === 1 ? answer : null;
      }),
      name: textValue(saved.name),
      description: textValue(saved.description),
      source: ['current', 'tariff', ...Object.keys(formats)].includes(saved.source) ? saved.source : 'current',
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
  section.querySelector('h2').focus({ preventScroll: true });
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
  const card = document.createElement('article');
  card.className = 'card service';
  const price = heading('p', priceFor(key));
  price.className = 'price';
  const terms = heading('p', 'Состав и стоимость уточняются после обсуждения');
  terms.className = 'hint';
  const button = heading('button', 'Обсудить формат');
  button.type = 'button';
  button.className = 'button secondary';
  button.dataset.service = key;
  button.addEventListener('click', () => startInquiry(key));
  card.append(heading('h3', format.name), heading('p', format.description), price, terms, button);
  serviceCards.append(card);
});

const directionChoices = byId('direction-choices');
directions.forEach((title, index) => {
  directionChoices.append(choice('direction', index, title, { type: 'checkbox', className: 'compact' }));
});

const compatibilityQuestions = byId('compatibility-questions');
questions.forEach(({ title, answers }, index) => {
  const group = document.createElement('fieldset');
  group.className = 'question card';
  const legend = heading('legend', title);
  const choices = document.createElement('div');
  choices.className = 'answer-choices';
  answers.forEach((text, option) => choices.append(choice('question-' + index, option, text, { className: 'compact' })));
  group.append(legend, choices);
  compatibilityQuestions.append(group);
});

function selectedDirections() {
  return directions.filter((_, index) => state.directions[index]);
}

function showTask() {
  const advice = byId('task-advice');
  advice.textContent = state.task ? tasks[state.task][1] : '';
  advice.classList.toggle('advice', Boolean(state.task));
}

function showTariff() {
  byId('clear-format').disabled = !state.format;
  byId('summary-format').textContent = state.format ? formats[state.format].name : 'Формат обсудим на встрече';
  byId('summary-directions').textContent = selectedDirections().join(', ') || 'Направления обсудим на встрече';
  byId('summary-price').textContent = state.format ? priceFor(state.format) : 'Стоимость уточняется';
}

function compatibilityTopics() {
  if (state.answers.includes(null)) return [];
  return questions.filter((_, index) => state.answers[index] === 1);
}

function showCompatibility() {
  const answered = state.answers.filter((answer) => answer !== null).length;
  byId('progress').textContent = 'Отвечено: ' + answered + ' из ' + questions.length;
  const result = byId('compatibility-result');
  const announcement = byId('compatibility-announcement');
  result.replaceChildren();
  result.hidden = answered < questions.length;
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
    result.append(heading('p', 'Вы готовы перейти к выбору формата работы. Подберите направления, которые актуальны для вашего бизнеса. Состав услуг уточним вместе на встрече'));
  }
  announcement.textContent = [...result.children].map((element) => element.innerText).join(' ');
}

function automaticMessage() {
  const fromService = Object.hasOwn(formats, state.source);
  const format = fromService ? state.source : state.format;
  const chosenDirections = fromService ? [] : selectedDirections();
  const lines = [
    'Здравствуйте! Меня интересуют услуги финансового директора',
    'Формат: ' + (format ? formats[format].name : 'хочу обсудить'),
    'Направления: ' + (chosenDirections.join(', ') || 'хочу обсудить'),
  ];
  if (state.task) lines.push('Моя задача: ' + tasks[state.task][0]);
  if (state.name.trim()) lines.push('Имя: ' + state.name.trim());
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
  directionChoices.querySelectorAll('input').forEach((input, index) => { input.checked = state.directions[index]; });
  compatibilityQuestions.querySelectorAll('input').forEach((input) => {
    const index = Number(input.name.split('-')[1]);
    input.checked = state.answers[index] === Number(input.value);
  });
  contactName.value = state.name;
  contactTask.value = state.description;
  byId('task-error').textContent = '';
  showTask();
  showTariff();
  showCompatibility();
  showMessage();
}

taskChoices.addEventListener('change', (event) => {
  state.task = event.target.value;
  byId('task-error').textContent = '';
  showTask();
  showMessage();
  saveState();
});
byId('choose-format').addEventListener('click', () => {
  if (state.task) {
    navigate('tariff');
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
directionChoices.addEventListener('change', (event) => {
  const input = event.target;
  state.directions[Number(input.value)] = input.checked;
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

for (const [field, key] of [[contactName, 'name'], [contactTask, 'description']]) {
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
  return !raw || invalid ? null : value;
}

function showCalculation() {
  const [revenue, inventory, receivables, payables, rate] = calcIds.map(readNumber);
  const potentialYield = calcModes.querySelector(':checked').value === 'yield';
  const rawCapital = [inventory, receivables, payables].includes(null) ? null : inventory + receivables - payables;
  const capital = rawCapital === null ? null : Math.max(0, rawCapital);
  const annual = capital === null || rate === null ? null : capital * Math.round(rate * 100) / 10_000;
  const share = capital === null || !revenue ? null : capital / revenue * 100;

  byId('rate-label').textContent = potentialYield ? 'Годовая доходность, %' : 'Годовая ставка по кредиту, %';
  byId('annual-label').textContent = potentialYield ? 'Потенциальный доход при высвобождении средств' : 'Ориентировочная стоимость финансирования';
  byId('annual-note').textContent = potentialYield
    ? 'Всю сумму удаётся высвободить и использовать в течение года по указанной доходности.'
    : 'Вся сумма финансируется в течение года без учёта комиссий и погашений.';
  byId('capital-note').hidden = !(rawCapital < 0);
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
calcModes.addEventListener('change', showCalculation);
byId('fill-example').addEventListener('click', () => {
  const example = ['10 000 000', '2 000 000', '3 000 000', '1 000 000', '20'];
  calcIds.forEach((id, index) => { byId(id).value = example[index]; });
  showCalculation();
});
byId('clear-calculator').addEventListener('click', clearCalculator);

const weeks = [
  { inflow: 700_000, payments: 900_000 },
  { inflow: 400_000, payments: 800_000 },
  { inflow: 600_000, payments: 300_000 },
];
let nextOpening = 500_000;
for (const week of weeks) {
  week.opening = nextOpening;
  week.closing = week.opening + week.inflow - week.payments;
  nextOpening = week.closing;
}

const weekChoices = byId('week-choices');
weeks.forEach((_, index) => {
  weekChoices.append(choice('week', index, 'Неделя ' + (index + 1), { className: 'compact' }));
});

function showWeek(index) {
  const { opening, inflow, payments, closing } = weeks[index];
  const values = ['Неделя ' + (index + 1), rubles(opening), rubles(inflow), rubles(payments), rubles(closing)];
  const headers = byId('calendar').querySelectorAll('th');
  const cells = values.map((value, column) => {
    const cell = document.createElement('td');
    cell.setAttribute('role', 'cell');
    const label = heading('span', headers[column].textContent);
    label.className = 'mobile-table-label';
    label.setAttribute('aria-hidden', 'true');
    const shortfall = column === values.length - 1 && closing < 0;
    const amount = heading('span', value + (shortfall ? ' · нехватка' : ''));
    amount.className = shortfall ? 'calendar-value negative' : 'calendar-value';
    cell.append(label, amount);
    return cell;
  });
  byId('calendar-row').replaceChildren(...cells);
  const note = byId('calendar-note');
  note.classList.toggle('negative', closing < 0);
  note.textContent = closing < 0
    ? 'В примере прогнозируется нехватка ' + rubles(-closing) + '. Это сигнал заранее обсудить сроки поступлений и платежей'
    : 'В примере расчётный остаток положительный. Платёжный календарь помогает видеть ситуацию заранее';
}

function resetWeek() {
  weekChoices.querySelector('input').checked = true;
  showWeek(0);
}

weekChoices.addEventListener('change', (event) => showWeek(Number(event.target.value)));

const personalForm = byId('personal-form');
const personalResult = byId('personal-result');
const personalUrl = byId('personal-url');
const personalStatus = byId('copy-link-status');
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

byId('local-link-note').hidden = location.protocol !== 'file:';
personalForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  for (const [key, id] of [['client', 'personal-name'], ['context', 'personal-context']]) {
    const value = shortText(byId(id).value);
    if (value) url.searchParams.set(key, value);
  }
  personalStatus.textContent = '';
  personalUrl.value = url.href;
  personalResult.hidden = false;
  personalUrl.focus();
});
byId('copy-link').addEventListener('click', () => copyField(personalUrl, personalStatus, 'Ссылка скопирована.'));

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
  resetWeek();
  personalForm.reset();
  personalUrl.value = '';
  personalStatus.textContent = '';
  personalResult.hidden = true;
  byId('personal-link').open = false;
});

restoreControls();
clearCalculator();
resetWeek();
showRecipient();
