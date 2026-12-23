import { expect, test, type Page } from '@playwright/test';

const INTERACTIVE = 'input, textarea, select, button, a[href], [cdkDragHandle]';

/**
 * Recorre el scroll de la zona de campos en pasos y, en cada posición, comprueba que
 * cada control visible en su zona reciba el punto central de su parte visible
 * (elementFromPoint). Si el pie tapa un campo, `hit` apunta al pie y el control aparece
 * como bloqueado. También verifica que el pie no se superponga con la zona de campos.
 */
async function auditPreviewOverlap(page: Page) {
  return page.evaluate(
    ({ interactive }) => {
      const fields = document.querySelector('.cv-preview__fields') as HTMLElement;
      const footer = document.querySelector('.cv-preview__footer') as HTMLElement;
      const maxScroll = fields.scrollHeight - fields.clientHeight;
      const blocked = new Map<string, string>();
      const controls = [...document.querySelectorAll<HTMLElement>('.cv-preview__forms ' + interactive)].filter(
        (el) => !el.hasAttribute('disabled'),
      );

      const steps = new Set<number>();
      for (let y = 0; y <= maxScroll; y += 30) steps.add(Math.round(y));
      steps.add(Math.round(maxScroll));

      for (const y of steps) {
        fields.scrollTop = y;
        for (const el of controls) {
          const zone = (el.closest('.cv-preview__footer') ? footer : fields).getBoundingClientRect();
          const r = el.getBoundingClientRect();
          const left = Math.max(r.left, zone.left);
          const right = Math.min(r.right, zone.right);
          const top = Math.max(r.top, zone.top);
          const bottom = Math.min(r.bottom, zone.bottom);
          if (right - left < 4 || bottom - top < 4) continue; // fuera de la zona visible
          const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2) as HTMLElement | null;
          if (!hit || (!el.contains(hit) && !hit.contains(el))) {
            const label = el.id || el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 30) || el.tagName;
            const coveredBy = hit?.closest('.cv-preview__footer') ? 'footer' : (hit?.tagName ?? 'null');
            blocked.set(`${el.tagName}:${label}`, `scrollTop=${y} cubierto por ${coveredBy}`);
          }
        }
      }
      fields.scrollTop = 0;

      const f = fields.getBoundingClientRect();
      const p = footer.getBoundingClientRect();
      return {
        maxScroll,
        controlCount: controls.length,
        footerOverlapsFields: p.top < f.bottom - 1,
        footerHeight: p.height,
        blocked: [...blocked.entries()].map(([k, v]) => `${k} -> ${v}`),
      };
    },
    { interactive: INTERACTIVE },
  );
}

test.describe('Pie de la vista previa no tapa campos del panel derecho', () => {
  test('escritorio claro: ningún control del panel queda tapado al hacer scroll', async ({ page }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/e2e/cv-layout?e2e=layout');
    await page.waitForSelector('.cv-preview__footer');

    const result = await auditPreviewOverlap(page);
    expect(result.maxScroll, 'la zona de campos debe ser scrollable en escritorio').toBeGreaterThan(0);
    expect(result.footerOverlapsFields, JSON.stringify(result)).toBe(false);
    expect(result.blocked, JSON.stringify(result, null, 2)).toEqual([]);
  });

  test('escritorio oscuro: ningún control del panel queda tapado al hacer scroll', async ({ page }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/e2e/cv-layout?e2e=layout');
    await page.waitForSelector('.cv-preview__footer');

    const result = await auditPreviewOverlap(page);
    expect(result.footerOverlapsFields, JSON.stringify(result)).toBe(false);
    expect(result.blocked, JSON.stringify(result, null, 2)).toEqual([]);
  });

  test('escritorio con pantalla baja (1280x680): el pie sigue visible y ningún control queda tapado', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 680 });
    await page.goto('/e2e/cv-layout?e2e=layout');
    await page.waitForSelector('.cv-preview__footer');

    const result = await auditPreviewOverlap(page);
    expect(result.footerOverlapsFields, JSON.stringify(result)).toBe(false);
    expect(result.blocked, JSON.stringify(result, null, 2)).toEqual([]);
    const footerVisible = await page.locator('.cv-preview__download').first().isVisible();
    expect(footerVisible).toBe(true);
  });

  test('móvil: el pie queda debajo de los campos y ninguno queda tapado', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/e2e/cv-layout?e2e=layout');
    await page.waitForSelector('.cv-preview__footer');

    const result = await page.evaluate(
      ({ interactive }) => {
        const footer = document.querySelector('.cv-preview__footer') as HTMLElement;
        const f = footer.getBoundingClientRect();
        const controls = [...document.querySelectorAll<HTMLElement>('.cv-preview__forms ' + interactive)].filter(
          (el) => !el.closest('.cv-preview__footer') && el.getBoundingClientRect().height > 0,
        );
        const overlapping = controls.filter((el) => {
          const r = el.getBoundingClientRect();
          return r.bottom > f.top + 1 && r.top < f.bottom - 1;
        });
        return {
          overlapping: overlapping.map((el) => el.id || el.tagName),
          fieldsHasBox: getComputedStyle(document.querySelector('.cv-preview__fields') as HTMLElement).display !== 'contents',
        };
      },
      { interactive: INTERACTIVE },
    );
    expect(result.fieldsHasBox, 'en móvil el wrapper no debe generar caja').toBe(false);
    expect(result.overlapping).toEqual([]);
  });
});
