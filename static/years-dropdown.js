(function () {
  var mount = document.getElementById('year-select');
  if (!mount) return;

  var minYear = 2021;
  var maxYear = new Date().getFullYear() + 1;
  var years = [];
  for (var y = maxYear; y >= minYear; y--) years.push(y);

  Promise.all(
    years.map(function (year) {
      var url = '/static/' + year + '.html';
      return fetch(url).then(function (res) {
        return res.ok ? year : null;
      }).catch(function () {
        return null;
      });
    })
  ).then(function (found) {
    var available = found.filter(function (year) { return year !== null; });
    if (available.length === 0) return;

    var select = document.createElement('select');
    select.setAttribute('aria-label', 'Results page');
    select.style.display = 'block';
    select.style.margin = '0 auto';
    select.style.padding = '6px 10px';

    var current = document.createElement('option');
    current.value = '/';
    current.textContent = 'Current Results';
    select.appendChild(current);

    available.forEach(function (year) {
      var option = document.createElement('option');
      option.value = '/static/' + year + '.html';
      option.textContent = year + ' Results';
      if (window.location.pathname === '/static/' + year + '.html') option.selected = true;
      select.appendChild(option);
    });

    if (window.location.pathname === '/' || window.location.pathname === '/index.html') {
      current.selected = true;
    }

    select.addEventListener('change', function () {
      if (select.value) window.location.href = select.value;
    });

    mount.appendChild(select);
  });
})();
