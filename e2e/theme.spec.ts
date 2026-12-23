import { expect, test } from '@playwright/test';

// Paleta «azul negro tipo GitHub» (ver src/styles.css).
const LIGHT = {
  bg: 'rgb(255, 255, 255)',
  text: 'rgb(31, 35, 40)',
  accent: '#0969da',
  themeColor: '#FFFFFF',
};
const DARK = {
  bg: 'rgb(0, 0, 0)',
  text: 'rgb(230, 237, 243)',
  accent: '#58a6ff',
  accentStrong: '#1f6feb',
  border: '#30363d',
  themeColor: '#000000',
};

async function readThemeColor(page: import('@playwright/test').Page, mode: 'light' | 'dark') {
  return page.evaluate((m) => {
    const meta = document.querySelector(
      `meta[name="theme-color"][media="(prefers-color-scheme: ${m})"]`,
    ) as HTMLMetaElement | null;
    return meta?.content ?? null;
  }, mode);
}

test.describe('Modo oscuro adaptativo (Safari 27.3 / prefers-color-scheme)', () => {
  test('en oscuro la interfaz usa la paleta azul negro y el CV sigue en papel claro', async ({ page }) => {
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
      return {
        accent: root.getPropertyValue('--dash-accent').trim(),
        accentStrong: root.getPropertyValue('--dash-accent-strong').trim(),
        dashBorder: root.getPropertyValue('--dash-border').trim(),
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
    expect(theme.bodyBackground).toBe(DARK.bg);
    expect(theme.bodyColor).toBe(DARK.text);
    expect(theme.cvBackground).toBe('rgb(255, 255, 255)');
    expect(theme.cvColorScheme).toBe('light only');
    expect(theme.backColor).toBe(DARK.text);
    expect(theme.headingColor).toBe(DARK.text);
    expect(theme.inputColor).toBe(DARK.text);
    expect(theme.accent).toBe(DARK.accent);
    expect(theme.accentStrong).toBe(DARK.accentStrong);
    expect(theme.dashBorder).toBe(DARK.border);
    expect(await readThemeColor(page, 'dark')).toBe(DARK.themeColor);
  });

  test('en claro usa la paleta azul claro y el CV sigue claro', async ({ page }) => {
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

    expect(theme.bodyBackground).toBe(LIGHT.bg);
    expect(theme.bodyColor).toBe(LIGHT.text);
    expect(theme.cvColorScheme).toBe('light only');
    expect(theme.backColor).toBe(LIGHT.text);
    expect(theme.accent).toBe(LIGHT.accent);
    expect(await readThemeColor(page, 'light')).toBe(LIGHT.themeColor);
  });

  test('en oscuro el login no tiene fondo animado ni degradado decorativo', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/login');
    await page.waitForSelector('app-grainient canvas', { state: 'attached' });

    const bg = await page.evaluate(() => ({
      body: getComputedStyle(document.body).backgroundColor,
      html: getComputedStyle(document.documentElement).backgroundColor,
      vignette: getComputedStyle(document.querySelector('.login__vignette') as HTMLElement).display,
      canvas: (document.querySelector('app-grainient canvas') as HTMLCanvasElement | null)?.style.display ?? null,
    }));

    expect(bg.body).toBe(DARK.bg);
    expect(bg.html).toBe(DARK.bg);
    expect(bg.vignette).toBe('none');
    // El canvas del shader existe pero oculto: no se dibuja ningún frame animado.
    expect(bg.canvas).toBe('none');
    expect(await readThemeColor(page, 'dark')).toBe(DARK.themeColor);
  });

  test('en claro el login conserva el fondo animado y el degradado', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/login');
    await page.waitForSelector('app-grainient canvas', { state: 'attached' });

    const bg = await page.evaluate(() => ({
      body: getComputedStyle(document.body).backgroundColor,
      vignette: getComputedStyle(document.querySelector('.login__vignette') as HTMLElement).display,
      canvas: (document.querySelector('app-grainient canvas') as HTMLCanvasElement | null)?.style.display ?? null,
    }));

    expect(bg.body).toBe(LIGHT.bg);
    expect(bg.vignette).not.toBe('none');
    expect(bg.canvas).toBe('block');
  });
});
