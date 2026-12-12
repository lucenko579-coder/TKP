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
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  if (setup) await setup(context, page);
  await page.goto(url);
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
    .replace('prices: { diagnostic: null, project: null, support: null },', 'prices: ' + JSON.stringify(prices) + ',');
  assert.notEqual(patched, script);
  return (context) => context.route('**/script.js', (route) =>
    route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: patched }));
}

async function tests(suite, browser, url) {
  await suite.test('1 — navigation, five tasks, focus and optional tariff', () => scenario(browser, url, async (page) => {
    assert.match(await draft(page), /Формат: хочу обсудить\nНаправления: хочу обсудить/);
    await click(page, 'nav a[href="#contact"]');
    assert.equal(await active(page), 'contact-title');
    await click(page, '.hero a[href="#services"]');
    assert.equal(await active(page), 'services-title');
    await click(page, '#services a[href="#tariff"]');
    assert.equal(await active(page), 'tariff-title');
    await click(page, '.hero a[href="#task"]');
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
    assert.equal(await active(page), 'tariff-title');
    assert.equal(await text(page, '#summary-format'), 'Формат обсудим на встрече');
    assert.equal(await text(page, '#summary-price'), 'Стоимость уточняется');
    assert.equal(await text(page, '#summary-directions'), 'Направления обсудим на встрече');
    await click(page, '#discuss-tariff');
    assert.equal(await active(page), 'contact-title');
    assert.match(await draft(page), /Формат: хочу обсудить/);
    await page.goto(url + '#tariff');
    assert.equal(new URL(page.url()).hash, '#tariff');
    assert.equal(await page.locator('#tariff-title').isVisible(), true);
  }));

  await suite.test('1 — tariff changes, prices and source precedence', () => scenario(browser, url, async (page) => {
    for (const [key, name] of [
      ['diagnostic', 'Диагностика финансов'],
      ['project', 'Отдельный проект'],
      ['support', 'Финансовый директор на аутсорсе'],
    ]) {
      await check(page, 'format', key);
      assert.equal(await text(page, '#summary-format'), name);
      assert.equal(await text(page, '#summary-price'), 'Стоимость уточняется индивидуально');
    }
    assert.equal(await page.getByText('Стоимость уточняется индивидуально', { exact: true }).count(), 4);
    await check(page, 'direction', 0);
    await check(page, 'direction', 1);
    await check(page, 'direction', 0);
    assert.equal(await text(page, '#summary-directions'), 'Прибыль и себестоимость');
    await check(page, 'task', 'profit');
    assert.equal(await page.locator('input[name="format"]:checked').inputValue(), 'support');
    assert.equal(await page.locator('input[name="direction"]:checked').inputValue(), '1');
    await click(page, '#discuss-tariff');
    assert.match(await draft(page), /Формат: Финансовый директор на аутсорсе\nНаправления: Прибыль и себестоимость/);
    await click(page, '[data-service="diagnostic"]');
    assert.match(await draft(page), /Формат: Диагностика финансов\nНаправления: хочу обсудить/);
    await click(page, 'nav a[href="#contact"]');
    assert.doesNotMatch(await draft(page), /Прибыль и себестоимость/);
    await page.reload();
    assert.match(await draft(page), /Формат: Диагностика финансов/);
    assert.equal(await text(page, '#summary-format'), 'Финансовый директор на аутсорсе');
    await click(page, '#discuss-tariff');
    assert.match(await draft(page), /Направления: Прибыль и себестоимость/);
    await click(page, '#clear-format');
    assert.match(await draft(page), /Формат: хочу обсудить\nНаправления: Прибыль и себестоимость/);
    assert.equal(await page.locator('input[name="format"]:checked').count(), 0);
  }));

  await suite.test('1 — approved price configuration, safe Telegram handoff and clipboard', () => scenario(browser, url, async (page, context) => {
    assert.match(await text(page, '.service:nth-child(1) .price'), /^от 35 000 ₽ разово$/);
    assert.match(await text(page, '.service:nth-child(2) .price'), /^от 82 000 ₽$/);
    assert.equal(await text(page, '.service:nth-child(3) .price'), 'Стоимость уточняется индивидуально');
    await check(page, 'format', 'diagnostic');
    await check(page, 'direction', 0);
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
      await page.evaluate(() => localStorage.setItem('other-app-v1', '[1]'));
      await page.locator('#contact-name').fill('Посетитель');
      await page.locator('#contact-task').fill('Изучить платежи');
      await page.locator('#message').fill('Ручные правки');
      await check(page, 'format', 'project');
      await click(page, '#discuss-tariff');
      assert.equal(await draft(page), 'Ручные правки');
      assert.match(await text(page, '#message-change'), /Данные изменились/);
      await click(page, '[data-service="diagnostic"]');
      await page.reload();
      assert.equal(await draft(page), 'Ручные правки');
      assert.equal(await page.locator('#contact-task').inputValue(), 'Изучить платежи');
      await click(page, '#refresh-message');
      assert.equal(await active(page), 'message');
      assert.match(await draft(page), /Формат: Диагностика финансов[\s\S]*Имя: Посетитель\nОписание задачи: Изучить платежи/);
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
    assert.equal(await text(page, '#progress'), 'Отвечено: 0 из 5');
    await click(page, '#compatibility a[href="#tariff"]');
    assert.equal(await active(page), 'tariff-title');
    for (const [index, value] of [1, 0, 0, 1, 0].entries()) {
      await check(page, 'question-' + index, value);
      assert.equal(await text(page, '#progress'), 'Отвечено: ' + (index + 1) + ' из 5');
      assert.equal(await page.locator('#compatibility-result').isVisible(), index === 4);
    }
    assert.deepEqual(await page.locator('#compatibility-result li').allTextContents(), [
      'На первой встрече определим, какие изменения вы готовы рассматривать и на какие показатели будете опираться при решении.',
      'До начала работы согласуем, какие данные нужны, кто получит к ним доступ и как будут защищены сведения о бизнесе.',
    ]);
    assert.match(await draft(page), /Хотелось бы обсудить: решения на основе данных, доступы и конфиденциальность/);
    assert.equal(await page.evaluate(() => document.activeElement.name), 'question-4');
    await page.reload();
    assert.equal(await text(page, '#progress'), 'Отвечено: 5 из 5');
    await page.locator('#message').fill('Свой вариант');
    await check(page, 'question-0', 0);
    await check(page, 'question-3', 0);
    assert.match(await text(page, '#compatibility-result'), /^Вы готовы перейти/);
    assert.equal(await draft(page), 'Свой вариант');
    assert.equal(await page.locator('#refresh-message').isVisible(), true);
    await click(page, '#refresh-message');
    assert.doesNotMatch(await draft(page), /Хотелось бы обсудить/);
    await click(page, '#compatibility a[href="#tariff"]');
    assert.equal(await active(page), 'tariff-title');
    page.once('dialog', (dialog) => dialog.accept());
    await click(page, '#reset');
    assert.equal(await text(page, '#progress'), 'Отвечено: 0 из 5');
    assert.equal(await page.locator('#compatibility-result').isVisible(), false);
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

  await suite.test('3 — calendar arithmetic, carried balances and shortfall', () => scenario(browser, url, async (page) => {
    for (const [index, values] of [
      ['Неделя 1', '500 000 ₽', '700 000 ₽', '900 000 ₽', '300 000 ₽'],
      ['Неделя 2', '300 000 ₽', '400 000 ₽', '800 000 ₽', '−100 000 ₽ · нехватка'],
      ['Неделя 3', '−100 000 ₽', '600 000 ₽', '300 000 ₽', '200 000 ₽'],
    ].entries()) {
      await check(page, 'week', index);
      assert.deepEqual((await page.locator('#calendar .calendar-value').allTextContents()).map(normalize), values);
      assert.match(await text(page, '#calendar-note'), index === 1 ? /нехватка 100 000 ₽/ : /остаток положительный/);
    }
  }));

  await suite.test('4 — standalone file, assets, local storage and section order', () => scenario(browser, fileUrl, async (page) => {
    const expected = ['', 'task', 'tariff', 'services', 'compatibility', 'calculator', 'calendar', 'work', 'contact'];
    assert.deepEqual(await page.locator('main > section').evaluateAll((sections) => sections.map((section) => section.id)), expected);
    assert.equal(await page.locator('h1').evaluate((element) => getComputedStyle(element).fontFamily.includes('Georgia')), true);
    assert.equal(await page.locator('#telegram-placeholder').isVisible(), true);
    await click(page, '.hero a[href="#task"]');
    await check(page, 'task', 'money');
    await page.reload();
    assert.match(await draft(page), /Сложно планировать платежи/);
    await click(page, '#choose-format');
    assert.equal(await active(page), 'tariff-title');
  }));

  await suite.test('4 — responsive widths, keyboard, semantic names, contrast and reduced motion', () => scenario(browser, url, async (page) => {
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
    const inputs = await page.locator('input,textarea').evaluateAll((elements) => elements.every((el) => el.labels.length));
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
    await check(page, 'week', 1);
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
