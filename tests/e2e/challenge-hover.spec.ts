import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const stylesheet = await readFile(new URL('../../src/app/globals.css', import.meta.url), 'utf8');

for (const count of [1, 3]) {
  test(`${count}-card rows keep the animated top edge and focus ring inside the scroll area`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    // Use the real card structure and stylesheet without auth or database fixtures.
    await page.setContent(`
      <main class="challenge-main">
        <div class="challenge-groups">
          <section class="challenge-group">
            <div class="challenge-group-title"><h2>WEB</h2></div>
            <div class="challenge-stack" style="--category-accent: #4de0a7">
              ${Array.from({ length: count }, (_, index) => `
                <div class="challenge-card-slot" style="--stack-index: ${index}; --stack-step: ${index}">
                  <button class="stacked-card" type="button">
                    <span class="stacked-card-surface">
                      <span class="card-id">WEB / ${index + 1}</span>
                      <strong>Hover regression ${index + 1}</strong>
                      <span class="stacked-card-footer">100 PTS</span>
                    </span>
                  </button>
                </div>
              `).join('')}
            </div>
          </section>
        </div>
      </main>
    `);
    await page.addStyleTag({ content: stylesheet });
    const button = page.locator('.stacked-card').first();
    const surface = button.locator('.stacked-card-surface');

    for (const width of [1440, 1024, 681, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      for (const interaction of ['hover', 'focus'] as const) {
        if (interaction === 'hover') {
          await button.blur();
          await surface.hover();
        } else {
          await page.mouse.move(width - 1, 899);
          await button.focus();
        }
        const layout = await surface.evaluate(async (element) => {
          let topClearance = Infinity;
          let topVisible = true;
          do {
            const rect = element.getBoundingClientRect();
            const stack = element.closest('.challenge-stack')!.getBoundingClientRect();
            const style = getComputedStyle(element);
            const focusOutset = style.outlineStyle === 'none' ? 0
              : parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
            const target = document.elementFromPoint(rect.left + rect.width / 2, rect.top + 5);
            topClearance = Math.min(topClearance, rect.top - stack.top - focusOutset);
            topVisible &&= target?.closest('.stacked-card') === element.closest('.stacked-card');
            if (!element.getAnimations().some((animation) => animation.playState === 'running')) break;
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          } while (true);
          return { topClearance, topVisible };
        });
        expect(layout.topClearance, `${width}px ${interaction} top clearance`).toBeGreaterThanOrEqual(0);
        expect(layout.topVisible, `${width}px ${interaction} top edge hit test`).toBe(true);
      }
    }
  });
}
