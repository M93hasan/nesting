import {test,expect} from '@playwright/test';

test.use({serviceWorkers:'block',locale:'tr-TR'});

test('CAD hierarchy is responsive in both appearance modes without obscuring controls',async({page})=>{
  for(const theme of ['light','dark']){
    await page.emulateMedia({colorScheme:theme});
    for(const width of [390,768,1440]){
      await page.setViewportSize({width,height:900});
      await page.goto('/');
      const studio=page.locator('.app.shadcn-studio');
      const primary=studio.locator('.cad-efficiency-value');
      await expect(page.locator('html')).toHaveAttribute('data-serula-theme',theme);
      if(theme==='dark')await expect(studio.locator('.history-tab')).toHaveCSS('background-color','rgb(30, 45, 62)');
      await expect(primary).toHaveText('—');
      await expect(primary).toHaveCSS('font-size','32px');
      await expect(studio.locator('.cad-efficiency-label')).toHaveCSS('font-size','12px');
      await expect(studio.locator('.workspace-svg')).toBeVisible();
      await expect(studio.locator('.canvas-tools')).toBeVisible();
      await expect(studio.locator('.reference-launch')).toBeVisible();
      await expect(studio.getByRole('button',{name:'DXF İndir',exact:true})).toBeAttached();
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const [metric,canvas]=await Promise.all([primary.boundingBox(),studio.locator('.workspace-svg').boundingBox()]);
      expect(metric!.y+metric!.height).toBeLessThanOrEqual(canvas!.y+1);
      expect(metric!.x).toBeGreaterThanOrEqual(0);
      expect(metric!.x+metric!.width).toBeLessThanOrEqual(width);
      if(width===390){
        const [tools,empty]=await Promise.all([studio.locator('.canvas-tools').boundingBox(),studio.locator('.empty-project').boundingBox()]);
        expect(tools!.y+tools!.height).toBeLessThanOrEqual(empty!.y+2);
      }
    }
  }
});

test('appearance switch preserves imported paths, quantities and keyboard controls',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/');
  await page.locator('input[type="file"]').first().setInputFiles('tests/fixtures/blocks.dxf');
  const copies=page.locator('.workspace-svg g[data-part][data-copy-index]');
  await expect(copies).toHaveCount(2);
  const paths=()=>copies.locator('path').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('d')));
  const before=await paths();
  const appearance=page.locator('.zz-appearance');
  await appearance.locator('summary').click();
  await appearance.getByLabel('Tema').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-serula-theme','dark');
  expect(await paths()).toEqual(before);
  await appearance.getByLabel('Tema').selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-serula-theme','light');
  expect(await paths()).toEqual(before);
  await appearance.locator('summary').click();
  const contour=page.getByRole('button',{name:'Kontur modu'});
  await contour.focus();
  // focus-visible follows real keyboard modality, not a preceding mouse click.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(contour).toBeFocused();
  await expect(contour).toHaveCSS('outline-style','solid');
  await contour.press('Enter');
  await expect(contour).toHaveAttribute('aria-pressed','true');
});
