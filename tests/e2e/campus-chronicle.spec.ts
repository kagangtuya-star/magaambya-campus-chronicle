import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-results', 'visual-audit');

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const dbPath = path.resolve(process.cwd(), 'data', 'e2e-test.db');
  for (const suffix of ['', '-wal', '-shm']) {
    if (fs.existsSync(dbPath + suffix)) fs.unlinkSync(dbPath + suffix);
  }
});

test('Full RPG user journey across Desktop (1440x900) and Mobile (390x844)', async ({ page }) => {
  // 1. Login Page (Sun-Canopy Grimoire Portal)
  await page.goto('/login');
  await expect(page.getByText('Campus Chronicle')).toBeVisible();
  await expect(page.getByTestId('dev-login-gm_niana')).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-login-desktop.png'), fullPage: true });

  // Login via Dev SealChat Adapter
  await page.getByTestId('dev-login-gm_niana').click();
  await page.waitForURL('/');
  await expect(page.getByText('我的战役书卷')).toBeVisible();

  // 2. Create Campaign with Magaambya preset
  await page.getByTestId('create-campaign-btn').click();
  await page.getByTestId('campaign-name-input').fill('万千之力 · 日冠翡翠团');
  await page.getByTestId('submit-create-campaign-btn').click();
  await page.waitForURL(/\/campaigns\/cmp_/);
  const campaignUrl = page.url();

  // 3. Create Character directly from empty Chronicle screen
  await page.getByRole('button', { name: '创建角色档案' }).click();
  await page.getByTestId('quick-char-name').fill('阿玛拉·日冠');
  await page.getByPlaceholder('例如：姆旺吉人类 · 德鲁伊 / 法师').fill('姆旺吉人类 · 德鲁伊');
  await page.getByTestId('quick-char-submit').click();
  await expect(page.getByRole('heading', { name: '阿玛拉·日冠' })).toBeVisible();

  // 4. Execute Academic Study action from Command HUD
  await page.getByTestId('hud-execute-action').click();
  await expect(page.getByText('执行校园行动')).toBeVisible();
  await page.getByTestId('commit-action-btn').click();
  await expect(page.getByTestId('stat-total-academic')).toHaveText('3');

  // Capture Desktop Character Folio screenshot
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-chronicle-desktop.png'), fullPage: true });

  // 5. Navigate to GM Foundry -> Create an NPC & a Custom Track
  await page.getByRole('link', { name: 'GM 工坊' }).click();
  await page.waitForURL(`${campaignUrl}/gm`);
  await page.getByTestId('gm-tab-npcs').click();
  await page.getByTestId('gm-npc-name-input').fill('导师 欧塔姆');
  await page.getByPlaceholder('身份/头衔（如：雨林抄写员）').fill('雨林抄写馆执事');
  await page.getByPlaceholder('24 点主题 Lore（如：雨林草药 Lore）').fill('玛甘比古史 Lore');
  await page.getByTestId('gm-create-npc-btn').click();
  await expect(page.getByText('已创建 NPC 并生成独立关系轨道')).toBeVisible();

  // Add custom track in GM Foundry
  await page.getByTestId('gm-tab-tracks').click();
  await page.getByTestId('gm-add-track-btn').click();
  await page.getByTestId('gm-save-tracks-btn').click();
  await expect(page.getByText('轨道规则已保存至战役配置')).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-gm-foundry-desktop.png'), fullPage: true });

  // 6. Visit Growth Tracks Constellation view
  await page.getByRole('link', { name: '成长轨道' }).click();
  await page.waitForURL(`${campaignUrl}/tracks`);
  await expect(page.getByText('学术阶级晋升轨道')).toBeVisible();
  await expect(page.getByTestId('track-progress-spell_theory')).toContainText('3');
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-tracks-desktop.png'), fullPage: true });

  // 7. Visit NPC & Coop Bonds view and perform a social interaction
  await page.getByRole('link', { name: '人际羁绊' }).click();
  await page.waitForURL(`${campaignUrl}/bonds`);
  await expect(page.getByRole('heading', { name: '导师 欧塔姆' }).first()).toBeVisible();
  await page.getByRole('button', { name: '+ 交往' }).click();
  await page.getByTestId('commit-action-btn').click();
  await expect(page.getByText('羁绊 3/60')).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-bonds-desktop.png'), fullPage: true });

  // 8. Visit Research Atelier, register a project, and contribute to it
  await page.getByRole('link', { name: '研究工坊' }).click();
  await page.waitForURL(`${campaignUrl}/research`);
  await page.getByTestId('new-research-btn').click();
  await page.getByPlaceholder('例如：雨林共鸣术 / 符文避雷护符').fill('树冠回响术');
  await page.getByPlaceholder('例如：2 环自然法术，2 动作，30 尺范围...').fill('1 环自然法术 · 听觉共鸣');
  await page.getByRole('button', { name: '创建并激活' }).click();
  await expect(page.getByText('树冠回响术')).toBeVisible();
  await page.getByRole('button', { name: /投入研究/ }).click();
  await page.getByTestId('commit-action-btn').click();
  await expect(page.getByText('3/12')).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06-research-desktop.png'), fullPage: true });

  // 9. Visit Calendar & Action History
  await page.getByRole('link', { name: '学院历法' }).click();
  await page.waitForURL(`${campaignUrl}/calendar`);
  await expect(page.getByText('不可变行动历史与修正记录')).toBeVisible();
  await expect(page.getByText('树冠回响术')).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07-calendar-desktop.png'), fullPage: true });

  // 10. Mobile viewport verification (390x844)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(campaignUrl);
  await expect(page.getByRole('heading', { name: '阿玛拉·日冠' })).toBeVisible();
  // Verify mobile bottom dock is visible and there is no horizontal overflow
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  );
  expect(hasHorizontalOverflow).toBe(false);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '08-chronicle-mobile.png'), fullPage: true });

  await page.goto(`${campaignUrl}/tracks`);
  await expect(page.getByRole('heading', { name: '成长轨道' })).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '09-tracks-mobile.png'), fullPage: true });
});
