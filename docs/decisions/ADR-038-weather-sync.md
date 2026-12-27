# ADR-038: 天气感知与时空同步系统架构与隐私边界 (Weather Sync System)

## Status
Accepted

## Date
2026-06-18

## Context
我们希望为桌宠引入天气感知能力（如根据本地时间进入清晨、白天、黄昏、深夜；根据天气展示特效、台词）。但在桌面端引入网络功能面临以下挑战：
1. **隐私问题**：自动定位或上传本地状态可能引发用户隐私担忧。
2. **网络稳定性**：免费/免 Key 的 API（如 Open-Meteo）在中国大陆访问不稳定，而国内方案（和风天气等）需用户提供 API Key，会带来使用门槛。
3. **架构安全**：直接在 Renderer 层请求外部网络打破了现有的安全边界，并使得渲染层过于臃肿。

## Decision
我们决定实施一个分离的**时空同步架构**，分为“本地时段基础层”与“零配置天气同步层”，并制定严格的通讯合约与降级策略：

1. **服务隔离与边界**：
   - `WeatherSyncService`（主进程）：负责所有网络请求、缓存、轮询、城市地理编码与数据归一化。在解析用户输入的城市名称时，通过内置 `WELL_KNOWN_CITY_ALIASES` 预解析高频大都市别名，并采用 `count=10` 多候选与 `population` 常住人口降序优选策略，彻底杜绝简写单字命中重名乡村，并完美支持带修饰词 (`City, Country`) 的精确过滤查询。
   - `WeatherAwarenessSystem`（渲染进程）：只接收主进程通过 IPC 传来的抽象 Payload（例如 `timePhase: 'day', weatherKind: 'rain'`），绝对不接触原始 API 响应，也不包含网络请求代码。

2. **时段更替降级原则 (Local-First)**：
   - 渲染层必须根据本地机器时钟以 1 分钟为间隔独立计算时段 (`timePhase`: `morning`/`day`/`dusk`/`night`)。
   - 如果网络请求超时、断开或设置禁用，时段和本地光照遮罩不能受影响，此时将 `weatherKind` 降级为 `'unknown'`。

3. **权限与隐私**：
   - 天气功能默认关闭。用户需在设置中手动开启，并手动输入城市名称（不使用系统定位）。
   - 绝对不上传任何桌面宠物当前状态、截图或用户的标识数据到天气接口。

4. **Payload 合约**：
   - 包含字段：`active`, `source`, `timePhase`, `weatherKind`, `intensity`, `windIntensity`, `temperatureBand`, `isDay`, `stale`, `sampledAt`, `expiresAt`。
   - 主进程可额外携带经过值域清洗的 `weatherCode`, `temperature`, `precipitation`, `rain`, `showers`, `snowfall`, `windSpeed`, `windDirection`, `windGusts`，由 `WeatherAwarenessSystem` 转为 `clear`, `cloudy`, `overcast`, `rain`, `snow`, `windy`, `thunderstorm`, `heat`, `unknown` 等稳定状态。
   - 视觉排他优先级：当遇到雨、雪和雷暴 (`thunderstorm`) 时保持降水为主天气（优先级：`雷阵雨/雷暴 > 雨/雪 > 炎热 > 大风 > 晴/阴`）。其中当 `weatherKind === 'thunderstorm'` 时，为避免画面要素堆叠混乱，系统和粒子层会将 `windIntensity` 归一化为 `'none'`；大风仅在非雷暴状态下通过 `windIntensity` 叠加风痕；炎热 (`heat`) 通过自底向上的清透白金阳炎流线与脚底地表光晕表现，并伴有对应多语言 `weather_heat` 专属台词。
   - 性能约束：`WEATHER_MIN_REFRESH_MINUTES` 为 30 分钟，网络超时 `WEATHER_TIMEOUT_MS` 为 4000ms，连续失败冷却 `WEATHER_BACKOFF_MS` 为 20 分钟（常量统一维护在 `src/data/config.js`）。

## Alternatives Considered
- **强制使用和风天气 + 用户自带 Key (BYOK)**：虽然能解决国内网络问题，但对小白用户配置门槛太高，被否决。
- **由作者提供内置 API Key**：由于开源/免费分发模式，共用 Key 会被瞬间刷爆配额，被否决。
- **在 Renderer 直接用 `fetch` 请求天气**：违反 Electron 的隔离原则，并会导致重绘和网络逻辑耦合，被否决。

