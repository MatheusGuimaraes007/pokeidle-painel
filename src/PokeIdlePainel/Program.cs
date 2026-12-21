using System.Diagnostics;

namespace PokeIdlePainel;

static class Program
{
    const string Title = "PokeIdle Painel";

    [STAThread]
    static void Main()
    {
        ApplicationConfiguration.Initialize();
        // Duas janelas com a mesma pasta sobrescreveriam a configuração uma da outra.
        MainForm form;
        using (var dataLock = DeckConfig.TryLock())
        {
            if (dataLock is null)
            {
                MessageBox.Show("O PokeIdle Painel já está aberto.", Title, MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            if (!ImportOldData()) return;
            form = new MainForm(DeckConfig.Load());
            Application.Run(form);
        }
        // Só depois de soltar a trava, senão a versão nova acharia que o painel ainda está aberto.
        if (form.RestartRequested) Process.Start(MainForm.Exe);
    }

    /// <summary>Na primeira abertura, traz os logins da versão 1.0. Devolve false se o usuário preferiu parar.</summary>
    static bool ImportOldData()
    {
        // Só o teste de ponta a ponta usa esta variável, para importar de uma pasta de mentira.
        var testFolder = Environment.GetEnvironmentVariable("POKEIDLE_PAINEL_TESTE_APPDATA");
        if (DeckConfig.Exists || (DeckConfig.IsCustomFolder && testFolder is null)) return true;
        var old = OldData.Find(testFolder ?? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));
        if (old is null) return true;

        using var import = new ImportForm(old, DeckConfig.DataFolder);
        return import.ShowDialog() == DialogResult.OK;
    }
}
