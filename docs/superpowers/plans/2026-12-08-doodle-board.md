# 涂鸦板 Doodle Board 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为儿童乐园新增涂鸦板模块：自由绘画（调色盘/粗细/彩虹笔刷/橡皮/印章/撤销/清空），作品保存进本地画廊（缩略图/大图/删除/分享）。

**Architecture:** 沿用现有模块模式（`Pages.X = {render, destroy}` + hash 路由 + `mergeI18n` 双语）。绘画状态挂在模块级 `DoodleBoard` 对象（op list 操作列表，跨页面/切语言保留），存储走独立 `DoodleStore`（IndexedDB），画板页与画廊页各一个 `Pages` 对象。

**Tech Stack:** 纯 HTML/CSS/原生 JS（零依赖、无构建、完全离线）；Canvas 2D + Pointer Events；IndexedDB；Web Share API（降级 download）。

**Spec:** `docs/superpowers/specs/2026-12-08-doodle-board-design.md`

## Global Constraints

- 零依赖、无构建步骤、全部本地文件、完全离线可用
- 遵循现有模块模式：`Pages.X = { render(el), destroy() }`、`mergeI18n` 双语字典、`Router.routes` 注册、模块脚本在 `js/boot.js` 之前加载
- 不得破坏现有 fireworks / abc 模块（脚本顺序、路由、全局样式）
- iPad 优先：devicePixelRatio 高清适配、`touch-action: none`（body 已全局设置）、页面不滚动不缩放
- 验证方式：本项目无测试框架（零依赖是硬约束，仓库亦无测试惯例）——每个任务的验证 = `node --check` 语法检查 + 浏览器控制台断言脚本（精确到期望值）+ 人工验收清单。本地服务：`cd /home/vanvu/tasks/firework && python3 -m http.server 8000`，打开 `http://localhost:8000`
- 提交惯例：中文 conventional commits（`feat:` / `docs:`），在 `feature/doodle-board` 分支上逐任务提交

## Review Focus

规格隐含、但各任务测试未直接覆盖、最容易在使用中咬人的五类情况（每行已在 owning task 的验证步骤中钉住）：

1. **撤销语义**：连画多笔后撤销必须只去掉最后一笔，且重放结果与实时绘制逐像素一致 → Task 3 控制台断言（ops 计数 + 像素采样）
2. **切语言/返回丢画**：绘画中途点 EN/中 或 ←返回/🏠首页 再回来，画作必须还在（`App.setLang` 会 `Router.render()` 重建页面，状态挂页面级就会丢）→ Task 3 人工清单 + 模块级状态设计
3. **存储上限**：第 21 次保存必须自动删最旧，画廊永远 ≤20 幅；同毫秒写入的 ts 并列要能正确淘汰（按 id 决胜）→ Task 1 控制台断言
4. **分享降级**：没有 Web Share API（或 `canShare` 返回 false）的浏览器，点分享必须走 `<a download>` 下载 PNG，不能静默失败 → Task 5  stub 断言 + 下载验证
5. **旋转/缩放重放**：窗口尺寸变化或横竖屏切换后按 op list 重放，画作保留且坐标不漂移（CSS 像素归一化存储）→ Task 3 人工清单

---

### Task 1: 分支 + IndexedDB 存储层

**Files:**
- Create: `js/doodle/store.js`

**Interfaces:**
- Produces（后续任务依赖，签名固定）:
  - `DoodleStore.MAX_WORKS` = `20`
  - `DoodleStore.add(blob, w, h)` → `Promise<number id>`：写入记录 `{id, ts: Date.now(), blob, w, h}`；写入后若总数 > MAX_WORKS，按 `(ts asc, id asc)` 删除最旧
  - `DoodleStore.list()` → `Promise<Array<{id, ts, blob, w, h}>>`：按 `(ts desc, id desc)` 排序（新作品在前）
  - `DoodleStore.remove(id)` → `Promise<void>`
  - `DoodleStore.count()` → `Promise<number>`
  - `window.indexedDB` 不存在时：所有方法 reject `Error('idb-unavailable')`（由 UI 层捕获提示，本层不弹窗）

