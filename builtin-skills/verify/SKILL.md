---
name: verify
description: 对当前项目自动启动并截图上传，返回可在手机端直接渲染的图片 Markdown。
---

# Verify

用于在任意项目内执行“一键验证可视效果”：
自动探测项目类型、启动项目、截图、上传云端，并返回可直接渲染的图片链接。

## 何时触发

当用户明确或隐含表达“想看当前效果”时触发本技能。

### 明确触发词

- `/verify`
- `验证一下`
- `给我看效果`
- `截图给我`
- `帮我拍一张现在页面`
- `我想在手机上看现在界面`
- `把当前界面发我`
- `帮我确认页面是否正常`

### 语义触发词

- `看看现在跑起来长什么样`
- `先启动并截图`
- `我不在电脑前，给我发图`
- `帮我验收 UI`
- `把运行后的画面贴出来`

### 不触发或延迟触发

- 用户仅在讨论方案、尚未要求执行
- 项目依赖未安装且用户不希望现在安装
- 用户明确表示“先不要启动项目”

## 执行步骤

以下步骤按顺序执行。
如遇阻塞，优先给出可操作修复建议，再继续流程。

### 步骤 1：确认执行目录

- 默认在当前工作目录执行。
- 若用户给出项目路径，使用 `--project <path>`。
- 若路径包含空格，确保正确引用。
- 尽量在项目根目录执行（含 `package.json` 或应用入口）。

### 步骤 2：检查 `SPECTRAI_API_TOKEN`

- SpectrAI 主进程会在登录/刷新成功后自动把 `SPECTRAI_API_TOKEN` 注入所有终端子进程的环境变量，一般不需要手动设置。
- 若仍未检测到（例如用户未登录 SpectrAI，或当前终端在登录之前就已打开），提示用户登录或重开一个终端。

建议提示语：

- `未检测到 SPECTRAI_API_TOKEN，请先登录 SpectrAI 并新开一个终端窗口后重试。`

### 步骤 3：组装命令

脚本的绝对目录通过 `SPECTRAI_TOOLS_DIR` 提供（SpectrAI 启动时注入）。

基础命令（推荐）：

```bash
node "$SPECTRAI_TOOLS_DIR/verify.mjs"
```

Windows PowerShell：

```powershell
node "$env:SPECTRAI_TOOLS_DIR\verify.mjs"
```

带参数示例：

```bash
node "$SPECTRAI_TOOLS_DIR/verify.mjs" [--project <path>] [--skip-start] [--timeout <ms>]
```

回退方案：

- 若 `$SPECTRAI_TOOLS_DIR` 不存在（例如在源码仓库根目录开发调试），可以直接使用相对路径 `node tools/verify.mjs`。

说明：

- 工具内部会串行调用：
  - `verify-detect.mjs`
  - `verify-capture.mjs`
  - `share-file.mjs`
- 成功时 stdout 最后一行是云端图片 URL。

### 步骤 4：执行并采集输出

- 运行命令并保留完整 stdout/stderr。
- 从 stdout 中读取“最后一行非空文本”。
- 将该行视为候选 URL。
- 若最后一行不是 URL，按失败处理并进入故障排除。

### 步骤 5：校验 URL

- URL 应满足 `http://` 或 `https://` 前缀。
- 建议优先要求 `https://`。
- 若 URL 看起来像本地路径或临时文件名，判定为失败。

### 步骤 6：用 Markdown 返回结果

必须使用以下语法回复：

```markdown
![verify](URL)
```

并附一句简短说明，例如：

- `已完成自动验证截图，手机端可直接查看：`
- `这是当前运行界面的最新截图：`

推荐完整回复模板：

```markdown
已完成验证并上传截图：

![verify](URL)
```

### 步骤 7：记录执行上下文（可选但推荐）

- 记录探测出的项目类型（web/electron）。
- 记录是否使用了 `--skip-start`。
- 记录超时参数。
- 记录是否命中自定义 `.spectrai/verify.json`。

