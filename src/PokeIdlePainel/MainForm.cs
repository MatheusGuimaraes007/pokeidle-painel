using System.Diagnostics;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace PokeIdlePainel;

/// <summary>Janela principal: barra de cima, abas (Ver todas, Tela 1 a 4, Hunt, Automático) e as contas.</summary>
public sealed class MainForm : Form
{
    static readonly double[] ZoomSteps = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1.0, 1.1, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0];

    const int AllTab = 0; // 1 a MaxAccounts são as telas
    const int HuntTab = DeckConfig.MaxAccounts + 1;
    const int AutoTab = HuntTab + 1;

    /// <summary>O arquivo deste programa.</summary>
    public static readonly string Exe = Environment.ProcessPath!;

    readonly DeckConfig _config;
    readonly List<AccountPane> _panes = new();
    readonly Panel _host = new() { Dock = DockStyle.Fill, BackColor = Color.FromArgb(16, 16, 20) };
    readonly HuntPane _hunt;
    readonly ToolStripButton[] _tabs = new ToolStripButton[AutoTab + 1];
    readonly Dictionary<GridLayout, ToolStripButton> _layouts = new();
    readonly Font _selectedTabFont;
    readonly ToolStripButton _addButton;
    readonly ToolStripLabel _zoomLabel = new();
    readonly ToolStripLabel _countLabel = new() { Alignment = ToolStripItemAlignment.Right };
    readonly ToolStripButton _echoButton;
    readonly ToolStripLabel _echoLabel = new() { ForeColor = Color.Firebrick };
    bool _echo; // nunca é salvo: o painel sempre abre com o Eco desligado
    readonly Updater _updater = Updater.Create();
    readonly ToolStripButton _updateButton;
    readonly System.Windows.Forms.Timer _updateTimer = new() { Interval = 6 * 60 * 60 * 1000 };
    NewVersion? _newVersion;

    /// <summary>O programa foi trocado por uma versão nova e deve abrir de novo.</summary>
    public bool RestartRequested { get; private set; }

    public MainForm(DeckConfig config)
    {
        _config = config;
        Text = "PokeIdle Painel";
        Icon = new Icon(typeof(MainForm), "painel.ico");
        BackColor = Color.FromArgb(16, 16, 20);
        MinimumSize = new Size(640, 420);
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(config.WindowWidth ?? 1400, config.WindowHeight ?? 900);
        if (config.WindowMaximized) WindowState = FormWindowState.Maximized;

        var bar = NewBar();
        _addButton = new ToolStripButton("+ Conta", null, async (_, _) => await AddAccountAsync())
        {
            ToolTipText = $"Abrir mais uma conta (até {DeckConfig.MaxAccounts}, o limite das regras do jogo)",
        };
        bar.Items.Add(_addButton);
        bar.Items.Add(new ToolStripSeparator());
        bar.Items.Add(new ToolStripButton("Zoom −", null, (_, _) => StepZoom(-1)) { ToolTipText = "Diminuir o zoom desta visualização" });
        bar.Items.Add(_zoomLabel);
        bar.Items.Add(new ToolStripButton("Zoom +", null, (_, _) => StepZoom(+1)) { ToolTipText = "Aumentar o zoom desta visualização" });
        bar.Items.Add(new ToolStripButton("100%", null, (_, _) => SetZoom(1.0)) { ToolTipText = "Voltar o zoom para 100%" });
        bar.Items.Add(new ToolStripSeparator());
        bar.Items.Add(new ToolStripButton("Som: desligar todas", null, (_, _) => SetAllMuted(true)));
        bar.Items.Add(new ToolStripButton("Som: ligar todas", null, (_, _) => SetAllMuted(false)));
        bar.Items.Add(new ToolStripSeparator());
        bar.Items.Add(new ToolStripButton("Recarregar todas", null, (_, _) => ReloadAll()));
        bar.Items.Add(new ToolStripSeparator());
        _echoButton = new ToolStripButton("", null, async (_, _) => await ToggleEchoAsync());
        bar.Items.Add(_echoButton);
        bar.Items.Add(_echoLabel);
        bar.Items.Add(_countLabel);
        _updateButton = new ToolStripButton("", null, async (_, _) => await UpdateAsync())
        {
            Alignment = ToolStripItemAlignment.Right,
            Visible = false,
            BackColor = Color.FromArgb(255, 212, 121),
            ToolTipText = "Baixa a versão nova e abre o painel de novo. As contas continuam conectadas.",
        };
        bar.Items.Add(_updateButton);
        UpdateEchoButton();

        var tabBar = NewBar();
        _selectedTabFont = new Font(tabBar.Font, FontStyle.Bold);
        for (var i = 0; i < _tabs.Length; i++)
        {
            var tab = i;
            _tabs[i] = new ToolStripButton("", null, (_, _) => SelectTab(tab)) { Padding = new Padding(8, 3, 8, 3) };
            if (i == HuntTab) tabBar.Items.Add(new ToolStripSeparator());
            tabBar.Items.Add(_tabs[i]);
        }
        // Alinhados à direita, o primeiro adicionado fica na ponta.
        AddLayoutButton(tabBar, GridLayout.Horizontal, "Horizontal", "Contas em faixas deitadas, uma embaixo da outra");
        AddLayoutButton(tabBar, GridLayout.Vertical, "Vertical", "Contas em colunas, em pé, uma ao lado da outra");
        AddLayoutButton(tabBar, GridLayout.Grid, "Grade", "Contas em grade, duas por linha");
        tabBar.Items.Add(new ToolStripLabel("Ver todas em:") { Alignment = ToolStripItemAlignment.Right });

        _hunt = new HuntPane(config.SingleZoom) { Visible = false };
        _hunt.AutomationChanged += (id, automation) =>
        {
            if (FindPane(id) is not { } pane) return;
            pane.Account.Automation = automation;
            Save();
        };
        _hunt.PurchaseRequested += async (id, kind, item, quantity) =>
        {
            if (FindPane(id) is { } pane) await pane.BuyAsync(kind, item, quantity);
        };
        _hunt.WarningsChanged += ShowWarnings;
        _host.Controls.Add(_hunt);
        _host.Resize += (_, _) => ArrangePanes();

        // O último adicionado fica no topo.
        Controls.Add(_host);
        Controls.Add(tabBar);
        Controls.Add(bar);

        SelectTab(config.SelectedTab);
        Shown += async (_, _) =>
        {
            await LoadAccountsAsync();
            if (IsDisposed) return;
            Updater.CleanUp(Exe);
            _updateTimer.Tick += async (_, _) => await CheckForUpdateAsync();
            _updateTimer.Start();
            await CheckForUpdateAsync();
        };
        FormClosing += (_, _) => SaveWindowState();
    }

    static ToolStrip NewBar() => new()
    {
        GripStyle = ToolStripGripStyle.Hidden,
        RenderMode = ToolStripRenderMode.System,
        // Sem isto as etiquetas herdam o fundo escuro da janela e o texto some.
        BackColor = SystemColors.Control,
        ForeColor = SystemColors.ControlText,
        Padding = new Padding(6, 2, 6, 2),
    };

    // ---------- Contas ----------

    async Task LoadAccountsAsync()
    {
        var accounts = _config.Accounts.ToList();
        // A Hunt abre junto: o jogo só manda o estado completo uma vez, quando a conta entra.
        var hunt = _hunt.InitializeAsync();
        foreach (var account in accounts)
            await AddPaneAsync(account);
        await hunt;
    }

    async Task AddAccountAsync()
    {
        if (_config.Accounts.Count >= DeckConfig.MaxAccounts)
        {
            MessageBox.Show(
                $"O painel abre até {DeckConfig.MaxAccounts} contas: é o limite por pessoa nas regras do pokeidle.io " +
                "(seção 5 dos Termos). Passar disso dá banimento permanente.",
                Text, MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }

        var account = new AccountConfig { Name = NextAccountName() };
        _config.Accounts.Add(account);
        Save();
        await AddPaneAsync(account);
    }

    string NextAccountName()
    {
        for (var n = 1; ; n++)
        {
            var name = $"Conta {n}";
            if (_config.Accounts.All(a => a.Name != name)) return name;
        }
    }

    async Task AddPaneAsync(AccountConfig account)
    {
        var pane = new AccountPane(account, _config.GridZoom);
        pane.ConfigChanged += (_, _) => { Save(); AccountsChanged(); };
        pane.RemoveRequested += async (_, _) => await RemovePaneAsync(pane);
        pane.GameMessageReceived += message => _hunt.AddGameMessage(account.Id, message);
        pane.PageLeft += () => _hunt.ResetAccount(account.Id);
        pane.EchoReceived += json => HandleEcho(pane, json);
        _panes.Add(pane);
        _host.Controls.Add(pane);
        AccountsChanged();
        SelectTab(_config.SelectedTab);
        await pane.SetEchoAsync(_echo);
        await pane.InitializeAsync();
    }

    AccountPane? FindPane(string accountId) => _panes.Find(p => p.Account.Id == accountId);

    async Task RemovePaneAsync(AccountPane pane)
    {
        if (MessageBox.Show(
                $"Tirar \"{pane.Account.Name}\" do painel?\n\nO login desta conta neste PC também é apagado. " +
                "A conta no jogo não é afetada.",
                Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes)
            return;

        await pane.ClearDataAsync(ask: false);
        _panes.Remove(pane);
        _config.Accounts.Remove(pane.Account);
        Save();
        _host.Controls.Remove(pane);
        pane.Dispose();
        AccountsChanged();
        SelectTab(AllTab);
        // Sempre fica ao menos uma conta aberta.
        if (_config.Accounts.Count == 0) await AddAccountAsync();
    }

    /// <summary>Uma conta entrou, saiu ou mudou de nome.</summary>
    void AccountsChanged()
    {
        _hunt.SetAccounts(_panes.Select(p => p.Account));
        _addButton.Enabled = _panes.Count < DeckConfig.MaxAccounts;
        _countLabel.Text = $"{_panes.Count}/{DeckConfig.MaxAccounts} contas";
        UpdateTabs();
    }

    void ReloadAll()
    {
        _hunt.Reload();
        _hunt.SetAccounts(_panes.Select(p => p.Account));
        _panes.ForEach(p => p.Reload());
    }

    /// <summary>Marca a conta e a aba Automático. Com o painel em segundo plano, pisca na barra de tarefas.</summary>
    void ShowWarnings(string accountId, string[] warnings)
    {
        FindPane(accountId)?.SetWarnings(warnings);
        UpdateTabs();
        if (warnings.Length > 0 && ActiveForm is null) FlashTaskbar();
    }

    void FlashTaskbar()
    {
        const uint flashTrayUntilFocused = 0x2 | 0xC;
        var info = new FlashInfo { Size = (uint)Marshal.SizeOf<FlashInfo>(), Window = Handle, Flags = flashTrayUntilFocused };
        FlashWindowEx(ref info);
    }

    [StructLayout(LayoutKind.Sequential)]
    struct FlashInfo
    {
        public uint Size;
        public IntPtr Window;
        public uint Flags;
        public uint Count;
        public uint Timeout;
    }

    [DllImport("user32.dll")]
    static extern bool FlashWindowEx(ref FlashInfo info);

    // ---------- Eco ----------

    /// <summary>Liga ou desliga: o que a pessoa clica em uma conta é repetido nas outras.</summary>
    async Task ToggleEchoAsync()
    {
        _echo = !_echo;
        UpdateEchoButton();
        foreach (var pane in _panes.ToList()) await pane.SetEchoAsync(_echo);
    }

    void UpdateEchoButton()
    {
        _echoButton.Text = _echo ? "Eco: LIGADO" : "Eco: desligado";
        _echoButton.Checked = _echo;
        _echoButton.BackColor = _echo ? Color.FromArgb(255, 170, 120) : Color.Empty;
        _echoButton.ToolTipText = _echo
            ? "O que você clicar em uma conta é clicado em todas. Clique aqui para desligar."
            : "Ligue para configurar todas as contas de uma vez: o que você clicar em uma é clicado nas outras.";
        _echoLabel.Text = "";
    }

    void HandleEcho(AccountPane from, string json)
    {
        using var doc = JsonDocument.Parse(json);
        if (doc.RootElement.ValueKind != JsonValueKind.Object || !doc.RootElement.TryGetProperty("eco", out var kind)) return;
        switch (kind.ToString())
        {
            case "acao":
                _echoLabel.Text = "";
                foreach (var pane in _panes.Where(p => p != from)) pane.RepeatEcho(json);
                break;
            case "falhou":
                var label = doc.RootElement.TryGetProperty("rotulo", out var text) ? text.ToString() : "";
                _echoLabel.Text = $"{from.Account.Name}: não achei \"{label}\"";
                break;
        }
    }

    // ---------- Atualização ----------

    async Task CheckForUpdateAsync()
    {
        if (_newVersion is not null) return;
        _newVersion = await _updater.CheckAsync(typeof(MainForm).Assembly.GetName().Version!);
        if (_newVersion is null || IsDisposed) return;
        _updateButton.Text = $"Atualizar para {_newVersion.Version}";
        _updateButton.Visible = true;
    }

    /// <summary>Baixa, troca o programa e pede para abrir de novo. Os logins ficam em outra pasta e continuam.</summary>
    async Task UpdateAsync()
    {
        var text = _updateButton.Text;
        _updateButton.Enabled = false;
        try
        {
            await _updater.DownloadAsync(_newVersion!, Exe, new Progress<int>(p => _updateButton.Text = $"Baixando… {p}%"));
            if (IsDisposed) return;
            Updater.Swap(Exe);
            RestartRequested = true;
            Close();
        }
        catch (Exception ex) when (ex is IOException or InvalidDataException or UnauthorizedAccessException or HttpRequestException or TaskCanceledException)
        {
            if (IsDisposed) return;
            _updateButton.Text = text;
            _updateButton.Enabled = true;
            if (MessageBox.Show(
                    $"Não consegui atualizar:\n{ex.Message}\n\nQuer abrir a página para baixar à mão? As contas continuam conectadas do mesmo jeito.",
                    Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes)
                Process.Start(new ProcessStartInfo(Updater.DownloadPage) { UseShellExecute = true });
        }
    }

    // ---------- Abas ----------

    /// <summary>A tela aberta sozinha, ou null nas outras abas (ou se essa conta ainda não abriu).</summary>
    AccountPane? SinglePane => _config.SelectedTab is > AllTab and < HuntTab ? _panes.ElementAtOrDefault(_config.SelectedTab - 1) : null;

    void SelectTab(int tab)
    {
        if (_config.SelectedTab != tab)
        {
            _config.SelectedTab = tab;
            Save();
        }
        _hunt.Visible = tab is HuntTab or AutoTab;
        if (_hunt.Visible) _hunt.SetView(tab == AutoTab ? "auto" : "hunt");
        ArrangePanes();
        ApplyZoom();
        UpdateTabs();
    }

    void AddLayoutButton(ToolStrip bar, GridLayout layout, string text, string tooltip)
    {
        var button = new ToolStripButton(text, null, (_, _) => SelectLayout(layout))
        {
            Alignment = ToolStripItemAlignment.Right,
            ToolTipText = tooltip,
        };
        _layouts[layout] = button;
        bar.Items.Add(button);
    }

    /// <summary>Troca a divisão de "Ver todas" e já mostra.</summary>
    void SelectLayout(GridLayout layout)
    {
        _config.GridLayout = layout;
        Save();
        SelectTab(AllTab);
    }

    /// <summary>
    /// As contas que não estão na aba continuam abertas atrás, na posição da grade: nada recarrega nem para ao trocar de aba.
    /// </summary>
    void ArrangePanes()
    {
        var area = _host.ClientRectangle;
        if (area.Width == 0 || area.Height == 0) return; // janela minimizada
        var tiles = Tiles.Layout(area, _panes.Count, _config.GridLayout);
        for (var i = 0; i < _panes.Count; i++)
            _panes[i].Bounds = _panes[i] == SinglePane ? area : tiles[i];
        SinglePane?.BringToFront();
        if (!_hunt.Visible) return;
        _hunt.Bounds = area;
        _hunt.BringToFront();
    }

    void UpdateTabs()
    {
        for (var i = 0; i < _tabs.Length; i++)
        {
            var account = i is > AllTab and < HuntTab ? _panes.ElementAtOrDefault(i - 1)?.Account : null;
            _tabs[i].Text = i switch
            {
                AllTab => "Ver todas",
                HuntTab => "Hunt",
                AutoTab => _panes.Any(p => p.HasWarnings) ? "⚠ Automático" : "Automático",
                _ => account is null ? $"Tela {i}" : $"Tela {i}: {account.Name}",
            };
            _tabs[i].Enabled = i is AllTab or HuntTab or AutoTab || account is not null;
            _tabs[i].ToolTipText = i switch
            {
                AllTab => "Todas as contas ao mesmo tempo",
                HuntTab => "Ranking das melhores hunts para os seus pokémon",
                AutoTab => "Comprar pokébolas, poções e revives quando estiverem acabando, e avisos",
                _ => account is null ? "Clique em \"+ Conta\" para usar esta tela" : "Só esta conta, ocupando o painel inteiro",
            };
            _tabs[i].Checked = i == _config.SelectedTab;
            _tabs[i].Font = _tabs[i].Checked ? _selectedTabFont : null;
        }
        foreach (var (layout, button) in _layouts) button.Checked = layout == _config.GridLayout;
    }

    // ---------- Zoom e som ----------

    /// <summary>A grade e as telas cheias têm zoom separado: o que cabe em 1/4 da janela fica pequeno demais na tela cheia.</summary>
    double CurrentZoom => _config.SelectedTab == AllTab ? _config.GridZoom : _config.SingleZoom;

    void StepZoom(int direction)
    {
        var index = Array.FindIndex(ZoomSteps, z => z >= CurrentZoom - 0.001);
        if (index < 0) index = ZoomSteps.Length - 1;
        SetZoom(ZoomSteps[Math.Clamp(index + direction, 0, ZoomSteps.Length - 1)]);
    }

    void SetZoom(double zoom)
    {
        if (_config.SelectedTab == AllTab) _config.GridZoom = zoom;
        else _config.SingleZoom = zoom;
        ApplyZoom();
        Save();
    }

    void ApplyZoom()
    {
        foreach (var pane in _panes) pane.SetZoom(pane == SinglePane ? _config.SingleZoom : _config.GridZoom);
        _hunt.SetZoom(_config.SingleZoom);
        _zoomLabel.Text = $"{Math.Round(CurrentZoom * 100)}%";
    }

    void SetAllMuted(bool muted) => _panes.ForEach(p => p.SetMuted(muted));

    // ---------- Configuração ----------

    void SaveWindowState()
    {
        _config.WindowMaximized = WindowState == FormWindowState.Maximized;
        var bounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        _config.WindowWidth = bounds.Width;
        _config.WindowHeight = bounds.Height;
        Save();
    }

    void Save()
    {
        try
        {
            _config.Save();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            MessageBox.Show($"Não consegui salvar a configuração:\n{ex.Message}", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }
}
