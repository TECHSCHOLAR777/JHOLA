// Classic (non-module) script: runs before the app. The CSP allows only same-origin scripts, so no inline code.
(function () {
  try { document.documentElement.dataset.text = localStorage.getItem('jhola:textSize') || 'normal'; } catch (e) {}
  // If the app code fails to load, say so instead of showing a blank page.
  function fail() {
    if (window.__jholaBooted) return;
    var app = document.getElementById('app');
    if (!app) return;
    app.innerHTML = '<main class="center-screen"><div class="card login" role="alert"><div class="logo big" aria-hidden="true">😟</div>'
      + '<h1>Jhola could not start</h1><p>Please check the internet and reload the page.</p>'
      + '<button class="btn primary big wide" type="button" id="boot-reload">Reload</button></div></main>';
    document.getElementById('boot-reload').addEventListener('click', function () { location.reload(); });
  }
  window.addEventListener('error', function (e) { if (e.target && e.target.tagName === 'SCRIPT') fail(); }, true);
  setTimeout(fail, 15000);
})();
