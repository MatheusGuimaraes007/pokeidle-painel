using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace PokeIdlePainel;

/// <summary>
/// Uma conta: cabeçalho com o nome e os botões, e embaixo o jogo num WebView2.
/// Cada conta usa um perfil próprio do WebView2 ("conta_&lt;id&gt;"), então os logins não se misturam.
/// </summary>
public sealed class AccountPane : UserControl
{
    readonly AccountConfig _account;
    readonly WebView2 _web = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(24, 24, 28) };
    readonly Label _title = new() { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleLeft, ForeColor = Color.White, AutoEllipsis = true };
    readonly Button _muteButton;
    readonly ToolTip _tips = new();
    double _zoom;

    /// <summary>Algo da conta mudou (nome, som) e a configuração deve ser salva.</summary>
    public event EventHandler? ConfigChanged;

    /// <summary>O usuário pediu para tirar esta conta do painel.</summary>
    public event EventHandler? RemoveRequested;

    /// <summary>O jogo mandou uma mensagem que a tela de Hunt usa.</summary>
    public event Action<string>? GameMessageReceived;

    /// <summary>A página da conta foi trocada ou recarregada.</summary>
    public event Action? PageLeft;

    public AccountConfig Account => _account;

    public AccountPane(AccountConfig account, double zoom)
    {
        _account = account;
        _zoom = zoom;
        Padding = new Padding(2);
        BackColor = Color.FromArgb(24, 24, 28);

        var header = new TableLayoutPanel
        {
            Dock = DockStyle.Top,
            Height = 30,
            ColumnCount = 4,
            RowCount = 1,
            BackColor = Color.FromArgb(40, 40, 48),
            Padding = new Padding(6, 0, 2, 0),
        };
        header.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        for (var i = 0; i < 3; i++) header.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 34));

        var reloadButton = HeaderButton("⟳", "Recarregar esta conta");
        reloadButton.Click += (_, _) => Reload();

        _muteButton = HeaderButton("", "");
        _muteButton.Click += (_, _) => SetMuted(!_account.Muted);

        var menuButton = HeaderButton("⋯", "Mais opções");
        var menu = BuildMenu();
        menuButton.Click += (_, _) => menu.Show(menuButton, new Point(0, menuButton.Height));
        _title.ContextMenuStrip = menu;
        _title.DoubleClick += (_, _) => Rename();

        header.Controls.Add(_title, 0, 0);
        header.Controls.Add(reloadButton, 1, 0);
        header.Controls.Add(_muteButton, 2, 0);
        header.Controls.Add(menuButton, 3, 0);

        Controls.Add(_web);
        Controls.Add(header);

        UpdateTitle(null);
        UpdateMuteButton();
    }

    Button HeaderButton(string text, string tooltip)
    {
        var b = new Button
        {
            Text = text,
            Dock = DockStyle.Fill,
            FlatStyle = FlatStyle.Flat,
            ForeColor = Color.White,
            Margin = new Padding(1, 3, 1, 3),
            Font = new Font("Segoe UI Symbol", 10f),
            TabStop = false,
        };
        b.FlatAppearance.BorderSize = 0;
        b.FlatAppearance.MouseOverBackColor = Color.FromArgb(70, 70, 84);
        if (tooltip.Length > 0) _tips.SetToolTip(b, tooltip);
        return b;
    }

    ContextMenuStrip BuildMenu()
    {
        var menu = new ContextMenuStrip();
        menu.Items.Add("Renomear…", null, (_, _) => Rename());
        menu.Items.Add("Recarregar", null, (_, _) => Reload());
        menu.Items.Add("Voltar para a página inicial do jogo", null, (_, _) => GoHome());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Sair da conta (apagar login e dados desta conta)…", null, async (_, _) => await ClearDataAsync(ask: true));
        menu.Items.Add("Tirar do painel…", null, (_, _) => RemoveRequested?.Invoke(this, EventArgs.Empty));
        return menu;
    }

    /// <summary>Cria o WebView2 com o perfil desta conta e abre o jogo.</summary>
    public async Task InitializeAsync()
    {
        _web.CreationProperties = new CoreWebView2CreationProperties
        {
            UserDataFolder = DeckConfig.WebViewFolder,
            ProfileName = "conta_" + _account.Id,
        };

        try
        {
            await _web.EnsureCoreWebView2Async();
        }
        catch (WebView2RuntimeNotFoundException)
        {
            UpdateTitle("o WebView2 não está instalado");
            MessageBox.Show(
                "Este programa precisa do Microsoft Edge WebView2 Runtime, que já vem no Windows 11.\n\n" +
                "Baixe em: https://developer.microsoft.com/microsoft-edge/webview2/",
                "PokeIdle Painel", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }
        catch (Exception) when (IsDisposed || Disposing)
        {
            return; // A janela foi fechada enquanto o WebView2 ainda abria.
        }
        if (IsDisposed) return;

        var core = _web.CoreWebView2;
        core.IsMuted = _account.Muted;
        core.Settings.IsStatusBarEnabled = false;
        core.NavigationStarting += (_, _) =>
        {
            UpdateTitle("carregando…");
            PageLeft?.Invoke();
        };
        core.NavigationCompleted += (_, e) =>
            UpdateTitle(e.IsSuccess ? null : $"erro ao carregar ({e.WebErrorStatus}) — clique em ⟳");
        _web.ZoomFactor = _zoom;
        await ListenToGameAsync(core);
        if (IsDisposed) return;
        core.Navigate(DeckConfig.GameUrl);
    }

    /// <summary>
    /// Lê as mensagens que o jogo manda para esta página, como a aba Rede do F12. Não altera a página nem envia nada.
    /// Precisa vir antes de abrir o jogo: a primeira mensagem traz o estado completo.
    /// </summary>
    async Task ListenToGameAsync(CoreWebView2 core)
    {
        core.GetDevToolsProtocolEventReceiver("Network.webSocketFrameReceived").DevToolsProtocolEventReceived += (_, e) =>
        {
            if (GameMessage.FromFrame(e.ParameterObjectAsJson) is { } message) GameMessageReceived?.Invoke(message);
        };
        // Os limites evitam que o navegador guarde em memória o corpo de cada download, que não usamos.
        await core.CallDevToolsProtocolMethodAsync("Network.enable", """{"maxTotalBufferSize":1000000,"maxResourceBufferSize":100000}""");
    }

    public void SetZoom(double zoom)
    {
        _zoom = zoom;
        if (_web.CoreWebView2 is not null) _web.ZoomFactor = zoom;
    }

    public void SetMuted(bool muted)
    {
        _account.Muted = muted;
        if (_web.CoreWebView2 is not null) _web.CoreWebView2.IsMuted = muted;
        UpdateMuteButton();
        ConfigChanged?.Invoke(this, EventArgs.Empty);
    }

    public void Reload() => _web.CoreWebView2?.Reload();

    void GoHome() => _web.CoreWebView2?.Navigate(DeckConfig.GameUrl);

    void Rename()
    {
        var name = InputDialog.Ask(FindForm(), "Renomear conta", "Nome desta conta no painel:", _account.Name);
        if (string.IsNullOrWhiteSpace(name)) return;
        _account.Name = name.Trim();
        UpdateTitle(null);
        ConfigChanged?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>Apaga cookies, armazenamento e cache só do perfil desta conta (as outras não são afetadas).</summary>
    public async Task ClearDataAsync(bool ask)
    {
        if (_web.CoreWebView2 is null) return;
        if (ask && MessageBox.Show(
                $"Sair da conta \"{_account.Name}\"?\n\nO login e os dados salvos desta conta neste PC serão apagados. " +
                "A conta no jogo não é afetada: é só entrar de novo.",
                "PokeIdle Painel", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes)
            return;

        await _web.CoreWebView2.Profile.ClearBrowsingDataAsync();
        if (!IsDisposed) GoHome();
    }

    void UpdateTitle(string? status)
    {
        _title.Text = status is null ? _account.Name : $"{_account.Name}  ·  {status}";
    }

    void UpdateMuteButton()
    {
        _muteButton.Text = _account.Muted ? "🔇" : "🔊";
        _tips.SetToolTip(_muteButton, _account.Muted ? "Ligar o som desta conta" : "Desligar o som desta conta");
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { _web.Dispose(); _tips.Dispose(); }
        base.Dispose(disposing);
    }
}
