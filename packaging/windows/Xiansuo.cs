using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("线索")]
[assembly: AssemblyProduct("线索")]
[assembly: AssemblyVersion("0.7.0.0")]

internal static class Xiansuo {
    static readonly string Bin = AppDomain.CurrentDomain.BaseDirectory;
#if SOURCE_TREE
    static readonly string Home = Path.GetFullPath(Path.Combine(Bin, @"..\.."));
    static string Node { get { return File.ReadAllText(Path.Combine(Bin,"node.path")).Trim(); } }
    internal const string Port = "4493";
#else
    static readonly string Home = Bin;
    static string Node { get { return Path.Combine(Bin,@"runtime\node.exe"); } }
    internal const string Port = "4494";
#endif
    internal const string Origin = "http://127.0.0.1:" + Port;
    internal const string Landing = Origin + "/studio#records";
    const string Instance = @"Local\Zhiye.Desktop." + Port;
    internal static EventWaitHandle Restore, Quit;
    internal static bool Checking, CheckDemo=false;
    internal static int Result;
    internal static CoreWebView2Environment Environment2;
    static Process service;
    static Task connecting;

    static Process NodeCommand(string command) {
        var info = new ProcessStartInfo(Node,"launcher.cjs " + command) {
            WorkingDirectory = Home, UseShellExecute = false, CreateNoWindow = true
        };
        foreach (var key in new[]{"NODE_OPTIONS","NODE_PATH","NODE_COMPILE_CACHE","ATELIER_SHARE_ORIGIN"})
            info.EnvironmentVariables.Remove(key);
        info.EnvironmentVariables["ATELIER_NO_BROWSER"]="1";
        return Process.Start(info);
    }

    internal static bool Command(string command) {
        using (var p=NodeCommand(command)) return p.WaitForExit(6500) && p.ExitCode==0;
    }

    static void Connect() {
        // The launcher only acknowledges the named pipe for this exact app directory.
        if (Command("status")) return;
        service=NodeCommand("preview");
        for(int i=0;i<32;i++){
            if(service.HasExited && service.ExitCode!=0)break;
            if(Command("status"))return;
            Thread.Sleep(170);
        }
        throw new Exception("本地服务未能启动。请检查端口 "+Port+" 和资料库文件。");
    }

    internal static async Task Prepare() {
        string folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Zhiye","WebView2",Port);
#if !SOURCE_TREE
        if(File.Exists(Path.Combine(Home,@"..\Zhiye.portable")))
            folder=Path.GetFullPath(Path.Combine(Home,@"..\data\WebView2"));
#endif
        var engine=CoreWebView2Environment.CreateAsync(null,folder);
        connecting=Task.Run((Action)Connect);
        await Task.WhenAll(engine,connecting);
        Environment2=engine.Result;
    }

    internal static void Report(Exception e) {
        Result=1;
        string detail=e is WebView2RuntimeNotFoundException
            ? "请安装 Microsoft Edge WebView2 运行时，再次打开线索。"
            : e.Message;
        if(Checking)Console.Error.WriteLine(detail);
        else MessageBox.Show(detail,"线索",MessageBoxButtons.OK,MessageBoxIcon.Error);
    }

    static bool Acquire(Mutex gate,int ms) {
        try{return gate.WaitOne(ms);}
        catch(AbandonedMutexException){return true;}
    }

