// ============================================================
// wps_ops.js —— WPS 云运营位清理（Loon）
// 仓库: https://github.com/Rbubblee/wps-noad
//
// 处理两类由服务端下发的界面元素：
//   A. 运营位 policy 接口 plus.wps.cn/ops/opsd/api/v1|v3/policy
//      按 window_key 识别，命中后返回「服务端没有投任何活动」时的标准空包，
//      客户端拿不到内容自然不渲染。
//   B. 侧栏导航配置 plussvr.wps.cn/cmgr/v1/companies/<id>/configs/navigationbar
//      响应里每个 app 是一项（docs/message/docer/wpsaippt…），
//      把不需要的 app_id 从 value（内层 JSON 字符串）里删掉再原样返回。
//
// 依据来自真实抓包，见 tests/fixtures/*.json。
// ============================================================

// 服务端「无活动」时的标准响应，照着它构造，客户端不会当异常
var EMPTY_POLICY = '{"data":[],"debug":{"entity_model":null},"kernel_version":"V3","policy_id":0,"policy_name":"","task_id":0,"total":0}';

// 要清掉的运营位 key。前两个是重点：
//   recentlist_top_banner              「最近」列表顶部横幅（设置文件自动上云…）
//   dystartpage_operationmenu_leftbutton2  「管理后台」按钮
// 其余是弹窗 / 引导 / 活动面板，同一个内核下发，一起清。
// 注意：不要碰 visibility_* 系列，那是 AI 功能的可见性开关，动了会影响功能。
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

// 侧栏里要删掉的 app_id：稻壳、AI PPT。其余（文档/消息/邮箱/会议/日历…）保留
var NAV_REMOVE = ['docer', 'wpsaippt'];

function readArg() {
  try {
    var a = $argument;
    if (typeof a === 'undefined' || a === null) return true;
    if (typeof a === 'boolean') return a;
    if (Object.prototype.toString.call(a) === '[object Array]') {
      if (!a.length) return true;
      if (typeof a[0] === 'boolean') return a[0];
      if (typeof a[0] === 'string') return a[0].toLowerCase() !== 'false';
      return true;
    }
    var s = String(a).toLowerCase();
    return !(s === 'false' || s === '0');
  } catch (e) { return true; }
}

function getQueryParam(url, name) {
  var i = url.indexOf('?');
  if (i < 0) return '';
  var q = url.slice(i + 1).split('#')[0];
  var parts = q.split('&');
  for (var k = 0; k < parts.length; k++) {
    var kv = parts[k].split('=');
    if (decodeURIComponent(kv[0]) === name) return decodeURIComponent(kv[1] || '');
  }
  return '';
}

function done(body, isHtml) {
  return $done({
    status: 200,
    headers: { 'Content-Type': isHtml ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8' },
    body: body
  });
}

// ── B. 侧栏导航：把指定 app 从内层 JSON 字符串里删掉 ──────────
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
  try { console.log('[WPS-Ops] navbar 精简: ' + NAV_REMOVE.join(',')); } catch (e) {}
  return $done({ body: JSON.stringify(obj) });
}

(function main() {
  var url = '';
  try { url = ($request && $request.url) || ''; } catch (e) {}
  if (!url) { try { url = ($response && $response.url) || ''; } catch (e) {} }
  if (!url) return $done({});

  if (!readArg()) return $done({});   // 开关关闭，原样放行

  // B. 侧栏配置
  if (/\/cmgr\/v1\/companies\/\d+\/configs\/navigationbar/.test(url)) {
    var raw = '';
    try { raw = $response && $response.body ? $response.body : ''; } catch (e) {}
    if (!raw) return $done({});
    return handleNavigationBar(raw);
  }

  // A. 运营位 policy
  if (/\/ops\/opsd\/api\/v\d+\/policy/.test(url)) {
    var key = getQueryParam(url, 'window_key');
    if (key && KILL_KEYS.indexOf(key) >= 0) {
      try { console.log('[WPS-Ops] 拦运营位 ' + key); } catch (e) {}
      return done(EMPTY_POLICY, false);
    }
  }

  return $done({});
})();
