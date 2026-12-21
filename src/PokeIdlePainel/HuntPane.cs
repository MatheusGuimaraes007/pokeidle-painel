using System.Reflection;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace PokeIdlePainel;

/// <summary>
/// As abas Hunt e Automático (arquivos em web/, embutidos no exe). Trabalham com as mensagens que o jogo mandou às contas,
/// mesmo quando outra aba está aberta.
/// A página é entregue pelo painel no endereço pokeidle.io/__painel/ para poder usar os módulos públicos de regras do jogo;
/// esse endereço nunca chega ao servidor. Usa um perfil próprio, sem login.
/// </summary>
public sealed class HuntPane : UserControl
{
    const string Address = "https://pokeidle.io/__painel/";

    readonly WebView2 _web = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(24, 24, 28) };
    readonly List<string> _waiting = new(); // mensagens de antes de a página abrir
    bool _ready;
    double _zoom;
    string _view = "hunt";

    /// <summary>O usuário mudou a configuração automática de uma conta.</summary>
    public event Action<string, AccountAutomation>? AutomationChanged;

    /// <summary>Hora de reabastecer: conta, tipo ("ball" ou "item"), número do item e quantidade.</summary>
    public event Action<string, string, int, int>? PurchaseRequested;

    /// <summary>O que precisa de atenção em uma conta (vazio quando se resolve).</summary>
    public event Action<string, string[]>? WarningsChanged;

    public HuntPane(double zoom)
    {
        _zoom = zoom;
        BackColor = Color.FromArgb(24, 24, 28);
        Controls.Add(_web);
    }

    public async Task InitializeAsync()
    {
        _web.CreationProperties = new CoreWebView2CreationProperties
        {
            UserDataFolder = DeckConfig.WebViewFolder,
            ProfileName = "hunt",
        };
        try
        {
            await _web.EnsureCoreWebView2Async();
        }
        catch (WebView2RuntimeNotFoundException)
        {
            return; // As contas já mostram o aviso de instalação.
        }
        catch (Exception) when (IsDisposed || Disposing)
        {
            return;
        }
        if (IsDisposed) return;

        var core = _web.CoreWebView2;
        core.Settings.IsStatusBarEnabled = false;
        core.AddWebResourceRequestedFilter(Address + "*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (_, e) => e.Response = ServeFile(core, e.Request.Uri);
        core.WebMessageReceived += (_, e) => HandlePageMessage(e.WebMessageAsJson);
        _web.ZoomFactor = _zoom;
        core.Navigate(Address + "hunt.html");
    }

    void HandlePageMessage(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var m = doc.RootElement;
        if (m.ValueKind == JsonValueKind.String)
        {
            FlushWaiting(); // "pronto"
            return;
        }
        var account = m.GetProperty("conta").GetString()!;
        switch (m.GetProperty("tipo").GetString())
        {
            case "config":
                AutomationChanged?.Invoke(account, m.GetProperty("auto").Deserialize<AccountAutomation>()!);
                break;
            case "comprar":
                PurchaseRequested?.Invoke(account, m.GetProperty("kind").GetString()!, m.GetProperty("id").GetInt32(), m.GetProperty("qtd").GetInt32());
                break;
            case "avisos":
                WarningsChanged?.Invoke(account, m.GetProperty("textos").Deserialize<string[]>()!);
                break;
        }
    }

    /// <summary>Escolhe o que a página mostra: "hunt" ou "auto".</summary>
    public void SetView(string view)
    {
        _view = view;
        Send(new { tipo = "tela", tela = view });
    }

    static CoreWebView2WebResourceResponse ServeFile(CoreWebView2 core, string uri)
    {
        var name = new Uri(uri).AbsolutePath["/__painel/".Length..];
        var content = Assembly.GetExecutingAssembly().GetManifestResourceStream("web/" + name);
        if (content is null) return core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "");
        var type = Path.GetExtension(name) switch
        {
            ".html" => "text/html; charset=utf-8",
            ".css" => "text/css; charset=utf-8",
            _ => "text/javascript; charset=utf-8",
        };
        return core.Environment.CreateWebResourceResponse(content, 200, "OK", $"Content-Type: {type}\r\nCache-Control: no-store");
    }

    /// <summary>A lista de contas abertas, na ordem das telas.</summary>
    public void SetAccounts(IEnumerable<AccountConfig> accounts) =>
        Send(new { tipo = "contas", contas = accounts.Select(a => new { id = a.Id, nome = a.Name, auto = a.Automation }) });

    /// <summary>Uma mensagem do jogo para esta conta.</summary>
    public void AddGameMessage(string accountId, string message) => Send(new { tipo = "jogo", conta = accountId, dados = message });

    /// <summary>A página da conta foi recarregada: o que sabíamos dela não vale mais.</summary>
    public void ResetAccount(string accountId) => Send(new { tipo = "saiu", conta = accountId });

    void Send(object message)
    {
        var json = JsonSerializer.Serialize(message);
        if (_ready) _web.CoreWebView2.PostWebMessageAsJson(json);
        else _waiting.Add(json);
    }

    void FlushWaiting()
    {
        _ready = true;
        foreach (var json in _waiting) _web.CoreWebView2.PostWebMessageAsJson(json);
        _waiting.Clear();
    }

    public void SetZoom(double zoom)
    {
        _zoom = zoom;
        if (_web.CoreWebView2 is not null) _web.ZoomFactor = zoom;
    }

    /// <summary>Recarrega a tela. As contas precisam recarregar em seguida, para o jogo mandar o estado completo de novo.</summary>
    public void Reload()
    {
        if (_web.CoreWebView2 is null) return;
        _ready = false;
        _waiting.Clear();
        SetView(_view);
        _web.CoreWebView2.Navigate(Address + "hunt.html");
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _web.Dispose();
        base.Dispose(disposing);
    }
}
