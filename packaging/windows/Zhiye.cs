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

[assembly: AssemblyTitle("织页")]
[assembly: AssemblyProduct("织页 ZHIYE")]
[assembly: AssemblyVersion("0.3.0.0")]

internal static class Zhiye {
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
    internal static bool Checking, CheckDemo;
    internal static int Result;
    internal static CoreWebView2Environment Environment2;
    static Process service;
    static Task connecting;

    static Process NodeCommand(string command) {
        var info = new ProcessStartInfo(Node,"launcher.cjs " + command) {
            WorkingDirectory = Home, UseShellExecute = false, CreateNoWindow = true
        };
        foreach (var key in new[]{"NODE_OPTIONS","NODE_PATH","NODE_COMPILE_CACHE"})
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
            ? "请安装 Microsoft Edge WebView2 运行时，再次打开织页。"
            : e.Message;
        if(Checking)Console.Error.WriteLine(detail);
        else MessageBox.Show(detail,"织页",MessageBoxButtons.OK,MessageBoxIcon.Error);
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
        Text="织页";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition=FormStartPosition.CenterScreen;
        AutoScaleMode=AutoScaleMode.Dpi;
        var screen=Screen.FromPoint(Cursor.Position).WorkingArea;
        using(var graphics=Graphics.FromHwnd(IntPtr.Zero)){
            double scale=graphics.DpiX/96.0;
            Size=new Size((int)Math.Min(1280*scale,screen.Width*.89),(int)Math.Min(890*scale,screen.Height*.9));
        }
        MinimumSize=new Size(Math.Min(780,screen.Width),Math.Min(520,screen.Height));
        BackColor=Color.FromArgb(250,250,249);
        var opening=new Label {Text="织页   ·   正在打开资料库",Dock=DockStyle.Fill,
            TextAlign=ContentAlignment.MiddleCenter,ForeColor=Color.FromArgb(27,86,95),
            Font=new Font("Microsoft YaHei UI",13)};
        Controls.Add(view);Controls.Add(opening);
        view.Dock=DockStyle.Fill;
        view.DefaultBackgroundColor=BackColor;
        opening.BringToFront();
        if(Zhiye.Checking){ShowInTaskbar=false;Opacity=0;}
        Shown+=async delegate {
            try {
                await Zhiye.Prepare();
                if(IsDisposed)return;
                await view.EnsureCoreWebView2Async(Zhiye.Environment2);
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
                            Fail(new Exception("无法加载织页。请确认本机服务已就绪。"));
                        return;
                    }
                    loaded=true;
                    opening.Visible=false;
                    view.Focus();
                    if(Zhiye.Checking){
                        try{
                            if(Zhiye.CheckDemo){
                                await CheckWorkspace(core);
                                allowClose=true;
                                Close();
                                return;
                            }
                            const string probe="location.pathname==='/studio' && location.hash==='#records' && document.querySelector('main')!==null && typeof ZhiyeModels!=='undefined'";
                            bool ok=false;
                            for(int attempt=0;attempt<40 && !ok;attempt++){
                                ok=await core.ExecuteScriptAsync("("+probe+") && document.querySelector('main').childElementCount>0")=="true";
                                if(!ok)await Task.Delay(150);
                            }
                            if(!ok)throw new Exception("记录页未能完成初始化。");
                            Console.WriteLine("Desktop records view ready, port "+Zhiye.Port);
                            allowClose=true;
                            Close();
                        }catch(Exception error){Fail(error);}
                    }
                };
                core.Navigate(Zhiye.CheckDemo?Zhiye.Origin+"/explore?theme=classic#profile":Zhiye.Landing);
            }catch(Exception error){if(!IsDisposed)Fail(error);}
        };
        timer.Interval=200;
        timer.Tick+=delegate{
            if(Zhiye.Quit.WaitOne(0)){Close();return;}
            if(Zhiye.Restore.WaitOne(0)){
                if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
                Show();Activate();BringToFront();
            }
            if(!loaded && elapsed.Elapsed.TotalSeconds>40)
                Fail(new Exception("织页启动超时，请重新打开。"));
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
        const string lab="document.querySelector('.rail [data-id=relations]').click()";
        await Expect(core,"document.querySelector('.profile .centerPiece') && "+visible,"作品列表");
        await core.ExecuteScriptAsync(lab);
        await Expect(core,"location.hash==='#relations' && document.querySelector('.rail .active[data-id=relations]') && document.querySelector('#reading[aria-busy=false]') && "+visible,"自动关联");
        string result=await core.ExecuteScriptAsync("document.querySelector('#reading').dataset.kind");
        if(result=="\"solves\""){
            await core.ExecuteScriptAsync("document.querySelectorAll('.examples button')[2].click()");
            await Expect(core,"document.querySelector('#reading[data-kind=replaces]') && !document.querySelector('#quotes').hidden","取代与证据");
        }else{
            await Expect(core,"document.querySelector('#label').textContent.includes('需要本机模型') && !document.querySelector('#modelInstaller')","按需下载");
        }
        await core.ExecuteScriptAsync("document.querySelector('#clear').click();document.querySelector('#old').value='切换页面测试';document.querySelector('#old').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.rail [data-id=works]').click()");
        await Expect(core,"document.querySelector('#screen.works')","切换作品");
        Width=MinimumSize.Width;
        await core.ExecuteScriptAsync(lab);
        await Expect(core,"document.querySelector('#old')?.value==='切换页面测试' && document.querySelector('#quotes').hidden && "+visible,"保留输入与窄窗口");
        await core.ExecuteScriptAsync("document.querySelector('.rail [data-id=records]').click()");
        await Expect(core,"document.querySelector('#screen.records')","返回记录");
        Console.WriteLine("Single window: profile, comparison "+result+", works, compact view and records passed");
    }

    static bool IsLocal(string value) {
        Uri u;
        return Uri.TryCreate(value,UriKind.Absolute,out u) && u.UserInfo=="" &&
               u.GetLeftPart(UriPartial.Authority)==Zhiye.Origin;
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
        Zhiye.Report(error);
        allowClose=true;
        Close();
    }

    async Task<bool> LeaveEditor(){
        if(!loaded||view.CoreWebView2==null)return true;
        // Reuse the same unsaved-state checks as the two editors' beforeunload handlers.
        const string test="(typeof uncommitted==='function' && !!uncommitted()) || (typeof dirty!=='undefined' && !!dirty)";
        try{if(await view.CoreWebView2.ExecuteScriptAsync(test)=="false")return true;}
        catch(Exception){ }
        return MessageBox.Show(this,"可能还有未保存的内容。确认放弃并关闭？","织页",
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
