namespace PokeIdlePainel;

/// <summary>Janela principal: barra de cima e a grade com até 4 contas.</summary>
public sealed class MainForm : Form
{
    static readonly double[] ZoomSteps = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1.0, 1.1, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0];

    readonly DeckConfig _config;
    readonly List<AccountPane> _panes = new();
    readonly TableLayoutPanel _grid = new() { Dock = DockStyle.Fill, BackColor = Color.FromArgb(16, 16, 20), Padding = new Padding(2) };
    readonly ToolStripButton _addButton;
    readonly ToolStripLabel _zoomLabel = new();
    readonly ToolStripLabel _countLabel = new() { Alignment = ToolStripItemAlignment.Right };

    public MainForm(DeckConfig config)
    {
        _config = config;
        Text = "PokeIdle Painel";
        BackColor = Color.FromArgb(16, 16, 20);
        MinimumSize = new Size(640, 420);
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(config.WindowWidth ?? 1400, config.WindowHeight ?? 900);
        if (config.WindowMaximized) WindowState = FormWindowState.Maximized;

        var bar = new ToolStrip
        {
            GripStyle = ToolStripGripStyle.Hidden,
            RenderMode = ToolStripRenderMode.System,
            // Sem isto as etiquetas herdam o fundo escuro da janela e o texto some.
            BackColor = SystemColors.Control,
            ForeColor = SystemColors.ControlText,
            Padding = new Padding(6, 2, 6, 2),
        };
        _addButton = new ToolStripButton("+ Conta", null, async (_, _) => await AddAccountAsync())
        {
            ToolTipText = $"Abrir mais uma conta (até {DeckConfig.MaxAccounts}, o limite das regras do jogo)",
        };
        bar.Items.Add(_addButton);
        bar.Items.Add(new ToolStripSeparator());
        bar.Items.Add(new ToolStripButton("Zoom −", null, (_, _) => StepZoom(-1)) { ToolTipText = "Diminuir o zoom de todas as contas" });
        bar.Items.Add(_zoomLabel);
        bar.Items.Add(new ToolStripButton("Zoom +", null, (_, _) => StepZoom(+1)) { ToolTipText = "Aumentar o zoom de todas as contas" });
        bar.Items.Add(new ToolStripButton("100%", null, (_, _) => SetZoom(1.0)) { ToolTipText = "Voltar o zoom para 100%" });
        bar.Items.Add(new ToolStripSeparator());
        bar.Items.Add(new ToolStripButton("Som: desligar todas", null, (_, _) => SetAllMuted(true)));
        bar.Items.Add(new ToolStripButton("Som: ligar todas", null, (_, _) => SetAllMuted(false)));
        bar.Items.Add(new ToolStripSeparator());
        bar.Items.Add(new ToolStripButton("Recarregar todas", null, (_, _) => _panes.ForEach(p => p.Reload())));
        bar.Items.Add(_countLabel);

        Controls.Add(_grid);
        Controls.Add(bar);

        UpdateZoomLabel();
        Shown += async (_, _) => await LoadAccountsAsync();
        FormClosing += (_, _) => SaveWindowState();
    }

    async Task LoadAccountsAsync()
    {
        foreach (var account in _config.Accounts.ToList())
            await AddPaneAsync(account);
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
        var pane = new AccountPane(account, _config.Zoom);
        pane.ConfigChanged += (_, _) => Save();
        pane.RemoveRequested += async (_, _) => await RemovePaneAsync(pane);
        _panes.Add(pane);
        RebuildGrid();
        await pane.InitializeAsync();
    }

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
        if (_config.Accounts.Count == 0)
        {
            // Sempre fica ao menos uma conta aberta.
            Save();
            RebuildGrid();
            pane.Dispose();
            await AddAccountAsync();
            return;
        }
        Save();
        RebuildGrid();
        pane.Dispose();
    }

    /// <summary>1 conta: tela cheia. 2: lado a lado. 3 ou 4: grade 2×2.</summary>
    void RebuildGrid()
    {
        var count = _panes.Count;
        var columns = count <= 1 ? 1 : 2;
        var rows = count <= 2 ? 1 : 2;

        _grid.SuspendLayout();
        _grid.Controls.Clear();
        _grid.ColumnStyles.Clear();
        _grid.RowStyles.Clear();
        _grid.ColumnCount = columns;
        _grid.RowCount = rows;
        for (var c = 0; c < columns; c++) _grid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f / columns));
        for (var r = 0; r < rows; r++) _grid.RowStyles.Add(new RowStyle(SizeType.Percent, 100f / rows));
        for (var i = 0; i < count; i++)
        {
            _grid.Controls.Add(_panes[i], i % columns, i / columns);
            // Com 3 contas, a terceira ocupa a linha de baixo inteira.
            _grid.SetColumnSpan(_panes[i], count == 3 && i == 2 ? 2 : 1);
        }
        _grid.ResumeLayout();

        _addButton.Enabled = count < DeckConfig.MaxAccounts;
        _countLabel.Text = $"{count}/{DeckConfig.MaxAccounts} contas";
    }

    void StepZoom(int direction)
    {
        var index = Array.FindIndex(ZoomSteps, z => z >= _config.Zoom - 0.001);
        if (index < 0) index = ZoomSteps.Length - 1;
        SetZoom(ZoomSteps[Math.Clamp(index + direction, 0, ZoomSteps.Length - 1)]);
    }

    void SetZoom(double zoom)
    {
        _config.Zoom = zoom;
        _panes.ForEach(p => p.SetZoom(zoom));
        UpdateZoomLabel();
        Save();
    }

    void UpdateZoomLabel() => _zoomLabel.Text = $"{Math.Round(_config.Zoom * 100)}%";

    void SetAllMuted(bool muted) => _panes.ForEach(p => p.SetMuted(muted));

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
        catch (IOException ex)
        {
            MessageBox.Show($"Não consegui salvar a configuração:\n{ex.Message}", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }
}