- [ ] **Step 1: 建分支**

```bash
cd /home/vanvu/tasks/firework
git checkout main && git pull --ff-only 2>/dev/null; git checkout -b feature/doodle-board
```

Expected: 在 `feature/doodle-board` 分支，工作区干净。

- [ ] **Step 2: 写 `js/doodle/store.js`**

全局 `const DoodleStore = {...}`（`'use strict'` 开头，与现有文件一致）。IndexedDB：库名 `kl-doodle`，version 1，objectStore `works`，`keyPath: 'id'`，`autoIncrement: true`；不建索引（≤20 条记录，`getAll` + 排序即可）。`add()` 用事务写入后在 `oncomplete` 里执行淘汰检查（再开一个事务做删除）。所有方法 Promise 化；`open` 失败（如隐私模式限制）也 reject，不抛未捕获异常。

- [ ] **Step 3: 语法检查**

Run: `node --check js/doodle/store.js`
Expected: 无输出（通过）。

- [ ] **Step 4: 浏览器控制台断言（上限/淘汰/删除/排序）**

启动 `python3 -m http.server 8000`，打开 `http://localhost:8000/#/home`，控制台粘贴运行：

```js
(async () => {
  const mk = i => new Blob([new TextEncoder().encode('fake-png-' + i)], { type: 'image/png' });
  const ids = [];
  for (let i = 0; i < 21; i++) ids.push(await DoodleStore.add(mk(i), 100, 80));
  console.assert(await DoodleStore.count() === 20, 'FAIL: cap should be 20');
  const all = await DoodleStore.list();
  console.assert(all.length === 20, 'FAIL: list should have 20');
  console.assert(all[0].id === ids[20], 'FAIL: newest should be first');
  console.assert(!all.some(r => r.id === ids[0]), 'FAIL: oldest should be evicted');
  await DoodleStore.remove(ids[19]);
  console.assert(await DoodleStore.count() === 19, 'FAIL: remove should work');
  // 清理测试数据，避免污染后续任务的断言
  for (const r of await DoodleStore.list()) await DoodleStore.remove(r.id);
  console.assert(await DoodleStore.count() === 0, 'FAIL: cleanup');
  console.log('store ok');
})().catch(e => console.error('FAIL', e));
```

Expected: 打印 `store ok`，无任何 FAIL 断言（结束时库已清空）。

- [ ] **Step 5: 提交**

```bash
git add js/doodle/store.js
git commit -m "feat: 涂鸦板 IndexedDB 作品存储层（上限20幅自动清理）"
```

---

### Task 2: 外壳接入——路由 / 首页卡片 / 画板页骨架

**Files:**
- Modify: `js/core.js`（`Router.routes`，在 abcQuiz 路由之后追加两条）
- Modify: `js/home.js`（🎨 卡片启用 + `doodleName` 词条）
- Modify: `index.html`（`css/doodle.css` 链接 + `js/doodle/store.js`、`js/doodle/main.js` 两个 script 标签）
- Create: `css/doodle.css`（页面布局骨架样式）
- Create: `js/doodle/main.js`（`Pages.doodle` 骨架 + 全量 i18n 词条）

**Interfaces:**
- Consumes: 无（本任务不接引擎）
- Produces:
  - 路由 `#/doodle` → `Pages.doodle`；`#/doodle/gallery` → `Pages.doodleGallery`（Task 5 实现）
  - `Pages.doodle.render(el)` / `destroy()`：渲染画板页布局（画布区 + 工具栏，工具暂不接线）
  - `mergeI18n` 注册全部涂鸦板词条（Task 3–5 直接引用）：

