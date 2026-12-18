/**
 * 검침 앱(Firebase RTDB) <-> 구글시트 연동 (월말검침 개편 양식용)
 * [필수] Apps Script > 프로젝트 설정 > 스크립트 속성:
 *   FB_API_KEY, FB_EMAIL, FB_PASSWORD
 */

const CFG = {
  SPREADSHEET_ID: '1mnKuQHcOwwSR_cEY-vcRpGhhzWHWAPBYk2KDzJh58fs',
  RTDB_URL: 'https://gumnamgunchim-default-rtdb.firebaseio.com',
  SYNC_CODE: 'gumchim-2026',
  YEAR: 2027,
  FIRST_ROW: 8,        // 1일 블록의 '금일' 행 번호
  BLOCK: 5,            // 일자 한 블록의 행 수 (금일/전일/오늘사용량/월사용량/빈줄)
  COL_IND: [3, 4, 5],  // C, D, E
  COL_GEN: [9, 10, 11],// I, J, K
  COL_WATER: 15,       // O
  WATER_START_DAY: 15, // 지하수 주기 시작일

  // ---- 월말검침 시트 (개편 양식) ----
  ME_SHEET: '월말검침',
  // [표 1] 동·서쪽 층별 지침
  ME_CARRY_ROW: 8,     // '이월지침' 행 (= 1월 floorsBase)
  ME_FIRST_ROW: 9,     // 1월 '지침' 행 (월마다 2행씩: 9, 11, ..., 31)
  ME_FLOOR_COLS: {
    '동)1F': 3, '동)2F': 4, '동)3F': 5, '동)4F': 6, '동)5F': 7, // C~G
    '서)2F': 9, '서)3F': 10, '서)4F': 11,                        // I~K
  },
  // [표 2] 임차기관(206호·토스·수출입은행) & 전기차(주/저/심)
  ME_TENANT_CARRY_ROW: 38, // '이월지침' 행 (= 1월 tenantsBase, evBase)
  ME_TENANT_FIRST_ROW: 39, // 1월 '지침' 행 (월마다 2행씩: 39, 41, ..., 61)
  ME_TENANT_COLS: { '206호': 3, '토스': 4, '수출입은행': 5 }, // C, D, E
  ME_EV_COLS: [7, 8, 9],                                      // G, H, I (주간/저녁/심야)
};

function ss_() {
  return SpreadsheetApp.openById(CFG.SPREADSHEET_ID);
}

/* ---------------- Firebase 로그인 + DB 호출 ---------------- */

function token_() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('fb_id_token');
  if (cached) return cached;

  const p = PropertiesService.getScriptProperties();
  const apiKey = p.getProperty('FB_API_KEY');
  const email = p.getProperty('FB_EMAIL');
  const password = p.getProperty('FB_PASSWORD');
  if (!apiKey || !email || !password) {
    throw new Error('스크립트 속성에 FB_API_KEY / FB_EMAIL / FB_PASSWORD 를 먼저 등록하세요.');
  }

  const res = UrlFetchApp.fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(apiKey),
    {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ email: email, password: password, returnSecureToken: true }),
      muteHttpExceptions: true,
    }
  );
  const d = JSON.parse(res.getContentText());
  if (res.getResponseCode() !== 200) {
    throw new Error('Firebase 로그인 실패: ' + (d.error && d.error.message));
  }
  cache.put('fb_id_token', d.idToken, 3000);
  return d.idToken;
}

function base_() {
  return CFG.RTDB_URL.replace(/\/+$/, '') + '/gumchim_workspaces/' + encodeURIComponent(CFG.SYNC_CODE);
}
function url_(path) {
  return base_() + '/' + path + '.json?auth=' + encodeURIComponent(token_());
}
function get_(path) {
  const r = UrlFetchApp.fetch(url_(path), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) {
    throw new Error('DB 읽기 실패 ' + r.getResponseCode() + ' (' + path + ')');
  }
  return JSON.parse(r.getContentText());
}
function put_(path, val) {
  const r = UrlFetchApp.fetch(url_(path), {
    method: 'put',
    contentType: 'application/json',
    payload: JSON.stringify(val),
    muteHttpExceptions: true,
  });
  if (r.getResponseCode() !== 200) {
    throw new Error('DB 쓰기 실패 ' + r.getResponseCode() + ' (' + path + ')');
  }
}

/* ---------------- 공통 유틸 ---------------- */

const pad_ = (n) => String(n).padStart(2, '0');
const isNum_ = (v) => v !== '' && v !== null && v !== undefined && !isNaN(Number(v));

