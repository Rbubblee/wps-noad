const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = __dirname;
const src = fs.readFileSync(path.join(root, 'Script/wps_ops.js'), 'utf8');
const fx = (n) => fs.readFileSync(path.join(root, 'tests/fixtures', n), 'utf8');

function run(url, body, arg) {
  let out = { pass: true, body: null };
  const ctx = {
    $request: { url },
    $response: { url, body },
    $argument: arg,
    console: { log: () => {} },
    $done: (o) => {
      if (o && o.body !== undefined) out = { pass: false, body: o.body };
    }
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return out;
}

let fail = 0;
function check(name, cond, extra) {
  if (!cond) { fail++; console.log(`✗ ${name}${extra ? '  ' + extra : ''}`); }
  else console.log(`✓ ${name}`);
}

const ON = [true];
const OFF = [false];

// ── A. 运营位 ─────────────────────────────────────────────
const bannerUrl = 'https://plus.wps.cn/ops/opsd/api/v1/policy?window_key=recentlist_top_banner&company_id=670957941&utm_source=WPS365_MAC';
let r = run(bannerUrl, fx('banner.json'), ON);
check('横幅被清空', !r.pass && JSON.parse(r.body).data.length === 0);

const menuUrl = 'https://plus.wps.cn/ops/opsd/api/v1/policy?window_key=dystartpage_operationmenu_leftbutton2&company_id=670957941';
r = run(menuUrl, fx('menutab.json'), ON);
check('管理后台按钮被清空', !r.pass && JSON.parse(r.body).data.length === 0);

// 空包结构必须和服务端「无活动」时一致，否则客户端可能报错
const empt = JSON.parse(r.body);
check('空包字段完整',
  'data' in empt && 'kernel_version' in empt && 'total' in empt && empt.total === 0 && empt.kernel_version === 'V3');

// AI 可见性开关不能碰
const visUrl = 'https://plus.wps.cn/ops/opsd/api/v3/policy?window_key=visibility_aisummary&company_id=670957941';
r = run(visUrl, fx('visibility.json'), ON);
check('visibility_* 放行', r.pass);

// 非运营接口放行
r = run('https://plus.wps.cn/ops/activity/api/v1/user-login-info/report', '{"ok":1}', ON);
check('其它 plus 接口放行', r.pass);

// 开关关闭
r = run(bannerUrl, fx('banner.json'), OFF);
check('开关关闭时放行', r.pass);

// ── B. 侧栏导航 ───────────────────────────────────────────
const navUrl = 'https://plussvr.wps.cn/cmgr/v1/companies/670957941/configs/navigationbar?group_key=wps_pc';
r = run(navUrl, fx('navbar.json'), ON);
check('侧栏配置被改写过', !r.pass);
if (!r.pass) {
  const obj = JSON.parse(r.body);
  const primary = obj.data.find((d) => d.key === 'wps_pc_navigationbar_primary');
  const apps = JSON.parse(primary.value);
  const ids = apps.map((a) => a.app_id);
  check('稻壳已移除', ids.indexOf('docer') < 0, ids.join(','));
  check('AI PPT 已移除', ids.indexOf('wpsaippt') < 0);
  check('文档仍在', ids.indexOf('docs') >= 0);
  check('会议日历邮箱仍在', ids.indexOf('meeting') >= 0 && ids.indexOf('calendar') >= 0 && ids.indexOf('email') >= 0);
  check('value 仍是字符串', typeof primary.value === 'string');
  check('外层 data 长度不变', obj.data.length === JSON.parse(fx('navbar.json')).data.length);
}

// 侧栏开关关闭
r = run(navUrl, fx('navbar.json'), OFF);
check('侧栏开关关闭时放行', r.pass);

// ── C. 插件行正则覆盖 ─────────────────────────────────────
const lpx = fs.readFileSync(path.join(root, 'WPS_CLOUD_OPS.lpx'), 'utf8');
const lines = lpx.split('\n').filter((l) => l.startsWith('http-response '));
for (const [u, name] of [[bannerUrl, '运营位行'], [navUrl, '侧栏行']]) {
  const hit = lines.some((l) => new RegExp(l.split(' ')[1]).test(u));
  check(`插件正则覆盖：${name}`, hit);
}

console.log(fail === 0 ? '\n全部通过' : `\n失败 ${fail} 项`);
process.exit(fail === 0 ? 0 : 1);
