import { test, expect } from '@playwright/test';
test.beforeEach(async({page})=>{
  await page.route('https://*.tile.openstreetmap.org/**',route=>route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>'}));
  await page.goto('/');
  await page.getByRole('button',{name:'Open demo preview'}).click();
});
test('demo navigation and records',async({page})=>{
  await expect(page.getByText('CHECKSETU Demo Simulator')).toBeVisible();
  for(const tab of ['Check posts','Inspections','Incidents','Evidence','Notifications','Settings','Dashboard']){
    await page.getByRole('button',{name:tab,exact:true}).click();
  }
  await page.getByRole('button',{name:'Inspections',exact:true}).click();
  await page.getByPlaceholder('Search vehicle or reference').fill('INS-DEMO-001');
  await page.getByRole('button',{name:/INS-DEMO-001/}).click();
  await expect(page.getByAltText('Fictional evidence placeholder')).toBeVisible();
});
test('traffic and reset',async({page})=>{
  await page.getByRole('button',{name:'Simulate Traffic'}).click();
  await expect(page.getByRole('status')).toContainText('New demo inspection',{timeout:15000});
  await page.getByRole('button',{name:'Reset Demo Data'}).click();
  await expect(page.getByRole('status')).toContainText('reset');
  await expect(page.getByRole('button',{name:'Simulate Traffic'})).toBeVisible();
});
for(const width of [360,420])test('mobile demo '+width,async({page})=>{
  await page.setViewportSize({width,height:800});
  await expect(page.getByRole('heading',{name:'CHECKSETU Demo Simulator'})).toBeVisible();
  await page.getByRole('button',{name:'Exit demo'}).click();
  await expect(page.getByRole('heading',{name:'Sign in to your account'})).toBeVisible();
});
