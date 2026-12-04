# WPS 去广告 · Loon 插件

给 macOS / iOS 上的 WPS Office 掐掉推广位。规则不是从网上抄的名单，也不是猜的：域名来自本机 `wpsoffice.app`（3.1 GB）的字符串反查（596 个域名里筛出来的），界面运营位来自真实抓包（原始响应存在 `tests/fixtures/`）。

一个插件管两层：**接口里的广告数据**，和**服务端下发的运营位**。

```
https://raw.githubusercontent.com/Rbubblee/wps-noad/main/WPS_NOAD.lpx
```

## 先说清楚 Loon 能做什么、不能做什么

Loon 是代理层工具，只能改网络。所以：

| 能做 | 做不到 |
| --- | --- |
| 拦掉广告接口，客户端拿不到广告配置 | 关掉 WPS 的后台进程、常驻服务 |
| 让活动弹窗/首页推荐楼层返回空 | 改本地弹窗的文案（那在安装包里） |
| 停止埋点上报与营销推送 | 改客户端写死的界面结构与样式 |
| 清掉服务端下发的横幅/按钮，并删掉侧栏的稻壳与 AI PPT 图标 | — |

第三行那个「图标」值得单独说一句：**侧栏不是写死的**，是 `navigationbar` 配置下发的一项项 app。插件把这个配置里 `docer`、`wpsaippt` 两项删掉再返回，图标就不出现了——这不是障眼法，是真的从数据源上去掉了。

## 会被拦什么

| 开关 | 默认 | 拦的东西 |
| --- | --- | --- |
| 稻壳推广 | 开 | `/proxy/recom`、`/proxy/client-mall`、`/proxy/chuangkit`、`/proxy/client/pay_pop`、`client-activity-popup`、`api/startup`、`/deliver/page|meta|topic/v1/{floor,rec}`、`pendant/client-mall/recom/chuangkit.docer.wps.cn` |
| AI PPT | 开 | `aippt.wps.cn` 整站（返回空页）、`docer-api.wps.cn/proxy/ippt` |
| 会员推荐 | 开 | `vipapi.wps.cn/vas_label_svr/v1/vip/recommend`、`vipapi.wps.cn/web/docerpay` |
| 埋点上报 | 开 | `tiance.wps.cn` / `tiance.wpscdn.cn` / `tiance.kdocs.cn` |
| 营销推送 | 开 | `qpush` / `msgpush` / `push` / `push.psvr` |
| 后台更新 | **关** | `get.wps.cn`、`package.mac.wpscdn.cn`、`downloader.wps.cn` |
| 云运营位 | 开 | `plus.wps.cn` policy 接口里的横幅、管理后台按钮、首页弹窗与活动面板 |
| 侧栏精简 | 开 | `plussvr.wps.cn` 的 navigationbar 配置里，移除 `docer`、`wpsaippt` 两项 |

另外这四条不受开关控制，永远拦（纯广告域，拦了不影响任何功能）：

```
DOMAIN,abp.wps.cn,REJECT    # 广告投放落地页，路径形如 /p/wps/enter/AK20240408NYIIXB
DOMAIN,adc.wps.cn,REJECT    # 广告中心接口
DOMAIN,ad.wps.cn,REJECT     # 历史域兜底
DOMAIN,ads.wps.cn,REJECT
```

## 明确不碰的东西

模板搜索、模板预览、模板下载、封面生成、美化预览、账号登录、云文档、金山文档、协作，以及运营接口里的 `visibility_*` 系列（AI 功能可见性开关）。测试里有反例专门盯着这几条，跑 `node test_wps_noad.js` 会验证它们必须放行。

> 稻壳是 WPS 的模板库，既是功能也是广告位。所以这里不整段封 `docer-api.wps.cn`，只封 `/proxy/recom` 这类推广接口 —— 模板照样能搜能下，只是不再给你推「猜你喜欢」。

## 安装

1. Loon → 配置 → 插件 → 右上角 `+` → 粘贴下面的地址 → 保存
2. 打开 **MitM** 总开关，并确认证书已安装且被信任（macOS：钥匙串里把 Loon CA 设为「始终信任」）
3. 打开 **脚本** 全局开关（它和 MitM 是两个独立开关，只开 MitM 不生效）
4. 退出 WPS 再打开（`⌘Q`，不是关窗口）

```
主地址   https://raw.githubusercontent.com/Rbubblee/wps-noad/main/WPS_NOAD.lpx
备用地址 https://cdn.jsdelivr.net/gh/Rbubblee/wps-noad@__SHA__/WPS_NOAD.lpx
```

备用地址钉在某个提交上（`@__SHA__`），不受 jsDelivr 的 `@main` 缓存滞后影响。

