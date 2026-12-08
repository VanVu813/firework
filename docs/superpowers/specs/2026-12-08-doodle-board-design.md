# 涂鸦板 Doodle Board 设计文档

日期：2026-12-08
状态：待实现
所属项目：儿童乐园 Kids Land（/home/vanvu/tasks/firework）

## 意图与背景 Why

儿童乐园是一个 iPad 优先、零依赖的纯 HTML/CSS/原生 JS 多模块儿童应用，现有「放烟花」和「学字母」两个模块。首页已预留一张 🎨「Drawing 即将上线」的禁用卡片。本次新增第三个模块**涂鸦板**：让孩子自由画画，并能把作品保存下来、随时回看、分享给家长。

用户明确的硬需求：**作品能保存下来**（2026-12-08 对话确认）。

## 目标 Goals

1. 自由画布：手指 / Apple Pencil / 鼠标直接绘画，线条流畅无抖动
2. 工具：8 色调色盘、3 档笔粗细、彩虹渐变笔刷、橡皮、撤销、清空
3. Emoji 印章：8 个表情，点按画布即盖在手指位置
4. 保存作品到本地画廊：缩略图网格、看大图、删除、分享/保存
5. 中英双语（mergeI18n），与现有模块风格一致
6. 接入首页：启用 🎨 卡片，路由 `#/doodle` 与 `#/doodle/gallery`

## 非目标 Non-goals（本版不做）

- 涂色线稿模板（太阳/房子等底稿）——留待以后
- 把已存作品调出来继续画（重编辑）——留待以后
- 云端同步、账号、多图层的概念
- 音效（可选小彩蛋：印章/保存时轻响，复用 AudioEngine，非必须）

## 反目标 Anti-goals（出现即算失败）

- iPad 上绘画卡顿、线条抖动或断线
- 绘画时误触发页面滚动/缩放（canvas 必须 `touch-action: none`）
- 存储配额异常直接抛错给用户（需优雅降级）
- 应用升级或刷新后丢失孩子已保存的作品
- 返回 / 切换语言 / 进出画廊导致当前未保存的画作丢失
- 破坏现有两个模块（脚本加载顺序、路由、全局样式）

## 约束 Constraints

- 零依赖、无构建步骤，全部本地文件，完全离线可用
- 遵循现有模块模式：`Pages.X = { render(el), destroy() }`、`css/<module>.css`、`js/<module>/` 目录、`mergeI18n` 双语字典
- 路由在 `js/core.js` 的 `Router.routes` 注册；`index.html` 增加 `<link>` 与 `<script>`
- iPad 优先：触屏、devicePixelRatio 高清适配、横竖屏切换重绘、safe-area
- 复用 `js/abc/trace.js` 已验证的绘制基建：Pointer Events + `setPointerCapture` + DPR 缩放 + resize 重建

## 方案取舍 Approaches

讨论过三档（2026-12-08 对话）：

| 方案 | 内容 | 取舍 |
|------|------|------|
| A 基础画板 | 颜色/粗细/橡皮/撤销/清空 | 最小最稳，但对低龄儿童趣味不足，弃 |
| B 画板+印章 | A + emoji 印章 + 彩虹笔刷 | 趣味性好、零依赖，但缺保存 |
| C B+模板+保存 | B + 涂色模板 + 画廊保存/导出 | **用户要求保存，取 B 的功能 + C 的保存画廊；模板砍掉** |

用户拍板：**作品能保存下来**（硬需求）。其余为 builder 决定、用户已认可：

- 存储用 **IndexedDB** 而非 localStorage：localStorage 仅 ~5MB，存几张画即满；IndexedDB 零依赖、iPad Safari 原生支持、配额大
- 存**全分辨率 PNG**（线条清晰），画廊上限 **20 幅**，超出自动删最旧
- 缩略图**不存盘**，展示时用 blob 实时压缩生成（canvas 缩放 + `toDataURL('image/jpeg', 0.7)` 或 `createImageBitmap`）
- 分享用 **Web Share API**（`navigator.share({files})` → iPad 系统分享：存照片/隔空投送）；不支持时降级为 `<a download>` 下载 PNG

Reviewer 审读后用户追加拍板（2026-12-08）：

- 画布底色：**带一点黄的护眼纸色**（暖米黄奶油色，具体值 builder 定，参考 #FAF3E0 一类），非纯白——护眼；保存的 PNG 因此不透明，没有透明通道分享到照片 App 被压黑的问题
- 未保存作品：**跨页面保留**——笔迹状态挂模块级，返回/进画廊/切语言都不丢，只有「清空」重置；保存后画布保留

## 功能设计 Feature Design

### 画板页 `#/doodle`（Pages.doodle）

布局（沿用 abc 模块的页头+主体+底部工具栏结构）：

```
← 返回   🎨 涂鸦板            🔊 中   （外壳顶栏，已有）
┌──────────────────────────────────────┐
│            全屏画布                   │
├──────────────────────────────────────┤
│ 🟥🟧🟨🟩🟦🟪⬛🟫   粗细 ▁▃▅（三档）   │
│ 🌈彩虹  🧽橡皮  ↩️撤销  🗑️清空  💾保存 │
│ 🐱 🚗 ⭐ 🎈 🌸 ⚽ 🍩 🦋  （印章行）    │
└──────────────────────────────────────┘
```