## 参数指引

### `--project <path>`

适用场景：

- 当前目录不是目标项目根目录。
- 用户要求验证另一个项目。
- 多项目 monorepo 需指定子目录。

示例：

```bash
node "$SPECTRAI_TOOLS_DIR/verify.mjs" --project apps/web
```

### `--skip-start`

适用场景：

- 用户明确表示：`我已经启动了`。
- 本地服务已在运行，不希望重复拉起。
- Electron 已由开发者手动启动。

示例：

```bash
node "$SPECTRAI_TOOLS_DIR/verify.mjs" --skip-start
```

与用户表达映射：

- `我已经启动了` → 使用 `--skip-start`
- `服务正在跑，不要重启` → 使用 `--skip-start`
- `直接截图即可` → 使用 `--skip-start`

### `--timeout <ms>`

适用场景：

- 首次启动很慢（大型前端工程、冷启动）。
- Electron 打包前置任务耗时较长。
- CI/远程环境性能较弱。

示例：

```bash
node "$SPECTRAI_TOOLS_DIR/verify.mjs" --timeout 180000
```

经验值建议：

- 小型 Web 项目：`60000`
- 中型项目：`120000`
- 大型项目或首启：`180000` ~ `300000`

## 故障排除

### 1) 出现 `type: unknown`

含义：项目类型识别失败（既未识别为 web，也未识别为 electron）。

处理建议：

- 在项目根目录创建 `.spectrai/verify.json`。
- 明确指定 `type`、`startCmd`、`url`/`cdpPort`。
- 再次执行 `/verify`。

可直接给用户的建议：

- `项目类型未识别（type: unknown），请在项目根目录创建 .spectrai/verify.json 后重试。`

### 2) token 缺失

现象：提示 `SPECTRAI_API_TOKEN` 不存在或鉴权失败。

处理建议：

- 引导用户确认已登录 SpectrAI。
- 让会话继承登录态 token。
- 若仍缺失，手动设置环境变量后重试。

可直接给用户的建议：

- `未获取到 SPECTRAI_API_TOKEN。请先确认 SpectrAI 登录态可用，或手动设置该环境变量。`

### 3) Electron 无法截图（未开启 CDP）

现象：Electron 启动成功，但无法连接调试端口。

处理建议：

- 启动 Electron 时增加参数：`--remote-debugging-port=9222`
- 或在 `.spectrai/verify.json` 中配置正确 `cdpPort`。

可直接给用户的建议：

- `请为 Electron 启动参数增加 --remote-debugging-port=9222，然后重试 /verify。`

### 4) 端口占用或页面未就绪

现象：启动命令执行后，目标 URL 无法访问或截图空白。

处理建议：

- 检查 `readyWhen` 配置。
- 更换端口或结束冲突进程。
- 增大 `--timeout`。

### 5) 最后一行不是 URL

现象：脚本执行结束，但 stdout 末行不是可访问链接。

处理建议：

- 视为失败，不要返回伪造图片 Markdown。
- 回传关键日志并提示用户重试。
- 检查上传步骤（`share-file.mjs`）是否成功。

## `.spectrai/verify.json` 配置样例

在项目根目录创建：`.spectrai/verify.json`

```json
{
  "type": "web",
  "startCmd": "npm run dev",
  "url": "http://localhost:5173",
  "cdpPort": 9222,
  "readyWhen": "port:5173",
  "viewport": { "w": 1280, "h": 800 }
}
```

### 字段说明

- `type`：项目类型，常见值为 `web` 或 `electron`。
- `startCmd`：启动命令。
- `url`：Web 场景下用于截图的页面地址。
- `cdpPort`：Electron/Chromium 调试端口。
- `readyWhen`：就绪判定，例如 `port:5173`。
- `viewport`：截图窗口尺寸。

### Electron 参考样例