| key | zh | en |
|-----|----|----|
| doodleName（放 home.js） | 涂鸦板 | Doodle |
| galleryName | 我的作品 | My Art |
| save | 保存 | Save |
| savedToast | 已保存 ⭐ | Saved ⭐ |
| saveFailed | 无法保存 | Can't save |
| clear | 清空 | Clear |
| clearConfirm | 确定清空画布？ | Clear the canvas? |
| undo | 撤销 | Undo |
| eraser | 橡皮 | Eraser |
| rainbow | 彩虹 | Rainbow |
| stampHint | 点画布盖章 | Tap to stamp |
| share | 分享 | Share |
| delete | 删除 | Delete |
| deleteConfirm | 确定删除这幅作品？ | Delete this artwork? |
| emptyGallery | 还没有作品，快去画一幅吧！ | No art yet — go draw one! |
| goDraw | 去画画 | Go draw |
| confirm | 确定 | OK |
| cancel | 取消 | Cancel |

- DOM 约定（后续任务依赖）：画布 `id="doodle-canvas"`，保存按钮 `id="doodle-save"`，工具栏按钮用 `data-tool` / `data-color` / `data-size` 属性

- [ ] **Step 1: `js/core.js` 加路由**

在 `routes` 数组 abcQuiz 之后追加：

```js
{ re: /^#\/doodle$/, page: 'doodle' },
{ re: /^#\/doodle\/gallery$/, page: 'doodleGallery' },
```

- [ ] **Step 2: `js/home.js` 启用 🎨 卡片**

`mergeI18n` 的 zh/en 字典各加 `doodleName`（见上表）；卡片行改为：

```js
${card('🎨', App.t('doodleName'), 'Doodle', '#/doodle')}
```

（去掉 `'disabled'`；en 文案照 `'Fireworks'` 的先例硬编码。）

- [ ] **Step 3: `index.html` 接线**

`css/abc.css` 链接之后加 `<link rel="stylesheet" href="css/doodle.css">`；`js/abc/quiz.js` 之后、`js/boot.js` 之前加：

```html
<script src="js/doodle/store.js"></script>
<script src="js/doodle/main.js"></script>
```

- [ ] **Step 4: 写 `js/doodle/main.js` 骨架**

`mergeI18n` 注册上表全部词条（doodleName 除外，它在 home.js）。`Pages.doodle = { render(el) {...}, destroy() {} }`：渲染 `.doodle-page` 结构——页头（🎨 标题 + 🖼️ 画廊按钮占位）、`.doodle-body`（内含 `<canvas id="doodle-canvas">`）、底部 `.doodle-toolbar`（调色盘/粗细/工具/印章四行的按钮占位，标签用 `App.t`，按钮带 `data-tool` 等属性但本任务不绑事件）。画布先只填纸色背景。

- [ ] **Step 5: 写 `css/doodle.css` 骨架样式**

沿用 abc.css 的设计语言：`.doodle-page`（flex 纵向、占满、暗底）、`.doodle-body`（flex:1、画布容器圆角 + 轻阴影，像暗色桌面上的纸）、`.doodle-toolbar`（底部横条，参考烟花选择栏/abc 工具栏的既有尺寸惯例）、`.tool-btn` 复用全局类。画布容器内 `#doodle-canvas { touch-action: none; display:block; width:100%; height:100%; }`。

- [ ] **Step 6: 语法检查 + 浏览器验收**

Run: `node --check js/doodle/main.js && node --check js/core.js && node --check js/home.js`
Expected: 通过。

浏览器验收清单（`#/home` 起）：
1. 首页 🎨 卡片可点（不再灰显"即将上线"），🔢🎵 仍禁用
2. 点卡片 → `#/doodle` 渲染：纸色画布区 + 工具栏按钮齐全（点了无反应属预期）
3. ←返回 / 🏠首页 正常，无控制台报错
4. 烟花模块、字母模块各走一遍主流程无异常（回归）
5. 切 EN/中，页面文案切换正常

- [ ] **Step 7: 提交**

```bash
git add js/core.js js/home.js index.html css/doodle.css js/doodle/main.js
git commit -m "feat: 涂鸦板接入外壳——路由/首页卡片/画板页骨架"
```

---

