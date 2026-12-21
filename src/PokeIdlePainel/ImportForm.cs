namespace PokeIdlePainel;

/// <summary>
/// Copia as contas do painel antigo. Espera sozinha a pasta ficar livre: o navegador segue com ela por alguns segundos
/// depois que a janela antiga fecha, e por bem mais tempo se o PC estiver sobrecarregado.
/// </summary>
public sealed class ImportForm : Form
{
    readonly Label _label = new()
    {
        Text = "Trazendo suas contas do painel antigo…\n\nSe ele ainda estiver aberto, feche a janela dele. Isto continua sozinho.",
        Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter,
    };
    bool _copying;

    public ImportForm(string from, string to)
    {
        Text = "Trazendo suas contas";
        Icon = new Icon(typeof(ImportForm), "painel.ico");
        ClientSize = new Size(460, 130);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        ShowInTaskbar = true;
        StartPosition = FormStartPosition.CenterScreen;
        Controls.Add(_label);
        FormClosing += (_, e) => e.Cancel = _copying; // parar no meio deixaria a cópia pela metade
        Shown += async (_, _) => await ImportAsync(from, to);
    }

    async Task ImportAsync(string from, string to)
    {
        while (OldData.InUse(from))
        {
            await Task.Delay(250);
            if (IsDisposed || !Visible) return; // fechou a janela: desistiu por enquanto
        }

        _copying = true;
        var result = DialogResult.OK;
        try
        {
            await Task.Run(() => OldData.Copy(from, to));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            MessageBox.Show(this, $"Não consegui trazer as contas do painel antigo:\n{ex.Message}\n\nAbra o painel de novo para tentar outra vez.",
                Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            result = DialogResult.Abort;
        }
        _copying = false;
        DialogResult = result;
    }
}
