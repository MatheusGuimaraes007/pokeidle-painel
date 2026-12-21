namespace PokeIdlePainel;

static class Program
{
    [STAThread]
    static void Main()
    {
        ApplicationConfiguration.Initialize();
        // Duas janelas com a mesma pasta sobrescreveriam a configuração uma da outra.
        using var dataLock = DeckConfig.TryLock();
        if (dataLock is null)
        {
            MessageBox.Show("O PokeIdle Painel já está aberto.", "PokeIdle Painel", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }
        Application.Run(new MainForm(DeckConfig.Load()));
    }
}