### Task 3: 绘画引擎与基础工具（board.js）

**Files:**
- Create: `js/doodle/board.js`（模块级 `const DoodleBoard`）
- Modify: `js/doodle/main.js`（工具栏接线 + 画布 attach + 清空确认气泡）
- Modify: `css/doodle.css`（工具栏激活态、确认气泡样式）
- Modify: `index.html`（`js/doodle/store.js` 之后、`main.js` 之前加 `<script src="js/doodle/board.js"></script>`）

**Interfaces:**
- Consumes: 无（纯画布逻辑）
- Produces（Task 4/5 依赖，签名固定）:
  - 常量：`DoodleBoard.PAPER = '#FAF3E0'`；`PALETTE = ['#E63946','#F77F00','#FFC300','#4CAF50','#2196F3','#9C27B0','#795548','#FF80AB']`（无白色）；`SIZES = [4, 10, 18]`（CSS px）
  - 状态：`ops`（数组，模块级，页面重建不清空）、`tool`（`'pen'`|`'eraser'`）、`color`（默认 `#E63946`）、`size`（默认 `10`）
  - `attach(canvas)`：设 `canvas.width/height = clientSize * devicePixelRatio`，`ctx.setTransform(dpr,0,0,dpr,0,0)`（此后一律按 CSS 像素坐标绘制），填纸色，绑定 pointer 事件与 window resize；`setPointerCapture` 用 try/catch 包裹（合成事件/边界指针会抛）
  - `detach()`：解绑事件，**保留 ops**（`Pages.doodle.destroy` 调用）
  - `replay()`：填纸色 → 按序重放 ops；遇 `{tool:'clear'}` 哨兵则再填一次纸色（即清掉之前所有笔迹）
  - `undo()`：`ops.pop()` 后 `replay()`
  - `clear()`：`ops.push({tool:'clear'})` 后 `replay()`（可被 undo 恢复）
  - `setTool(id)` / `setColor(hex)` / `setSize(px)`
  - op 结构：笔 `{tool:'pen'|'eraser', color, size, points:[[x,y],...]}`（坐标为相对画布左上角的 CSS 像素）；橡皮 lineWidth = `size * 3`；线条 `lineCap/lineJoin = 'round'`
  - 实时绘制：pointerdown 起新 op，pointermove 增量画线段并追加点，pointerup 收尾入 `ops`；只处理 `e.isPrimary`

- [ ] **Step 1: 写 `js/doodle/board.js`**

按上述接口实现。重放与实时共用同一套绘制函数（保证撤销后重绘与实时逐像素一致）。resize 处理：重设 canvas 尺寸与 transform 后 `replay()`（注意：**不复用** trace.js resize 清笔迹的行为）。

- [ ] **Step 2: `index.html` 加 board.js 标签**

- [ ] **Step 3: `main.js` 接线工具栏**

调色盘 8 个色块按钮（`data-color`，点击 `setColor` + 激活态样式 + 自动切回 pen 工具）；粗细 3 档（`data-size`）；橡皮按钮（`setTool('eraser')`）；撤销按钮（`undo()`）；清空按钮：弹应用内确认气泡（`clearConfirm` + confirm/cancel 两键，复用 trace.js done-bubble 的样式语汇，不用 `window.confirm`），确认 → `clear()`。`render()` 里 `DoodleBoard.attach(canvas)`；`destroy()` 里 `DoodleBoard.detach()`。

- [ ] **Step 4: `css/doodle.css` 补样式**

色块/档位/工具的激活态（描边高亮，参考 `.case-tab.active`）、确认气泡。

- [ ] **Step 5: 语法检查 + 控制台断言（撤销语义/像素）**

Run: `node --check js/doodle/board.js && node --check js/doodle/main.js`
Expected: 通过。

打开 `#/doodle`，控制台运行（Review Focus #1 的钉桩）：