// 시트 탭 이름("전해12월" -> 전년도 12월, "1월"~"12월" -> 해당 연도 월) 매칭
function targetOfSheet_(sh) {
  const name = sh.getName();
  if (name === '전해12월') return { year: CFG.YEAR - 1, month: 12 };
  const m = name.match(/^(\d{1,2})월$/);
  if (!m) return null;
  const month = Number(m[1]);
  if (month < 1 || month > 12) return null;
  return { year: CFG.YEAR, month: month };
}
function rowOfDay_(day) { return CFG.FIRST_ROW + (day - 1) * CFG.BLOCK; }

function waterDate_(year, month, k) {
  const d = new Date(year, month - 1, CFG.WATER_START_DAY + k);
  return d.getFullYear() + '-' + pad_(d.getMonth() + 1) + '-' + pad_(d.getDate());
}

/* ---------------- Firebase -> 시트 ---------------- */

function pullFromFirebase() {
  const ss = ss_();
  const day = get_('dayEntries') || {};
  const water = get_('waterEntries') || {};

  ss.getSheets().forEach((sh) => {
    const tgt = targetOfSheet_(sh);
    if (!tgt) return;
    const { year, month } = tgt;
    const lastDay = new Date(year, month, 0).getDate();
    if (sh.getName() === '전해12월') {
      const prevEnd = day[year + '-11-30'];
      const prevRow = CFG.FIRST_ROW + 1; // 9행 (1일 전일)
      if (prevEnd) {
        (prevEnd.ind || []).forEach((v, i) => {
          if (!isNum_(v)) return;
          const rng = sh.getRange(prevRow, CFG.COL_IND[i]);
          if (rng.getValue() !== Number(v)) rng.setValue(Number(v));
        });
        (prevEnd.gen || []).forEach((v, i) => {
          if (!isNum_(v)) return;
          const rng = sh.getRange(prevRow, CFG.COL_GEN[i]);
          if (rng.getValue() !== Number(v)) rng.setValue(Number(v));
        });
      }
      const prevWater = water[year + '-12-14'];
      if (isNum_(prevWater)) {
        const rng = sh.getRange(prevRow, CFG.COL_WATER);
        if (rng.getValue() !== Number(prevWater)) rng.setValue(Number(prevWater));
      }
    }
    const grid = sh.getRange(CFG.FIRST_ROW, 3, CFG.BLOCK * lastDay, 13).getValues(); // C(3)~O(15)
    for (let d = 1; d <= lastDay; d++) {
      const e = day[year + '-' + pad_(month) + '-' + pad_(d)] || {};
      const row = rowOfDay_(d);
      const rIdx = row - CFG.FIRST_ROW;
      CFG.COL_IND.forEach((col, i) => {
        const v = (e.ind || [])[i];
        const want = isNum_(v) ? Number(v) : '';
        if (grid[rIdx][col - 3] !== want) sh.getRange(row, col).setValue(want);
      });
      CFG.COL_GEN.forEach((col, i) => {
        const v = (e.gen || [])[i];
        const want = isNum_(v) ? Number(v) : '';
        if (grid[rIdx][col - 3] !== want) sh.getRange(row, col).setValue(want);
      });
    }
    for (let k = 0; k < lastDay; k++) {
      const v = water[waterDate_(year, month, k)];
      const want = isNum_(v) ? Number(v) : '';
      const row = rowOfDay_(k + 1);
      const rIdx = row - CFG.FIRST_ROW;
      if (grid[rIdx][CFG.COL_WATER - 3] !== want) sh.getRange(row, CFG.COL_WATER).setValue(want);
    }
  });

  const meAll = get_('monthEndEntries') || {};
  pullFloors_(ss, meAll);
  pullTenantsEv_(ss, meAll);
}

/* ---------------- 시트 -> Firebase ---------------- */

function pushToFirebase() {
  const ss = ss_();
  ss.getSheets().forEach((sh) => {
    const tgt = targetOfSheet_(sh);
    if (!tgt) return;
    const { year, month } = tgt;
    const lastDay = new Date(year, month, 0).getDate();
    for (let d = 1; d <= lastDay; d++) pushDay_(sh, year, month, d);
    for (let k = 0; k < lastDay; k++) pushWater_(sh, year, month, k);
  });
  pushMonthEndAll_(ss);
}

function pushDay_(sh, year, month, d) {
  const row = rowOfDay_(d);
  const ind = CFG.COL_IND.map((c) => sh.getRange(row, c).getValue());
  const gen = CFG.COL_GEN.map((c) => sh.getRange(row, c).getValue());
  if (!ind.some(isNum_) && !gen.some(isNum_)) return;
  const key = 'dayEntries/' + year + '-' + pad_(month) + '-' + pad_(d);
  const old = get_(key) || { ind: ['', '', ''], gen: ['', '', ''] };
  const merge = (a, b) => b.map((v, i) => (isNum_(v) ? Number(v) : (a && a[i] !== undefined ? a[i] : '')));
  put_(key, { ind: merge(old.ind, ind), gen: merge(old.gen, gen) });
}