    [STAThread]
    static int Main(string[] args) {
        bool stop=args.Length==1 && args[0]=="--stop";
#if !SOURCE_TREE
        CheckDemo=args.Length==1 && args[0]=="--check-demo";
        if(CheckDemo&&!File.Exists(Path.Combine(Home,@"..\Zhiye.portable")))return 5;
#endif
        Checking=CheckDemo || (args.Length==1 && args[0]=="--check");
        if(args.Length==1 && args[0]=="--check-runtime"){
            try{return String.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString())?1:0;}
            catch(Exception){return 1;}
        }
        try {
            using(var gate=new Mutex(false,Instance))
            using(Restore=new EventWaitHandle(false,EventResetMode.AutoReset,Instance+".Open"))
            using(Quit=new EventWaitHandle(false,EventResetMode.AutoReset,Instance+".Close")){
                if(!Acquire(gate,0)){
                    if(Checking)return 4;
                    if(!stop){Restore.Set();return 0;}
                    Quit.Set();
                    if(!Acquire(gate,20000))return 3;
                }
                try {
                    if(stop)return Command("stop")?0:2;
                    Application.EnableVisualStyles();
                    Application.SetCompatibleTextRenderingDefault(false);
                    using(var main=new Window())Application.Run(main);
                } finally {
                    try {
                        // Do not stop an existing source preview used by another window.
                        // If the user closes the window during startup, finish acquiring
                        // the service before deciding which child process belongs to us.
                        if(connecting!=null && !connecting.IsCompleted){
                            try{connecting.Wait();}catch(AggregateException){Result=1;}
                        }
                        if(service!=null){
                            using(service) {
                                if(!service.HasExited && (!Command("stop")||!service.WaitForExit(10000)))Result=2;
                            }
                        }
                    } finally {gate.ReleaseMutex();}
                }
            }
            return Result;
        }catch(Exception e){Report(e);return 1;}
    }
}

internal sealed class Window : Form {
    readonly WebView2 view=new WebView2();
    readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer();
    bool allowClose, checkingClose, loaded;
    readonly Stopwatch elapsed=Stopwatch.StartNew();

