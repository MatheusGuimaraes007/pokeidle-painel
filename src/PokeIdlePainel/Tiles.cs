using System.Drawing;

namespace PokeIdlePainel;

/// <summary>Como "Ver todas" divide a janela.</summary>
public enum GridLayout
{
    /// <summary>Duas por linha.</summary>
    Grid = 0,

    /// <summary>Colunas em pé, uma ao lado da outra.</summary>
    Vertical = 1,

    /// <summary>Faixas deitadas, uma embaixo da outra.</summary>
    Horizontal = 2,
}

/// <summary>Divide a área entre as contas. Na grade com 3, a última ocupa a linha de baixo.</summary>
public static class Tiles
{
    public static Rectangle[] Layout(Rectangle area, int count, GridLayout layout)
    {
        var perRow = layout switch { GridLayout.Vertical => Math.Max(1, count), GridLayout.Horizontal => 1, _ => 2 };
        var rows = (count + perRow - 1) / perRow;
        return Enumerable.Range(0, count).Select(i =>
        {
            var row = i / perRow;
            var columns = Math.Min(perRow, count - row * perRow);
            var column = i % perRow;
            int x0 = area.X + area.Width * column / columns, x1 = area.X + area.Width * (column + 1) / columns;
            int y0 = area.Y + area.Height * row / rows, y1 = area.Y + area.Height * (row + 1) / rows;
            return Rectangle.FromLTRB(x0, y0, x1, y1);
        }).ToArray();
    }
}