function pushWater_(sh, year, month, k) {
  const v = sh.getRange(rowOfDay_(k + 1), CFG.COL_WATER).getValue();
  if (isNum_(v)) put_('waterEntries/' + waterDate_(year, month, k), Number(v));
}

/* ---------------- 월말검침 시트 : 층별 + 임차기관 + 전기차 ---------------- */

const meFloorRow_ = (month) => CFG.ME_FIRST_ROW + 2 * (month - 1);
const meTenantRow_ = (month) => CFG.ME_TENANT_FIRST_ROW + 2 * (month - 1);
const meFloorKeys_ = () => Object.keys(CFG.ME_FLOOR_COLS);
const meTenantKeys_ = () => Object.keys(CFG.ME_TENANT_COLS);

function pullFloors_(ss, all) {
  const sh = ss.getSheetByName(CFG.ME_SHEET);
  if (!sh) return;
  const fill = (row, src) => {
    const s = src || {};
    const rng = sh.getRange(row, 3, 1, 9); // C~K (3..11)
    const vals = rng.getValues()[0];
    let changed = false;
    meFloorKeys_().forEach((k) => {
      const i = CFG.ME_FLOOR_COLS[k] - 3;
      const want = isNum_(s[k]) ? Number(s[k]) : '';
      if (vals[i] !== want) { vals[i] = want; changed = true; }
    });
    if (changed) rng.setValues([vals]);
  };
  for (let m = 1; m <= 12; m++) fill(meFloorRow_(m), (all[CFG.YEAR + '-' + pad_(m)] || {}).floorsCurr);
  const prevDec = all[(CFG.YEAR - 1) + '-12'] || {};
  const currJan = all[CFG.YEAR + '-01'] || {};
  fill(CFG.ME_CARRY_ROW, currJan.floorsBase || prevDec.floorsCurr);
}

function pullTenantsEv_(ss, all) {
  const sh = ss.getSheetByName(CFG.ME_SHEET);
  if (!sh) return;
  const fill = (row, tenantsSrc, evSrc) => {
    const tS = tenantsSrc || {};
    const eS = evSrc || [];
    const rng = sh.getRange(row, 3, 1, 7); // C~I (3..9)
    const vals = rng.getValues()[0];
    let changed = false;
    meTenantKeys_().forEach((t) => {
      const i = CFG.ME_TENANT_COLS[t] - 3;
      const want = isNum_(tS[t]) ? Number(tS[t]) : '';
      if (vals[i] !== want) { vals[i] = want; changed = true; }
    });
    CFG.ME_EV_COLS.forEach((col, idx) => {
      const i = col - 3;
      const want = isNum_(eS[idx]) ? Number(eS[idx]) : '';
      if (vals[i] !== want) { vals[i] = want; changed = true; }
    });
    if (changed) rng.setValues([vals]);
  };
  for (let m = 1; m <= 12; m++) {
    const entry = all[CFG.YEAR + '-' + pad_(m)] || {};
    fill(meTenantRow_(m), entry.tenantsCurr, entry.evCurr);
  }
  const prevDec = all[(CFG.YEAR - 1) + '-12'] || {};
  const jan = all[CFG.YEAR + '-01'] || {};
  fill(CFG.ME_TENANT_CARRY_ROW, jan.tenantsBase || prevDec.tenantsCurr, jan.evBase || prevDec.evCurr);
}

function mergeFloors_(key, field, vals) {
  const add = {};
  meFloorKeys_().forEach((k) => {
    const v = vals[CFG.ME_FLOOR_COLS[k] - 3];
    if (isNum_(v)) add[k] = Number(v);
  });
  if (!Object.keys(add).length) return;
  const old = get_(key) || {};
  old[field] = Object.assign({}, old[field] || {}, add);
  put_(key, old);
}

function pushFloors_(sh, month) {
  const vals = sh.getRange(meFloorRow_(month), 3, 1, 9).getValues()[0];
  mergeFloors_('monthEndEntries/' + CFG.YEAR + '-' + pad_(month), 'floorsCurr', vals);
}
function pushFloorBase_(sh) {
  const vals = sh.getRange(CFG.ME_CARRY_ROW, 3, 1, 9).getValues()[0];
  mergeFloors_('monthEndEntries/' + CFG.YEAR + '-01', 'floorsBase', vals);
}

