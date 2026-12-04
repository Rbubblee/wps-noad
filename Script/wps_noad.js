// ============================================================
// wps_noad.js —— WPS Office 去广告（Loon 插件脚本）
// 仓库: https://github.com/Rbubblee/wps-noad
//
// 一个文件管三件事，对应插件里的开关：
//   1. 接口里的广告数据（稻壳推广位 / AI PPT / 会员推荐 / 埋点 / 推送 / 更新）
//      —— 按 URL 路径匹配，命中返回 {} 或空 HTML。
//   2. 服务端下发的运营位（顶部横幅、管理后台按钮、各类弹窗）
//      —— plus.wps.cn 的 policy 接口，按 window_key 识别，
//         返回「服务端没投活动」时的标准空包。
//   3. 侧栏导航配置（稻壳 / AI PPT 图标）
//      —— plussvr.wps.cn 的 navigationbar 接口，从下发列表里删掉指定 app。
//
// 原则：
//   - 只掐推广位，不掐功能。模板搜索/预览/下载、云文档、登录、协作一律不动。
//   - 返回 200 + 空数据而不是断连，客户端不会弹「网络异常」反复重试。
//   - 每个开关独立；参数为 false 时原样放行。
//
// 依据均来自真实抓包，样本见 tests/fixtures/。
// ============================================================

// 服务端「无活动」时的标准响应，照着它构造，客户端不会当异常
var EMPTY_POLICY = '{"data":[],"debug":{"entity_model":null},"kernel_version":"V3","policy_id":0,"policy_name":"","task_id":0,"total":0}';

// 要清掉的运营位 key：
//   recentlist_top_banner                 「最近」列表顶部横幅（设置文件自动上云…）
//   dystartpage_operationmenu_leftbutton2 「管理后台」按钮
// 其余是弹窗/引导/活动面板，同一内核下发，一起清。
// 不要碰 visibility_* 系列，那是 AI 功能可见性开关，动了会影响功能。
var KILL_KEYS = [
  'recentlist_top_banner',
  'dystartpage_operationmenu_leftbutton2',
  'home_left_pop',
  'home_right_pop',
  'pc_right_panel_activity',
  'work_guide',
  'workbench_entry_tips',
  'im_top_banner',
  'corp_popup_priority',
  'office_xiezuomessagedialog_new',
  'wpsdrive_file_push_notification',
  'wps365_home_frame_left_company_featuredkit'
];

// 侧栏里要删掉的 app_id：稻壳、AI PPT。其余（文档/消息/邮箱/会议/日历/应用）保留
var NAV_REMOVE = ['docer', 'wpsaippt'];

// 广告接口匹配表：从上到下命中即止，mode 与插件开关同名
var ROUTES = [
  // ── AI PPT / AI 建站 ──────────────────────────────────────
  // aippt.wps.cn 是整页 Web 应用（给空 HTML），
  // docer 的 /proxy/ippt 是 JSON 接口（给 {}），两者不能混。
  { mode: 'aippt', re: /^https?:\/\/aippt\.wps\.cn(\/|$|\?)/i },
  { mode: 'ippt', re: /^https?:\/\/docer-api\.wps\.cn\/proxy\/ippt(\/|$|\?)/i },

  // ── 稻壳推广位（模板搜索/预览/下载不在其中）──────────────
  { mode: 'docer', re: /^https?:\/\/docer-api\.wps\.cn\/proxy\/recom(\/|$|\?)/i },
  { mode: 'docer', re: /^https?:\/\/docer-api\.wps\.cn\/proxy\/client-mall(\/|$|\?)/i },
  { mode: 'docer', re: /^https?:\/\/docer-api\.wps\.cn\/proxy\/chuangkit(\/|$|\?)/i },
  { mode: 'docer', re: /^https?:\/\/docer-api\.wps\.cn\/proxy\/client\/pay_pop(\/|$|\?)/i },
  { mode: 'docer', re: /^https?:\/\/docer-api\.wps\.cn\/proxy\/docer\/partner\.php\/(client-activity-popup|api\/startup)/i },
  { mode: 'docer', re: /^https?:\/\/docer-api\.wps\.cn\/deliver\/(page|meta|topic)\/v1\/(floor|rec)(\/|$|\?)/i },
  { mode: 'docer', re: /^https?:\/\/(pendant|client-mall|recom|chuangkit)\.docer\.wps\.cn(\/|$)/i },
  // 稻壳商城页面（真实抓包确认：clientweb.docer.wps.cn/docer-client-mall/ssr/）
  { mode: 'docer', re: /^https?:\/\/clientweb\.docer\.wps\.cn\/docer-client-mall(\/|$|\?)/i },

  // ── 会员 / 付费转化位 ────────────────────────────────────
  { mode: 'vip', re: /^https?:\/\/vipapi\.wps\.cn\/vas_label_svr\/v1\/vip\/recommend(\/|$|\?)/i },
  { mode: 'vip', re: /^https?:\/\/vipapi\.wps\.cn\/web\/docerpay(\/|$|\?)/i },

  // ── 数据上报 / 活动埋点 ──────────────────────────────────
  { mode: 'track', re: /^https?:\/\/tiance\.(wps\.cn|wpscdn\.cn|kdocs\.cn)(\/|$)/i },

  // ── 营销推送通道 ─────────────────────────────────────────
  { mode: 'push', re: /^https?:\/\/(qpush|msgpush)\.wps\.cn(\/|$)/i },
  { mode: 'push', re: /^https?:\/\/push\.(wps\.cn|psvr\.wps\.cn)(\/|$)/i },

  // ── 后台更新 / 静默下载 ──────────────────────────────────
  { mode: 'update', re: /^https?:\/\/get\.wps\.cn(\/|$)/i },
  { mode: 'update', re: /^https?:\/\/package\.mac\.wpscdn\.cn(\/|$)/i },
  { mode: 'update', re: /^https?:\/\/downloader\.wps\.cn(\/|$)/i }
];

