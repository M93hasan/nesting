import {test,expect} from '@playwright/test';

test.use({locale:'tr-TR'});

test('studio loads and Parts disclosure stays under Delete All',async({page})=>{
  await page.goto('/');
  const parts=page.locator('#parts-settings');
  // The production toolbar hides Delete All until a part exists.
  await page.locator('.header-toolbar').getByRole('button',{name:'Şekil çiz',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Şekil ekle',exact:true}).click();
  await expect(parts.locator('.part-row')).toHaveCount(1);
  const clear=parts.locator('.clear-all-parts');
  const disclosure=parts.locator('details.part-properties-disclosure');
  await expect(clear).toBeAttached();
  await expect(disclosure).toBeAttached();
  expect(await clear.evaluate((button,selector)=>{
    const panel=document.querySelector(selector);
    return Boolean(panel && (button.compareDocumentPosition(panel)&Node.DOCUMENT_POSITION_FOLLOWING));
  },'#parts-settings details.part-properties-disclosure')).toBe(true);
  await expect(disclosure).not.toHaveAttribute('open');
  await disclosure.locator('summary').click();
  await expect(disclosure).toHaveAttribute('open','');
  await expect(disclosure.locator(".part-settings")).toBeVisible();
  await disclosure.locator('summary').click();
  await expect(disclosure).not.toHaveAttribute('open');
});

test('studio has no horizontal overflow at phone width',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await expect(page.locator('#parts-settings')).toBeAttached();
  const diagnostic = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const extra = document.documentElement.scrollWidth - width;
    return {
      width,extra,
      overflow: [...document.querySelectorAll<HTMLElement>('body *')]
        .map(element=>({tag:element.tagName,cls:element.className && typeof element.className==='string' ? element.className.slice(0,110) : '',right:Math.round(element.getBoundingClientRect().right),left:Math.round(element.getBoundingClientRect().left)}))
        .filter(item=>item.right > width+1 || item.left < -1)
        .slice(0,16)
    };
  });
  if(diagnostic.extra>0)console.log('MOBILE_OVERFLOW_DIAGNOSTIC '+JSON.stringify(diagnostic));
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('similar-shape grouping uses the accessible blue checkbox and invalidates prior nesting',async({page})=>{
  await page.goto('/');
  const options=page.locator('.solver-options');
  await options.locator('summary').click();
  const checkbox=options.getByRole('checkbox',{name:/Benzer şekilleri/});
  const label=options.locator('.group-similar-option');
  const checkmark=label.locator('.checkmark');
  await expect(checkbox).toBeVisible();
  await expect(checkbox).not.toBeChecked();
  await expect(checkmark).toHaveCSS('width','25px');
  await label.click();
  await expect(checkbox).toBeChecked();
  await expect(checkmark).toHaveCSS('background-color','rgb(33, 150, 243)');
  await expect(options.locator('#similar-grouping-status')).toContainText('Açık:');
  await checkbox.focus();
  await page.keyboard.press('Space');
  await expect(checkbox).not.toBeChecked();
  await expect(options.locator('#similar-grouping-status')).toContainText('Kapalı:');
});

test('studio stays within the viewport at phone, tablet and desktop widths',async({page})=>{
  for(const width of [390,768,1440]){
    await page.setViewportSize({width,height:900});
    await page.goto('/');
    await expect(page.locator('.main-workspace')).toBeAttached();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const transfer=page.locator('.corel-transfer-button');
    await expect(transfer).toBeAttached();
    await expect(transfer).toContainText("CorelDRAW");
    const dimensions=await transfer.evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height}));
    expect(dimensions.width).toBeGreaterThan(0);
    expect(dimensions.height).toBeGreaterThan(0);
  }
});

test('workspace hierarchy, theme and CAD controls are responsive',async({page})=>{
  test.setTimeout(120000);
  await page.addInitScript(()=>localStorage.setItem('serula-appearance-v1',JSON.stringify({theme:'light',density:'standard',scale:100})));
  for(const theme of ['light','dark'] as const){
    for(const width of [390,768,1024,1440]){
      await page.setViewportSize({width,height:900});
      await page.goto('/');
      const appearance=page.locator('.zz-appearance');
      await appearance.locator('summary').click();
      await appearance.locator('.zz-appearance-popover select').first().selectOption(theme);
      await appearance.locator('summary').click();
      await expect(page.locator('html')).toHaveAttribute('data-serula-theme',theme);
      const studio=page.locator('.app.shadcn-studio');
      const primary=studio.locator('.studio-canvas-heading .workspace-efficiency');
      await expect(primary).toBeVisible();
      await expect(primary).toHaveAttribute('data-has-result','false');
      await expect(primary.locator('strong')).toHaveText('—');
      await expect(primary.locator('strong')).toHaveCSS('font-size','32px');
      await expect(studio.locator('.statusbar .metrics strong').first()).toHaveCSS('font-size','14px');
      const reduced=await page.evaluate(()=>matchMedia('(prefers-reduced-transparency: reduce)').matches);
      await expect(studio.locator('.canvas-tools')).toHaveCSS('background-color',reduced
        ? (theme==='dark'?'rgb(26, 37, 52)':'rgb(255, 255, 255)')
        : (theme==='dark'?'rgba(24, 34, 47, 0.94)':'rgba(248, 251, 254, 0.94)'));
      await expect(studio.locator('.statusbar .metrics')).not.toContainText('Malzeme verimliliği');
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const canvas=studio.locator('.workspace-svg');
      await expect(canvas).toBeVisible();
      const before=await canvas.getAttribute('viewBox');
      await page.getByRole('button',{name:'Yakınlaştır',exact:true}).click();
      await expect.poll(()=>canvas.getAttribute('viewBox')).not.toBe(before);
      const contour=page.getByRole('button',{name:'Kontur modu'});
      // Pointer activation does not match :focus-visible; navigate with the keyboard.
      await contour.focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      await expect(contour).toBeFocused();
      await expect(contour).toHaveCSS('outline-style','solid');
      await page.keyboard.press('Space');
      await expect(contour).toHaveAttribute('aria-pressed','true');
    }
  }
});
