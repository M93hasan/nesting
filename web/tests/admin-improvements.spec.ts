import {expect,test} from '@playwright/test';

test.use({serviceWorkers:'block',locale:'tr-TR'});

const adminUser={user:{id:1,email:'admin@serula.site',name:'Serula Admin',role:'admin',credits:0,unlimited:true}};
const nowIso=new Date().toISOString();
const expiredIso=new Date(Date.now()-5*86400000).toISOString();
const futureIso=new Date(Date.now()+20*86400000).toISOString();

const mockUsers=[
  {id:1,email:'admin@serula.site',name:'Serula Admin',role:'admin',credits:0,unlimited:true,corelTransferEnabled:true,testDxfEnabled:true,authProvider:'email',emailVerified:true,createdAt:nowIso,lastLoginAt:nowIso,online:true},
  {id:2,email:'ayse@example.test',name:'Ayşe Yılmaz',role:'user',credits:12,unlimited:false,corelTransferEnabled:true,testDxfEnabled:false,authProvider:'google',emailVerified:true,licenseStartedAt:nowIso,licenseExpiresAt:futureIso,licenseExpired:false,createdAt:nowIso,lastLoginAt:nowIso,online:true},
  {id:3,email:'mehmet@example.test',name:'Mehmet Kaya',role:'user',credits:0,unlimited:false,corelTransferEnabled:false,testDxfEnabled:true,authProvider:'email',emailVerified:false,licenseStartedAt:expiredIso,licenseExpiresAt:expiredIso,licenseExpired:true,createdAt:nowIso,lastLoginAt:expiredIso,online:false},
];

async function mockAdminApi(page:import('@playwright/test').Page){
  await page.addInitScript(()=>localStorage.setItem('serula-locale','tr'));
  await page.route('**/api/auth/admin-me',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(adminUser)}));
  await page.route('**/api/admin/users',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({users:mockUsers,onlineCount:2})}));
  await page.route('**/api/admin/health',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({adminApi:true,auth:true,userStore:true})}));
  await page.route('**/api/admin/settings',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{materialWidthMm:1400,clearanceMm:0,marginMm:0,rotation:'half',materialType:'roll',solverPreset:'standard',startCorner:'right-bottom'}})}));
  await page.route('**/api/admin/logs',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({logs:[
    {id:11,actorType:'admin',actorEmail:'admin@serula.site',targetEmail:'ayse@example.test',action:'credits_changed',detail:'12',success:true,createdAt:'2026-12-23 10:00:00'},
    {id:10,actorType:'user',actorEmail:'mehmet@example.test',targetEmail:'',action:'login_failed',detail:'bad pass',success:false,createdAt:'2026-12-23 09:00:00'},
  ]})}));
  await page.route('**/api/admin/chats',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({conversations:[
    {userId:2,email:'ayse@example.test',name:'Ayşe Yılmaz',lastMessageAt:'2026-12-23 10:10:00',unread:2,online:true},
    {userId:3,email:'mehmet@example.test',name:'Mehmet Kaya',lastMessageAt:'2026-12-22 10:10:00',unread:0,online:false},
  ],onlineCount:2})}));
  await page.route('**/api/admin/chats/2',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
    user:{id:2,email:'ayse@example.test',name:'Ayşe Yılmaz',online:true},
    messages:[{id:1,sender:'user',body:'Merhaba, destek lazım',createdAt:'2026-12-23 10:10:00'}],
  })}));
}

test('admin confirmation dialog guards destructive user delete and password reset',async({page})=>{
  await mockAdminApi(page);
  let deleteCalls=0,resetCalls=0;
  await page.route('**/api/admin/users/3',r=>{
    if(r.request().method()==='DELETE'){deleteCalls++;return r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});}
    return r.continue();
  });
  await page.route('**/api/admin/users/3/password-reset',r=>{
    resetCalls++;
    return r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});
  });
  await page.goto('/admin');
  await page.getByRole('button',{name:'Kullanıcılar'}).click();
  const row=page.locator('.admin-user-row',{hasText:'mehmet@example.test'});
  await row.getByRole('button',{name:'Kullanıcıyı sil'}).click();
  const dialog=page.getByRole('dialog',{name:'Kullanıcıyı kalıcı olarak sil'});
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('mehmet@example.test');
  await dialog.getByRole('button',{name:'Vazgeç'}).click();
  await expect(dialog).toBeHidden();
  expect(deleteCalls).toBe(0);

  await row.getByRole('button',{name:'Kullanıcıyı sil'}).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button',{name:'Evet, kalıcı olarak sil'}).click();
  await expect(page.getByRole('status').first()).toContainText('mehmet@example.test kullanıcısı tamamen silindi.');
  expect(deleteCalls).toBe(1);

  await row.getByRole('button',{name:'Şifre sıfırla'}).click();
  const resetDialog=page.getByRole('dialog',{name:'Şifre sıfırlama bağlantısı gönder'});
  await expect(resetDialog).toBeVisible();
  await resetDialog.getByRole('button',{name:'Bağlantı gönder'}).click();
  await expect(page.getByRole('status').first()).toContainText('şifre sıfırlama bağlantısı gönderildi');
  expect(resetCalls).toBe(1);
});

