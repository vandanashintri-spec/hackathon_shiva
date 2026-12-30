import { test, expect } from '@playwright/test';
test.beforeEach(async({page})=>{
  await page.route('https://*.tile.openstreetmap.org/**',route=>route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>'}));
  await page.goto('/gis-preview.html');
});
test('local town search flies to Hubli',async({page})=>{
  const search=page.getByRole('combobox',{name:'Search checkpoints or places'});
  await search.fill('hub');
  await page.getByRole('option',{name:/Hubli · Dharwad · Karnataka/}).click();
  await expect(page.getByRole('button',{name:'Clear place'})).toBeVisible();
  await page.getByRole('button',{name:'Clear place'}).click();
});
test('checkpoint code and status filter',async({page})=>{
  const search=page.getByRole('combobox',{name:'Search checkpoints or places'});
  await search.fill('CP-SYN-102');
  await expect(page.locator('.map-location')).toHaveCount(1);
  await search.press('Escape');
  await search.fill('');
  await page.getByRole('button',{name:'Active',exact:true}).click();
  await expect(page.locator('.map-location')).not.toHaveCount(0);
  await expect(page.locator('.map-location')).toHaveText(Array.from({length:7},()=>/Active/));
});
