param([string]$Index = "D:\DEV\MeowOpWeb\index.html")
$html = [System.IO.File]::ReadAllText($Index, [System.Text.Encoding]::UTF8)
if ($html.Contains("catcore-maps")) { Write-Host "Already patched"; exit 0 }
$css = @'
<style>
  #catcore-maps{position:fixed;right:16px;top:64px;z-index:40;background:rgba(7,8,10,.92);
    border:1px solid #26272d;padding:10px;font-family:"Courier New",monospace;
    display:flex;flex-direction:column;gap:6px;min-width:170px;box-shadow:0 0 24px #000}
  #catcore-maps .t{color:#ff2a9d;font-size:10px;letter-spacing:.14em;margin:0 0 2px}
  #catcore-maps button{background:#b5ff22;color:#07080a;border:0;padding:8px 10px;
    font:bold 12px "Courier New",monospace;cursor:pointer;text-align:left}
  #catcore-maps button:hover{background:#fff}
  #catcore-maps .hint{color:#8d8d84;font-size:9px;line-height:1.4;margin-top:2px}
</style>
'@
$html = $html.Replace("</head>", $css + "`n</head>")
$panel = @'
<div id="catcore-maps">
  <div class="t">БЫСТРЫЙ СТАРТ</div>
  <button data-map="warehouse">СКЛАД</button>
  <button data-map="garden">САД</button>
  <button data-map="aztec">АЦТЕК</button>
  <button data-map="beach">ПЛЯЖ</button>
  <div class="hint">если меню не жмётся — жми сюда</div>
</div>
'@
$html = $html.Replace('<div id="catcore-badge">РУЧНЫЕ ЛАПЫ · АВТОАТАК НЕТ</div>', '<div id="catcore-badge">РУЧНЫЕ ЛАПЫ · АВТОАТАК НЕТ</div>' + "`n" + $panel)
$js = @'
<script>
  (function(){
    let pending = null;
    function tryStart(){
      if (!pending) return;
      const u = window.__catcoreUnity;
      if (!u) { setTimeout(tryStart, 400); return; }
      const method = pending === 'garden' ? 'StartGarden' : pending === 'aztec' ? 'StartAztec' : pending === 'beach' ? 'StartBeach' : 'StartWarehouse';
      try { u.SendMessage('GameManager', method); }
      catch (e) { setTimeout(tryStart, 700); return; }
      pending = null;
      const e = document.querySelector('#catcore-enter');
      if (e) e.classList.add('hidden');
      const p = document.getElementById('catcore-maps');
      if (p) p.style.display = 'none';
    }
    document.querySelectorAll('#catcore-maps button').forEach(function(b){
      b.addEventListener('click', function(ev){
        ev.stopPropagation();
        pending = b.dataset.map;
        tryStart();
      });
    });
  })();
</script>
'@
$html = $html.Replace("</body>", $js + "`n</body>")
[System.IO.File]::WriteAllText($Index, $html, (New-Object System.Text.UTF8Encoding($true)))
Write-Host "Patched $Index"
