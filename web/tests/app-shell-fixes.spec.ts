import {test,expect} from '@playwright/test';
import {newProject,finishSwitch} from './project-helpers';

test('project menu exposes create, open, rename, and example actions',async({page})=>{
  await page.goto('/');
  const summary=page.locator('.project-menu>summary');
  await expect(summary).toBeVisible();
  await summary.click();
  for(const label of ['New project','Open project','Rename project','Open example'])
    await expect(page.getByRole('button',{name:label,exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Rename project',exact:true}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByLabel('Project name',{exact:true})).toBeVisible();
});

test('empty projects cannot start checked-result DXF export',async({page})=>{
  await page.goto('/');
  await newProject(page);
  await finishSwitch(page);
  await expect(page.locator('.part-row')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Download DXF',exact:true})).toBeDisabled();
});

test('autosave recovers an intentionally empty named project after reload',async({page})=>{
  await page.goto('/');
  await newProject(page);
  await finishSwitch(page);
  await expect(page.locator('.project-menu>summary')).toContainText('New Project');
  await expect(page.locator('.project-status')).toHaveAttribute('data-save-state','saved',{timeout:10_000});
  await page.reload();
  await expect(page.locator('.project-menu>summary')).toContainText('New Project');
  await expect(page.locator('.part-row')).toHaveCount(0);
});
