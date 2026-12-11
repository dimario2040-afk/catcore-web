param([string]$BuildDir = "D:\DEV\MeowOpWeb")
$index = Join-Path $BuildDir "index.html"
if (-not (Test-Path $index)) { throw "No index.html" }
$html = Get-Content $index -Raw
if ($html.Contains("catcore-enter")) { Write-Host "Already postprocessed"; exit 0 }

$html = $html.Replace("<title>Unity Web Player | MeowOp</title>", "<title>КЭТ КОР — играть онлайн</title>")
$html = $html.Replace('<div id="unity-build-title">MeowOp</div>', '<div id="unity-build-title">КЭТ КОР</div>')

$style = @'
<style>
  html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#07080a}
  #unity-container.unity-desktop{width:100vw!important;height:100vh!important;left:0!important;top:0!important;transform:none!important;position:fixed!important}
  #unity-fullscreen-container{width:100%!important;height:100%!important}
  #unity-canvas{width:100%!important;height:100%!important;background:#07080a;touch-action:none;
    filter:contrast(1.08) saturate(1.18) brightness(1.03)}
  #catcore-vhs{position:fixed;inset:0;z-index:18;pointer-events:none;overflow:hidden;opacity:.62;
    background:radial-gradient(ellipse at center,transparent 42%,rgba(0,0,0,.58) 100%),
      repeating-linear-gradient(0deg,rgba(0,0,0,.10) 0 1px,transparent 1px 3px)}
  #catcore-vhs:after{content:"";position:absolute;left:-10%;right:-10%;height:12%;top:-20%;
    background:linear-gradient(180deg,transparent,rgba(255,255,255,.08),transparent);
    animation:vhsTrack 7s linear infinite}
  @keyframes vhsTrack{0%{top:-20%}100%{top:110%}}
  .vhs-label{position:absolute;right:18px;bottom:16px;color:#e9e6dc;opacity:.55;
    font:11px "Courier New",monospace;letter-spacing:.1em;text-shadow:0 0 6px #000}
  #unity-footer{display:none!important}
  #unity-warning{position:fixed;left:0;right:0;top:0;z-index:30}
  #catcore-enter{position:fixed;inset:0;z-index:25;display:flex;flex-direction:column;
    align-items:center;justify-content:center;background:rgba(7,8,10,.96);
    color:#ece8dc;font-family:"Courier New",monospace;text-align:center;cursor:pointer;
    background-image:linear-gradient(rgba(255,255,255,.025) 1px,transparent 1px),
                     linear-gradient(90deg,rgba(255,255,255,.025) 1px,transparent 1px);
    background-size:32px 32px}
  #catcore-enter.hidden{display:none}
  #catcore-enter .k{color:#ff2a9d;letter-spacing:.22em;font-size:12px}
  #catcore-enter .t{font-size:clamp(52px,11vw,128px);line-height:.86;letter-spacing:-.04em;margin:14px 0}
  #catcore-enter .t span{color:#b5ff22}
  #catcore-enter .logo{width:min(900px,88vw);height:auto;margin:6px 0 10px;
    filter:drop-shadow(0 0 28px rgba(0,0,0,.95));pointer-events:none}
  #catcore-enter .p{font-size:18px;letter-spacing:.12em;color:#b5ff22;margin:8px 0}
  #catcore-enter .h{font-size:12px;color:#8d8d84;line-height:1.7;max-width:620px;padding:0 20px}
  #catcore-enter .pad{font-size:12px;color:#ffd05a;margin-top:18px}
  #catcore-badge{position:fixed;left:18px;bottom:14px;z-index:20;color:#b5ff22;
    font:11px "Courier New",monospace;letter-spacing:.08em;text-shadow:0 0 8px #000;pointer-events:none}
</style>
'@
$html = $html.Replace("</head>", $style + "`n</head>")

$overlay = @'
<div id="catcore-enter">
  <div class="k">CATCORE / FERAL BODY CAM</div>
  <img class="logo" src="https://dimario2040-afk.github.io/catcore-web/catcore_logo.png" alt="CAT CORE">

  <div class="p">КЛИКНИ, ЧТОБЫ ИГРАТЬ</div>
  <div class="h">WASD · Space · ЛКМ/ПКМ · Q — вой · E — подобрать / сумка<br>
  МЫШЬ: клик по экрану — захват · Esc — отпустить · P — пауза<br>
  Геймпад: A/Крест — прыжок · X/Квадрат — лёгкий · Y/Треугольник — тяжёлый · RB — E · R3 — вой<br>
  АВТОАТАК НЕТ — только ручные лапы.</div>
  <div class="pad" id="ce-pad">ГЕЙМПАД: ПРОВЕРКА...</div>
</div>
<div id="catcore-badge">РУЧНЫЕ ЛАПЫ · АВТОАТАК НЕТ</div>
<div id="catcore-vhs"><div class="vhs-label">VHS · SP · TAPE 01 · FORBIDDEN BUILD</div></div>
'@
$html = $html.Replace("<body>", "<body>`n" + $overlay)

$html = $html.Replace("}).then((unityInstance) => {", "}).then((unityInstance) => { window.__catcoreUnity = unityInstance;")
$script = @'
<script>
  const enter = document.getElementById('catcore-enter');
  const padEl = document.getElementById('ce-pad');
  function enterGame(){
    if (!enter || enter.classList.contains('hidden')) return;
    enter.classList.add('hidden');
    const c = document.querySelector('#unity-canvas');
    if (c) c.focus();
    try { if (window.__catcoreUnity) window.__catcoreUnity.SetFullscreen(1); } catch(e) {}
  }
  if (enter) enter.addEventListener('click', enterGame);
  document.addEventListener('keydown', function(e){ if (e.key === 'Enter' || e.key === ' ') enterGame(); }, {passive:true});
  function padTick(){
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads() || []).filter(Boolean) : [];
    if (!padEl) return;
    padEl.textContent = pads.length
      ? 'ГЕЙМПАД: ' + (pads[0].id || 'ПОДКЛЮЧЁН') + ' · НАЖМИ ЛЮБУЮ КНОПКУ'
      : 'ГЕЙМПАД: НЕ НАЙДЕН · КЛАВИАТУРА / МЫШЬ';
  }
  padTick(); setInterval(padTick, 1000);
</script>
'@
$html = $html.Replace("</body>", $script + "`n</body>")
Set-Content -Path $index -Value $html -Encoding UTF8
Write-Host "Postprocessed $index"
