const fs = require('fs');
const vm = require('vm');
const src = fs.readFileSync('/Users/r.bubble/WorkBuddy/2026-12-04-15-28-51/wps-noad/Script/wps_noad.js', 'utf8');

function run(url, arg) {
  let out = '__PASS__';
  const ctx = {
    $request: { url },
    $response: { url },
    $argument: arg,
    $done: (o) => { out = (o && o.body !== undefined) ? `BLOCK body=${o.body.slice(0, 40)}` : '__PASS__'; },
    console: { log: () => {} }
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return out;
}

const cases = [
  // [url, 期望, 说明]
  ['https://docer-api.wps.cn/proxy/recom/v1/list?x=1', 'BLOCK', '稻壳推荐位'],
  ['https://docer-api.wps.cn/proxy/client-mall/api/mall/list_btn_config', 'BLOCK', '稻壳商城'],
  ['https://docer-api.wps.cn/proxy/client/pay_pop/v2/config', 'BLOCK', '付费弹窗'],
  ['https://docer-api.wps.cn/proxy/docer/partner.php/client-activity-popup?p=1', 'BLOCK', '活动弹窗'],
  ['https://docer-api.wps.cn/deliver/page/v1/floor', 'BLOCK', '首页楼层'],
  ['https://pendant.docer.wps.cn/pendant/v1', 'BLOCK', '稻壳挂件'],
  ['https://aippt.wps.cn/aippt?switchType=welcome', 'BLOCK', 'AI PPT 页面'],
  ['https://docer-api.wps.cn/proxy/ippt/api/gen', 'BLOCK', 'iPPT 接口'],
  ['https://vipapi.wps.cn/vas_label_svr/v1/vip/recommend', 'BLOCK', '会员推荐'],
  ['https://tiance.wps.cn/api/market/activity', 'BLOCK', '埋点上报'],
  ['https://qpush.wps.cn/push/v1', 'BLOCK', '营销推送'],
  // 云运营位（可选插件）
  ['https://woa.wps.cn/api/v1/home/banner/list', 'BLOCK', '首页运营横幅'],
  ['https://365.kdocs.cn/api/guide/cloudsync/popup', 'BLOCK', '云同步引导条'],
  ['https://www.kdocs.cn/api/v3/activity/promotion', 'BLOCK', '活动推荐'],
  // —— 以下必须放行，否则会破坏正常功能 ——
  ['https://docer-api.wps.cn/download/v2/adapter/batch/', 'PASS', '模板下载（必须放行）'],
  ['https://docer-api.wps.cn/tools/generator/cover/gen', 'PASS', '封面生成'],
  ['https://docer-api.wps.cn/beautify/mb/preview/current', 'PASS', '美化预览'],
  ['https://docer-api.wps.cn/proxy/userinfo/user/v1/simplify_info', 'PASS', '用户信息'],
  ['https://account.wps.cn/api/v3/login', 'PASS', '登录'],
  ['https://drive.wps.cn/api/v5/file', 'PASS', '云文档'],
  ['https://www.kdocs.cn/api/v3/office/file', 'PASS', '金山文档'],
  ['https://365.kdocs.cn/api/v3/file/list', 'PASS', '365 文件列表（必须放行）'],
  ['https://woa.wps.cn/api/im/messages', 'PASS', '协作消息（必须放行）'],
  ['https://www.kdocs.cn/api/v3/notice/list', 'PASS', '通知列表（必须放行）'],
  ['https://get.wps.cn/checkupdate?x=1', 'BLOCK', '更新检查（开关打开时）'],
];

let fail = 0;
for (const [url, expect, desc] of cases) {
  const got = run(url, [true]);
  const ok = (expect === 'PASS') ? (got === '__PASS__') : (got !== '__PASS__');
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} ${desc.padEnd(22)} ${url}\n    -> ${got}`);
}

// 开关为 false 时必须全部放行
const offCases = [
  ['https://docer-api.wps.cn/proxy/recom/v1', [false], 'docer 关'],
  ['https://aippt.wps.cn/aippt', [false], 'aippt 关'],
  ['https://tiance.wps.cn/x', [false], 'track 关'],
];
for (const [url, arg, desc] of offCases) {
  const got = run(url, arg);
  const ok = got === '__PASS__';
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} ${desc.padEnd(22)} ${url}\n    -> ${got}`);
}