- 画布底色：护眼奶油纸色（微黄，builder 定具体值）；画布容器圆角 + 轻阴影，像暗色桌面上的纸
- 调色盘 8 色（儿童高饱和色系，具体色值 builder 定，参考现有 css 变量风格）；**不含白色**——纸上白色看不见，空出的一色用棕色/粉色等替代
- 选中印章后，点按画布在触点盖 emoji（`fillText`，尺寸随笔档缩放或固定，builder 定）；印章与画笔互斥为当前工具
- 彩虹笔刷：沿路径每段 hue 递增（`hsl(h, 100%, 50%)` 逐段描边）
- 橡皮：以画布底色涂抹（比 destination-out 合成更简单，保存结果一致）
- 撤销：维护**操作列表**（op list：每笔的 tool/color/size/点集，或印章的 x/y/emoji），撤销=弹出栈顶并重放。不做全画布快照栈（DPR 下每张 ~20MB，不可行）。「清空」也压入 `{tool:'clear'}` 哨兵操作——误清空可一键撤销恢复
- 清空：需二次确认（应用内气泡，不用 `window.confirm`），风格参考 trace.js 的 done-bubble
- 保存：`canvas.toBlob('image/png')` → 存 IndexedDB → 顶部轻提示「已保存 ⭐」（toast 气泡，1.5s 消失）
- 画布 resize / 横竖屏切换：按 op list **重放重建**（笔迹坐标以 CSS 像素归一化存储，重放时乘 DPR）。注意：trace.js 的 setup() 在 resize 时会清笔迹，本模块**不复用**该行为
- 触摸：`touch-action: none`；只处理 `e.isPrimary`；手指与 Apple Pencil 均可画

### 状态持久化：当前画作跨页面保留

- 笔迹 op list 与当前工具状态挂在**模块级**（独立 DoodleBoard 对象或 `Pages.doodle.board`），不在页面 render 里新建
- `render()` 重建画布并按 op list 重放当前画作；`destroy()` 只解绑事件、清 DOM，**不清状态**
- 由此：返回再进入、进画廊、切换语言（`App.setLang` 会 `Router.render()` 重建页面）都不丢画
- 只有「清空」（二次确认，且可撤销）重置画布；点保存**不**清画布（孩子可继续画）

### 画廊页 `#/doodle/gallery`（Pages.doodleGallery）

```
← 返回   🖼️ 我的作品 (12/20)         中
┌────────┬────────┬────────┐
│ 缩略图 │ 缩略图 │ 缩略图 │  ← 按时间倒序，点按看大图
└────────┴────────┴────────┘
大图页：🗑️ 删除   📤 保存/分享
```

- 大图为**页面内浮层**（不新增路由，路由表只有画板/画廊两页）：点缩略图弹出，内含 删除 / 分享保存 / 关闭
- 空画廊：友好占位文案（双语）+「去画画」按钮跳 `#/doodle`
- 删除：应用内二次确认气泡；删除后刷新网格
- 分享/保存：blob → File → `navigator.canShare({files})` 可用则 `navigator.share`；否则 `URL.createObjectURL` + `<a download="doodle-<ts>.png">`，用完 revoke
- 画廊入口：画板工具栏 🖼️ 按钮；首页卡片仍只进画板（保持简单）

### 存储层 js/doodle/store.js

- IndexedDB：库名 `kl-doodle`，objectStore `works`，`keyPath: 'id'`，autoIncrement
- 记录结构：`{ id, ts, blob, w, h }`（blob 为 PNG）
- 写入时检查数量，超过 20 幅按 `ts` 删除最旧
- API 建议：`DoodleStore.add(blob, w, h)`、`DoodleStore.list()`（ts 倒序）、`DoodleStore.remove(id)`、`DoodleStore.count()`；全部 Promise 化
- IndexedDB 不可用（如隐私模式限制）时：保存按钮给出双语提示「无法保存」，不崩溃

### 接入改动（对现有文件的修改）

- `js/core.js`：routes 增加 `{ re: /^#\/doodle$/, page: 'doodle' }`、`{ re: /^#\/doodle\/gallery$/, page: 'doodleGallery' }`
- `index.html`：`<link rel="stylesheet" href="css/doodle.css">`；`<script src="js/doodle/store.js">`、`js/doodle/main.js`、`js/doodle/gallery.js`（放在 abc 模块之后、boot.js 之前）
- `js/home.js`：🎨 卡片由 disabled 改为可点，`data-go="#/doodle"`；i18n 增加 `doodleName`（涂鸦板/Doodle）
- 新文件：`css/doodle.css`、`js/doodle/store.js`、`js/doodle/main.js`、`js/doodle/gallery.js`

### i18n 词条（mergeI18n，双语）

至少包含：doodleName、galleryName、save、savedToast、clear、clearConfirm、undo、eraser、rainbow、stampHint、share、delete、deleteConfirm、emptyGallery、goDraw、saveFailed。key 命名与现有模块风格一致，builder 可微调。

## 留给 Builder 的 Things Left to the Builder

- 纸色与调色盘具体色值、印章默认尺寸、toast/确认气泡的样式细节（在现有设计语言内）
- op list 重放的性能细节（大量笔迹时的绘制节流；`getCoalescedEvents` 可选优化）
- 缩略图生成方式（createImageBitmap vs Image+objectURL，builder 选）
- 印章/保存是否加轻音效（复用 AudioEngine，可选）
- 测试与验收清单（iPad 触屏、横竖屏、20 幅上限、分享降级路径、删除确认）

## 工作量估计

中等模块：画板与现有 trace 页规模相当；画廊 + IndexedDB 存储为新增但不复杂。预计 1–2 个实现会话。