```js
(() => {
  const c = document.getElementById('doodle-canvas');
  const r = c.getBoundingClientRect();
  const pe = (t, x, y) => c.dispatchEvent(new PointerEvent(t, {
    pointerId: 1, isPrimary: true, bubbles: true,
    clientX: r.left + x, clientY: r.top + y
  }));
  pe('pointerdown', 50, 50); pe('pointermove', 150, 120); pe('pointerup', 150, 120);
  console.assert(DoodleBoard.ops.length === 1, 'FAIL: stroke not recorded');
  const ctx = c.getContext('2d');
  const dpr = devicePixelRatio;
  const px = ctx.getImageData(Math.round(100 * dpr), Math.round(85 * dpr), 1, 1).data;
  console.assert(!(px[0] === 250 && px[1] === 243 && px[2] === 224), 'FAIL: no ink on stroke');
  pe('pointerdown', 60, 200); pe('pointermove', 200, 210); pe('pointerup', 200, 210);
  DoodleBoard.undo();
  console.assert(DoodleBoard.ops.length === 1, 'FAIL: undo should remove exactly one');
  console.log('board ok');
})();
```

Expected: 打印 `board ok`，无 FAIL。

- [ ] **Step 6: 人工验收清单（Review Focus #2/#5 + 橡皮）**

1. 手指/鼠标画线流畅无断线；换色、换粗细生效
2. 橡皮涂过的颜色与纸色**完全一致**（放大看不出痕迹）
3. 清空 → 确认气泡 → 画布变纸色 → 撤销 → 画作完整恢复
4. 拖拽窗口改变大小 → 画作按重放保留、坐标不漂移
5. 画几笔 → 点顶栏 EN/中 切语言 → 画还在（页面重建但模块级状态保留）
6. 画几笔 → 🏠首页 → 再点 🎨 卡片回来 → 画还在
7. 现有两模块回归正常

- [ ] **Step 7: 提交**

```bash
git add js/doodle/board.js js/doodle/main.js css/doodle.css index.html
git commit -m "feat: 涂鸦画布——调色盘/粗细/橡皮/撤销/可撤销清空/跨页面保留"
```

---

### Task 4: 彩虹笔刷 + Emoji 印章 + 保存作品

**Files:**
- Modify: `js/doodle/board.js`（rainbow/stamp 两种 op 与工具）
- Modify: `js/doodle/main.js`（彩虹按钮、印章行、保存按钮 + toast）
- Modify: `css/doodle.css`（印章行、toast 样式）

**Interfaces:**
- Consumes: `DoodleStore.add(blob, w, h)`（Task 1）；`DoodleBoard` 现有 API（Task 3）
- Produces:
  - `DoodleBoard.STAMPS = ['🐱','🚗','⭐','🎈','🌸','⚽','🍩','🦋']`
  - `tool` 扩展为 `'pen'|'eraser'|'rainbow'|'stamp'`
  - 彩虹 op：`{tool:'rainbow', hue0, size, points}`；`hue0 = Math.floor(Math.random()*360)` 创建时固化进 op（重放确定性）；每段 `strokeStyle = hsl(hue0 + segIndex*4, 100%, 50%)` 逐段描边
  - 印章 op：`{tool:'stamp', emoji, x, y}`；`addStamp(emoji, x, y)` 推 op 并立即绘制（`fillText`，`textAlign='center'`、`textBaseline='middle'`，字号固定 80 CSS px）；stamp 工具下 pointerdown 即盖章、不进入拖拽
  - 保存流程（main.js）：`canvas.toBlob(...,'image/png')` → `DoodleStore.add(blob, canvas.clientWidth, canvas.clientHeight)` → 成功 toast `savedToast`、失败 toast `saveFailed`；toast 为页面内气泡 1.5s 消失；**保存后画布保留不清空**

- [ ] **Step 1: `board.js` 扩展 rainbow/stamp**

按上述 op 结构实现实时绘制与重放；`setTool` 接受新值；印章工具下画布 pointerdown 行为分支。

- [ ] **Step 2: `main.js` 加彩虹按钮 + 印章行 + 保存**

