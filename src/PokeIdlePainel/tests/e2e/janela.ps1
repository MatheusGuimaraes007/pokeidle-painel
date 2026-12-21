param([string]$Acao, [int]$Id, [string]$Nome, [string]$Exe, [string]$Dados, [string]$AppDataAntigo, [string]$Atualizacao)

# Fora da tela e sem pegar o foco, para não atrapalhar quem está usando o PC. A primeira janela pode ser o aviso de importação.
function Hide-Painel($p) {
  Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);'
  for ($i = 0; $i -lt 900; $i++) {
    Start-Sleep -Milliseconds 100; $p.Refresh()
    if ($p.MainWindowHandle -eq 0) { continue }
    [void][W.U]::SetWindowPos($p.MainWindowHandle, [IntPtr]1, -5000, 100, 1200, 800, 0x0010)
    if ($p.MainWindowTitle -eq 'PokeIdle Painel') { break }
  }
}

switch ($Acao) {
  'abrir' {
    $env:POKEIDLE_PAINEL_TESTE_ATUALIZACAO = $Atualizacao
    $env:POKEIDLE_PAINEL_DADOS = $Dados
    if ($AppDataAntigo) { $env:POKEIDLE_PAINEL_TESTE_APPDATA = $AppDataAntigo }
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9377 --remote-allow-origins=*'
    $p = Start-Process -FilePath $Exe -PassThru
    Hide-Painel $p
    $p.Id
  }
  'reaberto' {
    # A atualização fecha o painel (-Id) e abre outro com o mesmo arquivo.
    $p = $null
    for ($i = 0; $i -lt 900 -and -not $p; $i++) {
      Start-Sleep -Milliseconds 100
      $p = Get-Process -Name ([IO.Path]::GetFileNameWithoutExtension($Exe)) -ErrorAction SilentlyContinue |
        Where-Object { $_.Id -ne $Id -and $_.Path -eq $Exe } | Select-Object -First 1
    }
    if (-not $p) { "nao reabriu"; exit 1 }
    Hide-Painel $p
    $p.Id
  }
  'fechar' {
    $p = Get-Process -Id $Id
    [void]$p.CloseMainWindow()
    if ($p.WaitForExit(15000)) { "fechou" } else { "NAO fechou" }
  }
  default {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $p = Get-Process -Id $Id
    $raiz = [System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
    # Só as barras da janela: procurar em tudo varreria também as páginas do jogo e levaria muitos segundos.
    $filhos = [System.Windows.Automation.TreeScope]::Children
    $tipo = [System.Windows.Automation.AutomationElement]::ControlTypeProperty
    $barra = New-Object System.Windows.Automation.PropertyCondition ($tipo, [System.Windows.Automation.ControlType]::ToolBar)
    # O Windows trata um botão marcado (aba aberta, Eco ligado) como caixa de seleção.
    $botao = New-Object System.Windows.Automation.OrCondition (
      (New-Object System.Windows.Automation.PropertyCondition ($tipo, [System.Windows.Automation.ControlType]::Button)),
      (New-Object System.Windows.Automation.PropertyCondition ($tipo, [System.Windows.Automation.ControlType]::CheckBox)))
    $botoes = $raiz.FindAll($filhos, $barra) | ForEach-Object { $_.FindAll($filhos, $botao) }
    if ($Acao -eq 'listar') { $botoes | ForEach-Object { "$($_.Current.Name) | ativo=$($_.Current.IsEnabled)" } }
    if ($Acao -eq 'clicar') {
      $b = $botoes | Where-Object { $_.Current.Name -like $Nome } | Select-Object -First 1
      if (-not $b) { "nao achei $Nome"; exit 1 }
      $padrao = $null
      if ($b.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$padrao)) { $padrao.Invoke() }
      else { $b.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Toggle() }
      "cliquei: $($b.Current.Name)"
    }
  }
}