    internal Window(){
        Text="线索";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition=FormStartPosition.CenterScreen;
        AutoScaleMode=AutoScaleMode.Dpi;
        var screen=Screen.FromPoint(Cursor.Position).WorkingArea;
        using(var graphics=Graphics.FromHwnd(IntPtr.Zero)){
            double scale=graphics.DpiX/96.0;
            Size=new Size((int)Math.Min(1280*scale,screen.Width*.89),(int)Math.Min(890*scale,screen.Height*.9));
        }
        MinimumSize=new Size(Math.Min(780,screen.Width),Math.Min(520,screen.Height));
        BackColor=Color.FromArgb(245,247,251);
        var opening=new Label {Text="线索   ·   正在打开本机空间",Dock=DockStyle.Fill,
            TextAlign=ContentAlignment.MiddleCenter,ForeColor=Color.FromArgb(48,89,235),
            Font=new Font("Microsoft YaHei UI",13)};
        Controls.Add(view);Controls.Add(opening);
        view.Dock=DockStyle.Fill;
        view.DefaultBackgroundColor=BackColor;
        opening.BringToFront();
        if(Xiansuo.Checking){ShowInTaskbar=false;Opacity=0;}
        Shown+=async delegate {
            try {
                await Xiansuo.Prepare();
                if(IsDisposed)return;
                await view.EnsureCoreWebView2Async(Xiansuo.Environment2);
                if(IsDisposed)return;
                var core=view.CoreWebView2;
                core.Settings.IsStatusBarEnabled=false;
                core.Settings.AreDevToolsEnabled=false;
                core.Settings.AreHostObjectsAllowed=false;
                core.Settings.IsWebMessageEnabled=false;
                core.Settings.IsPasswordAutosaveEnabled=false;
                core.Settings.IsGeneralAutofillEnabled=false;
                core.LaunchingExternalUriScheme+=(s,e)=>{e.Cancel=true;};
                core.PermissionRequested+=(s,e)=>{e.State=CoreWebView2PermissionState.Deny;};
                FormWindowState previous=FormWindowState.Normal;
                core.ContainsFullScreenElementChanged+=delegate{
                    if(core.ContainsFullScreenElement){
                        previous=WindowState;
                        WindowState=FormWindowState.Normal;
                        FormBorderStyle=FormBorderStyle.None;
                        WindowState=FormWindowState.Maximized;
                    }else{
                        WindowState=FormWindowState.Normal;
                        FormBorderStyle=FormBorderStyle.Sizable;
                        WindowState=previous;
                    }
                };
                core.NavigationStarting+=(s,e)=>{
                    if(IsLocal(e.Uri))return;
                    e.Cancel=true;
                    if(e.IsUserInitiated)External(e.Uri);
                };
                core.NewWindowRequested+=(s,e)=>{
                    e.Handled=true;
                    if(!e.IsUserInitiated)return;
                    // Route user-initiated local popups through the current WebView,
                    // so its normal navigation and beforeunload handlers still run.
                    string uri=e.Uri;
                    if(IsLocal(uri))BeginInvoke(new Action(delegate{
                        if(!IsDisposed)core.Navigate(uri);
                    }));
                    else External(e.Uri);
                };
                core.WindowCloseRequested+=delegate {BeginInvoke(new Action(Close));};
                core.NavigationCompleted+=async (s,e)=>{
                    if(IsDisposed)return;
                    if(!e.IsSuccess){
                        if(e.WebErrorStatus!=CoreWebView2WebErrorStatus.OperationCanceled && !loaded)
                            Fail(new Exception("无法加载线索。请确认本机服务已就绪。"));
                        return;
                    }
                    loaded=true;
                    opening.Visible=false;
                    view.Focus();
                    if(Xiansuo.Checking){
                        try{
                            if(Xiansuo.CheckDemo){
                                await CheckWorkspace(core);
                                allowClose=true;
                                Close();
                                return;
                            }
                            await Expect(core,"document.title.startsWith('线索') && document.querySelector('.appMark')?.naturalWidth>0 && " +
                                "location.pathname==='/studio' && location.hash==='#records' && " +
                                "typeof XiansuoModels!=='undefined' && document.querySelector('main #quick') && " +
                                "document.querySelector('#focusWriting .zIcon') && document.querySelector('[data-action=record]')",
                                "记录编辑器与保存按钮");
                            if(await core.ExecuteScriptAsync("!!document.querySelector('main.writeStart')")=="true"){
                                await Expect(core,"document.querySelector('#quick').value==='' && document.querySelector('#fileTitle').value==='' && " +
                                    "document.querySelector('.exploreLink img')?.naturalWidth>0 && " +
                                    "Array.from(document.styleSheets).some(s=>s.href?.endsWith('/workspace.css'))",
                                    "空白编辑器、封面和样式");
                            }
                            Console.WriteLine("Desktop records view ready, port "+Xiansuo.Port);
                            allowClose=true;
                            Close();
                        }catch(Exception error){Fail(error);}
                    }
                };
                core.Navigate(Xiansuo.CheckDemo?Xiansuo.Origin+"/explore?theme=azure#profile":Xiansuo.Landing);
            }catch(Exception error){if(!IsDisposed)Fail(error);}
        };
        timer.Interval=200;
        timer.Tick+=delegate{
            if(Xiansuo.Quit.WaitOne(0)){Close();return;}
            if(Xiansuo.Restore.WaitOne(0)){
                if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
                Show();Activate();BringToFront();
            }
            if(!loaded && elapsed.Elapsed.TotalSeconds>40)
                Fail(new Exception("线索启动超时，请重新打开。"));
        };
        timer.Start();
    }

    async Task Expect(CoreWebView2 core,string test,string step){
        for(int i=0;i<70;i++){
            if(await core.ExecuteScriptAsync("Boolean("+test+")")=="true"){
                if(Application.OpenForms.Count!=1)throw new Exception("意外打开第二个窗口");
                return;
            }
            await Task.Delay(150);
        }
        throw new Exception("桌面验收失败 · "+step);
    }

