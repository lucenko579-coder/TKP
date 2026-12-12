const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { existsSync, readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');

const root = resolve(__dirname, '..');
const browserModule = process.env.TKP_PLAYWRIGHT_PATH || 'playwright';
const { chromium } = require(browserModule);
const typeByFile = { 'index.html': 'text/html', 'script.js': 'text/javascript', 'style.css': 'text/css' };
const script = readFileSync(join(root, 'script.js'), 'utf8');
const storageKey = 'finance-proposal:v1';
const browserPaths = [
  process.env.TKP_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  process.env.TKP_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].filter(existsSync);
const fileUrl = pathToFileURL(join(root, 'index.html')).href;
const normalize = (text) => text.replace(/\s+/gu, ' ').trim();
const click = (page, selector) => page.locator(selector).click();
const text = async (page, selector) => normalize(await page.locator(selector).textContent());
const draft = (page) => page.locator('#message').inputValue();
const check = (page, name, value) => click(page, 'label:has(input[name="' + name + '"][value="' + value + '"])');
const active = (page) => page.evaluate(() => document.activeElement.id);

function staticServer() {
  return createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const file = url.pathname === '/kp/' ? 'index.html' : url.pathname.replace(/^\/kp\//, '');
    if (!Object.hasOwn(typeByFile, file)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': typeByFile[file] + '; charset=utf-8' });
    response.end(readFileSync(join(root, file)));
  });
}

async function open(browser, url, options = {}, setup) {
  const context = await browser.newContext({ viewport: { width: 800, height: 900 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  if (setup) await setup(context, page);
  await page.goto(url, { timeout: 15000 });
  return { page, context, errors };
}

async function scenario(browser, url, fn, options, setup) {
  const { page, context, errors } = await open(browser, url, options, setup);
  try {
    await fn(page, context);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

function patchConfig(username, prices) {
  const patched = script.replace("telegramUsername: '',", 'telegramUsername: ' + JSON.stringify(username) + ',')
    .replace('prices: { diagnostic: 50000, project: 50000, support: 50000 },', 'prices: ' + JSON.stringify(prices) + ',');
  assert.notEqual(patched, script);
  return (context) => context.route('**/script.js', (route) =>
    route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: patched }));
}

async function tests(suite, browser, url) {
  await suite.test('2 — three-question layout fits the desktop viewport', () => scenario(browser, url, async (page) => {
    await click(page, 'a[href="#compatibility"]');
    const layout = await page.evaluate(() => {
      const title = document.querySelector('#compatibility-title');
      const questions = [...document.querySelectorAll('#compatibility-questions .question')].map((item) => item.getBoundingClientRect());
      return {
        titleLines: Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight)),
        questions: questions.map(({ left, top }) => ({ left, top })),
        headingsInside: [...document.querySelectorAll('#compatibility-questions .question')].every((card) => {
          const box = card.getBoundingClientRect();
          const title = card.querySelector('legend').getBoundingClientRect();
          return title.top >= box.top && title.bottom <= box.bottom && title.left >= box.left && title.right <= box.right;
        }),
        buttonBottom: document.querySelector('#compatibility a[href="#services"]').getBoundingClientRect().bottom,
        viewport: innerHeight,
      };
    });
    assert.equal(layout.titleLines, 2);
    assert.equal(layout.questions.length, 3);
    assert.ok(layout.questions[0].top < layout.questions[1].top);
    assert.ok(layout.questions[1].top < layout.questions[2].top);
    assert.equal(layout.headingsInside, true);
    assert.ok(layout.buttonBottom <= layout.viewport);
  }, { viewport: { width: 1366, height: 768 } }));

  await suite.test('2 — heading and completed questionnaire remain visible', () => scenario(browser, url, async (page) => {
    await click(page, 'a[href="#compatibility"]');
    for (let index = 0; index < 3; index++) await check(page, 'question-' + index, 0);
    const layout = await page.evaluate(() => ({
      headingTop: document.querySelector('#compatibility-title').getBoundingClientRect().top,
      navBottom: document.querySelector('nav').getBoundingClientRect().bottom,
      buttonBottom: document.querySelector('#compatibility a[href="#services"]').getBoundingClientRect().bottom,
      viewport: innerHeight,
    }));
    assert.ok(layout.headingTop >= layout.navBottom, JSON.stringify(layout));
    assert.ok(layout.buttonBottom <= layout.viewport, JSON.stringify(layout));
  }, { viewport: { width: 1180, height: 704 } }));

  await suite.test('desktop sections and calculator fit the screen', () => scenario(browser, url, async (page) => {
    for (const [width, height] of [[1024, 600], [1366, 768], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await page.goto(url);
      await click(page, 'nav a[href="#task"]');
      await check(page, 'task', 'planning');
      const task = await page.evaluate(() => ({
        nextTop: document.querySelector('#calculator').getBoundingClientRect().top,
        viewport: innerHeight,
      }));
      assert.ok(task.nextTop >= task.viewport - 2, JSON.stringify(task));
      await click(page, 'nav a[href="#calculator"]');
      await click(page, '#fill-example');
      await click(page, 'nav a[href="#calculator"]');
      const calculator = await page.evaluate(() => ({
        top: document.querySelector('#calculator-title').getBoundingClientRect().top,
        bottom: document.querySelector('.calculator-inputs').getBoundingClientRect().bottom,
        navBottom: document.querySelector('nav').getBoundingClientRect().bottom,
        viewport: innerHeight,
      }));
      assert.ok(calculator.top >= calculator.navBottom - 1, JSON.stringify(calculator));
      const sizing = await page.evaluate(() => {
        const section = document.querySelector('#calculator');
        return { longerThanViewport: section.getBoundingClientRect().height > innerHeight, zoom: getComputedStyle(section).zoom };
      });
      assert.equal(sizing.zoom, '1');
      assert.ok(calculator.bottom <= calculator.viewport + 1 || sizing.longerThanViewport, JSON.stringify(calculator));
      assert.equal(await page.locator('#calc-modes .choice').count(), 2);
      await check(page, 'calc-mode', 'yield');
      assert.equal(await text(page, '#annual-value'), '800 000 ₽ в год');
    }
  }, { viewport: { width: 1366, height: 768 } }));

  await suite.test('desktop sections use page scrolling and long content stays accessible', () => scenario(browser, url, async (page) => {
    for (const [width, height] of [[1024, 600], [1366, 768], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      const sections = await page.evaluate(() => [...document.querySelectorAll('main > section, main > footer')].map((section) => ({
        id: section.id,
        height: section.getBoundingClientRect().height,
        minimum: parseFloat(getComputedStyle(section).minHeight),
        zoom: getComputedStyle(section).zoom,
        overflow: getComputedStyle(section).overflowY,
      })));
      assert.ok(sections.every((section) => section.height >= section.minimum - 1 && section.zoom === '1' && section.overflow === 'visible'), JSON.stringify(sections));
      await click(page, 'nav a[href="#services"]');
      await click(page, '#services a[href="#tariff"]');
      const before = await page.evaluate(() => window.scrollY);
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel(0, 250);
      await page.waitForFunction((initial) => window.scrollY > initial, before);
      const afterScroll = await page.evaluate(() => window.scrollY);
      assert.ok(afterScroll > before);
      assert.equal(await page.locator('#tariff').evaluate((section) => section.scrollTop), 0);
      await page.mouse.wheel(0, -250);
      await page.waitForFunction((initial) => window.scrollY < initial, afterScroll);
      assert.ok(await page.evaluate(() => window.scrollY) < afterScroll);
      await page.locator('#discuss-tariff').scrollIntoViewIfNeeded();
      assert.equal(await page.locator('#discuss-tariff').isVisible(), true);
      await click(page, '#discuss-tariff');
      assert.equal(await active(page), 'contact-title');
    }
  }, { viewport: { width: 1366, height: 768 } }));

  await suite.test('desktop scroll and calculator sliders', () => scenario(browser, url, async (page) => {
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(100);
    assert.ok(await page.evaluate(() => window.scrollY) > 0);
    assert.equal(await page.locator('#page-next, #page-previous').count(), 0);
    await click(page, 'nav a[href="#calculator"]');
    const calculatorSize = await page.locator('#calculator').evaluate((element) => getComputedStyle(element).transform);
    assert.equal(calculatorSize, 'none');
    await click(page, '#fill-example');
    assert.equal(await page.locator('#revenue-slider').inputValue(), '10000000');
    assert.equal(await page.locator('#rate-slider').inputValue(), '20');
    await page.locator('#inventory-slider').fill('4000000');
    assert.equal(normalize(await page.locator('#inventory').inputValue()), '4 000 000');
    assert.equal(await text(page, '#capital-value'), '6 000 000 ₽');
    await page.locator('#rate-slider').fill('12.25');
    assert.equal(await page.locator('#rate').inputValue(), '12,25');
    assert.equal(await text(page, '#annual-value'), '735 000 ₽ в год');
    await page.locator('#revenue').fill('1000000000');
    assert.equal(await page.locator('#revenue-slider').inputValue(), '1000000000');
    assert.equal(await page.locator('#revenue-slider').getAttribute('max'), '1000000000');
    await page.locator('#revenue').fill('ошибка');
    assert.equal(await page.locator('#revenue-slider').getAttribute('aria-valuetext'), 'Значение не введено');
    await check(page, 'calc-mode', 'yield');
    assert.equal(await page.locator('#rate-slider').getAttribute('aria-label'), 'Изменить годовую доходность');
    await click(page, '#clear-calculator');
    assert.equal(await page.locator('#inventory').inputValue(), '');
    assert.equal(await page.locator('#inventory-slider').getAttribute('aria-valuetext'), 'Значение не введено');
    await page.locator('#inventory-slider').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('#inventory').inputValue(), '1');
  }, { viewport: { width: 1366, height: 768 } }));

  await suite.test('1 — navigation, five tasks, focus and optional tariff', () => scenario(browser, url, async (page) => {
    assert.match(await draft(page), /Формат: хочу обсудить/);
    assert.doesNotMatch(await draft(page), /Направления:/);
    assert.equal(await page.locator('.brand-divider').getAttribute('aria-hidden'), 'true');
    assert.match(await text(page, '.hero a[href="#services"]'), /^Подобрать решение для бизнеса/);
    assert.equal(await page.locator('.hero .actions a').count(), 1);
    await click(page, 'nav a[href="#tariff"]');
    assert.equal(await active(page), 'tariff-title');
    assert.match(await text(page, '#discuss-tariff'), /^Обсудить/);
    assert.match(await text(page, '#compatibility a[href="#services"]'), /^Перейти к выбору формата/);
    await click(page, 'nav a[href="#contact"]');
    assert.equal(await active(page), 'contact-title');
    assert.equal(await text(page, '#contact-title'), 'Обратная связь');
    await click(page, '.hero a[href="#services"]');
    assert.equal(await active(page), 'services-title');
    await click(page, '#services a[href="#tariff"]');
    assert.equal(await active(page), 'tariff-title');
    await click(page, 'nav a[href="#task"]');
    assert.equal(await active(page), 'task-title');
    await click(page, '#choose-format');
    assert.equal(await text(page, '#task-error'), 'Выберите задачу, чтобы продолжить');
    assert.equal(await page.evaluate(() => document.activeElement.name), 'task');
    const expected = {
      money: /анализа движения денег и платёжного календаря/,
      profit: /из чего складывается прибыль/,
      reports: /управленческую отчётность/,
      planning: /финансовый план/,
      unknown: /начать с диагностики/,
    };
    for (const [id, advice] of Object.entries(expected)) {
      await check(page, 'task', id);
      assert.match(await text(page, '#task-advice'), advice);
      assert.equal(await page.locator('input[name="task"]:checked').count(), 1);
      assert.match(await draft(page), /Моя задача:/);
    }
    await click(page, '#choose-format');
    assert.equal(await active(page), 'services-title');
    assert.equal(await text(page, '#summary-format'), 'Формат обсудим на встрече');
    assert.equal(await text(page, '#summary-price'), 'Стоимость уточняется');
    assert.equal(await page.locator('#summary-description').isVisible(), false);
    assert.equal(await page.locator('input[name="direction"]').count(), 0);
    await click(page, '#discuss-tariff');
    assert.equal(await active(page), 'contact-title');
    assert.match(await draft(page), /Формат: хочу обсудить/);
    await page.goto(url + '#tariff');
    assert.equal(new URL(page.url()).hash, '#tariff');
    assert.equal(await page.locator('#tariff-title').isVisible(), true);
  }));

  await suite.test('1 — tariff changes, prices and source precedence', () => scenario(browser, url, async (page) => {
    for (const [key, name, description] of [
      ['diagnostic', 'Финансовая диагностика бизнеса', 'Изучение текущей финансовой картины, выявление основных вопросов и рекомендации по дальнейшим действиям. Результат: согласованное понимание приоритетов и возможных следующих шагов.'],
      ['project', 'Проектная работа', 'Решение конкретной задачи: платёжный календарь, отчёт о движении денег, управленческая отчётность или финансовый план. Результат и объём согласуются под задачу.'],
      ['support', 'Финансовый директор на аутсорсе', 'Регулярное сопровождение: деньги и платежи, управленческая отчётность, планирование и помощь собственнику в финансовых решениях. Состав и периодичность согласуются индивидуально.'],
    ]) {
      await check(page, 'format', key);
      assert.equal(await text(page, '#summary-format'), name);
      assert.equal(await text(page, '#summary-description'), description);
      assert.equal(await text(page, '#summary-price'), key === 'diagnostic' ? 'от 50 000 ₽ разово' : 'от 50 000 ₽');
    }
    await check(page, 'task', 'profit');
    assert.equal(await page.locator('input[name="format"]:checked').inputValue(), 'support');
    await click(page, '#discuss-tariff');
    assert.match(await draft(page), /Формат: Финансовый директор на аутсорсе/);
    await click(page, '[data-service="service_diagnostic"]');
    assert.match(await draft(page), /Формат: Финансовая диагностика бизнеса/);
    await click(page, 'nav a[href="#contact"]');
    assert.doesNotMatch(await draft(page), /Прибыль и себестоимость/);
    await page.reload();
    assert.match(await draft(page), /Формат: Финансовая диагностика бизнеса/);
    assert.equal(await text(page, '#summary-format'), 'Финансовый директор на аутсорсе');
    await click(page, '#discuss-tariff');
    assert.match(await draft(page), /Формат: Финансовый директор на аутсорсе/);
    await click(page, '#clear-format');
    assert.match(await draft(page), /Формат: хочу обсудить/);
    assert.equal(await page.locator('#summary-description').isVisible(), false);
    assert.equal(await page.locator('input[name="format"]:checked').count(), 0);
  }));

  await suite.test('1 — approved price configuration, safe Telegram handoff and clipboard', () => scenario(browser, url, async (page, context) => {
    assert.equal(await page.locator('#service-cards .price').count(), 0);
    await check(page, 'format', 'diagnostic');
    assert.equal(await text(page, '#summary-price'), 'от 35 000 ₽ разово');
    await check(page, 'format', 'project');
    assert.equal(await text(page, '#summary-price'), 'от 82 000 ₽');
    const sample = 'Тест, пробел + &?=\nВторая строка';
    await page.locator('#message').fill(sample);
    await click(page, '#copy-message');
    await page.getByText('Текст скопирован.', { exact: true }).waitFor();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(clipboard.replace(/\r\n/g, '\n'), sample);
    const expected = new URL(await page.locator('#open-telegram').getAttribute('href'));
    assert.equal(expected.origin + expected.pathname, 'https://t.me/test_finance');
    assert.equal(expected.searchParams.get('text'), sample);
    await context.route('https://t.me/**', (route) => route.fulfill({ body: 'Test handoff' }));
    const opened = context.waitForEvent('page', { timeout: 5000 });
    await click(page, '#open-telegram');
    const telegram = await opened;
    await telegram.waitForLoadState();
    assert.equal(telegram.url(), expected.href);
    assert.equal(await telegram.evaluate(() => window.opener), null);
  }, { permissions: ['clipboard-read', 'clipboard-write'] }, patchConfig('test_finance', { diagnostic: 35000, project: 82000, support: null })));

  await suite.test('service cards show the supplied offers and prepare the selected inquiry', () => scenario(browser, url, async (page) => {
    const offers = [
      ['service_diagnostic', 'Финансовая диагностика бизнеса', 'Обсудить услугу'],
      ['service_project', 'Проектная работа', 'Обсудить проект'],
      ['service_support', 'Финансовый директор на аутсорсе', 'Обсудить сотрудничество'],
    ];
    assert.equal(await page.locator('#service-cards article').count(), 3);
    for (const [key, name, action] of offers) {
      const card = page.locator('#service-cards article').filter({ has: page.locator('[data-service="' + key + '"]') });
      assert.equal(normalize(await card.locator('h3').textContent()), name);
      assert.equal(await card.locator('.price').count(), 0);
      assert.equal(normalize(await card.locator('button').textContent()), action);
      await card.locator('button').click();
      assert.ok((await draft(page)).includes('Формат: ' + name));
      await page.reload();
      assert.ok((await draft(page)).includes('Формат: ' + name));
    }
    assert.equal(await page.locator('.service-result-label').textContent(), 'Результат для вас');
    assert.equal(await page.locator('.service-list li').count(), 10);
  }));

  await suite.test('service dividers and buttons align on desktop', () => scenario(browser, url, async (page) => {
    for (const width of [1024, 1366, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const positions = await page.locator('#service-cards article').evaluateAll((cards) => cards.map((card) => ({
        divider: card.querySelector('.service-result, .service-list').getBoundingClientRect().top,
        border: getComputedStyle(card.querySelector('.service-result, .service-list')).borderTopWidth,
        button: card.querySelector('button').getBoundingClientRect().top,
        buttonHeight: card.querySelector('button').getBoundingClientRect().height,
      })));
      assert.equal(positions.length, 3);
      assert.ok(positions.every((item) => item.border === '1px' && Math.abs(item.divider - positions[0].divider) < 1), JSON.stringify(positions));
      assert.ok(positions.every((item) => Math.abs(item.button - positions[0].button) < 1), JSON.stringify(positions));
      assert.ok(positions.every((item) => Math.abs(item.buttonHeight - positions[0].buttonHeight) < 1), JSON.stringify(positions));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.equal(await page.locator('.service-result-text').evaluate((element) => getComputedStyle(element, '::before').content), '"✓"');
  }));

  await suite.test('service title and buttons fit the desktop screen', () => scenario(browser, url, async (page) => {
    for (const [width, height] of [[1024, 600], [1180, 704], [1366, 768]]) {
      await page.setViewportSize({ width, height });
      await click(page, 'nav a[href="#services"]');
      const layout = await page.evaluate(() => ({
        headingTop: document.querySelector('#services-title').getBoundingClientRect().top,
        navBottom: document.querySelector('nav').getBoundingClientRect().bottom,
        viewport: innerHeight,
        cards: [...document.querySelectorAll('.service')].map((card) => ({
          buttonBottom: card.querySelector('button').getBoundingClientRect().bottom,
        })),
      }));
      assert.ok(layout.headingTop >= layout.navBottom, JSON.stringify(layout));
      assert.ok(layout.cards.every((card) => card.buttonBottom <= layout.viewport), JSON.stringify(layout));
    }
  }, { viewport: { width: 1366, height: 768 } }));

  await suite.test('1 — invalid Telegram config and manual copy fallback', () => scenario(browser, url, async (page) => {
    assert.equal(await page.locator('#open-telegram').isVisible(), false);
    assert.equal(await page.locator('#open-telegram').getAttribute('href'), null);
    assert.equal(await page.locator('#telegram-placeholder').isVisible(), true);
    const message = 'Свой текст';
    await page.locator('#message').fill(message);
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => { throw Error('Clipboard unavailable'); } },
    }));
    await click(page, '#copy-message');
    await page.getByText('Скопируйте выделенный текст вручную.', { exact: true }).waitFor();
    assert.equal(await active(page), 'message');
    assert.equal(await page.locator('#message').evaluate((field) => field.selectionEnd - field.selectionStart), message.length);
  }, {}, patchConfig('@wrong-name', { diagnostic: null, project: null, support: null })));

  await suite.test('1 — draft persistence, refresh, reset isolation and unavailable storage', async () => {
    await scenario(browser, url, async (page) => {
      await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({
        format: 'support', directions: [true, false, false, false, false],
        manual: true, draft: 'Ручной текст о платежах', source: 'tariff',
      })), storageKey);
      await page.reload();
      assert.equal(await text(page, '#summary-format'), 'Финансовый директор на аутсорсе');
      assert.equal(await draft(page), 'Ручной текст о платежах');
      await click(page, '#refresh-message');
      assert.match(await draft(page), /Формат: Финансовый директор на аутсорсе/);
      assert.doesNotMatch(await draft(page), /Направления:|Деньги и платежи/);
      await page.evaluate(() => localStorage.setItem('other-app-v1', '[1]'));
      await page.locator('#contact-name').fill('Посетитель');
      await page.locator('#contact-task').fill('Изучить платежи');
      await page.locator('#message').fill('Ручные правки');
      await check(page, 'format', 'project');
      await click(page, '#discuss-tariff');
      assert.equal(await draft(page), 'Ручные правки');
      assert.match(await text(page, '#message-change'), /Данные изменились/);
      await click(page, '[data-service="service_diagnostic"]');
      await page.reload();
      assert.equal(await draft(page), 'Ручные правки');
      assert.equal(await page.locator('#contact-task').inputValue(), 'Изучить платежи');
      await click(page, '#refresh-message');
      assert.equal(await active(page), 'message');
      assert.match(await draft(page), /Формат: Финансовая диагностика бизнеса[\s\S]*Имя: Посетитель\nОписание задачи: Изучить платежи/);
      page.once('dialog', (dialog) => dialog.dismiss());
      await click(page, '#reset');
      assert.match(await draft(page), /Имя: Посетитель/);
      page.once('dialog', (dialog) => dialog.accept());
      await click(page, '#reset');
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), storageKey), null);
      assert.equal(await page.evaluate(() => localStorage.getItem('other-app-v1')), '[1]');
      assert.doesNotMatch(await draft(page), /Посетитель|Диагностика/);
    });
    await scenario(browser, url, async (page) => {
      await check(page, 'task', 'money');
      assert.match(await draft(page), /Моя задача:/);
      assert.equal(await text(page, '#storage-status'), 'Не удалось сохранить ответы в этом браузере');
      page.once('dialog', (dialog) => dialog.accept());
      await click(page, '#reset');
      assert.doesNotMatch(await draft(page), /Моя задача:/);
      assert.equal(await text(page, '#storage-status'), 'Не удалось сохранить ответы в этом браузере');
    }, {}, (context) => context.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage unavailable'); } });
    }));
  });

  await suite.test('2 — compatibility count, conditional advice and message topics', () => scenario(browser, url, async (page) => {
    await click(page, 'a[href="#compatibility"]');
    assert.equal(await active(page), 'compatibility-title');
    assert.equal(await text(page, '#progress'), 'Отвечено: 0 из 3');
    assert.equal(await text(page, '#compatibility-prompt'), 'Ответьте на три вопроса, чтобы увидеть рекомендации.');
    await click(page, '#compatibility a[href="#services"]');
    assert.equal(await active(page), 'services-title');
    for (const [index, value] of [2, 0, 1].entries()) {
      await check(page, 'question-' + index, value);
      assert.equal(await text(page, '#progress'), 'Отвечено: ' + (index + 1) + ' из 3');
      assert.equal(await page.locator('#compatibility-result').isVisible(), index === 2);
    }
    assert.deepEqual(await page.locator('#compatibility-result li').allTextContents(), [
      'На первой встрече определим, какие изменения вы готовы рассматривать и на какие показатели будете опираться при решении.',
      'На встрече обсудим, какие задачи берёт на себя финансовый директор и какие решения остаются за вами.',
    ]);
    assert.match(await draft(page), /Хотелось бы обсудить: решения на основе данных, распределение ответственности/);
    assert.equal(await page.evaluate(() => document.activeElement.name), 'question-2');
    await page.reload();
    assert.equal(await text(page, '#progress'), 'Отвечено: 3 из 3');
    await page.locator('#message').fill('Свой вариант');
    await check(page, 'question-0', 0);
    await check(page, 'question-2', 0);
    assert.match(await text(page, '#compatibility-result'), /^Вы готовы перейти/);
    assert.equal(await draft(page), 'Свой вариант');
    assert.equal(await page.locator('#refresh-message').isVisible(), true);
    await click(page, '#refresh-message');
    assert.doesNotMatch(await draft(page), /Хотелось бы обсудить/);
    await click(page, '#compatibility a[href="#services"]');
    assert.equal(await active(page), 'services-title');
    page.once('dialog', (dialog) => dialog.accept());
    await click(page, '#reset');
    assert.equal(await text(page, '#progress'), 'Отвечено: 0 из 3');
    assert.equal(await page.locator('#compatibility-result').isVisible(), false);
  }));

  await suite.test('2 — restores previous five-question answers and preserves the manual draft', () => scenario(browser, url, async (page) => {
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({
      answers: [1, 0, 0, 1, 0], manual: true, draft: 'Мой текст', source: 'current',
    })), storageKey);
    await page.reload();
    assert.equal(await text(page, '#progress'), 'Отвечено: 3 из 3');
    assert.equal(await page.locator('input[name="question-0"]:checked').inputValue(), '1');
    assert.equal(await page.locator('#compatibility-result li').count(), 1);
    assert.equal(await draft(page), 'Мой текст');
    await check(page, 'question-0', 2);
    await page.reload();
    assert.equal(await page.locator('input[name="question-0"]:checked').inputValue(), '2');
    assert.equal(await draft(page), 'Мой текст');
  }));

  await suite.test('3 — both calculation modes, keyboard, rounding, ranges and privacy', () => scenario(browser, url, async (page) => {
    assert.equal(await text(page, '#capital-value'), '—');
    assert.equal(await page.locator('#share-result').isVisible(), false);
    await click(page, '#fill-example');
    assert.equal(await text(page, '#capital-value'), '4 000 000 ₽');
    assert.equal(await text(page, '#annual-value'), '800 000 ₽ в год');
    assert.equal(await text(page, '#share-value'), '40%');
    assert.match(await text(page, '#annual-note'), /без учёта комиссий и погашений/);
    await page.locator('input[value="loan"]').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await text(page, '#rate-label'), 'Годовая доходность, %');
    assert.equal(await page.locator('#rate').inputValue(), '20');
    assert.match(await text(page, '#annual-note'), /высвободить и использовать/);
    await click(page, '#fill-example');
    assert.equal(await page.locator('input[name="calc-mode"]:checked').inputValue(), 'yield');
    assert.equal(await text(page, '#annual-value'), '800 000 ₽ в год');
    await check(page, 'calc-mode', 'loan');
    assert.equal(await text(page, '#rate-label'), 'Годовая ставка по кредиту, %');
    await page.locator('#rate').fill('0');
    assert.equal(await text(page, '#annual-value'), '0 ₽ в год');
    await page.locator('#revenue').fill('0');
    assert.equal(await page.locator('#share-result').isVisible(), false);
    await page.locator('#revenue').fill('не число');
    assert.equal(await page.locator('#revenue').getAttribute('aria-invalid'), 'true');
    assert.equal(await text(page, '#capital-value'), '4 000 000 ₽');
    await page.locator('#payables').fill('6 000 000');
    assert.equal(await text(page, '#capital-value'), '0 ₽');
    assert.equal(await page.locator('#capital-note').isVisible(), true);
    await page.locator('#inventory').fill('');
    assert.equal(await page.locator('#inventory').getAttribute('aria-invalid'), 'false');
    assert.equal(await text(page, '#capital-value'), '—');
    await page.locator('#inventory').fill('1000000001');
    assert.equal(await page.locator('#inventory').getAttribute('aria-invalid'), 'true');
    await page.locator('#inventory').fill('1\u202f000\u00a0000 000');
    assert.equal(await page.locator('#inventory').getAttribute('aria-invalid'), 'false');
    await page.locator('#inventory').fill('703');
    await page.locator('#receivables').fill('0');
    await page.locator('#payables').fill('0');
    await page.locator('#revenue').fill('900');
    for (const value of ['20,25', '20.25']) {
      await page.locator('#rate').fill(value);
      assert.equal(await text(page, '#annual-value'), '142 ₽ в год');
    }
    assert.equal(await text(page, '#share-value'), '78,11%');
    for (const value of ['100.01', '1.001', '-5', '20abc']) {
      await page.locator('#rate').fill(value);
      assert.equal(await page.locator('#rate').getAttribute('aria-invalid'), 'true');
      assert.equal(await text(page, '#annual-value'), '—');
      assert.equal(await text(page, '#capital-value'), '703 ₽');
    }
    await page.locator('#rate').fill('100');
    assert.equal(await text(page, '#annual-value'), '703 ₽ в год');
    await check(page, 'calc-mode', 'yield');
    await check(page, 'task', 'unknown');
    const storage = await page.evaluate((key) => localStorage.getItem(key), storageKey);
    assert.doesNotMatch(storage, /703|900|revenue|inventory|yield|rate/);
    assert.doesNotMatch(await draft(page), /703|900|78,11/);
    await click(page, '#clear-calculator');
    for (const id of ['revenue', 'inventory', 'receivables', 'payables', 'rate']) {
      assert.equal(await page.locator('#' + id).inputValue(), '');
    }
    assert.equal(await page.locator('input[name="calc-mode"]:checked').inputValue(), 'loan');
    await click(page, '#fill-example');
    await page.reload();
    assert.equal(await page.locator('#revenue').inputValue(), '');
  }));

  await suite.test('4 — standalone file, assets, local storage and section order', () => scenario(browser, fileUrl, async (page) => {
    const expected = ['home', 'task', 'calculator', 'compatibility', 'services', 'tariff', 'work', 'contact'];
    assert.deepEqual(await page.locator('main > section').evaluateAll((sections) => sections.map((section) => section.id)), expected);
    assert.equal(await page.locator('h1').evaluate((element) => getComputedStyle(element).fontFamily.includes('Georgia')), true);
    assert.equal(await page.locator('#telegram-placeholder').isVisible(), true);
    await click(page, 'nav a[href="#task"]');
    await check(page, 'task', 'money');
    await page.reload();
    assert.match(await draft(page), /Сложно планировать платежи/);
    await click(page, '#choose-format');
    assert.equal(await active(page), 'services-title');
  }));

  await suite.test('4 — responsive widths, keyboard, semantic names, contrast and reduced motion', () => scenario(browser, url, async (page) => {
    await page.keyboard.press('Tab');
    assert.equal(normalize(await page.evaluate(() => document.activeElement.textContent)), 'CFO Елена Луценко');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Моя задача');
    assert.equal(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'solid');
    await page.keyboard.press('Enter');
    assert.equal(await active(page), 'task-title');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.name), 'task');
    await page.keyboard.press('Space');
    assert.equal(await page.locator('input[name="task"]:checked').inputValue(), 'money');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('input[name="task"]:checked').inputValue(), 'profit');
    const inputs = await page.locator('input,textarea').evaluateAll((elements) => elements.every((el) => el.labels.length || el.getAttribute('aria-label')));
    assert.equal(inputs, true);
    const accessibility = await page.locator('main').ariaSnapshot();
    assert.match(accessibility, /group "Режим оценки"/);
    assert.match(accessibility, /textbox "Ваше имя"/);
    assert.match(accessibility, /status:/);
    assert.equal(await page.locator('label.choice').first().evaluate((el) => getComputedStyle(el).transitionDuration), '0s');
    const palette = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return ['--ink', '--muted', '--error', '--action', '--control', '--surface', '--paper', '--selected']
        .map((key) => style.getPropertyValue(key).trim());
    });
    const [ink, muted, error, action, control, surface, paper, selected] = palette;
    const luminance = (color) => color.slice(1).match(/../g).map((hex) => parseInt(hex, 16) / 255)
      .map((component) => component <= 0.04045 ? component / 12.92 : ((component + 0.055) / 1.055) ** 2.4)
      .reduce((sum, component, index) => sum + component * [0.2126, 0.7152, 0.0722][index], 0);
    const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    for (const [foreground, background, minimum] of [
      [ink, paper, 4.5], [muted, paper, 4.5], [muted, surface, 4.5],
      [error, paper, 4.5], [action, selected, 4.5], [action, surface, 4.5], [control, surface, 3],
    ]) assert.ok(contrast(luminance(foreground), luminance(background)) >= minimum);
    await page.goto(url + '?client=' + 'Я'.repeat(120) + '&context=' + 'Ш'.repeat(120));
    await click(page, '#personal-link summary');
    for (const width of [320, 360, 419, 420, 680, 681, 768, 850, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'viewport: ' + width);
    }
  }, { reducedMotion: 'reduce' }));

  await suite.test('4 — interactions make no network requests', () => scenario(browser, url, async (page) => {
    const requests = [];
    page.on('request', (request) => requests.push(request.url()));
    await check(page, 'task', 'money');
    await click(page, '#discuss-tariff');
    await click(page, '#fill-example');
    await click(page, '#personal-link summary');
    await click(page, '#personal-form button[type=submit]');
    assert.deepEqual(requests, []);
  }));

  await suite.test('5 — personal link, text-only output, limit, isolation and real copy', () => scenario(browser, url + '?client=Старое&extra=123', async (page, context) => {
    const name = 'Мария + & # ?';
    const description = '<b>Запасы</b> и деньги';
    assert.equal(await text(page, '#recipient-name'), 'Для Старое');
    assert.doesNotMatch(await draft(page), /Старое/);
    assert.equal(await page.locator('#local-link-note').isVisible(), false);
    await click(page, '#personal-link summary');
    assert.match(await text(page, '#personal-warning'), /видна каждому/);
    await page.locator('#personal-name').fill(name);
    await page.locator('#personal-context').fill(description);
    await click(page, '#personal-form button[type=submit]');
    await click(page, '#copy-link');
    await page.getByText('Ссылка скопирована.', { exact: true }).waitFor();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(copied, await page.locator('#personal-url').inputValue());
    const generated = new URL(copied);
    assert.deepEqual([...generated.searchParams], [['client', name], ['context', description]]);
    assert.equal(generated.origin + generated.pathname, url);
    await scenario(browser, copied, async (recipient) => {
      assert.equal(await text(recipient, '#recipient-name'), 'Для ' + name);
      assert.equal(await text(recipient, '#recipient-context'), description);
      assert.equal(await recipient.locator('#recipient-context b').count(), 0);
      assert.doesNotMatch(await draft(recipient), /Мария|Запасы/);
      await recipient.locator('#contact-name').fill('Гость');
      assert.doesNotMatch(await recipient.evaluate((key) => localStorage.getItem(key), storageKey), /Мария|Запасы|client|context/);
      await recipient.goto(url);
      assert.equal(await recipient.locator('#recipient').isVisible(), false);
    });
    await page.locator('#personal-name').fill('Я'.repeat(140));
    assert.equal((await page.locator('#personal-name').inputValue()).length, 120);
    await page.locator('#personal-name').fill('');
    await click(page, '#personal-form button[type=submit]');
    assert.deepEqual([...new URL(await page.locator('#personal-url').inputValue()).searchParams], [['context', description]]);
    await page.locator('#personal-context').fill('');
    await click(page, '#personal-form button[type=submit]');
    assert.equal(await page.locator('#personal-url').inputValue(), url);
    const recipient = await context.newPage();
    await recipient.goto(url + '?client=&context=' + 'Я'.repeat(140));
    assert.equal(await recipient.locator('#recipient-name').isVisible(), false);
    assert.equal((await text(recipient, '#recipient-context')).length, 120);
  }, { permissions: ['clipboard-read', 'clipboard-write'] }));

  await suite.test('5 — local link notice and manual copy fallback', () => scenario(browser, fileUrl, async (page) => {
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await click(page, '#personal-link summary');
    assert.equal(await page.locator('#local-link-note').isVisible(), true);
    await page.locator('#personal-name').fill('Клиент');
    await click(page, '#personal-form button[type=submit]');
    const url = new URL(await page.locator('#personal-url').inputValue());
    assert.equal(url.protocol, 'file:');
    assert.equal(url.searchParams.get('client'), 'Клиент');
    await click(page, '#copy-link');
    await page.getByText('Скопируйте выделенный текст вручную.', { exact: true }).waitFor();
    assert.equal(await active(page), 'personal-url');
  }));
}

