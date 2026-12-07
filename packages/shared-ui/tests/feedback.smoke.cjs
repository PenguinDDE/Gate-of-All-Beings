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

      // 1. Toast XSS safety, roles, error close button & duration:0 persistence
      await page.evaluate(() => {
        window.__xss = false;
        window.IridescentlyFeedback.toast('<img src=x onerror="window.__xss=true">', { tone: 'error', duration: 200 });
        window.IridescentlyFeedback.toast('已保存', { tone: 'success', duration: 200 });
        window.IridescentlyFeedback.toast('常驻提示', { tone: 'info', duration: 0 });
      });
      assert.equal(await page.evaluate(() => window.__xss), false);
      assert.equal(await page.locator('.qc-toast--error[role="alert"]').count(), 1);
      assert.equal(await page.locator('.qc-toast--error .qc-toast__close').count(), 1);
      assert.equal(await page.locator('.qc-toast--success[role="status"]').count(), 1);
      await page.waitForTimeout(300);
      // Only the duration:0 persistent toast remains until manually closed
      assert.equal(await page.locator('.qc-toast').count(), 1);
      await page.locator('.qc-toast .qc-toast__close').click();
      assert.equal(await page.locator('.qc-toast').count(), 0);

      // 2. Confirm dialog: ARIA, Escape -> false + focus restore, padding click does NOT close, >= 44px buttons
      await page.locator('#btnConfirm').focus();
      const cancelPromise = page.evaluate(() => window.IridescentlyFeedback.confirmDialog({
        title: '删除确认',
        message: '确定删除？',
        confirmText: '删除',
        danger: true,
      }));
      const dlg = page.locator('dialog.qc-dialog[open]');
      await dlg.waitFor();
      assert.equal(await dlg.getAttribute('aria-labelledby'), 'qc-dialog-title');
      assert.equal(await dlg.getAttribute('aria-describedby'), 'qc-dialog-body');
      // Click inside dialog padding (top-left + 4px) must NOT dismiss the dialog
      const box = await dlg.boundingBox();
      await page.mouse.click(box.x + 4, box.y + 4);
      assert.equal(await dlg.count(), 1);
      const btnHeights = await page.evaluate(() =>
        [...document.querySelectorAll('.qc-dialog__btn')].map((el) => el.getBoundingClientRect().height)
      );
      assert(btnHeights.every((h) => h >= 44), `Dialog buttons must be >=44px, got ${btnHeights}`);
      await page.keyboard.press('Escape');
      assert.equal(await cancelPromise, false);
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'btnConfirm');

      // 3. Zero-delay back-to-back confirmDialog -> promptDialog chain (regression test for close race)
      const chainPromise = page.evaluate(async () => {
        const ok = await window.IridescentlyFeedback.confirmDialog('第一步确认');
        if (!ok) return { ok, val: 'aborted' };
        const val = await window.IridescentlyFeedback.promptDialog({
          title: '第二步输入',
          message: '请输入内容',
          defaultValue: 'chain-ok',
        });
        return { ok, val };
      });
      await dlg.waitFor();
      await page.locator('dialog.qc-dialog [data-role="confirm"]').click();
      await page.locator('dialog.qc-dialog[open] .qc-dialog__input').waitFor();
      assert.equal(await page.locator('label.qc-dialog__label[for="qc-dialog-input"]').count(), 1);
      await page.locator('dialog.qc-dialog [data-role="confirm"]').click();
      assert.deepEqual(await chainPromise, { ok: true, val: 'chain-ok' });

      // 4. Prompt dialog: Escape -> null, Submit -> value, DOM input cleared on close
      const promptCancel = page.evaluate(() => window.IridescentlyFeedback.promptDialog({
        title: '输入',
        message: '请输入',
        defaultValue: 'secret-val',
      }));
      await dlg.waitFor();
      await page.keyboard.press('Escape');
      assert.equal(await promptCancel, null);
      assert.equal(await page.locator('dialog.qc-dialog .qc-dialog__input').inputValue(), '');

      const promptOk = page.evaluate(() => window.IridescentlyFeedback.promptDialog({
        title: '输入',
        message: '请输入',
        defaultValue: '6',
      }));
      await dlg.waitFor();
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
