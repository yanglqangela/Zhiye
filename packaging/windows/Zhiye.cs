using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using System.Reflection;

[assembly: AssemblyTitle("织页")]
[assembly: AssemblyProduct("织页 ZHIYE")]
[assembly: AssemblyVersion("0.1.0.0")]

internal static class Zhiye {
    static readonly string Home = AppDomain.CurrentDomain.BaseDirectory;
    const string Instance = @"Local\Zhiye.Desktop.4494";
    static Process Start(string action) {
        var start = new ProcessStartInfo(Path.Combine(Home, @"runtime\node.exe"), "launcher.cjs " + action);
        start.WorkingDirectory = Home;
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.EnvironmentVariables.Remove("NODE_OPTIONS");
        start.EnvironmentVariables.Remove("NODE_PATH");
        start.EnvironmentVariables.Remove("NODE_COMPILE_CACHE");
        return Process.Start(start);
    }

    static bool Command(string action) {
        using (var process = Start(action)) {
            return process.WaitForExit(8000) && process.ExitCode == 0;
        }
    }

    [STAThread]
    static int Main(string[] args) {
        bool stopping = args.Length == 1 && args[0] == "--stop";
        try {
            using (var gate = new Mutex(false, Instance)) {
                if (stopping && !Command("stop")) return 2;
                bool acquired;
                try { acquired = gate.WaitOne(stopping ? 20000 : 0); }
                catch (AbandonedMutexException) { acquired = true; }
                if (!acquired) {
                    if (stopping) return 3;
                    // The first instance may still be opening its database.
                    for (int i=0; i<30; i++) {
                        if (Command("status")) return Command("open") ? 0 : 1;
                        Thread.Sleep(200);
                    }
                    return 1;
                }
                try {
                    if (stopping) return 0;
                    Application.EnableVisualStyles();
                    using (var icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath))
                    using (var tray = new NotifyIcon())
                    using (var menu = new ContextMenuStrip())
                    using (var timer = new System.Windows.Forms.Timer())
                    using (var server = Start("open")) {
                        tray.Text = "织页 · 正在启动";
                        tray.Icon = icon;
                        tray.ContextMenuStrip = menu;
                        var open = menu.Items.Add("打开织页", null, delegate { Command("open"); });
                        open.Enabled = false;
                        tray.DoubleClick += delegate { if (open.Enabled) Command("open"); };
                        menu.Items.Add(new ToolStripSeparator());
                        menu.Items.Add("退出织页", null, delegate {
                            if (!Command("stop")) MessageBox.Show("请等待启动完成，再试一次。", "织页");
                        });
                        timer.Interval = 500;
                        timer.Tick += delegate {
                            if (server.HasExited) Application.ExitThread();
                            else if (!open.Enabled && Command("status")) {
                                open.Enabled = true;
                                tray.Text = "织页 · 双击打开";
                            }
                        };
                        tray.Visible = true;
                        timer.Start();
                        Application.Run();
                        tray.Visible = false;
                        if (!server.HasExited) Command("stop");
                        if (!server.WaitForExit(12000) || server.ExitCode != 0)
                            throw new Exception("请检查本机 4494 端口是否被占用，或资料库是否可以访问。");
                    }
                    return 0;
                } finally { gate.ReleaseMutex(); }
            }
        } catch (Exception e) {
            if (!stopping) MessageBox.Show("织页启动失败。\n" + e.Message, "织页", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