test('JavaScript syntax', () => {
  const result = spawnSync(process.execPath, ['--check', join(root, 'script.js')]);
  assert.equal(result.status, 0, result.stderr.toString());
});

for (const executablePath of browserPaths.length ? browserPaths : [undefined]) {
  test(executablePath ? executablePath.split('/').pop() : 'Chromium', async (suite) => {
    const server = staticServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const browser = await chromium.launch({ executablePath });
      try {
        await tests(suite, browser, 'http://127.0.0.1:' + server.address().port + '/kp/');
      } finally {
        await browser.close();
      }
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
}

if (new Set(browserPaths).size > 1) {
  test('5 — copied static link opens in the other installed browser', async () => {
    const server = staticServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const url = 'http://127.0.0.1:' + server.address().port + '/kp/';
      const sender = await chromium.launch({ executablePath: browserPaths[0] });
      let copy;
      try {
        await scenario(sender, url, async (page) => {
          await click(page, '#personal-link summary');
          await page.locator('#personal-name').fill('Новый клиент');
          await click(page, '#personal-form button[type=submit]');
          await click(page, '#copy-link');
          await page.getByText('Ссылка скопирована.', { exact: true }).waitFor();
          copy = await page.evaluate(() => navigator.clipboard.readText());
        }, { permissions: ['clipboard-read', 'clipboard-write'] });
      } finally {
        await sender.close();
      }
      const recipient = await chromium.launch({ executablePath: browserPaths[1] });
      try {
        await scenario(recipient, copy, async (page) => {
          assert.equal(await text(page, '#recipient-name'), 'Для Новый клиент');
          assert.doesNotMatch(await draft(page), /Новый клиент/);
        });
      } finally {
        await recipient.close();
      }
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
}
