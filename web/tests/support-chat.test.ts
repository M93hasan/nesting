import {readFileSync} from 'node:fs';
import {expect,test} from 'vitest';

const worker=readFileSync(new URL('../worker/serula-worker.js',import.meta.url),'utf8');
const userChatRoutes=readFileSync(new URL('../worker/user-chat-routes.js',import.meta.url),'utf8');
const adminOverviewRoutes=readFileSync(new URL('../worker/admin-overview-routes.js',import.meta.url),'utf8');
const admin=readFileSync(new URL('../src/Admin.tsx',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const infoDialog=readFileSync(new URL('../src/components/WorkspaceInfoDialog.tsx',import.meta.url),'utf8');
const adminNavigation=readFileSync(new URL('../src/components/dashboard/admin-navigation.ts',import.meta.url),'utf8');
const main=readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
const supportChat=readFileSync(new URL('../src/components/SupportChat.tsx',import.meta.url),'utf8');
const layoutCss=readFileSync(new URL('../src/layout.css',import.meta.url),'utf8');

test('persistent live support schema and APIs stay wired',()=>{
  expect(worker).toContain('CREATE TABLE IF NOT EXISTS chat_messages');
  expect(worker).toContain('CREATE TABLE IF NOT EXISTS user_presence');
  expect(worker).toContain('handleUserChatRoutes');
  expect(worker).toContain('handleAdminOverviewRoutes');
  expect(userChatRoutes).toContain("path==='/api/chat'");
  expect(adminOverviewRoutes).toContain("path==='/api/admin/chats'");
  expect(adminOverviewRoutes).toContain("request.method==='DELETE'");
  expect(adminOverviewRoutes).toContain("DELETE FROM users WHERE id=?");
});

test('contact and admin support UIs remain connected',()=>{
  expect(app).toContain('<WorkspaceInfoDialog');
  expect(infoDialog).toContain("import SupportChat from './SupportChat'");
  expect(infoDialog).toContain('<SupportChat/>');
  expect(admin).toContain('nav.map(');
  expect(adminNavigation).toContain("label:'Canlı Destek'");
  expect(admin).toContain('Çevrim içi');
  expect(admin).toContain('Kullanıcıyı sil');
  expect(admin).toContain('admin-presence-tick');
  expect(supportChat).toContain('<span className="support-chat-status">Destek</span>');
  expect(supportChat).not.toContain('support-chat-status"><i');
});

test('admin2 keeps admin features with a forced mobile layout',()=>{
  expect(main).toContain("route==='/admin'||route==='/admin2'");
  expect(main).toContain("mobileAdmin=route==='/admin2'");
  expect(admin).toContain('mobileMode=false');
  expect(admin).toContain("mobileMode?' admin-mobile-page':'");
  expect(layoutCss).toContain('.admin-mobile-page .admin-shell');
  expect(layoutCss).toContain('.admin-mobile-page .admin-chat-layout');
});

test('profile control remains visible and mobile friendly',()=>{
  expect(layoutCss).toContain('.auth-account-menu>summary');
  expect(layoutCss).toContain('.auth-account-name{display:block');
  expect(layoutCss).toContain('width:min(280px,calc(100vw - 24px))');
});
