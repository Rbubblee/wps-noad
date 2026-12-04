// 合并后的单一测试：接口层广告 + 云运营位 + 侧栏配置
// 样本来自真实抓包（tests/fixtures/），不是编的
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = __dirname;
const src = fs.readFileSync(path.join(root, 'Script/wps_noad.js'), 'utf8');
const fx = (n) => fs.readFileSync(path.join(root, 'tests/fixtures', n), 'utf8');

function run(url, body, arg) {
  let out = { pass: true, body: null };
  const ctx = {
    $request: { url },
    $response: { url, body },
    $argument: arg,
    console: { log: () => {} },
    $done: (o) => { if (o && o.body !== undefined) out = { pass: false, body: o.body }; }
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return out;
}

let fail = 0;
const check = (name, cond, extra) => {
  if (!cond) { fail++; console.log(`✗ ${name}${extra ? '  ' + extra : ''}`); }
  else console.log(`✓ ${name}`);
};

const ON = [true], OFF = [false];

// ── 一、接口层广告 ────────────────────────────────────────
const ads = [
  ['https://docer-api.wps.cn/proxy/recom/v1/list?x=1', true, '稻壳推荐位'],
  ['https://docer-api.wps.cn/proxy/client-mall/api/mall/list_btn_config', true, '稻壳商城'],
  ['https://docer-api.wps.cn/proxy/client/pay_pop/v2/config', true, '付费弹窗'],
  ['https://docer-api.wps.cn/proxy/docer/partner.php/client-activity-popup?p=1', true, '活动弹窗'],
  ['https://docer-api.wps.cn/deliver/page/v1/floor', true, '首页楼层'],
  ['https://pendant.docer.wps.cn/pendant/v1', true, '稻壳挂件'],
  ['https://clientweb.docer.wps.cn/docer-client-mall/ssr/?version=12.1', true, '稻壳商城页'],
  ['https://aippt.wps.cn/aippt?switchType=welcome', true, 'AI PPT 页面'],
  ['https://docer-api.wps.cn/proxy/ippt/api/gen', true, 'iPPT 接口'],
  ['https://vipapi.wps.cn/vas_label_svr/v1/vip/recommend', true, '会员推荐'],
  ['https://tiance.wps.cn/api/market/activity', true, '埋点上报'],
  ['https://qpush.wps.cn/push/v1', true, '营销推送'],
  // 必须放行的功能接口
  ['https://docer-api.wps.cn/download/v2/adapter/batch/', false, '模板下载（必须放行）'],
  ['https://docer-api.wps.cn/tools/generator/cover/gen', false, '封面生成'],
  ['https://docer-api.wps.cn/beautify/mb/preview/current', false, '美化预览'],
  ['https://clientweb.docer.wps.cn/docer-client-tpl/list', false, '稻壳模板列表（必须放行）'],
  ['https://account.wps.cn/api/v3/login', false, '登录'],
  ['https://drive.wps.cn/api/v5/file', false, '云文档'],
  ['https://www.kdocs.cn/api/v3/office/file', false, '金山文档'],
  ['https://365.kdocs.cn/api/v3/file/list', false, '365 文件列表（必须放行）'],
  ['https://woa.wps.cn/api/im/messages', false, '协作消息（必须放行）'],
];
for (const [url, shouldBlock, name] of ads) {
  const r = run(url, '{}', ON);
  check(name, shouldBlock ? !r.pass : r.pass, url);
}

// 类型要对：Web 页面给 HTML，JSON 接口给 {}
check('iPPT 返回 JSON', !/<!doctype/i.test(run('https://docer-api.wps.cn/proxy/ippt/api/gen', '', ON).body || ''));
check('AI PPT 返回空 HTML', /<!doctype/i.test(run('https://aippt.wps.cn/aippt', '', ON).body || ''));

// ── 二、云运营位（用真实响应做样本）────────────────────────
const bannerUrl = 'https://plus.wps.cn/ops/opsd/api/v1/policy?window_key=recentlist_top_banner&company_id=670957941&utm_source=WPS365_MAC';
let r = run(bannerUrl, fx('banner.json'), ON);
check('横幅被清空', !r.pass && JSON.parse(r.body).data.length === 0);
const empt = JSON.parse(r.body);
check('空包结构合法', 'data' in empt && empt.kernel_version === 'V3' && empt.total === 0);

const menuUrl = 'https://plus.wps.cn/ops/opsd/api/v1/policy?window_key=dystartpage_operationmenu_leftbutton2&company_id=670957941';
check('管理后台按钮被清空', JSON.parse(run(menuUrl, fx('menutab.json'), ON).body).data.length === 0);

check('visibility_* 放行', run('https://plus.wps.cn/ops/opsd/api/v3/policy?window_key=visibility_aisummary&company_id=670957941', fx('visibility.json'), ON).pass);
check('其它 plus 接口放行', run('https://plus.wps.cn/ops/activity/api/v1/user-login-info/report', '{"ok":1}', ON).pass);
check('云运营位开关关闭时放行', run(bannerUrl, fx('banner.json'), OFF).pass);

// ── 三、侧栏导航 ──────────────────────────────────────────
const navUrl = 'https://plussvr.wps.cn/cmgr/v1/companies/670957941/configs/navigationbar?group_key=wps_pc';
r = run(navUrl, fx('navbar.json'), ON);
check('侧栏配置被改写', !r.pass);
if (!r.pass) {
  const obj = JSON.parse(r.body);
  const primary = obj.data.find((d) => d.key === 'wps_pc_navigationbar_primary');
  const ids = JSON.parse(primary.value).map((a) => a.app_id);
  check('稻壳已移除', ids.indexOf('docer') < 0, ids.join(','));
  check('AI PPT 已移除', ids.indexOf('wpsaippt') < 0);
  check('文档/消息/邮箱/会议/日历保留',
    ['docs', 'message', 'email', 'meeting', 'calendar'].every((x) => ids.indexOf(x) >= 0));
  check('value 仍是字符串', typeof primary.value === 'string');
  check('外层 data 长度不变', obj.data.length === JSON.parse(fx('navbar.json')).data.length);
}
check('侧栏开关关闭时放行', run(navUrl, fx('navbar.json'), OFF).pass);

// ── 四、插件行正则必须覆盖脚本能处理的 URL ────────────────
const lpx = fs.readFileSync(path.join(root, 'WPS_NOAD.lpx'), 'utf8');
const lines = lpx.split('\n').filter((l) => l.startsWith('http-response '));
const must = [
  [bannerUrl, '云运营位'], [navUrl, '侧栏配置'],
  ['https://docer-api.wps.cn/proxy/recom/v1', '稻壳推荐'],
  ['https://clientweb.docer.wps.cn/docer-client-mall/ssr/', '稻壳商城'],
  ['https://aippt.wps.cn/aippt', 'AI PPT'],
  ['https://docer-api.wps.cn/proxy/ippt/api', 'iPPT'],
  ['https://vipapi.wps.cn/vas_label_svr/v1/vip/recommend', '会员推荐'],
  ['https://tiance.wps.cn/x', '埋点'],
  ['https://qpush.wps.cn/x', '推送'],
  ['https://get.wps.cn/checkupdate', '更新'],
];
for (const [u, name] of must) {
  check(`行正则覆盖：${name}`, lines.some((l) => new RegExp(l.split(' ')[1]).test(u)));
}

// ── 五、插件完整性 ────────────────────────────────────────
const mitm = (lpx.match(/\[MitM\][\s\S]*?hostname = (.+)/) || [])[1] || '';
for (const h of ['plus.wps.cn', 'plussvr.wps.cn', 'aippt.wps.cn', 'docer-api.wps.cn']) {
  check(`MitM 含 ${h}`, mitm.indexOf(h) >= 0);
}
check('只引用一个脚本文件',
  new Set(lines.map((l) => (l.match(/script-path=([^,]+)/) || [])[1])).size === 1);

console.log(fail === 0 ? '\n全部通过' : `\n失败 ${fail} 项`);
process.exit(fail === 0 ? 0 : 1);
