# <img src="public/xiansuo.svg" width="40" height="40" align="center" alt=""> 线索

一款把笔记和作品保存在本机的 Windows 应用。写下想法，沿着引用找到原文，也可以挑几件作品，做一份发给朋友的在线展览。

## [下载线索 0.6.0 轻量版 · Windows x64（约 71 MB）](https://github.com/yanglqangela/Zhiye/releases/download/v0.6.0/Xiansuo-Lite-0.6.0-x64.exe)

[下载完整离线版（约 250 MB，含三个模型）](https://github.com/yanglqangela/Zhiye/releases/download/v0.6.0/Xiansuo-Offline-0.6.0-x64.exe)　·　[发布说明与 SHA-256 校验文件](https://github.com/yanglqangela/Zhiye/releases/tag/v0.6.0)

多文档写作与自定义 API 已进入 [0.6.1 源码版](https://github.com/yanglqangela/Zhiye/tree/v0.6.1)。安装包发布进度请查看[最新发行版](https://github.com/yanglqangela/Zhiye/releases/latest)。

[打开作品展示例](https://xiansuo-gallery.quainthippo6.chatgpt.site/s/demo)　·　[查看分享教程](docs/作品分享.md)

1. 在 Windows 10 / 11 x64 上下载上面的任一安装包，双击打开。无需安装 Node.js 或下载源码。
2. 安装完成后点「打开线索」，以后从桌面或开始菜单启动。首次安装进入空白记录页，无需注册或配置 API。
3. 直接输入正文，停笔后自动创建本机空间并保存草稿。按 **Ctrl + Enter** 保存第一条记录。只读示例与个人资料分开存放。

轻量版能离线写作、搜索和浏览图谱。首次使用本机自动关联时，确认后才从 GitHub 下载约 215 MB 的模型，可暂停和续传。网络不便时可选完整离线版，两版的功能和资料格式相同。使用外部 API 复核需要单独授权。

![线索记录页，正文旁可回看一周记录、查找文件和管理引用](docs/windows-workspace.jpg)

*截图中的两条记录是演示内容，首次安装从空白记录页开始。*

## 把作品发给朋友

在「作品」选择「分享作品展」，勾选作品和个人资料，切换电脑、手机预览。首次在线发布需登录[创作者中心](https://xiansuo-gallery.quainthippo6.chatgpt.site/connect)，把一次性授权码粘贴到桌面版。确认发布后复制链接或保存二维码。朋友用浏览器打开，无需安装线索或登录。

默认分享 7 天，持链接可看。可设访问密码、改为 30 天或长期有效。每条链接独立更新、统计和撤回。**只有确认发布的内容会上传到分享服务**，自动同步默认关闭。撤展、删除作品或收紧公开范围会同步移除相关内容。需要完全离线时，选择「离线文件」导出独立的 HTML。

![为朋友勾选三件作品，设置展示资料、访问密码和有效期](docs/share-selection.jpg)

### 安装与升级

「织页」从 0.5.1 起更名为「线索」。使用原安装位置直接升级即可，桌面和开始菜单入口会改为「线索」。原资料库、登录状态和已下载的模型继续沿用，无需手工迁移。为保持旧版兼容，安装目录和 GitHub 仓库地址仍使用 Zhiye。

- 需要 [Microsoft Edge WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。若系统缺少它，安装程序会在改动现有文件前提示，并可打开微软下载页。若缺少 Microsoft Visual C++ 运行库，安装时会请求权限安装随附组件。
- 线索安装包尚未签名，请核对 GitHub 发布来源与下载文件的 SHA-256。双击快捷方式会唤回已有窗口，关闭主窗口即退出。
- **已有用户**请先备份资料、退出线索，再覆盖安装。升级、切换版本和卸载会保留资料库，切换版本时会保留已校验的模型。已有空间的用户请先选择「打开已有空间」，避免误建新空间。

**从浏览器版升级**　如果原空间还没有口令，请先在原浏览器设置本机口令，再退出旧程序。升级后在桌面版点「打开已有空间」登录。若已升级，可保持桌面版开启，用原浏览器进入[原记录页](http://127.0.0.1:4494/studio#records)设置口令。浏览器和桌面应用分开保存登录状态。

- 程序位于 `%LOCALAPPDATA%\Zhiye\app`，笔记在相邻的 `data` 文件夹。升级和卸载保留资料库。与源码版分开存储，首次安装不会导入已有数据。
- [构建与验收说明](packaging/windows/README.md)

## 源码版

以下 4493 端口的链接供源码版使用。安装版对应端口为 4494。

从项目根目录双击 **启动线索.cmd** 或执行 `npm.cmd start`。Windows 桌面窗口直接打开「我的记录」。重复启动会唤回已有窗口，关闭主窗口会退出本次启动的服务。已在运行的独立服务可以继续使用。

首次构建需要联网获取校验过的 WebView2 SDK，运行需要 Windows 自带或单独安装的 [WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。可将 `.cache\desktop\Xiansuo.exe` 创建为桌面快捷方式。需要重建时先关闭窗口，再执行 `npm.cmd run desktop:build`。

桌面窗口和源代码的浏览器模式使用同一个 `data/studio.sqlite`，登录状态和设备凭据各自隔离。若要回到原浏览器空间，请执行 `npm.cmd run start:browser`。不要替换运行中的数据库。

默认主题为「素白」。可在右上角切换到「像素晴野」「落日海岸」或「深空观测」。星图和界面会同步切换，资料库会沿用你之前保存的主题。

### 从源码运行

在 Windows x64 上安装 Git、GitHub CLI 和 Node.js 24 x64，登录 GitHub CLI 后执行以下命令。

```powershell
gh repo clone yanglqangela/Zhiye
cd Zhiye
gh release download models-v2 --repo yanglqangela/Zhiye --pattern "*.onnx" --dir models
npm.cmd ci
npm.cmd start
```

也可以在网页下载源码，并将[离线语义模型](https://github.com/yanglqangela/Zhiye/releases/tag/models-v2)中的 3 个 `.onnx` 文件放进 `models/`，再执行最后两条命令。程序按 `models/artifacts.json` 校验模型，运行期间不会自动联网下载。

首次启动会新建空白本机库。仓库不含个人笔记、运行数据、旧工作区、封存的盲测样本和答案。

## 从记录到回看

- 打开线索，在「记录」直接输入。写作提示只会切换提示语，不会创建草稿。停笔后自动存为本机草稿，重新打开可以继续写。按 Ctrl + Enter 正式保存。
- 点「专注」收起导航与历史，按 Esc 返回。字数统计只计算正文，忽略空白。
- 「新建记录」打开空白记录。「引用并新写」先保护当前草稿，再打开带引用的新记录。保存后在图谱查看连线，原文不会复制到新记录里。引用已排除的记录时，新记录也默认不交给模型。
- 点击近七天的日期或「回看上次」查看当天新建的记录，也可在最近记录旁点「筛选」按日期和关键词查找。七天内的记录天数和条数均按本机创建日期计算，不计草稿，修改旧文不会增加记录天数。回看不调用模型，也不上传使用数据。
- 按 / 在本机搜索，结果包含标题、正文、标签、来源、作品与已保存的回答。点结果查看完整原文。展示列表分批载入，搜索仍覆盖所有正式记录。

## 本机自动关联 · 三模型版

本机先用 encoder 和 judgment 查找、筛选候选。完整原句、模型和证据核对一致时，可直接关联。遇到歧义时才使用 entailment 深度复核，该会话空闲 90 秒后释放。三个模型共约 215 MB，运行时按需加载。由八模型版升级时，三个同名文件校验值不变，更新源码并重启即可复用。旧实例请先正常停止，并备份本机资料库。

自动关联仍属实验功能。[三模型候选与隐私复核](reports/三模型候选隐私与关系复核.md)记录了多轮测试条件。[引入轻量初筛前的独立盲测](tests/blind/independent-audit/报告.md)精确率 82.26%，召回率 51%，无匹配误连率 9%。该组成绩不代表新流程或第三方 API 的表现。请整篇排除敏感记录，核对关系与原文。

## 在多个文档之间切换

在记录页点「切换文件」，按文件夹、标题或正文查找文档。打开的文档会在上方显示文件夹和标题。点标签可切回原文，点「＋」新建记录，点「×」只关闭标签。切换前自动保存草稿，保存失败会停在原文。标题旁的文件夹选择框用于移动当前文档。

## 配置大模型 API

1. 打开「个人中心」→ AI 与隐私 → 大模型 API。可选 OpenAI、DeepSeek、阿里云百炼北京地域、硅基流动、OpenRouter。其他支持 OpenAI Chat Completions 的服务可选「自定义」，填写信任的公网 HTTPS 接口地址（如 `https://api.example.com/v1`）。
2. 填写 API Key。预设服务商默认在粘贴密钥或输入完成离开密钥框后获取模型。自定义地址默认需点「获取模型」，也可勾选自动获取。请求只向选定服务发送密钥，不带笔记。可搜索或直接输入支持 JSON 输出的聊天模型 ID。点「保存配置」后密钥仅保存在本机服务内存，退出、重启或 12 小时后失效。「测试连接」会发出一条固定测试消息，可能计费。更换服务商或接口地址时请重新输入对应密钥，取消编辑会保留原配置。
3. 需要自动复核时，单独选择「开启 API 复核」。本机先用小模型筛选，明确关系直接在本机建立，仅将存疑、且通过外发检查的原句交给授权服务商。每次保存最多 3 对，每端最多 220 字。服务商可能保留片段。未通过本机初筛时不会改用全量外发。
4. 不使用本机模型时，可在「其他方式与用量限制」单独选择「仅用 API 判断候选」。此模式用本地关键词选段，可能产生更多调用。两种外部模式均可暂停或撤权。暂停后不会自动恢复本机关联，不补发旧任务。单次提问要另行预览确认。

## 看星图

打开[示例星图](http://127.0.0.1:4493/explore#graph)或[自己的图谱](http://127.0.0.1:4493/studio#graph)。拖动旋转、滚轮缩放、点星球飞近。下方可展开星图，Esc 退出。行星之间的颜色用于区分关系，推断方向以选中后的箭头和两端证据为准。设备不支持 WebGL 2 时可用平面图和列表。

云层随距离和密度减少。最多 30 个可见节点时最多 3 层，31 到 90 个时最多 2 层，超过 90 个时只有当前焦点可有云层。系统的减弱动态效果偏好会停用自动流动。

## 如何开启本机自动关联

1. 在「记录」保存正式笔记。进入「关联与隐私」→「自动关联设置」，选择「开启本机自动关联」。轻量版会先征求下载模型的同意。
2. 以后每次保存正式笔记，线索都会查找相关记录。在笔记或图谱里可核对关系和两篇笔记中的原句。草稿不参与分析。
3. 选「撤销推断」可保留原文并阻止原版本重建这条关联。选「排除当前篇」可让这篇笔记退出分析。关闭开关后，保存笔记时不再产生新的推断。

## 数据与限制

- 本机库位于 `data/studio.sqlite`。本版新建独立资料库，未自动导入、升级或覆盖旧库。建议先用虚构内容测试。请勿直接替换运行中的数据库。
- 本机自动关联默认关闭。启用后使用 BM25、中文向量和关系分类器。后台推断不需要密钥，原文与向量不外发，按资料库分隔的向量缓存只放在内存。外部模型自动关联须单独配置并授权，两种自动模式互斥。外部服务可能计费或保留片段，本次只使用模拟服务测试了该路径。
- 自动推断可能漏掉口语表达和省略主语的结论，也可能把部分修好或后来复发错判为已解决。请以来源原文为准。敏感信息自动识别有局限，私人记录可整篇排除。
- [41 条漏送诊断](reports/漏送诊断.md) · [开发与独立回归](reports/测试说明.md) · [早期版本验收](reports/织页验收.md) · [第一批共享池盲测](tests/blind/semantic/报告.md) · [64 条错例复盘](reports/关联错例复盘.md) · [32 条未连与证据复盘](reports/证据选段与未连复盘.md) · [优化前盲测](tests/blind/understanding/报告.md) · [中间版本及同题对照](reports/本机关联验证记录.md) · [八模型盲测](tests/blind/identity/报告.md) · [三模型对照盲测](tests/blind/pruning/报告.md)

## 开发目录

| 路径 | 用途 |
|---|---|
| `src/` | 服务端、存储、图谱和关联逻辑 |
| `public/` | 页面、样式、脚本与静态资源 |
| [hosting/](hosting/README.md) | 在线作品展、创作者中心与分享服务 |
| `data/` | 当前运行数据 |
| [models/](models/README.md) | 本机检索与语义分类权重、来源及构建说明 |
| `tests/` | 功能测试与盲测报告，合成样本在 `fixtures/synthetic/`，回归预期在 `snapshots/` |
| `scripts/` | 诊断、评估及报告工具 |
| `reports/` | 验收结论和诊断报告 |
| `docs/` | 产品需求、验收标准及第三方许可 |

## 回归测试

在项目根目录完成依赖与模型安装后，运行 `npm.cmd test`。它会执行功能与界面测试，逐项对照三份回归快照。HTTP 测试使用临时数据库，不写当前资料库。写作、引用、回看和异常恢复的手动复测步骤见[产品验收清单](docs/产品验收清单.md)。

首次回归通过已登录的 GitHub CLI 下载[历史基线](https://github.com/yanglqangela/Zhiye/releases/tag/baseline-b10)，校验压缩包后用系统 `tar` 解压到 `.cache/regression/`。后续测试可离线复用，每次都会校验清单和 182 个文件。日常启动不会获取基线。

也可以提前运行 `npm.cmd run baseline:restore`。离线安装时，先从上述发布页取得附件，再在 PowerShell 中指定本地文件。

```powershell
$env:ZHIYE_BASELINE_ARCHIVE = 'D:\Downloads\zhiye-baseline-b10.tar.gz'
npm.cmd test
```

## 版本保留

- 主分支只维护当前源码、测试材料与验收结论。小改动和历次评审通过 Git 历史追溯，实验不逐轮发布。
- [Releases](https://github.com/yanglqangela/Zhiye/releases) 提供 Windows 安装包、模型和 **一份** 回归基线。可用[上一版源码](https://github.com/yanglqangela/Zhiye/tree/abcead8a0d5af76bdca294ebedbfd69f0d3ef7f5)配合[旧版模型](https://github.com/yanglqangela/Zhiye/releases/tag/models-v1)回退。切换基线时使用新标签，更新下载地址和 SHA-256，在干净检出中完成回归后再下架旧基线。
- 个人数据库、本地实验存档、封存答案和测试缓存不提交、不打包。语言统计排除第三方代码、冻结夹具和生成的快照，保留实际使用的 HTML、CSS 和脚本。

[windows-lite-0.6.1]: https://github.com/yanglqangela/Zhiye/releases/download/v0.6.1/Xiansuo-Lite-0.6.1-x64.exe
[windows-offline-0.6.1]: https://github.com/yanglqangela/Zhiye/releases/download/v0.6.1/Xiansuo-Offline-0.6.1-x64.exe
