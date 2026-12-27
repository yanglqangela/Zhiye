# 织页 ZHIYE

## Windows 桌面应用（0.3.0）

适用于 Windows 10 / 11 x64，需已安装 [Microsoft Edge WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。打开即进入「记录」。记录、作品、图谱、助手和自动关联在同一窗口切换。

| 下载 | 初次安装 | 本机自动关联 |
|---|---|---|
| [轻量版 · 71 MB（推荐）](https://github.com/yanglqangela/Zhiye/releases/download/v0.3.0/Zhiye-Lite-0.3.0-x64.exe) | 打开记录页，离线写笔记、搜索和看星图 | 你确认后从 GitHub 下载三个模型，共约 215 MB，支持暂停和续传 |
| [完整离线版 · 249 MB](https://github.com/yanglqangela/Zhiye/releases/download/v0.3.0/Zhiye-Offline-0.3.0-x64.exe) | 打开记录页，离线写笔记、搜索和看星图 | 自带三个模型，无需联网下载 |

两个版本共用资料库，直接覆盖安装即可切换。已校验的模型会保留。下载时只请求模型文件，不上传笔记。模型就绪后两版的推断都在本机进行。[发布说明与 SHA-256](https://github.com/yanglqangela/Zhiye/releases/tag/v0.3.0)

双击安装包，完成后打开织页。启动入口在桌面和开始菜单，再次双击会唤回当前窗口，关闭窗口即退出。两版都自带 Node.js，首次启动无需联网。若 Windows 缺少运行库，安装程序会请求权限安装随附的 Microsoft Visual C++ 运行库。织页安装包未签名，请核对下载来源和校验值。

**从浏览器版升级**　如果原空间还没有口令，请先在原浏览器设置本机口令，再退出旧程序。升级后在桌面版点「打开已有空间」登录。若已升级，可保持桌面版开启，用原浏览器进入[原记录页](http://127.0.0.1:4494/studio#records)设置口令。浏览器和桌面应用分开保存登录状态。

- 程序位于 `%LOCALAPPDATA%\Zhiye\app`，笔记在相邻的 `data` 文件夹。升级和卸载保留资料库。与源码版分开存储，首次安装不会导入已有数据。
- [构建与验收说明](packaging/windows/README.md)

## 源码版

以下 4493 端口的链接供源码版使用。安装版对应端口为 4494。

从项目根目录双击 **启动织页.cmd** 或执行 `npm.cmd start`。Windows 桌面窗口直接打开「我的记录」。重复启动会唤回已有窗口，关闭主窗口会退出本次启动的服务。已在运行的独立服务可以继续使用。

首次构建需要联网获取校验过的 WebView2 SDK，运行需要 Windows 自带或单独安装的 [WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。可将 `.cache\desktop\Zhiye.exe` 创建为桌面快捷方式。需要重建时先关闭窗口，再执行 `npm.cmd run desktop:build`。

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

## 本机自动关联 · 三模型版

本版用 encoder 查找相似记录，judgment 比较事项与关系，entailment 核对结果和相邻证据。三个模型共约 215 MB，运行时按需加载。由八模型版升级时，三个同名文件校验值不变，更新源码并重启即可复用。旧实例请先正常停止，并备份本机资料库。

在[独立新题盲测](tests/blind/pruning/报告.md)中，严格精确率从 93.25% 升至 94.90%，严格召回率从 76.00% 降至 74.50%，无匹配误连率从 2% 降至 1%。本版尚未达到 95% 精确率及召回不退步的目标。最终关联引文中未检出合成隐私标志，但本机候选片段仍可能包含敏感旁事。请排除敏感记录，核对关系与引文。

## 看星图

打开[示例星图](http://127.0.0.1:4493/explore#graph)或[自己的图谱](http://127.0.0.1:4493/studio#graph)。拖动旋转、滚轮缩放、点星球飞近。下方可展开星图，Esc 退出。行星之间的颜色用于区分关系，推断方向以选中后的箭头和两端证据为准。设备不支持 WebGL 2 时可用平面图和列表。

云层随距离和密度减少。最多 30 个可见节点时最多 3 层，31 到 90 个时最多 2 层，超过 90 个时只有当前焦点可有云层。系统的减弱动态效果偏好会停用自动流动。

## 试一次自动关联

1. 在试用页切换「复测通过」「故障复发」「新规生效」「两种并行」「换个说法」，或各填一段文字。按「判断关联」或 Ctrl + Enter。新记录在右侧，判断方向从新到旧。
2. 对照两端的实际原句。两篇各限 1200 字符，试用页不写入资料库，也不调用外部模型。正式记录和草稿使用另一个入口。
3. 在[我的记录](http://127.0.0.1:4493/studio#records)保存第一篇正式记录。通过「关联与隐私」进入「自动关联设置」，开启「本机自动关联」。再次保存一篇有后续进展的正式记录，可从记录或图谱核对推断。已有笔记可使用「本机分析本篇」。
4. 「撤销推断」保留原文并阻止原版本重建该关联。「排除当前篇」可将笔记排除出分析范围。关闭本机自动关联后不再随保存创建新推断。不要在示例图谱中查找自己的记录。

「换个说法」会比较“房门的锁芯卡住了，怎么也打不开”和“入户门换好锁，钥匙一拧就开”。这两句没有相同的连续双字词，试用页会用本机语义模型核对原句。

可用“订单 581 断网重试后打了两张小票”作为旧记录。写“准备试试给 581 固定重试流水号”只会得到同一议题。写“固定流水号后，断网重试订单 581，复测三次每次只出一张”会得到可能解决。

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
| `data/` | 当前运行数据 |
| [models/](models/README.md) | 本机检索与语义分类权重、来源及构建说明 |
| `tests/` | 功能测试与盲测报告，合成样本在 `fixtures/synthetic/`，回归预期在 `snapshots/` |
| `scripts/` | 诊断、评估及报告工具 |
| `reports/` | 验收结论和诊断报告 |
| `docs/` | 产品需求、验收标准及第三方许可 |

## 回归测试

在项目根目录完成依赖与模型安装后，运行 `npm.cmd test`。它会执行功能与界面测试，逐项对照三份回归快照。HTTP 测试使用临时数据库，不写当前资料库。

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
