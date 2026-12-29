import {expect,test} from 'vitest';
import {
  auditActionLabel,
  filterAuditLogs,
  filterHistory,
  historyCsv,
  parseAdminTimestamp,
  parseCredits,
  parseLicenseDays,
  validAdminSettings,
  type AdminHistoryRow,
  type AuditLogEntry,
} from '../src/adminControls';

const row:AdminHistoryRow={id:1,userId:1,email:'test@example.com',name:'Test',projectName:'=HYPERLINK("https://example.test")',sourceFileName:'-cmd',usedCredit:1,createdAt:'2026-11-04 10:00:00'};

test('blank, negative, noninteger and malformed credit edits are rejected',()=>{
  for(const value of ['','  ','-1','1.5','NaN','Infinity','100001','0100000'])
    expect(parseCredits(value)).toBeNull();
  expect(parseCredits('0')).toBe(0);
  expect(parseCredits('200')).toBe(200);
});

test('license days parser enforces 1..36500 integer bounds',()=>{
  for(const value of ['','0','-5','1.5','36501','abc'])
    expect(parseLicenseDays(value)).toBeNull();
  expect(parseLicenseDays('1')).toBe(1);
  expect(parseLicenseDays('30')).toBe(30);
  expect(parseLicenseDays('36500')).toBe(36500);
});

test('invalid admin settings cannot claim successful saves',()=>{
  const valid={materialWidthMm:1400,clearanceMm:0,marginMm:0,rotation:'half',materialType:'roll',solverPreset:'standard',startCorner:'right-bottom'};
  expect(validAdminSettings(valid)).toBe(true);
  expect(validAdminSettings({...valid,materialWidthMm:NaN})).toBe(false);
  expect(validAdminSettings({...valid,materialWidthMm:0})).toBe(false);
  expect(validAdminSettings({...valid,clearanceMm:-1})).toBe(false);
  expect(validAdminSettings({...valid,clearanceMm:1001})).toBe(false);
  expect(validAdminSettings({...valid,rotation:'wrong'})).toBe(false);
  expect(validAdminSettings({...valid,startCorner:'left-top'})).toBe(false);
});

test('SQLite UTC timestamps are parsed as UTC rather than local time',()=>{
  const parsed=parseAdminTimestamp('2026-12-23 10:15:30');
  expect(parsed?.toISOString()).toBe('2026-12-23T10:15:30.000Z');
  expect(parseAdminTimestamp('2026-12-23T10:15:30.000Z')?.toISOString()).toBe('2026-12-23T10:15:30.000Z');
  expect(parseAdminTimestamp('')).toBeNull();
  expect(parseAdminTimestamp('not-a-date')).toBeNull();
});

test('audit labels and log filtering support Turkish labels, raw codes and status',()=>{
  expect(auditActionLabel('credits_changed')).toBe('Hak güncellendi');
  expect(auditActionLabel('Kota güncellendi')).toBe('Kota güncellendi');
  const logs:AuditLogEntry[]=[
    {id:1,actorType:'admin',actorEmail:'admin@serula.site',targetEmail:'ayse@example.test',action:'credits_changed',detail:'15',success:true,createdAt:'2026-12-23 10:00:00'},
    {id:2,actorType:'user',actorEmail:'mehmet@example.test',targetEmail:'',action:'login_failed',detail:'bad password',success:false,createdAt:'2026-12-23 10:05:00'},
  ];
  expect(filterAuditLogs(logs,'','all')).toHaveLength(2);
  expect(filterAuditLogs(logs,'','error')).toHaveLength(1);
  expect(filterAuditLogs(logs,'','success')).toHaveLength(1);
  expect(filterAuditLogs(logs,'hak güncellendi','all')).toHaveLength(1);
  expect(filterAuditLogs(logs,'login_failed','all')).toHaveLength(1);
  expect(filterAuditLogs(logs,'ayse@example.test','error')).toHaveLength(0);
});

test('history search filters users and project data',()=>{
  expect(filterHistory([row],'TEST@EXAMPLE')).toHaveLength(1);
  expect(filterHistory([row],'hyperlink')).toHaveLength(1);
  expect(filterHistory([row],'missing')).toHaveLength(0);
});

test('CSV export escapes spreadsheet formulas and quotes',()=>{
  const csv=historyCsv([row]);
  expect(csv.charCodeAt(0)).toBe(0xFEFF);
  expect(csv).toContain('"\'=HYPERLINK(""https://example.test"")"');
  expect(csv).toContain('"\'-cmd"');
  expect(csv).toContain('Kullanılan hak');
});
