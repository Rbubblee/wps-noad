// ============================================================
// wps_noad.js —— WPS Office 去广告（Loon 插件脚本）
// 仓库: https://github.com/Rbubblee/wps-noad
//
// 设计原则：
//   1. 只掐「推广位」，不掐功能。稻壳的模板搜索/预览/下载、云文档、
//      登录、协作一律不动，所以按「路径」匹配而不是按域名整段掐。
//   2. 统一返回 200 + 空 JSON，而不是断连。客户端拿到空数据会当成
//      「今天没有广告位」，不会弹「网络异常」反复重试。
//   3. 每个开关独立；参数为 false 时原样放行，不干预。
//
// 由 WPS_NOAD.lpx 的 [Script] 行注入，$argument 是该条规则对应
// 开关的布尔值（[true] / [false] / {docer:true} 三种形态都兼容）。
// ============================================================

// 匹配表：从上到下命中即止，mode 与插件里的开关同名。
var ROUTES = [
  // ── 云下发的运营位 / 引导条（可选插件 WPS_CLOUD_OPS.lpx 使用）──
  // 首页是 CEF 网页，横幅由服务端配置接口下发，路径里通常带这些词。
  // 只匹配「路径」，json/js/css/图片等静态资源不受影响。
  { mode: 'cloud', re: /^https?:\/\/(woa\.wps\.cn|365\.kdocs\.cn|www\.kdocs\.cn)\/[^?#]*(banner|guide|onboard|activity|promotion|popup|operat|recommend|tips)[^?#]*/i },

  // ── AI PPT / AI 建站 ──────────────────────────────────────
  // 注意：aippt.wps.cn 是整页 Web 应用（给空 HTML），
  //       docer 的 /proxy/ippt 是 JSON 接口（给 {}），两者不能混。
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

// 开关读取：兼容 [true] / {mode:true} / "false" / true
function readArg(key) {
  try {
    var a = $argument;
    if (typeof a === 'undefined' || a === null) return true;
    if (typeof a === 'boolean') return a;
    if (Object.prototype.toString.call(a) === '[object Array]') {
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

(function main() {
  var url = '';
  try { url = ($request && $request.url) || ''; } catch (e) {}
  if (!url) { try { url = ($response && $response.url) || ''; } catch (e) {} }

  var mode = detectMode(url);
  if (!mode) return $done({});            // 不在名单里，放行
  if (!readArg(mode)) return $done({});    // 开关关闭，放行

  try { console.log('[WPS-NoAd] block ' + mode + ' ' + url); } catch (e) {}
  return finish(mode);
})();