```json
{
  "type": "electron",
  "startCmd": "npm run dev",
  "cdpPort": 9222,
  "readyWhen": "port:9222",
  "viewport": { "w": 1440, "h": 900 }
}
```

## 返回结果规范

### 成功返回

必须同时满足：

- 含一行说明文字。
- 含一行 Markdown 图片语法。
- 图片 alt 文本固定为 `verify`（推荐）。

示例：

```markdown
已完成验证并上传截图：

![verify](https://example.com/path/to/image.png)
```

### 失败返回

必须同时满足：

- 明确说明失败原因。
- 给出下一步可执行建议（最多 3 条）。
- 不输出无效图片 Markdown。

示例结构：

- `验证失败：未检测到 SPECTRAI_API_TOKEN。`
- `建议 1：确认 SpectrAI 登录状态。`
- `建议 2：手动设置环境变量后重试。`
- `建议 3：如仍失败，请提供完整日志。`

## 执行优先级建议

1. 优先保证可执行性（token、启动、截图、上传）。
2. 其次保证结果可见性（返回 Markdown 可渲染）。
3. 最后再做体验增强（文案、上下文记录）。

## 行为约束

- 不伪造截图结果。
- 不臆造 URL。
- 不在失败时返回 `![verify](无效链接)`。
- 不跳过 token 检查。
- 不跳过“stdout 最后一行 URL”校验。

## 快速执行清单（给 AI）

- [ ] 识别到 `/verify` 或相关语义请求。
- [ ] 确认目标项目路径。
- [ ] 检查 `SPECTRAI_API_TOKEN` 是否存在（SpectrAI 登录后主进程会自动注入）。
- [ ] 缺失 token 时提示用户登录 SpectrAI 并重开终端。
- [ ] 检查 `SPECTRAI_TOOLS_DIR` 是否存在，不存在则回退到相对路径 `tools/verify.mjs`。
- [ ] 根据用户意图决定是否加 `--skip-start`。
- [ ] 根据项目启动特性决定是否加 `--timeout`。
- [ ] 运行 `node "$SPECTRAI_TOOLS_DIR/verify.mjs"`。
- [ ] 保留完整 stdout/stderr。
- [ ] 提取 stdout 最后一行非空文本。
- [ ] 校验该行是否为 URL。
- [ ] URL 合法则按 Markdown 返回。
- [ ] URL 不合法则给出失败说明。
- [ ] 如遇 `type: unknown`，提示配置文件。
- [ ] 如遇 Electron CDP 问题，提示 `--remote-debugging-port=9222`。
- [ ] 如遇超时，建议加大 `--timeout`。
- [ ] 如遇端口占用，提示检查端口冲突。
- [ ] 如遇上传失败，提示重试并附日志。
- [ ] 成功时输出 `![verify](URL)`。
- [ ] 回复内容控制为简短可读。

## 给用户的简短回复模板

### 模板 A：标准成功

```markdown
已完成验证并上传截图：

![verify](URL)
```

### 模板 B：已启动场景成功

```markdown
已基于你当前运行中的项目完成截图并上传：

![verify](URL)
```

### 模板 C：失败（token 缺失）

```markdown
验证失败：未检测到 `SPECTRAI_API_TOKEN`。
请先确认 SpectrAI 登录态可用，或手动设置该环境变量后重试。
```

### 模板 D：失败（类型未知）

```markdown
验证失败：项目类型识别为 `type: unknown`。
请在项目根目录创建 `.spectrai/verify.json` 后重试，我可以按你的配置继续执行。
```

## 未来改进

- 支持移动端联调截图（例如结合 scrcpy 截取真机画面）。
- 支持短时录屏并返回视频链接，而不仅是单张截图。
- 支持多页面批量截图（路由列表 + 自动遍历）。
- 支持失败自动重试与分级告警。
- 支持在 SpectrAI UI 内增加“一键 Verify”按钮。
- 支持在 PR 流程中自动附加最新验证截图。