// update 默认 false：get.wps.cn 应放行
const gotUpd = run('https://get.wps.cn/checkupdate', [false]);
if (gotUpd !== '__PASS__') { fail++; console.log('✗ update 默认关闭却拦了 get.wps.cn'); }
else console.log('✓ update 关闭时放行 get.wps.cn');

// 类型必须对：Web 页面给 HTML，JSON 接口给 {}。给错类型客户端会解析失败。
const bodyOf = (url) => run(url, [true]);
const ippt = bodyOf('https://docer-api.wps.cn/proxy/ippt/api/gen');
if (/<!doctype/i.test(ippt)) { fail++; console.log('✗ iPPT 接口返回了 HTML，应为 JSON'); }
else console.log('✓ iPPT 接口返回 JSON');
if (!/<!doctype/i.test(bodyOf('https://aippt.wps.cn/aippt'))) { fail++; console.log('✗ AI PPT 页面未返回空 HTML'); }
else console.log('✓ AI PPT 页面返回空 HTML');

console.log(fail === 0 ? '\n全部通过' : `\n失败 ${fail} 项`);

// ── 附加检查：插件 [Script] 行里的正则是脚本能不能被触发的唯一入口 ──
// 只测脚本逻辑不够，如果 .lpx 里的行正则写错，脚本永远不会被调用。
const lpx = fs.readFileSync('/Users/r.bubble/WorkBuddy/2026-12-04-15-28-51/wps-noad/WPS_NOAD.lpx', 'utf8')
  + fs.readFileSync('/Users/r.bubble/WorkBuddy/2026-12-04-15-28-51/wps-noad/WPS_CLOUD_OPS.lpx', 'utf8');
const lines = lpx.split('\n').filter(l => l.startsWith('http-response '));
const targets = [
  ['https://docer-api.wps.cn/proxy/recom/v1', '稻壳推荐'],
  ['https://docer-api.wps.cn/proxy/client/pay_pop/v2/config', '付费弹窗'],
  ['https://docer-api.wps.cn/proxy/docer/partner.php/client-activity-popup', '活动弹窗'],
  ['https://docer-api.wps.cn/deliver/page/v1/floor', '首页楼层'],
  ['https://pendant.docer.wps.cn/pendant/v1', '挂件'],
  ['https://aippt.wps.cn/aippt', 'AI PPT'],
  ['https://docer-api.wps.cn/proxy/ippt/api', 'iPPT'],
  ['https://vipapi.wps.cn/vas_label_svr/v1/vip/recommend', '会员推荐'],
  ['https://tiance.wps.cn/api/market/activity', '埋点'],
  ['https://qpush.wps.cn/x', '推送'],
  ['https://get.wps.cn/checkupdate', '更新'],
  ['https://woa.wps.cn/api/v1/home/banner/list', '云运营位-横幅'],
  ['https://365.kdocs.cn/api/guide/popup', '云运营位-引导'],
];
let lineFail = 0;
for (const [url, desc] of targets) {
  const hit = lines.some(l => {
    const re = l.split(' ')[1];
    try { return new RegExp(re).test(url); } catch (e) { return false; }
  });
  if (!hit) { lineFail++; console.log(`✗ 插件行正则未覆盖: ${desc} ${url}`); }
}
console.log(lineFail === 0 ? '✓ 插件行正则全部命中' : `✗ 插件行正则缺失 ${lineFail} 项`);

process.exit(fail === 0 && lineFail === 0 ? 0 : 1);