// 开关读取：兼容 [true] / {docer:true} / "false" / true
function readArg(key) {
  try {
    var a = $argument;
    if (typeof a === 'undefined' || a === null) return true;
    if (typeof a === 'boolean') return a;
    if (Object.prototype.toString.call(a) === '[object Array]') {
      if (!a.length) return true;
      if (typeof a[0] === 'boolean') return a[0];
      if (typeof a[0] === 'string') return a[0].toLowerCase() !== 'false';
      if (a[0] && typeof a[0] === 'object' && typeof a[0][key] === 'boolean') return a[0][key];
      return true;
    }
    if (typeof a === 'object') {
      if (typeof a[key] === 'boolean') return a[key];
      if (typeof a[key] === 'string') return a[key].toLowerCase() !== 'false';
      return true;
    }
    var s = String(a).toLowerCase();
    return !(s === 'false' || s === '0' || s === '');
  } catch (e) { return true; }
}

function detectMode(url) {
  if (!url) return null;
  for (var i = 0; i < ROUTES.length; i++) {
    if (ROUTES[i].re.test(url)) return ROUTES[i].mode;
  }
  return null;
}

function getQueryParam(url, name) {
  var i = url.indexOf('?');
  if (i < 0) return '';
  var parts = url.slice(i + 1).split('#')[0].split('&');
  for (var k = 0; k < parts.length; k++) {
    var kv = parts[k].split('=');
    if (decodeURIComponent(kv[0]) === name) return decodeURIComponent(kv[1] || '');
  }
  return '';
}

function finish(mode) {
  // AI PPT 是整页 Web 应用，给空 HTML，避免客户端拿到半截 JSON 报错
  if (mode === 'aippt') {
    return $done({
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
      body: '<!doctype html><html><head><meta charset="utf-8"><title></title></head><body></body></html>'
    });
  }
  // 其余一律空对象：客户端读不到广告位，就当没有
  return $done({
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: '{}'
  });
}

// 侧栏导航：把指定 app 从内层 JSON 字符串里删掉再原样返回
function handleNavigationBar(rawBody) {
  var obj;
  try { obj = JSON.parse(rawBody); } catch (e) { return $done({}); }
  if (!obj || !obj.data || !obj.data.length) return $done({});

  var changed = false;
  for (var i = 0; i < obj.data.length; i++) {
    var item = obj.data[i];
    if (!item || typeof item.value !== 'string') continue;
    if (item.key !== 'wps_pc_navigationbar_primary' && item.key !== 'wps_pc_navigationbar_more') continue;
    var apps;
    try { apps = JSON.parse(item.value); } catch (e) { continue; }
    if (Object.prototype.toString.call(apps) !== '[object Array]') continue;
    var kept = [];
    for (var j = 0; j < apps.length; j++) {
      var app = apps[j];
      if (app && NAV_REMOVE.indexOf(String(app.app_id)) >= 0) { changed = true; continue; }
      kept.push(app);
    }
    if (changed) item.value = JSON.stringify(kept);
  }

  if (!changed) return $done({});
  try { console.log('[WPS-NoAd] navbar 精简: ' + NAV_REMOVE.join(',')); } catch (e) {}
  return $done({ body: JSON.stringify(obj) });
}

(function main() {
  var url = '';
  try { url = ($request && $request.url) || ''; } catch (e) {}
  if (!url) { try { url = ($response && $response.url) || ''; } catch (e) {} }
  if (!url) return $done({});

  // ── 3. 侧栏导航配置（需要读 body 做改写）────────────────
  if (/\/cmgr\/v1\/companies\/\d+\/configs\/navigationbar/.test(url)) {
    if (!readArg('navbar')) return $done({});
    var raw = '';
    try { raw = ($response && $response.body) ? $response.body : ''; } catch (e) {}
    if (!raw) return $done({});
    return handleNavigationBar(raw);
  }

  // ── 2. 运营位 policy（返回标准空包）──────────────────────
  if (/\/ops\/opsd\/api\/v\d+\/policy/.test(url)) {
    if (!readArg('cloud')) return $done({});
    var key = getQueryParam(url, 'window_key');
    if (key && KILL_KEYS.indexOf(key) >= 0) {
      try { console.log('[WPS-NoAd] 拦运营位 ' + key); } catch (e) {}
      return $done({
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: EMPTY_POLICY
      });
    }
    return $done({});
  }

  // ── 1. 广告接口 ─────────────────────────────────────────
  var mode = detectMode(url);
  if (!mode) return $done({});
  if (!readArg(mode)) return $done({});

  try { console.log('[WPS-NoAd] block ' + mode + ' ' + url); } catch (e) {}
  return finish(mode);
})();