function mergeTenantsEv_(key, tField, eField, vals) {
  const tAdd = {};
  meTenantKeys_().forEach((t) => {
    const v = vals[CFG.ME_TENANT_COLS[t] - 3];
    if (isNum_(v)) tAdd[t] = Number(v);
  });
  const evVals = CFG.ME_EV_COLS.map((c) => vals[c - 3]);
  const hasEv = evVals.some(isNum_);
  if (!Object.keys(tAdd).length && !hasEv) return;

  const old = get_(key) || {};
  if (Object.keys(tAdd).length) old[tField] = Object.assign({}, old[tField] || {}, tAdd);
  if (hasEv) {
    const evOld = old[eField] || ['', '', ''];
    old[eField] = evVals.map((v, i) => (isNum_(v) ? Number(v) : (evOld[i] !== undefined ? evOld[i] : '')));
  }
  put_(key, old);
}

function pushTenantsEv_(sh, month) {
  const vals = sh.getRange(meTenantRow_(month), 3, 1, 7).getValues()[0];
  mergeTenantsEv_('monthEndEntries/' + CFG.YEAR + '-' + pad_(month), 'tenantsCurr', 'evCurr', vals);
}
function pushTenantsEvBase_(sh) {
  const vals = sh.getRange(CFG.ME_TENANT_CARRY_ROW, 3, 1, 7).getValues()[0];
  mergeTenantsEv_('monthEndEntries/' + CFG.YEAR + '-01', 'tenantsBase', 'evBase', vals);
}

function pushMonthEndAll_(ss) {
  const sh = ss.getSheetByName(CFG.ME_SHEET);
  if (!sh) return;
  for (let m = 1; m <= 12; m++) {
    pushFloors_(sh, m);
    pushTenantsEv_(sh, m);
  }
  pushFloorBase_(sh);
  pushTenantsEvBase_(sh);
}

function onEditMonthEnd_(e) {
  const sh = e.range.getSheet();
  const r0 = e.range.getRow(), r1 = r0 + e.range.getNumRows() - 1;
  const c0 = e.range.getColumn(), c1 = c0 + e.range.getNumColumns() - 1;
  const floorCols = meFloorKeys_().map((k) => CFG.ME_FLOOR_COLS[k]);
  const tenantEvCols = meTenantKeys_().map((k) => CFG.ME_TENANT_COLS[k]).concat(CFG.ME_EV_COLS);

  for (let r = r0; r <= r1; r++) {
    if (floorCols.some((c) => c >= c0 && c <= c1)) {
      if (r === CFG.ME_CARRY_ROW) pushFloorBase_(sh);
      else if (r >= CFG.ME_FIRST_ROW && (r - CFG.ME_FIRST_ROW) % 2 === 0) {
        const m = (r - CFG.ME_FIRST_ROW) / 2 + 1;
        if (m >= 1 && m <= 12) pushFloors_(sh, m);
      }
    }
    if (tenantEvCols.some((c) => c >= c0 && c <= c1)) {
      if (r === CFG.ME_TENANT_CARRY_ROW) pushTenantsEvBase_(sh);
      else if (r >= CFG.ME_TENANT_FIRST_ROW && (r - CFG.ME_TENANT_FIRST_ROW) % 2 === 0) {
        const m = (r - CFG.ME_TENANT_FIRST_ROW) / 2 + 1;
        if (m >= 1 && m <= 12) pushTenantsEv_(sh, m);
      }
    }
  }
}

function onEditInstalled(e) {
  const sh = e.range.getSheet();
  if (sh.getName() === CFG.ME_SHEET) { onEditMonthEnd_(e); return; }
  const tgt = targetOfSheet_(sh);
  if (!tgt) return;
  const { year, month } = tgt;
  const r = e.range.getRow(), c = e.range.getColumn();
  const off = r - CFG.FIRST_ROW;
  if (off < 0 || off % CFG.BLOCK !== 0) return;
  const k = off / CFG.BLOCK;
  if (CFG.COL_IND.includes(c) || CFG.COL_GEN.includes(c)) pushDay_(sh, year, month, k + 1);
  else if (c === CFG.COL_WATER) pushWater_(sh, year, month, k);
}

function installTriggers() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('onEditInstalled').forSpreadsheet(CFG.SPREADSHEET_ID).onEdit().create();
  ScriptApp.newTrigger('pullFromFirebase').timeBased().everyMinutes(5).create();
}

globalThis.pullFromFirebase = pullFromFirebase;
globalThis.pushToFirebase = pushToFirebase;
globalThis.onEditInstalled = onEditInstalled;
globalThis.installTriggers = installTriggers;