## Consequences
- 天气功能即使因网络问题失效，小白用户也只会感受到白天/黑夜的自然更替，体验平滑。
- 主进程和渲染进程的界限得到维护。
- 未来如果出现更好用的免 Key 国内服务，只需要修改 `WeatherSyncService`，Renderer 层代码无需改动。
- **后续更新 (2026-07-02)**: 天气同步扩展 Open-Meteo `current` 查询字段，主进程严格过滤 `null` 与空字符串并下发清洗后的 `windSpeed`、`windDirection`、`windGusts`；渲染进程新增 `windy`、`thunderstorm` 和 `windIntensity` 归一化，仍保持局部粒子表现和无行为惩罚边界。
- **后续更新 (2026-07-03)**: 天气同步扩展 Open-Meteo `current` 查询字段，额外清洗 `precipitation`、`rain`、`showers`、`snowfall`，渲染进程用雨/雪量对 WMO code 做保守相态纠偏，避免 API 边界条件把实际下雨误显示为下雪。
- **后续更新 (2026-07-10)**: 天气同步与感知系统扩展对极端高温 (`heat`) 的支持。确定高温判定门槛 (≥35℃，即 `temperatureBand === 'hot'`)，确立降雨/雪/雷暴优先于高温的排他优先级；热浪采用通透白炽亮银/白金阳炎流光 (`S型蛇形摆动`) 与脚底真实投影区 (`top: 94%~100%`) 的地表呼吸光晕，确保不带黄色杂沙感且与饥饿桔红光圈 (`.pet--hungry`) 彻底隔离。同时为中、英、日三语补充专属的 `weather_heat` 炎热闲聊台词。
- **后续更新 (2026-07-13)**: 强化主进程地名解析 (`resolveCityToCoordinates`) 准确度与海外/多候选兼容性。新增高频常用国际都会别名映射库 (`WELL_KNOWN_CITY_ALIASES`)，自动将简称（如 `东京`、`大阪`、`伦敦`、`巴黎`、`纽约` 等）转换为底层强索引关键词；并将 Open-Meteo Geocoding 接口候选上限扩至 `count=10`，对有效候选基于常住人口 (`population`) 降序优选。这既解决了中文简写误命中同名村镇的痛点，又完美兼容带有国家/行政区修饰（如 `London, Canada`）的精确过滤查询。
- **后续更新 (2026-07-13)**: 明确并精简雷暴与大风同时发生时的视觉优先级。当主天气为雷雨/雷暴 (`thunderstorm`) 时，由于本身已具备高密度的局部降雨与低频闪电特效，系统层与渲染层统一将 `windIntensity` 抑制为 `'none'`，不额外叠加刮风特效，确保画面主次分明、避免元素过多造成杂乱。

## Amendments

### 2026-10-06: 城市异步查询与设置仲裁保护 (R6)
在 `WeatherSyncController.js` 中为城市异步解析引入 `weatherSyncCityRequestId` 请求仲裁机制，并在查询完成时重新读取最新的持久化设置（包括 `enabled` 开关状态和刷新频率）：
1. 在途城市地理编码期间，若用户通过托盘关闭了天气同步，城市查询完成后将保留 `enabled: false`，杜绝旧查询用发起前的快照无条件覆盖写盘将同步意外“复活”。
2. 多次连续提交城市或关闭并重新打开城市设置窗口导致并发查询时，较早发起的请求在其结果返回时若已被较新请求取代，将直接被丢弃（返回 `{ success: false }`），确保界面和存储始终与最新的城市查询结果对齐。

### 2026-10-07: 保留尚未落盘的开关意图
城市查询结算时改为合并控制器内存中的最新 `enabled` 和刷新间隔。开启同步可能仍在为旧城市地理编码，此时持久化设置尚未更新，不能以旧存档覆盖已显示在托盘上的新选择。城市结果接管后，旧设置请求只能被丢弃，其开关意图已合并至新城市，不会因查询完成顺序不同而丢失。

### 2026-11-18: 天气请求降级后按短周期（10 分钟）重试
`WeatherSyncController.startWeatherSync()` 将固定周期的 `setInterval` 改为按单次调度链驱动的 `setTimeout`：当单次天气拉取最终返回 `fallback: true` 时（包括启动或周期刷新失败后保留 `weatherSyncLastPayload` 旧缓存的场景），下次拉取按 `Math.min(refreshIntervalMinutes * 60 * 1000, FALLBACK_TTL_MS)`（默认 10 分钟）短周期重试，并在定时器到期时调用 `resetWeatherCache()` 绕过因时钟微小抖动残留的 `FALLBACK_TTL_MS` 服务层缓存（2026-12-01 起正常周期的定时器到期时也会调用，见下方修订）；一旦某次重试成功拿到有效天气数据，即保存最新缓存、推送给渲染层并切回原本的 `refreshIntervalMinutes`（如 60 分钟）正常刷新周期。定时重试仅执行单次请求（不再重复冷启动二次握手），避免长时间离线时无意义双倍请求。

