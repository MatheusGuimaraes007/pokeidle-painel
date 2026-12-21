namespace PokeIdlePainel;

static class Program
{
    const string Title = "PokeIdle Painel";

    [STAThread]
    static void Main()
    {
        ApplicationConfiguration.Initialize();
        // Duas janelas com a mesma pasta sobrescreveriam a configuração uma da outra.
        using var dataLock = DeckConfig.TryLock();
        if (dataLock is null)
        {
            MessageBox.Show("O PokeIdle Painel já está aberto.", Title, MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }
        if (!ImportOldData()) return;
        Application.Run(new MainForm(DeckConfig.Load()));
    }

    /// <summary>Na primeira abertura, traz os logins da versão 1.0. Devolve false se o usuário preferiu parar.</summary>
    static bool ImportOldData()
    {
        // Só o teste de ponta a ponta usa esta variável, para importar de uma pasta de mentira.
        var testFolder = Environment.GetEnvironmentVariable("POKEIDLE_PAINEL_TESTE_APPDATA");
        if (DeckConfig.Exists || (DeckConfig.IsCustomFolder && testFolder is null)) return true;
        var old = OldData.Find(testFolder ?? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));
        if (old is null) return true;

        while (!OldData.WaitUntilFree(old, TimeSpan.FromSeconds(4)))
        {
            if (MessageBox.Show(
                    "O painel antigo ainda está aberto.\n\nFeche a janela dele e clique em Repetir para eu trazer as contas já conectadas.",
                    Title, MessageBoxButtons.RetryCancel, MessageBoxIcon.Information) != DialogResult.Retry)
                return false;
        }
        try
        {
            OldData.Copy(old, DeckConfig.DataFolder);
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            MessageBox.Show($"Não consegui trazer as contas do painel antigo:\n{ex.Message}\n\nAbra o painel de novo para tentar outra vez.",
                Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return false;
        }
    }
}
