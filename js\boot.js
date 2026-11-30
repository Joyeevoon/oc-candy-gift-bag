// Runs before the app (classic script, plain ES5): a readable reason on the loading card instead of an
// endless spinner, and a one-off check for flexbox `gap` (older WebViews space those rows with margins).
(function () {
  var box = function () { return document.getElementById('loading'); };
  window.__ldFail = function (msg) {
    var l = box(); if (!l) return;
    l.classList.remove('off'); l.classList.add('failed');
    document.getElementById('ldStep').textContent = '糖果袋没有装好';
    document.getElementById('ldErrMsg').textContent = (msg || '未知错误') + '。可以退出后重新打开；如果一直不行，检查一下是否开了省电模式。';
    document.getElementById('ldErr').hidden = false;
  };
  var fatal = function (msg) { var l = box(); if (l && !l.classList.contains('off')) window.__ldFail(msg); };
  window.addEventListener('error', function (e) { fatal(e.message || '脚本出错'); });
  window.addEventListener('unhandledrejection', function (e) { fatal((e.reason && e.reason.message) || String(e.reason)); });
  var retry = document.getElementById('ldRetry');
  if (retry) retry.addEventListener('click', function () { location.reload(); });
  try {
    var c = document.createElement('canvas');
    if (!(c.getContext('webgl2') || c.getContext('webgl'))) window.__ldFail('这台设备没法开启 3D 显示，检查一下是否开了省电模式或关闭了硬件加速');
  } catch (e) {}
  setTimeout(function () { var l = box(); if (l && !l.classList.contains('off')) window.__ldFail('加载时间超过 30 秒，可能是设备有点忙'); }, 30000);
  // flexbox gap: measure it instead of trusting a syntax check
  try {
    var f = document.createElement('div');
    f.style.cssText = 'position:absolute;visibility:hidden;display:flex;flex-direction:column;row-gap:1px';
    f.appendChild(document.createElement('div')); f.appendChild(document.createElement('div'));
    document.body.appendChild(f);
    if (f.scrollHeight !== 1) document.documentElement.className += ' nofg';
    f.parentNode.removeChild(f);
  } catch (e) {}
})();