工具栏加 🌈 彩虹按钮（`data-tool="rainbow"`）；新增印章行：8 个 emoji 按钮（遍历 `DoodleBoard.STAMPS`，`title=App.t('stampHint')`），点击选中后 `setTool('stamp')` 并记录当前印章（默认第一个）；`#doodle-save` 按钮绑定保存流程（含 toast 元素与 1.5s 定时清除，`destroy()` 清定时器）。

- [ ] **Step 3: `css/doodle.css` 补印章行与 toast 样式**

- [ ] **Step 4: 语法检查 + 控制台断言**

Run: `node --check js/doodle/board.js && node --check js/doodle/main.js`
Expected: 通过。

`#/doodle` 控制台运行：

```js
(() => {
  const c = document.getElementById('doodle-canvas');
  const r = c.getBoundingClientRect();
  const pe = (t, x, y) => c.dispatchEvent(new PointerEvent(t, {
    pointerId: 1, isPrimary: true, bubbles: true,
    clientX: r.left + x, clientY: r.top + y
  }));
  DoodleBoard.setTool('rainbow');
  pe('pointerdown', 40, 40); pe('pointermove', 140, 60); pe('pointermove', 240, 40); pe('pointerup', 240, 40);
  console.assert(DoodleBoard.ops.at(-1).tool === 'rainbow', 'FAIL: rainbow op');
  DoodleBoard.setTool('stamp');
  pe('pointerdown', 120, 150);
  console.assert(DoodleBoard.ops.at(-1).tool === 'stamp', 'FAIL: stamp op');
  document.getElementById('doodle-save').click();
  setTimeout(async () => {
    console.assert(await DoodleStore.count() === 1, 'FAIL: save should store 1');
    console.log('rainbow/stamp/save ok');
  }, 500);
})();
```

Expected: 打印 `rainbow/stamp/save ok`；肉眼可见彩虹笔颜色沿路径渐变、⭐ 印章盖在 (120,150) 附近；保存后出现「已保存 ⭐」气泡且画布未被清空。

- [ ] **Step 5: 人工验收**

1. 彩虹笔刷在 iPad 上手指画顺畅，重放/撤销后颜色不变（hue0 固化）
2. 印章点按位置准确；连续点多枚不串
3. 保存 → toast → 再画再保存 → 控制台 `await DoodleStore.count()` 为 2
4. 刷新页面（F5）→ 控制台 count 仍为 2（IndexedDB 持久）
5. 回归：画笔/橡皮/撤销/清空不受影响

- [ ] **Step 6: 提交**

```bash
git add js/doodle/board.js js/doodle/main.js css/doodle.css
git commit -m "feat: 彩虹笔刷+emoji印章+保存作品到画廊"
```

---

### Task 5: 我的作品画廊

**Files:**
- Create: `js/doodle/gallery.js`（`Pages.doodleGallery`）
- Modify: `js/core.js`（无需改——路由 Task 2 已注册；本任务实现 page 对象即生效）
- Modify: `js/doodle/main.js`（🖼️ 按钮 → `Router.go('#/doodle/gallery')`）
- Modify: `index.html`（`main.js` 之后、`boot.js` 之前加 `<script src="js/doodle/gallery.js"></script>`）
- Modify: `css/doodle.css`（网格/缩略图/大图浮层/空状态样式）

**Interfaces:**
- Consumes: `DoodleStore.list()` / `remove(id)` / `count()` / `MAX_WORKS`（Task 1）；`mergeI18n` 已注册词条（Task 2）
- Produces: `Pages.doodleGallery = { render(el), destroy() }`
- DOM 约定：网格 `id="doodle-gallery-grid"`；大图浮层 `.doodle-overlay`（页面内 fixed 浮层，不新增路由）

- [ ] **Step 1: 写 `js/doodle/gallery.js`**