> **导入后提示「插件不可用，不支持的操作系统」**：这是 `#!system` 字段造成的。本插件已移除该字段（Loon 里不填表示全平台可用），如果还看到这个提示，说明拿到的是旧版，删掉插件重新导入一次。
>
> 导入时报「文件 xxx.lpx 不存在」，基本都是**下载没成功**：Loon 先把插件存成临时文件再读，存不下来就报这个。raw.githubusercontent.com 在部分网络（尤其手机流量）下取不到，换上面的备用地址。
> 报错里的后缀如果显示成 `.ipx`，说明地址被截断或手输错了 —— Loon 只认 `.lpx`。

iOS 上同样可用，规则只依赖域名与路径。

## 云运营位是怎么实现的

首页那几样东西——顶部「设置文件自动上云」横幅、「管理后台」按钮、左栏稻壳和 AI PPT 图标——走的是**服务端下发的运营配置**，跟广告接口不是一套。原始响应长这样（`tests/fixtures/banner.json`）：

```json
{"data":[{"key":"text","value":"设置文件自动上云，关键数据自动备份，文件资产永不丢失"}],
 "policy_name":"【上云引导】最近列表banner","total":6}
```

| 界面元素 | 真实来源 | 处理方式 |
| --- | --- | --- |
| 顶部蓝条 | `plus.wps.cn/ops/opsd/api/v1/policy?window_key=recentlist_top_banner` | 返回空 `data` |
| 管理后台按钮 | 同接口，`window_key=dystartpage_operationmenu_leftbutton2` | 返回空 `data` |
| 左栏稻壳 / AI PPT | `plussvr.wps.cn/cmgr/v1/companies/<id>/configs/navigationbar` | 从下发列表里删掉 `docer`、`wpsaippt` |
| 首页弹窗 / 活动面板 | 同 policy 接口的 `home_left_pop`、`pc_right_panel_activity` 等 | 返回空 `data` |

关键点：返回的不是随便的空 `{}`，而是**服务端「今天没有活动」时的那种标准空包**（`{"data":[],"kernel_version":"V3","total":0,...}`）。客户端拿到的和「运营没投」一模一样，所以不会报错、不会重试。

要加要删的运营位 key 在 `Script/wps_noad.js` 顶部的 `KILL_KEYS`，侧栏要删的 app 在 `NAV_REMOVE`。

## 验证有没有生效

- Loon → 日志 → 筛选 `REJECT`，或看脚本日志里的 `[WPS-NoAd] block docer ...`
- 打开 WPS 的稻壳/首页，原来的活动弹窗、推荐楼层应该变成空白
- 想确认某条规则到底拦没拦：Loon → 请求记录 → 按域名过滤，看命中策略

## 出问题怎么退

单个开关关掉即可，不用删插件。如果整个 WPS 都不正常了（比如某个接口被误拦），把 `[MitM]` 里对应域名删掉，或直接停用插件 —— 所有改动都在网络层，不会在本地留下任何东西。

## 已知限制

- **WPS 若开了证书固定（pinning）**，被 MitM 的域名会直接握手失败。表现是「接口 100% 失败」而不是「被拦截」，效果上等价于屏蔽，但那几个域名的功能会一起没。
- 客户端如果对空 JSON 做了强校验，个别位置可能显示「加载失败」而不是空白 —— 这种情况把对应开关关掉就行。
- 「后台更新」默认关闭是有原因的：`get.wps.cn` 同时承载反馈页和其他入口，全拦会连带影响。

## 维护

想加新规则，按这个顺序来：

1. 打开 WPS，复现你要去掉的广告
2. Loon → 请求记录，找那条请求的域名与路径
3. 路径级能区分开就加到 `Script/wps_noad.js` 的 `ROUTES` 里（优先），整域都是广告才加到 `.lpx` 的 `[Rule]`
4. 跑 `node test_wps_noad.js`，确认新规则命中、且没误伤反例
5. 同时更新 `.lpx` 里对应的 `[Script]` 行正则与 `[MitM]` hostname —— 少一个脚本就不会被触发

## 文件

```
WPS_NOAD.lpx          插件本体（唯一一个），Loon 订阅这个
Script/wps_noad.js    全部拦截逻辑：广告接口 / 云运营位 / 侧栏配置
test_wps_noad.js      本地测试，含必须放行的反例
tests/fixtures/       真实抓包的原始响应，测试拿它当样本
images/wps_noad.png   图标，取自本机 WPS 安装包里的 wpsoffice.icns
```

## 免责

只做本地网络拦截，不改 WPS 任何文件。WPS 更新后接口可能变，规则会失效，属正常现象，按上面「维护」一节补规则即可。
