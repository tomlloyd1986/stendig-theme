/* Jobs: reads the open jobs from the admin (People › Jobs) through the
   shop's signed route, draws the one the address names, and sends the
   application form. Markup: sections/main-jobs.liquid. */
(function () {
  var root = document.querySelector('[data-jobs]');
  if (!root) return;

  var api = root.getAttribute('data-api');
  var CV_MAX = 5 * 1024 * 1024;
  var CV_ENDINGS = ['.pdf', '.doc', '.docx'];
  var FAILED = 'Something went wrong. Please try again in a few minutes.';

  var $ = function (name) { return root.querySelector('[data-jobs-' + name + ']'); };
  var el = function (tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  var show = function (name) {
    ['wait', 'none', 'failed', 'list', 'job'].forEach(function (n) { $(n).hidden = n !== name; });
  };
  var read = function (path) {
    return fetch(api + path, { headers: { Accept: 'application/json' } }).then(function (res) {
      return res.json().then(function (body) { return { status: res.status, body: body }; });
    });
  };
  var metaOf = function (job) {
    return job.hours && job.location ? job.hours + ' (' + job.location + ')' : job.hours || job.location || '';
  };

  /* A box's words: its paragraphs, or its bullet points; blank lines dropped. */
  var linesOf = function (part) {
    return part.text.split(part.bullets ? /\n+/ : /\n{2,}/).map(function (l) { return l.trim(); }).filter(Boolean);
  };

  function drawList(jobs) {
    var rows = $('rows');
    rows.textContent = '';
    jobs.forEach(function (job) {
      var a = el('a');
      a.href = '?job=' + encodeURIComponent(job.id);
      a.appendChild(el('span', '', job.title));
      a.appendChild(el('span', '', [job.team, metaOf(job)].filter(Boolean).join(' · ')));
      var li = el('li');
      li.appendChild(a);
      rows.appendChild(li);
    });
    show('list');
  }

  var open = null;

  function drawJob(job) {
    open = job;
    $('team').textContent = job.team;
    $('team').hidden = !job.team;
    $('title').textContent = job.title;
    $('meta').textContent = metaOf(job);
    $('meta').hidden = !metaOf(job);
    document.title = job.title + ' – ' + document.title.split(' – ').pop();

    var parts = $('parts');
    parts.textContent = '';
    job.parts.forEach(function (part) {
      var lines = linesOf(part);
      var box = el(part.key === 'about' ? 'div' : 'section', 'jobs__part');
      /* The first box is the opening words: no heading, its first paragraph larger. */
      if (part.key !== 'about') box.appendChild(el('h2', '', part.name));
      if (part.bullets) {
        var ul = el('ul');
        lines.forEach(function (l) { ul.appendChild(el('li', '', l)); });
        box.appendChild(ul);
      } else {
        lines.forEach(function (l, i) {
          box.appendChild(el('p', part.key === 'about' && i === 0 ? 'jobs__lead' : '', l));
        });
      }
      parts.appendChild(box);
    });
    show('job');
  }

  function load() {
    var wanted = new URLSearchParams(location.search).get('job');
    var job = wanted
      ? read('/' + encodeURIComponent(wanted)).then(function (r) {
          if (r.status === 404) return read('').then(listOrOne);
          if (!r.body.ok) throw new Error('not read');
          drawJob(r.body.job);
        })
      : read('').then(listOrOne);
    job.catch(function () { show('failed'); });
  }

  function listOrOne(r) {
    if (!r.body.ok) throw new Error('not read');
    var jobs = r.body.jobs;
    if (!jobs.length) return show('none');
    if (jobs.length > 1) return drawList(jobs);
    return read('/' + encodeURIComponent(jobs[0].id)).then(function (one) {
      if (!one.body.ok) throw new Error('not read');
      drawJob(one.body.job);
    });
  }

  /* ---- the form ---- */

  var form = $('form');
  var error = $('error');
  var seg = $('from');
  var file = form.elements.cv;
  var fileBox = file.closest('.jobs__file');
  var fileName = $('filename');

  seg.addEventListener('click', function (e) {
    var pressed = e.target.closest('button');
    if (!pressed) return;
    seg.querySelectorAll('button').forEach(function (b) {
      b.setAttribute('aria-pressed', b === pressed ? 'true' : 'false');
    });
  });

  file.addEventListener('change', function () {
    fileName.textContent = file.files[0] ? file.files[0].name : 'Upload file';
    fileBox.removeAttribute('data-invalid');
  });
  form.addEventListener('input', function (e) {
    if (e.target.removeAttribute) e.target.removeAttribute('aria-invalid');
  });

  function refuse(says, field) {
    error.textContent = says;
    error.hidden = false;
    if (field === file) fileBox.setAttribute('data-invalid', '');
    else if (field) {
      field.setAttribute('aria-invalid', 'true');
      field.focus();
    }
    return false;
  }

  /* The same checks the admin makes, said before anything is sent. */
  function checked() {
    var f = form.elements;
    if (!f.name.value.trim()) return refuse('Please give your full name.', f.name);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.value.trim())) return refuse('Please give an email address we can reach you at.', f.email);
    if (!/linkedin\.com/i.test(f.linkedin.value)) return refuse('Please give the link to your LinkedIn profile.', f.linkedin);
    var cv = file.files[0];
    if (!cv) return refuse('Please attach your CV.', file);
    var ending = cv.name.slice(cv.name.lastIndexOf('.')).toLowerCase();
    if (CV_ENDINGS.indexOf(ending) < 0) return refuse('Your CV needs to be a PDF or a Word file.', file);
    if (cv.size > CV_MAX) return refuse('Your CV is larger than 5 MB.', file);
    return true;
  }

  function base64Of(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result).split(',')[1] || ''); };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    error.hidden = true;
    if (!open || !checked()) return;
    var f = form.elements;
    var send = form.querySelector('.jobs__submit');
    var cv = file.files[0];
    send.disabled = true;
    base64Of(cv)
      .then(function (data) {
        return fetch(api + '/' + encodeURIComponent(open.id) + '/apply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            name: f.name.value.trim(),
            email: f.email.value.trim(),
            phone: f.phone.value.trim(),
            linkedin: f.linkedin.value.trim(),
            from: seg.querySelector('[aria-pressed="true"]').getAttribute('data-from'),
            why: f.why.value.trim(),
            cv: { name: cv.name, data: data },
            website: f.website.value,
          }),
        });
      })
      .then(function (res) {
        return res.json().catch(function () { return {}; });
      })
      .then(function (body) {
        if (!body.ok) return refuse(body.reason || FAILED);
        form.hidden = true;
        var thanks = $('thanks');
        thanks.hidden = false;
        thanks.focus();
      })
      .catch(function () { refuse(FAILED); })
      .then(function () { send.disabled = false; });
  });

  load();
})();
