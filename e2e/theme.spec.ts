import { expect, test } from '@playwright/test';

test.describe('Modo oscuro adaptativo (Safari 27.3 / prefers-color-scheme)', () => {
  test('en oscuro la interfaz usa la paleta oscura y el CV sigue en papel claro', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/e2e/cv-layout?e2e=layout');
    await page.waitForSelector('.cv-doc');

    const theme = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      const body = getComputedStyle(document.body);
      const doc = document.querySelector('.cv-doc') as HTMLElement;
      const back = document.querySelector('.cv-preview__back') as HTMLElement;
      const input = document.querySelector('.cv-preview__input') as HTMLElement;
      const heading = document.querySelector('.cv-preview__heading') as HTMLElement;
      const rootVars = getComputedStyle(document.documentElement);
      return {
        accent: rootVars.getPropertyValue('--dash-accent').trim(),
        champagne: rootVars.getPropertyValue('--champagne').trim(),
        dashBorder: rootVars.getPropertyValue('--dash-border').trim(),
        rootColorScheme: root.colorScheme,
        bodyBackground: body.backgroundColor,
        bodyColor: body.color,
        cvBackground: getComputedStyle(doc).backgroundColor,
        cvColorScheme: getComputedStyle(doc).colorScheme,
        backColor: getComputedStyle(back).color,
        inputColor: getComputedStyle(input).color,
        headingColor: getComputedStyle(heading).color,
      };
    });

    expect(theme.rootColorScheme).toContain('dark');
    expect(theme.bodyBackground).toBe('rgb(26, 29, 36)');
    expect(theme.bodyColor).toBe('rgb(235, 231, 223)');
    expect(theme.cvBackground).toBe('rgb(255, 255, 255)');
    expect(theme.cvColorScheme).toBe('light only');
    expect(theme.backColor).toBe('rgb(235, 231, 223)');
    expect(theme.headingColor).toBe('rgb(235, 231, 223)');
    expect(theme.inputColor).toBe('rgb(235, 231, 223)');
    // Acento sobrio en pizarra: sin dorado, naranja ni marrón.
    expect(theme.accent).toBe('#b8c0cc');
    expect(theme.champagne).toBe('#8c96a6');
    expect(theme.dashBorder).toBe('rgba(184, 192, 204, 0.32)');
  });

  test('en claro conserva la paleta original y el CV sigue claro', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/e2e/cv-layout?e2e=layout');
    await page.waitForSelector('.cv-doc');

    const theme = await page.evaluate(() => {
      const body = getComputedStyle(document.body);
      const doc = document.querySelector('.cv-doc') as HTMLElement;
      const back = document.querySelector('.cv-preview__back') as HTMLElement;
      return {
        accent: getComputedStyle(document.documentElement).getPropertyValue('--dash-accent').trim(),
        bodyBackground: body.backgroundColor,
        bodyColor: body.color,
        cvColorScheme: getComputedStyle(doc).colorScheme,
        backColor: getComputedStyle(back).color,
      };
    });

    expect(theme.bodyBackground).toBe('rgb(250, 247, 242)');
    expect(theme.bodyColor).toBe('rgb(42, 33, 24)');
    expect(theme.cvColorScheme).toBe('light only');
    expect(theme.backColor).toBe('rgb(42, 33, 24)');
    expect(theme.accent).toBe('#8a6b3a');
  });
});