test('system defaults saves startCorner and displays dismissible feedback banner',async({page})=>{
  await mockAdminApi(page);
  let postedBody:Record<string,unknown>|null=null;
  await page.route('**/api/admin/settings',async r=>{
    if(r.request().method()==='POST'){
      postedBody=r.request().postDataJSON();
      return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:(postedBody as {settings:unknown}).settings})});
    }
    return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{materialWidthMm:1400,clearanceMm:0,marginMm:0,rotation:'half',materialType:'roll',solverPreset:'standard',startCorner:'right-bottom'}})});
  });
  await page.goto('/admin');
  await page.getByRole('button',{name:'Sistem Varsayılanları'}).click();
  const corner=page.locator('[data-admin-search="system-corner"] select');
  await expect(corner).toHaveValue('right-bottom');
  await corner.selectOption('right-top');
  await page.getByRole('button',{name:'Kaydet',exact:true}).click();
  await expect(page.getByRole('status')).toContainText('Sistem varsayılanları kaydedildi.');
  expect((postedBody as {settings?:{startCorner?:string}}|null)?.settings?.startCorner).toBe('right-top');
  await page.getByRole('button',{name:'Bildirimi kapat'}).click();
  await expect(page.locator('.admin-notice')).toHaveCount(0);
});

test('users quick filters, live chat unread clearing, logs filtering and admin logout work end-to-end',async({page})=>{
  await mockAdminApi(page);
  let logoutCalls=0;
  await page.route('**/api/auth/admin-logout',r=>{logoutCalls++;return r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});});

  await page.goto('/admin');
  // Unread badge visible on Live Support nav button
  await expect(page.locator('.admin-sidebar nav .sd-nav-badge')).toHaveText('2');

  // Users quick filters
  await page.getByRole('button',{name:'Kullanıcılar'}).click();
  await page.getByRole('button',{name:/Süresi dolmuş/}).click();
  await expect(page.locator('.admin-user-row')).toHaveCount(1);
  await expect(page.locator('.admin-user-row').first()).toContainText('Mehmet Kaya');
  await page.getByRole('button',{name:'Filtreleri temizle'}).click();
  await expect(page.locator('.admin-user-row')).toHaveCount(3);

  // Invalid custom license day shows clear alert
  const customDays=page.getByRole('spinbutton',{name:'ayse@example.test özel lisans günü'});
  await customDays.fill('0');
  await customDays.blur();
  await expect(page.getByRole('alert')).toContainText('1–36500');

  // Live Support clears unread immediately on select and filters conversations
  await page.getByRole('button',{name:'Canlı Destek'}).click();
  await page.locator('.admin-conversation-list > button').first().click();
  await expect(page.locator('.admin-chat-message')).toHaveCount(1);
  await expect(page.locator('.admin-sidebar nav .sd-nav-badge')).toHaveCount(0);

  // System Logs filters errors and shows Turkish labels
  await page.getByRole('button',{name:'Sistem Logları'}).click();
  await expect(page.locator('.admin-log-row')).toHaveCount(2);
  await expect(page.locator('.admin-log-window')).toContainText('Hak güncellendi');
  await page.getByLabel('Log durumu').selectOption('error');
  await expect(page.locator('.admin-log-row')).toHaveCount(1);
  await expect(page.locator('.admin-log-window')).toContainText('Başarısız giriş');

  // Admin logout calls /api/auth/admin-logout and returns to login screen
  await page.getByRole('button',{name:'Çıkış yap'}).click();
  expect(logoutCalls).toBe(1);
  await expect(page.getByRole('button',{name:'Yönetici girişi'})).toBeVisible();
});

test('admin panel keeps zero horizontal overflow across 390px, 768px and 1440px',async({page})=>{
  await mockAdminApi(page);
  for(const width of [390,768,1440]){
    await page.setViewportSize({width,height:900});
    await page.goto('/admin');
    for(const tab of ['Genel Bakış','Kullanıcılar','Canlı Destek','Roller ve Yetkiler','Sistem Varsayılanları','Sistem Logları','Sistem Bilgisi']){
      await page.getByRole('button',{name:tab}).click();
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});
