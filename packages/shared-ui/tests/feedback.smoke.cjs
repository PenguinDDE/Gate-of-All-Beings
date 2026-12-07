const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '../../..');
const migratedFiles = [
  'apps/huiguan/admin.html',
  'apps/huiguan/char.html',
  'apps/huiguan/gallery.html',
  'apps/huiguan-lab/web/static/admin.js',
];

for (const rel of migratedFiles) {
  const src = fs.readFileSync(path.join(root, rel), 'utf8');
  const match = src.match(/\b(alert|confirm|prompt)\s*\(/);
  assert.equal(match, null, `${rel} still contains native dialog call: ${match && match[0]}`);
}

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/feedback.css">
</head>
<body>
<button id="btnToast" type="button">toast</button>
<button id="btnConfirm" type="button">confirm</button>
<button id="btnPrompt" type="button">prompt</button>
<script src="/feedback.js"></script>
</body>
</html>`;

const server = http.createServer((req, res) => {
  if (req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  if (req.url === '/feedback.css') {
    res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(root, 'packages/shared-ui/feedback.css')));
  }
  if (req.url === '/feedback.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(root, 'packages/shared-ui/feedback.js')));
  }
  res.writeHead(404).end();
});

(async () => {
  let browser;
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const launchOpts = { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] };
    if (process.env.CHROMIUM_EXECUTABLE) launchOpts.executablePath = process.env.CHROMIUM_EXECUTABLE;
    browser = await chromium.launch(launchOpts);

    for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const context = await browser.newContext({ viewport: vp, locale: 'zh-CN' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(base + '/');

      // 1. Toast XSS safety & roles
      await page.evaluate(() => {
        window.__xss = false;
        window.IridescentlyFeedback.toast('<img src=x onerror="window.__xss=true">', { tone: 'error', duration: 200 });
        window.IridescentlyFeedback.toast('已保存', { tone: 'success', duration: 200 });
      });
      assert.equal(await page.evaluate(() => window.__xss), false);
      assert.equal(await page.locator('.qc-toast--error[role="alert"]').count(), 1);
      assert.equal(await page.locator('.qc-toast--success[role="status"]').count(), 1);
      await page.waitForTimeout(300);
      assert.equal(await page.locator('.qc-toast').count(), 0);

      // 2. Confirm dialog: Escape -> false + focus restore, Confirm -> true, >= 44px buttons
      await page.locator('#btnConfirm').focus();
      const cancelPromise = page.evaluate(() => window.IridescentlyFeedback.confirmDialog({
        title: '删除确认',
        message: '确定删除？',
        confirmText: '删除',
        danger: true,
      }));
      await page.locator('dialog.qc-dialog[open]').waitFor();
      const btnHeights = await page.evaluate(() =>
        [...document.querySelectorAll('.qc-dialog__btn')].map((el) => el.getBoundingClientRect().height)
      );
      assert(btnHeights.every((h) => h >= 44), `Dialog buttons must be >=44px, got ${btnHeights}`);
      await page.keyboard.press('Escape');
      assert.equal(await cancelPromise, false);
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'btnConfirm');

      const okPromise = page.evaluate(() => window.IridescentlyFeedback.confirmDialog('继续？'));
      await page.locator('dialog.qc-dialog[open]').waitFor();
      await page.locator('dialog.qc-dialog [data-role="confirm"]').click();
      assert.equal(await okPromise, true);

      // 3. Prompt dialog: Escape -> null, Submit -> value, DOM input cleared on close
      const promptCancel = page.evaluate(() => window.IridescentlyFeedback.promptDialog({
        title: '输入',
        message: '请输入',
        defaultValue: 'secret-val',
      }));
      await page.locator('dialog.qc-dialog[open]').waitFor();
      await page.keyboard.press('Escape');
      assert.equal(await promptCancel, null);
      assert.equal(await page.locator('dialog.qc-dialog .qc-dialog__input').inputValue(), '');

      const promptOk = page.evaluate(() => window.IridescentlyFeedback.promptDialog({
        title: '输入',
        message: '请输入',
        defaultValue: '6',
      }));
      await page.locator('dialog.qc-dialog[open]').waitFor();
      await page.locator('dialog.qc-dialog .qc-dialog__input').fill('12');
      await page.locator('dialog.qc-dialog [data-role="confirm"]').click();
      assert.equal(await promptOk, '12');
      assert.equal(await page.locator('dialog.qc-dialog .qc-dialog__input').inputValue(), '');
      assert.equal(errors.length, 0, `Unexpected page errors: ${errors.join('; ')}`);
      await context.close();
    }

    console.log('PASS shared-ui feedback smoke (1440x900 & 390x844 + 4 migrated files static check)');
  } finally {
    await browser?.close();
    server.close();
  }
})();