`render(el)`：
1. 页头：`🖼️ ${App.t('galleryName')} (${n}/${DoodleStore.MAX_WORKS})`，n 来自 `list().length`
2. 缩略图：对每条记录 `createImageBitmap(blob)` → 离屏 canvas 宽 320 等比缩放 → `toDataURL('image/jpeg', 0.7)` → `<img class="doodle-thumb">`（JPEG 无透明通道，纸色不透明所以安全）；记录对象 URL/bitmap 在 destroy 时释放
3. 点缩略图 → `.doodle-overlay` 浮层：大图 `<img>`（`object-fit: contain`）+ 三键 🗑️删除 / 📤分享 / ✕关闭
4. 删除：确认气泡（`deleteConfirm` + confirm/cancel）→ `DoodleStore.remove(id)` → 重新渲染列表与计数
5. 分享：`const f = new File([blob], 'doodle-' + ts + '.png', {type:'image/png'})`；`navigator.canShare && navigator.canShare({files:[f]})` → `navigator.share({files:[f], title: App.t('galleryName')}).catch(()=>{})`（用户取消不报错）；否则 `URL.createObjectURL` + `<a download>` click + 立即 `revokeObjectURL`
6. 空状态：`list()` 为空 → `.doodle-empty`（`emptyGallery` 文案 + `goDraw` 按钮 → `#/doodle`）；`list()` reject（IndexedDB 不可用）同样落到空状态，不白屏
- `destroy()`：释放对象 URL / 关浮层

- [ ] **Step 2: `main.js` 接线 🖼️ 按钮 + `index.html` 加标签**

- [ ] **Step 3: `css/doodle.css` 补画廊样式**

缩略图网格（参考 `.letter-wall` / `.word-cards` 的栅格惯例）、浮层（半透明遮罩 + 居中内容，z-index 高于外壳）、空状态。

- [ ] **Step 4: 语法检查 + 浏览器验收（Review Focus #4 的钉桩）**

Run: `node --check js/doodle/gallery.js`
Expected: 通过。

1. 从画板保存 3 幅 → 🖼️ 进画廊 → 缩略图数量 = 已有作品数 + 3（Task 4 验证可能已存过作品，以实际为准）、图像正确、页头 `(N/20)` 与实际一致
2. 点缩略图 → 浮层大图正确
3. 桌面 Chrome 控制台 `Object.defineProperty(navigator, 'canShare', {value: undefined})` 后点分享 → 触发 `doodle-<ts>.png` 下载（Review Focus #4：无 Web Share 的降级路径）
4. 删除 → 确认气泡 → 缩略图消失、计数 `(2/20)`
5. 全部删完 → 空状态文案 + 去画画按钮 → 跳 `#/doodle`
6. 画板↔画廊往返、切语言，画廊数据不丢
7. 回归：烟花/字母/画板全流程

- [ ] **Step 5: 提交**

```bash
git add js/doodle/gallery.js js/doodle/main.js index.html css/doodle.css
git commit -m "feat: 我的作品画廊——缩略图/大图浮层/删除/分享保存"
```

---

### Task 6: README + 全模块回归

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: 全部前序任务
- Produces: 文档与回归记录

- [ ] **Step 1: README 更新**

1. 顶部「目前包含两个应用：放烟花 + 字母学习」→ 三个应用（+ 涂鸦板）；英文同步
2. 新增「🎨 涂鸦板 Doodle Board」小节（照现有中英双语格式）：自由画（手指/触控笔/鼠标）、8 色 + 彩虹笔刷 + 印章、保存作品画廊（20 幅上限、删除、分享/存照片）
3. 结构树补 `css/doodle.css` 与 `js/doodle/`（store.js / board.js / main.js / gallery.js）

- [ ] **Step 2: 全模块回归清单**

烟花（点按发射/自动秀/音效开关）、字母（墙/学习/描红/考试全流程、⭐进度保留）、涂鸦（画→存→画廊→分享→删）、三模块间路由往返、中英切换、首页五卡布局（3 可用 + 2 即将上线）。任何一项异常 → 回对应任务修复后再继续。

- [ ] **Step 3: 提交**

```bash
git add README.md
git commit -m "docs: README 增加涂鸦板模块"
```