    // Isolated portable smoke test. Exercise only the built-in read-only demo.
    async Task CheckWorkspace(CoreWebView2 core){
        const string visible="document.documentElement.scrollWidth<=innerWidth+1";
        const string navigation="document.querySelectorAll('.topPages [data-action=nav]').length===4 && !document.querySelector('[data-id=relations], a[href*=relations]')";
        await Expect(core,"document.querySelector('.wordmark')?.textContent==='线索' && document.querySelector('.wordmark .appMark')?.naturalWidth>0 && " +
            "document.querySelector('.profile .centerPiece') && "+navigation+" && "+visible,"应用标识和作品列表");
        await core.ExecuteScriptAsync("document.querySelector('.topPages [data-id=works]').click()");
        await Expect(core,"document.querySelector('#screen.works .demoExhibit')?.href === 'https://xiansuo-gallery.quainthippo6.chatgpt.site/s/demo' && " +
            "typeof XiansuoSharing?.open==='function' && typeof window.XiansuoExhibition?.mount==='function' && " +
            "typeof qrcode==='function' && !document.querySelector('#screen .shareOne') && "+navigation,"作品展、二维码和示例只读模式");
        await core.ExecuteScriptAsync("document.querySelector('.topPages [data-id=graph]').click()");
        await Expect(core,"document.querySelector('#screen.graph .wf-graph [data-action=filter]') && document.querySelector('#screen.graph [data-action=list]') && "+navigation,"图谱");
        await core.ExecuteScriptAsync("document.querySelector('.topPages [data-id=agent]').click()");
        await Expect(core,"document.querySelector('#screen.agent #question') && "+navigation+" && "+visible,"助手检索");
        Width=MinimumSize.Width;
        await core.ExecuteScriptAsync("document.querySelector('.topPages [data-id=records]').click()");
        await Expect(core,"document.querySelector('#screen.records') && "+navigation+" && "+visible,"窄窗口返回记录");
        Console.WriteLine("Single window: profile, works, graph, assistant, compact records and navigation passed");
    }

    static bool IsLocal(string value) {
        Uri u;
        return Uri.TryCreate(value,UriKind.Absolute,out u) && u.UserInfo=="" &&
               u.GetLeftPart(UriPartial.Authority)==Xiansuo.Origin;
    }

    static void External(string value){
        Uri u;
        if(!Uri.TryCreate(value,UriKind.Absolute,out u)||u.UserInfo!=""||
           (u.Scheme!="https"&&u.Scheme!="http"))return;
        try{Process.Start(new ProcessStartInfo(u.AbsoluteUri){UseShellExecute=true});}
        catch(Exception e){MessageBox.Show(e.Message,"无法打开外部链接");}
    }

    void Fail(Exception error) {
        if(IsDisposed)return;
        timer.Stop();
        Xiansuo.Report(error);
        allowClose=true;
        Close();
    }

    async Task<bool> LeaveEditor(){
        if(!loaded||view.CoreWebView2==null)return true;
        // Reuse the same unsaved-state checks as the two editors' beforeunload handlers.
        const string test="(typeof uncommitted==='function' && !!uncommitted()) || (typeof FolioAccount!=='undefined' && FolioAccount.pending) || (typeof dirty!=='undefined' && !!dirty)";
        try{if(await view.CoreWebView2.ExecuteScriptAsync(test)=="false")return true;}
        catch(Exception){ }
        return MessageBox.Show(this,"可能还有未保存的内容。确认放弃并关闭？","线索",
          MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)==DialogResult.Yes;
    }

    protected override async void OnFormClosing(FormClosingEventArgs e){
        base.OnFormClosing(e);
        if(allowClose)return;
        e.Cancel=true;
        if(checkingClose)return;
        checkingClose=true;
        try{
            await Task.Yield();
            if(!await LeaveEditor())return;
            allowClose=true;
            if(!IsDisposed)Close();
        }finally{checkingClose=false;}
    }

    protected override void Dispose(bool disposing){
        if(disposing)timer.Dispose();
        base.Dispose(disposing);
    }
}