### 2026-11-18: 更正「性能约束」中的超时与退避常量
「Decision」第 4 条所列 `WEATHER_MIN_REFRESH_MINUTES`（30 分钟）、`WEATHER_TIMEOUT_MS`（4000ms）与 `WEATHER_BACKOFF_MS`（20 分钟）从未被生产代码引用，已从 `src/data/config.js` 移除，实际生效的值由 `weatherSyncService.js` 内部维护：请求超时为 `WEATHER_FETCH_TIMEOUT_MS`（10 秒，兼容企业代理下较慢的首个响应）、城市地理编码超时为 `GEOCODE_TIMEOUT_MS`（30 秒）、失败后的退避为 `FALLBACK_TTL_MS`（10 分钟，见上一条修订）、最短刷新间隔为 `MIN_REFRESH_INTERVAL_MINUTES`（30 分钟）。原正文保留为历史记录，以本条为准。

### 2026-11-20: 自写 `store.onDidChange` 同步重入守卫
`WeatherSyncController.saveWeatherSyncSettings()` 在执行 `store.set('weatherSyncSettings', normalized)` 期间通过 `isSavingWeatherSettings`（`try/finally`）标记自写状态，使 `store.onDidChange` 监听器忽略本次自写触发的同步回调，避免在真实 `electron-store`（`conf`）中重入 `updateWeatherSyncSettings()` 造成重复写盘及中止首次在途天气请求；外部手动修改配置触发的 `store.onDidChange` 仍正常生效。

### 2026-11-22: 更正极端高温 (`heat`) 判定温度阈值
`WeatherAwarenessSystem.temperatureToBand()`（`src/systems/WeatherAwarenessSystem.js`）的 `'hot'` 判定阈值自 2026-08-26（`e864fb4`）起由 `≥35℃` 下调为 `≥33℃`（`< 33` 为 `'warm'`，达到或超过 `33°C` 即进入 `'hot'` 并触发 `'heat'`）。「Consequences」中 2026-07-10 的记录保留当时的 `≥35℃` 作为历史，以本条为准。

### 2026-12-01：定时刷新绕过内存缓存、缓存年龄校验与设置归一化边界
1. `WeatherSyncController.startWeatherSync()` 的 `scheduleNext()` 定时器到期时，不论上一次结果是否为 `fallback`，都以 `doFetch({ bypassFallbackCache: true })` 先调用 `resetWeatherCache()` 再请求（`66bfe0a`；此前只有失败重试定时器这样做）。每次定时刷新因此都会实际发起请求，不再取决于内存缓存的年龄判断。启动时的首次拉取不绕过缓存。
2. `weatherSyncService.fetchWeather()` 命中内存缓存的条件由 `ageMs < ttlMs` 改为 `ageMs >= 0 && ageMs < ttlMs`（`ageMs = Date.now() - lastWeatherFetchTime`，坐标仍须一致）。系统时间回拨后 `ageMs` 为负，不再被当作新鲜缓存。
3. `normalizeSettings()`（`777c67a`）：`lat` 只接受 `[-90, 90]`、`lon` 只接受 `[-180, 180]` 内的有限数字，否则为 `null`；`refreshIntervalMinutes` 只接受有限数字，并夹紧到 `[MIN_REFRESH_INTERVAL_MINUTES, MAX_REFRESH_INTERVAL_MINUTES]`（30–1440 分钟），其他值（空串、布尔、`null`、数字字符串等）回退默认 60 分钟。此前用 `Number()` 转换，空串、`null`、`false` 会变成 `0` 再被夹到 30 分钟，且没有上限。

### 2026-12：本地时段扩展为五段与 10 秒节流
`WeatherAwarenessSystem` 实际将本地时段划分为五个阶段（`morning` / `day` / `dusk` / `evening` / `night`，与 `CONFIG.TIME_PHASES` 一致，其中 `evening` 自 20:00 起），且 `updateLocalTimePhase()` 在渲染循环中采用 `10000ms` 节流检测分钟变化（系统时间回拨时立即穿透节流重算），替代「Decision」第 2 条初稿中的四段 1 分钟描述。

### 2026-12-25：离线缓存 TTL 重验与 Electron `net` 响应 `aborted` 快失败
1. `WeatherSyncController.startWeatherSync()` 的 `doFetch()` 在收到 `fallback: true` 且内存中持有 `cachedPayload` 时，不再无限期沿用旧缓存，而是重新调用 `getStoredWeatherPayload(settings)` 按 `WEATHER_SYNC_LAST_PAYLOAD_TTL_MS`（2 小时）重验；缓存过期后清空 `cachedPayload` 并向渲染进程下发 `fallback` 载荷，避免长时间离线时持续展示过时天气。
2. `weatherSyncService.js` 的 `requestJsonWithElectronNet()` 为响应对象注册 `res.on('aborted', ...)` 监听，在底层连接中断时立即以 `Response aborted` reject，避免请求悬空直至超时计时器触发。
