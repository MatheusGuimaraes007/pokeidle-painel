namespace PokeIdlePainel;

/// <summary>Reabastecer um item da loja: quando tiver menos que <see cref="Below"/>, comprar <see cref="Buy"/>.</summary>
public sealed class RestockRule
{
    /// <summary>Como a loja do jogo chama: "ball" ou "item".</summary>
    public string Kind { get; set; } = "";
    public int Id { get; set; }
    public bool On { get; set; }
    public int Below { get; set; }
    public int Buy { get; set; }
}

/// <summary>O que o painel faz sozinho em uma conta. Começa tudo desligado.</summary>
public sealed class AccountAutomation
{
    /// <summary>O mesmo limite por compra da loja do jogo.</summary>
    public const int MaxPerPurchase = 9999;

    public static readonly TimeSpan MinInterval = TimeSpan.FromSeconds(3);

    public bool Restock { get; set; }
    public long MinGold { get; set; }
    public List<RestockRule> Rules { get; set; } = new();

    /// <summary>
    /// Última conferência antes de gastar ouro: só passa uma compra que o usuário configurou, até a quantidade dele, e uma de cada vez.
    /// </summary>
    public bool Allows(string kind, int id, int quantity, DateTime lastPurchase, DateTime now) =>
        Restock
        && kind is "ball" or "item"
        && quantity is >= 1 and <= MaxPerPurchase
        && now - lastPurchase >= MinInterval
        && Rules.Any(r => r.On && r.Kind == kind && r.Id == id && quantity <= r.Buy);
}
