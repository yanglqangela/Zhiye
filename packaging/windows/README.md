# Windows x64 发布

使用 Windows 10 或 11 x64、PowerShell 7、Git、官方 Node.js 24 x64（保留随附 LICENSE）、.NET Framework 4.x 的 csc 和 NSIS 3.13。先按照[项目说明](../../README.md)安装依赖和模型。请从干净检出构建，先跑完回归测试。

```powershell
npm.cmd test
pwsh -File packaging/windows/build.ps1 -MakeNSIS 'C:\Program Files (x86)\NSIS\makensis.exe'
```

脚本从锁文件还原依赖，校验模型、Node.js 签名、微软运行库签名及 ONNX Runtime 许可文件。从源码、静态资源与依赖白名单生成安装目录，输出到本次专用的 `.cache/build-*`。同目录的 `.sha256` 文件用于核对下载。安装包本身未签名。

## 发布前验收

1. 在未安装织页的 Windows 测试账户下安装，检查桌面、开始菜单和卸载入口。以普通用户启动，测试环境不配置全局 Node.js 或 npm。
2. 断开外网，打开 4494 的试用页和星图，提交解决和取代样例。核对三个权重与 `models/artifacts.json`，确认安装目录中没有测试或个人数据。
3. 写入一篇虚构记录，再次双击程序。确认单实例、任务栏退出和重启。运行中覆盖安装，确认保留原库。
4. 通过系统卸载入口移除应用。检查运行进程已退出，程序文件和快捷方式已清理，`data` 下的资料保持不变。

安装包使用当前用户的安装路径。支持在干净测试账户中通过 `/S /PORTABLE /D=<绝对路径>` 静默安装到独立目录。便携模式只在该目录创建快捷方式和卸载程序，不写注册表，不安装系统运行库，`/D` 必须是最后的参数。静默安装不会自动打开浏览器。
