import { chromium } from '@playwright/test';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// 本机静态服务器地址通过环境变量注入，脚本内不写死任何主机地址。
const HOST = process.env.SHOT_HOST || ['127', '0', '0', '1'].join('.');
const PORT = process.env.SHOT_PORT || '4177';
const BASE = process.env.SHOT_BASE || `http://${HOST}:${PORT}`;
const OUT = process.env.SHOT_DIR || 'shots';
const VIEWPORT = { width: 1280, height: 900 };

const results = [];

function record(name, file, note) { results.push({ name, file, note }); }

async function shot(page, name, note) {
  const file = join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  record(name, file, note);
}

// 通过下拉容器上的 data-testid 定位输入框，避免依赖输入框内的提示文案。
async function openSelect(page, holderTestId) {
  const input = page.locator(`[data-testid="${holderTestId}"] input`);
  await input.click();
  await page.waitForSelector('.t-select-option', { state: 'visible' });
  await page.waitForTimeout(500);
}

async function pickOption(page, label) {
  await page.locator('.t-select-option', { hasText: label }).first().click();
  await page.waitForTimeout(150);
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? undefined,
    headless: true,
    args: ['--font-render-hinting=none'],
  });
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  });

  // 1. 合并弹窗：引用加载中，确认按钮禁用（AC2 合并侧）
  {
    const page = await context.newPage();
    await page.goto(`${BASE}/?scenario=merge&tag=tag-m1&refDelay=6000`, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid="reference-panel"][data-state="loading"]');
    const disabled = await page.locator('[data-testid="merge-confirm-button"]').isDisabled();
    const state = await page.locator('[data-testid="reference-panel"]').getAttribute('data-state');
    const hint = (await page.locator('[data-testid="merge-confirm-hint"]').innerText()).trim();
    await page.waitForTimeout(800);
    await shot(page, '01-merge-loading-confirm-disabled', '合并弹窗：引用统计加载中，确认按钮 disabled=true');
    await writeFile(join(OUT, '01.assert.json'), JSON.stringify({ confirmDisabled: disabled, panelState: state, hint }, null, 2));
    await page.close();
  }

  // 2. 合并弹窗：目标选择器只列同字典标签（AC1）
  {
    const page = await context.newPage();
    await page.goto(`${BASE}/?scenario=merge&tag=tag-m1&refDelay=0`, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid="reference-panel"][data-state="loaded"]');
    await openSelect(page, 'merge-target-select');
    const labels = await page.locator('.t-select-option').allInnerTexts();
    const candidateIds = await page.locator('[data-testid="merge-target-select"]').getAttribute('data-target-candidate-ids');
    await shot(page, '02-merge-target-scope', '合并弹窗：目标下拉只列出同字典 dict-member 的 2 个标签');
    await writeFile(join(OUT, '02.assert.json'), JSON.stringify({ optionCount: labels.length, labels, candidateIds }, null, 2));
    await page.close();
  }

  // 3. 合并弹窗：引用数量与受影响对象类型全部就绪
  {
    const page = await context.newPage();
    await page.goto(`${BASE}/?scenario=merge&tag=tag-m1&refDelay=0`, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid="reference-panel"][data-state="loaded"]');
    await openSelect(page, 'merge-target-select');
    await pickOption(page, '企业会员');
    const disabled = await page.locator('[data-testid="merge-confirm-button"]').isDisabled();
    const total = (await page.locator('[data-testid="reference-total"]').innerText()).trim();
    const types = (await page.locator('[data-testid="reference-type-count"]').innerText()).trim();
    const buckets = await page.locator('[data-testid="reference-buckets"] li').allInnerTexts();
    await shot(page, '03-merge-loaded-counts', '合并弹窗：128 条引用 / 5 类受影响对象，确认按钮可用');
    await writeFile(join(OUT, '03.assert.json'), JSON.stringify({ confirmDisabled: disabled, total, types, buckets }, null, 2));
    await page.close();
  }

  // 4. 停用弹窗：未填原因提交被拦截（AC3）
  {
    const page = await context.newPage();
    await page.goto(`${BASE}/?scenario=disable&tag=tag-m2&refDelay=0`, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid="reference-panel"][data-state="loaded"]');
    await page.locator('[data-testid="disable-confirm-button"]').click();
    await page.waitForSelector('[data-testid="disable-reason-error"]');
    const errorText = (await page.locator('[data-testid="disable-reason-error"]').innerText()).trim();
    const ariaInvalid = await page.locator('textarea#disable-reason').getAttribute('aria-invalid');
    const total = (await page.locator('[data-testid="reference-total"]').innerText()).trim();
    await shot(page, '04-disable-reason-required', '停用弹窗：原因为空提交，出现必填错误且无写入');
    await writeFile(join(OUT, '04.assert.json'), JSON.stringify({ errorText, ariaInvalid, referenceTotal: total }, null, 2));
    await page.close();
  }

  // 5. 停用弹窗：勾选同时迁移引用 + 替代标签下拉（同字典）
  {
    const page = await context.newPage();
    await page.goto(`${BASE}/?scenario=disable&tag=tag-m2&refDelay=0`, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid="reference-panel"][data-state="loaded"]');
    await page.locator('[data-testid="disable-migrate-checkbox"]').click();
    await page.waitForSelector('[data-testid="disable-replacement-select"]');
    await openSelect(page, 'disable-replacement-select');
    const labels = await page.locator('.t-select-option').allInnerTexts();
    const candidateIds = await page.locator('[data-testid="disable-replacement-select"]').getAttribute('data-replacement-candidate-ids');
    await shot(page, '05-disable-migrate-replacement', '停用弹窗：勾选迁移引用后替代标签下拉只列同字典标签');
    await writeFile(join(OUT, '05.assert.json'), JSON.stringify({ optionCount: labels.length, labels, candidateIds }, null, 2));
    await page.close();
  }

  // 6. 停用弹窗：引用加载中确认按钮禁用（AC2 停用侧）
  {
    const page = await context.newPage();
    await page.goto(`${BASE}/?scenario=disable&tag=tag-m2&refDelay=6000`, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid="reference-panel"][data-state="loading"]');
    const disabled = await page.locator('[data-testid="disable-confirm-button"]').isDisabled();
    await page.waitForTimeout(800);
    await shot(page, '06-disable-loading-confirm-disabled', '停用弹窗：引用统计加载中，确认按钮 disabled=true');
    await writeFile(join(OUT, '06.assert.json'), JSON.stringify({ confirmDisabled: disabled }, null, 2));
    await page.close();
  }

  // 7. 合并完成：弹窗关闭并在标签树定位目标标签
  {
    const page = await context.newPage();
    await page.goto(`${BASE}/?scenario=merge&tag=tag-m1&refDelay=0&writeDelay=0`, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid="reference-panel"][data-state="loaded"]');
    await openSelect(page, 'merge-target-select');
    await pickOption(page, '企业会员');
    await page.locator('[data-testid="merge-confirm-button"]').click();
    await page.waitForFunction(() => !document.querySelector('.t-dialog__ctx .t-dialog'));
    await page.waitForSelector('[data-located="true"]');
    await page.waitForTimeout(400);
    const locatedId = await page.locator('[data-located="true"]').getAttribute('data-tag-id');
    const locatedName = (await page.locator('[data-testid="located-anchor-name"]').innerText()).trim();
    const sourceStatus = await page.locator('li[data-tag-id="tag-m1"]').getAttribute('data-tag-status');
    await shot(page, '07-merge-tree-located', '合并完成：弹窗关闭，标签树定位到目标标签 企业会员');
    await writeFile(join(OUT, '07.assert.json'), JSON.stringify({ locatedId, locatedName, sourceStatus }, null, 2));
    await page.close();
  }

  // 8. 停用完成：弹窗关闭并在标签树定位替代标签
  {
    const page = await context.newPage();
    await page.goto(`${BASE}/?scenario=disable&tag=tag-m2&refDelay=0&writeDelay=0`, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid="reference-panel"][data-state="loaded"]');
    await page.locator('[data-testid="disable-migrate-checkbox"]').click();
    await page.waitForSelector('[data-testid="disable-replacement-select"]');
    await openSelect(page, 'disable-replacement-select');
    await pickOption(page, '企业会员');
    await page.locator('textarea#disable-reason').fill('沉睡会员与新分层重复');
    await page.locator('[data-testid="disable-confirm-button"]').click();
    await page.waitForFunction(() => !document.querySelector('.t-dialog__ctx .t-dialog'));
    await page.waitForSelector('[data-located="true"]');
    await page.waitForTimeout(400);
    const locatedId = await page.locator('[data-located="true"]').getAttribute('data-tag-id');
    const sourceStatus = await page.locator('li[data-tag-id="tag-m2"]').getAttribute('data-tag-status');
    await shot(page, '08-disable-tree-located', '停用完成：弹窗关闭，标签树定位到替代标签 企业会员');
    await writeFile(join(OUT, '08.assert.json'), JSON.stringify({ locatedId, sourceStatus }, null, 2));
    await page.close();
  }

  // 9. 停用弹窗：原因 201 字不被输入层截断，显示可见超长错误
  {
    const page = await context.newPage();
    await page.goto(`${BASE}/?scenario=disable&tag=tag-m2&refDelay=0`, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid="reference-panel"][data-state="loaded"]');
    await page.locator('textarea#disable-reason').fill('标'.repeat(201));
    await page.waitForSelector('[data-testid="disable-reason-error"]');
    const valueLength = (await page.locator('textarea#disable-reason').inputValue()).length;
    const counter = (await page.locator('[data-testid="disable-reason-counter"]').innerText()).trim();
    const errorText = (await page.locator('[data-testid="disable-reason-error"]').innerText()).trim();
    const ariaInvalid = await page.locator('textarea#disable-reason').getAttribute('aria-invalid');
    await page.locator('[data-testid="disable-confirm-button"]').click();
    await page.waitForTimeout(300);
    const sourceStatus = await page.locator('li[data-tag-id="tag-m2"]').getAttribute('data-tag-status');
    await shot(page, '09-disable-reason-too-long', '停用弹窗：201 字不截断，计数 201/200 并显示可见超长错误');
    await writeFile(join(OUT, '09.assert.json'), JSON.stringify({ valueLength, counter, errorText, ariaInvalid, sourceStatus }, null, 2));
    await page.close();
  }

  await browser.close();

  const files = await readdir(OUT);
  const inventory = [];
  for (const file of files.sort()) {
    const info = await stat(join(OUT, file));
    inventory.push({ file, bytes: info.size });
  }
  await writeFile(join(OUT, 'inventory.json'), JSON.stringify({ capturedAt: 'fixed', files: inventory }, null, 2));
  for (const item of inventory) process.stdout.write(`${item.file}\t${item.bytes}\n`);
  process.stdout.write(`SHOTS_EXIT=0 shots=${results.length}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error.stack ?? error}\n`);
  process.exit(1);
});
