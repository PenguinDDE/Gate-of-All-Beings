// Browser acceptance test; run only against the loopback test_fan_review.SEED fixture.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const origin = process.argv[2];
  assert.match(origin, /^http:\/\/127\.0\.0\.1:[0-9]+$/);
  const browser = await chromium.launch({ headless: true });
  try {
    async function session(username, viewport) {
      const page = await browser.newPage({ viewport });
      if (username) {
        const login = await page.request.post(origin + '/api/auth', {
          data: { username, password: 'test-password-123' },
        });
        assert.ok(login.ok());
      }
      return page;
    }
    const author = await session('author_user');
    const code = 'PUBLIC-BROWSER', name = '公审浏览器样本';
    for (const [path, data] of [
      ['/api/save-character', { code, data: { code, name, story: '<b>正文</b>', species: '鱼妖' },
        html: '<!doctype html><html><head><title>测试 | 人设表</title></head><body><div class="page"><div class="header"><button id="saveImgBtn">保存为图片</button></div><div class="hero">正文</div></div></body></html>' }],
      ['/api/fan/publish', { character_codes: [code] }],
    ]) {
      const response = await author.request.post(origin + path, { data });
      assert.ok(response.ok(), await response.text());
    }
    const [staff, reader, guest] = await Promise.all([
      session('reviewer_user', { width: 1280, height: 900 }),
      session('applicant_user', { width: 390, height: 844 }),
      session(null),
    ]);
    await Promise.all([author, staff, reader, guest].map(page => page.goto(origin + '/fan.html')));
    await author.getByText(name, { exact: true }).first().waitFor();
    assert.equal(await author.getByRole('button', { name: '送公审', exact: true }).count(), 0);
    assert.equal(await guest.locator('#publicReviewDesk').isVisible(), false);
    assert.equal(await reader.locator('#reviewDesk').isVisible(), false);
    await reader.locator('#publicReviewDesk > summary').click();
    await reader.getByText('目前没有开放公审的设表。').waitFor();
    const inQueue = staff.locator('[data-review]').filter({ hasText: name });
    await inQueue.getByRole('button', { name: '送公审', exact: true }).click();
    await staff.getByRole('button', { name: '确认送公审', exact: true }).click();
    await inQueue.getByRole('button', { name: '结束公审', exact: true }).waitFor();
    await reader.getByRole('button', { name: '刷新公审', exact: true }).click();
    const card = reader.locator('[data-public-round]').filter({ hasText: name });
    await card.locator('summary').click();
    assert.match(await card.locator('.public-review-field').last().textContent(), /<b>正文<\/b>/);
    const vote = card.getByRole('button', { name: '建议修改', exact: true });
    await vote.click();
    await card.locator('[data-public-vote="revise"][aria-pressed="true"]').waitFor();
    await staff.getByRole('button', { name: '刷新待审', exact: true }).click();
    await inQueue.getByText('公审参考：0 票建议通过 · 1 票建议修改', { exact: true }).waitFor();
    await inQueue.getByRole('button', { name: '结束公审', exact: true }).click();
    await staff.getByRole('button', { name: '确认结束', exact: true }).click();
    await inQueue.getByRole('button', { name: '送公审', exact: true }).waitFor();
    await reader.getByRole('button', { name: '刷新公审', exact: true }).click();
    await reader.getByText('目前没有开放公审的设表。').waitFor();
    assert.equal(await inQueue.count(), 1, 'closing public review keeps the normal review pending');
    console.log('PASS staff referral, mobile Account vote, tally, closure, and visitor isolation');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
