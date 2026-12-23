// MindScope browser code. The browser never sees answer keys and never decides payment or score:
// it only shows what the server returns. Timing is measured by the server; the countdown here is display only.
(() => {
  const $ = (id) => document.getElementById(id);
  const T = {
    en: { headline: 'Start your IQ & career guidance test. Discover the fields you are drawn to and glorify your strengths.',
      sub: '20 timed questions across 5 thinking areas. Get your estimated IQ range and the career fields that fit your strengths and interests.',
      start: 'Start assessment', meta: 'About 15 minutes · Answer first, pay ₹49 only to see your results · No account needed',
      b1t: '5 thinking areas', b1: 'Logic, numbers, shapes, memory and language.', b2t: 'Speed counts', b2: 'Each question is timed, and quick correct answers are recognised.',
      b3t: 'Your IQ range and careers', b3: 'See an estimated IQ range, your strengths and matching career fields.',
      aboutYou: 'About you', age: 'Your age', interests: 'Fields you are interested in (optional)', consent: 'A parent or guardian has approved this payment and test.',
      continue: 'Continue', payTitle: 'Your results are ready', oneTime: 'one-time', p1: 'Your estimated IQ range', p2: 'Domain-wise results with explanations', p3: 'Strengths, areas to improve and career fields that suit you',
      payBtn: 'Pay ₹49 and see results', footer: 'MindScope shows an estimated IQ range for self-discovery. It is not a clinical IQ test.', estIq: 'Estimated IQ range', emailTitle: 'Email me my results', emailBtn: 'Send', emailSent: 'Sent! Check your inbox and spam folder.', emailBad: 'Please enter a valid email address.', tryAgain: 'Try payment again', supportTitle: 'Customer support', supportHelp: 'Questions about your payment or report? Contact', supportOrder: 'Please mention your order ID if you have one.', contactLabel: 'Contact',
      phone: 'Mobile number (10 digits)', emailOpt: 'Email (optional)', payWith: 'Pay with', privacyLink: 'Privacy Policy', testBanner: 'TEST MODE: payments here are sandbox tests. No real money is charged.',
      whyData: 'Why we ask: your mobile number is required by our payment partner to process the payment, and helps us find your order if you need support or a refund. Your email is optional and is used only to send your results and refund updates. We never sell your details.',
      orderRef: 'Order ID', mismatch: 'Payment needs a manual check', mismatchMsg: 'We received a payment but could not verify it automatically. Nothing is lost. Please contact support with your order ID.',
      refundedTitle: 'Payment refunded', refundedMsg: 'This payment has been refunded.', closed: 'Payments are not open yet. Please check back soon.', errSdk: 'Could not load the secure payment window. Check your connection and try again.',
      verifying: 'Confirming your payment…', verifyMsg: 'Please do not close this page.', failed: 'Payment not completed', failedMsg: 'No money was taken for this attempt, or it will be refunded by your bank. You can try again.',
      pending: 'Still waiting for confirmation', pendingMsg: 'If you paid, wait a minute and refresh this page.', next: 'Next question', finish: 'Finish',
      q: 'Question', of: 'of', memorise: 'Memorise this sequence. It will disappear.', timeLeft: 's left', yourResults: 'Your results', score: 'Score', accuracy: 'Accuracy', timeWeighted: 'Time-weighted', avgTime: 'Avg time per question',
      strongest: 'Strongest area', weakest: 'Most room to improve', fields: 'Fields to explore', yourFields: 'Your chosen fields', review: 'Answer review', yours: 'Your answer', correct: 'Correct answer', skipped: 'No answer (time up)', sec: 's',
      fieldNote: 'Fields are suggestions based on your answers, not predictions of success.',
      errNet: 'Something went wrong. Please try again.',
      errConnect: 'Cannot reach the MindScope server. Make sure it is running (npm start) and open http://localhost:3000.',
      errNoServer: 'This page is not connected to the MindScope server. Start it with npm start and open http://localhost:3000 (do not use Live Server or open the file directly).' },
    hi: { headline: 'अपना IQ और करियर गाइडेंस टेस्ट शुरू करें। जानें कि आप किन क्षेत्रों की ओर आकर्षित हैं और अपनी ताकत को पहचानें।',
      sub: '5 सोच-क्षेत्रों में 20 समयबद्ध प्रश्न। पाएँ अपनी अनुमानित IQ रेंज और आपकी ताकत व रुचि से मेल खाते करियर क्षेत्र।',
      start: 'असेसमेंट शुरू करें', meta: 'लगभग 15 मिनट · पहले उत्तर दें, परिणाम देखने के लिए ही ₹49 दें · अकाउंट की ज़रूरत नहीं',
      b1t: '5 सोच-क्षेत्र', b1: 'तर्क, संख्याएँ, आकृतियाँ, याददाश्त और भाषा।', b2t: 'गति मायने रखती है', b2: 'हर प्रश्न समयबद्ध है और जल्दी सही उत्तर को महत्व मिलता है।',
      b3t: 'आपकी IQ रेंज और करियर', b3: 'अनुमानित IQ रेंज, आपकी ताकत और मेल खाते करियर क्षेत्र देखें।',
      aboutYou: 'आपके बारे में', age: 'आपकी उम्र', interests: 'आपकी रुचि के क्षेत्र (वैकल्पिक)', consent: 'माता-पिता या अभिभावक ने इस भुगतान और टेस्ट की अनुमति दी है।',
      continue: 'आगे बढ़ें', payTitle: 'आपके परिणाम तैयार हैं', oneTime: 'एक बार', p1: 'आपकी अनुमानित IQ रेंज', p2: 'क्षेत्रवार परिणाम और व्याख्या', p3: 'ताकत, सुधार के क्षेत्र और आपके लिए उपयुक्त करियर क्षेत्र',
      payBtn: '₹49 दें और परिणाम देखें', footer: 'MindScope आत्म-खोज के लिए अनुमानित IQ रेंज दिखाता है। यह क्लिनिकल IQ टेस्ट नहीं है।', estIq: 'अनुमानित IQ रेंज', emailTitle: 'मेरे परिणाम ईमेल करें', emailBtn: 'भेजें', emailSent: 'भेज दिया गया! इनबॉक्स और स्पैम फ़ोल्डर देखें।', emailBad: 'कृपया सही ईमेल पता लिखें।', tryAgain: 'फिर से भुगतान करें', supportTitle: 'ग्राहक सहायता', supportHelp: 'अपने भुगतान या रिपोर्ट के बारे में सवाल? संपर्क करें', supportOrder: 'यदि आपके पास ऑर्डर आईडी है तो कृपया उसका उल्लेख करें।', contactLabel: 'संपर्क',
      phone: 'मोबाइल नंबर (10 अंक)', emailOpt: 'ईमेल (वैकल्पिक)', payWith: 'भुगतान का माध्यम', privacyLink: 'गोपनीयता नीति', testBanner: 'टेस्ट मोड: यहाँ के भुगतान सैंडबॉक्स टेस्ट हैं। कोई असली पैसा नहीं कटेगा।',
      whyData: 'हम यह क्यों पूछते हैं: भुगतान प्रोसेस करने के लिए हमारे पेमेंट पार्टनर को आपका मोबाइल नंबर चाहिए, और सहायता या रिफंड की ज़रूरत पर यह आपका ऑर्डर खोजने में मदद करता है। ईमेल वैकल्पिक है और केवल आपके परिणाम और रिफंड अपडेट भेजने के लिए उपयोग होता है। हम आपकी जानकारी कभी नहीं बेचते।',
      orderRef: 'ऑर्डर आईडी', mismatch: 'भुगतान की मैन्युअल जाँच ज़रूरी है', mismatchMsg: 'हमें भुगतान मिला है पर उसे अपने आप सत्यापित नहीं कर पाए। आपका पैसा सुरक्षित है। कृपया अपनी ऑर्डर आईडी के साथ सहायता से संपर्क करें।',
      refundedTitle: 'भुगतान वापस किया गया', refundedMsg: 'यह भुगतान वापस कर दिया गया है।', closed: 'भुगतान अभी शुरू नहीं हुए हैं। कृपया बाद में देखें।', errSdk: 'सुरक्षित भुगतान विंडो लोड नहीं हो सकी। कनेक्शन जाँचें और फिर कोशिश करें।',
      verifying: 'आपका भुगतान सत्यापित हो रहा है…', verifyMsg: 'कृपया यह पेज बंद न करें।', failed: 'भुगतान पूरा नहीं हुआ', failedMsg: 'आप फिर से कोशिश कर सकते हैं।',
      pending: 'पुष्टि की प्रतीक्षा है', pendingMsg: 'यदि आपने भुगतान किया है, तो एक मिनट बाद पेज रीफ्रेश करें।', next: 'अगला प्रश्न', finish: 'समाप्त करें',
      q: 'प्रश्न', of: '/', memorise: 'इस क्रम को याद करें। यह गायब हो जाएगा।', timeLeft: 'से. शेष', yourResults: 'आपके परिणाम', score: 'स्कोर', accuracy: 'सटीकता', timeWeighted: 'समय-भारित', avgTime: 'प्रति प्रश्न औसत समय',
      strongest: 'सबसे मजबूत क्षेत्र', weakest: 'सुधार की सबसे ज़्यादा गुंजाइश', fields: 'खोजने योग्य क्षेत्र', yourFields: 'आपके चुने हुए क्षेत्र', review: 'उत्तरों की समीक्षा', yours: 'आपका उत्तर', correct: 'सही उत्तर', skipped: 'कोई उत्तर नहीं (समय समाप्त)', sec: 'से.',
      fieldNote: 'क्षेत्र आपके उत्तरों पर आधारित सुझाव हैं, सफलता की भविष्यवाणी नहीं।',
      errNet: 'कुछ गड़बड़ हुई। कृपया फिर कोशिश करें।',
      errConnect: 'MindScope सर्वर से कनेक्ट नहीं हो पा रहा। सुनिश्चित करें कि वह चल रहा है (npm start) और http://localhost:3000 खोलें।',
      errNoServer: 'यह पेज MindScope सर्वर से जुड़ा नहीं है। npm start चलाएँ और http://localhost:3000 खोलें (Live Server या सीधे फ़ाइल न खोलें)।' }
  };
  const S = { lang: localStorage.getItem('ms_lang') || 'en', token: localStorage.getItem('ms_token'), interests: [], tick: null };
  const t = (k) => T[S.lang][k];
  const qs = new URLSearchParams(location.search);
  const utm = { utm_source: qs.get('utm_source') || qs.get('ref') || '', utm_campaign: qs.get('utm_campaign') || '' };
  localStorage.setItem('ms_utm', JSON.stringify(utm.utm_source || utm.utm_campaign ? utm : JSON.parse(localStorage.getItem('ms_utm') || '{}')));

  async function api(method, path, body) {
    let r;
    try { r = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(S.token ? { 'x-session-token': S.token } : {}) }, body: body ? JSON.stringify(body) : undefined }); }
    catch { const e = new Error(t('errConnect')); e.status = 0; throw e; }
    const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch { /* not JSON: probably not our server */ }
    if (!r.ok) {
      let msg = j.error;
      if (!msg) msg = [404, 405, 501].includes(r.status) ? t('errNoServer') : `${t('errNet')} (HTTP ${r.status})`;
      if (j.detail) msg += ` [${j.detail}]`;
      const e = new Error(msg); e.status = r.status; throw e;
    }
    return j;
  }
  const show = (n) => { document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + n)); scrollTo({ top: 0 }); };
  function applyLang() {
    document.documentElement.lang = S.lang; $('btn-lang').textContent = S.lang === 'en' ? 'हिंदी' : 'English';
    document.querySelectorAll('[data-i18n]').forEach(el => el.textContent = t(el.dataset.i18n));
    document.querySelectorAll('#interest-list span').forEach(el => el.textContent = el.dataset.label);
  }

  // ---- Landing & details ----
  async function init() {
    applyLang(); api('POST', '/visit', JSON.parse(localStorage.getItem('ms_utm') || '{}')).catch(() => {});
    try {
      const cfg = await api('GET', '/config'); S.emailEnabled = cfg.emailEnabled; $('btn-reset').hidden = !cfg.devTools; S.payments = cfg.payments; S.contact = cfg.contact; setupPayForm(); renderSupport();
      $('interest-list').innerHTML = cfg.interests.map(i => `<label><input type="checkbox" value="${i}"><span data-label="${i}">${i}</span></label>`).join('');
    } catch (e) { console.error(e); $('details-error').textContent = e.message; } // shown when the user reaches the form
    const order = qs.get('order');
    if (S.token) { try { if (order) return verify(order); const st = await api('GET', '/assessment/state'); return st.completed ? afterQuiz() : nextQuestion(); }
      catch (e) { if (e.status === 401) { localStorage.removeItem('ms_token'); S.token = null; } } }
  }
  $('btn-reset').onclick = async () => {   // developer tool: wipe this test session and go back to the home page
    try { if (S.token) await api('POST', '/dev/reset'); } catch { /* session may already be gone */ }
    ['ms_token', 'ms_utm'].forEach(k => localStorage.removeItem(k)); location.href = '/';
  };
  $('btn-lang').onclick = () => { S.lang = S.lang === 'en' ? 'hi' : 'en'; localStorage.setItem('ms_lang', S.lang); applyLang(); renderSupport(); };
  $('btn-start').onclick = () => show('details');
  $('details-form').elements.age.addEventListener('input', (e) => { $('consent-row').hidden = !(Number(e.target.value) > 0 && Number(e.target.value) < 18); });
  $('details-form').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target.elements; $('details-error').textContent = '';
    try {
      const interests = [...document.querySelectorAll('#interest-list input:checked')].map(i => i.value);
      const r = await api('POST', '/session', { age: Number(f.age.value), lang: S.lang, interests, consent: f.consent.checked, ...JSON.parse(localStorage.getItem('ms_utm') || '{}') });
      S.token = r.token; localStorage.setItem('ms_token', r.token); nextQuestion();
    } catch (err) { $('details-error').textContent = err.message; }
  };

  // ---- Payment ----
  // Contact details come from the server (config), are inserted as plain text, and the phone line appears only if the owner set one.
  function renderSupport() {
    const c = S.contact; if (!c || !c.email) return;
    const link = (href, text) => { const a = document.createElement('a'); a.href = href; a.textContent = text; return a; };
    document.querySelectorAll('[data-support]').forEach(el => {
      el.textContent = ''; const b = document.createElement('strong'); b.textContent = t('supportTitle'); el.append(b, document.createElement('br'),
        `${t('supportHelp')} ${c.name}: `, link('mailto:' + c.email, c.email));
      if (c.phone) el.append(' · ', link('tel:' + c.phone.replace(/[^\d+]/g, ''), c.phone));
      el.append(document.createElement('br'), t('supportOrder'));
    });
    const home = $('home-contact'); home.hidden = false; home.textContent = ''; home.append(`${t('contactLabel')}: ${c.name} · `, link('mailto:' + c.email, c.email));   // home page: name and email only
  }
  function setupPayForm() {
    const p = S.payments || {}, list = p.gateways || [];
    $('test-banner').hidden = p.environment !== 'sandbox';
    $('gateway-choice').hidden = list.length < 2;   // the choice only appears when BOTH gateways are enabled; the default is preselected
    $('gateway-options').innerHTML = list.map(g => `<label><input type="radio" name="gateway" value="${g.id}" ${g.id === p.default ? 'checked' : ''}><span>${g.label}</span></label>`).join('');
    if (!p.open) $('pay-error').textContent = t('closed');
  }
  function loadCashfreeSdk() {
    return new Promise((resolve, reject) => {
      if (window.Cashfree) return resolve();
      const sc = document.createElement('script'); sc.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
      sc.onload = resolve; sc.onerror = () => reject(new Error(t('errSdk'))); document.head.appendChild(sc);
    });
  }
  async function startCheckout(r) {   // the server decided the order; the browser only opens the gateway's own secure checkout
    if (r.checkout.type === 'cashfree_js') { await loadCashfreeSdk(); window.Cashfree({ mode: r.checkout.mode }).checkout({ paymentSessionId: r.checkout.sessionId, redirectTarget: '_self' }); return; }
    throw new Error(t('errNet'));
  }
  $('pay-form').onsubmit = async (e) => {
    e.preventDefault(); $('pay-error').textContent = ''; const f = e.target.elements, gw = document.querySelector('#gateway-options input:checked');
    $('btn-pay').disabled = true;
    try {
      const r = await api('POST', '/payments/create', { phone: f.phone.value, email: f.email.value.trim() || undefined, gateway: gw ? gw.value : undefined });
      if (r.paid) return results();
      await startCheckout(r);
    } catch (err) { $('pay-error').textContent = err.message; }
    finally { $('btn-pay').disabled = false; }
  };
  $('btn-retry-pay').onclick = () => show('pay');
  async function verify(order) { // Never unlock from the URL. Ask the server, which asks the payment gateway.
    show('verify'); $('verify-title').textContent = t('verifying'); $('verify-msg').textContent = t('verifyMsg'); $('btn-retry-pay').hidden = true;
    const stop = (title, msg, retry) => { $('verify-title').textContent = t(title); $('verify-msg').textContent = `${t(msg)} (${t('orderRef')}: ${order})`; $('btn-retry-pay').hidden = !retry; };
    for (let i = 0; i < 12; i++) {
      const s = await api('GET', '/payments/status?order=' + encodeURIComponent(order)).catch(() => ({ state: 'CREATED' }));
      if (s.paid) { history.replaceState({}, '', '/'); return results(); }
      if (s.state === 'REFUNDED') return stop('refundedTitle', 'refundedMsg', false);
      if (s.state === 'MISMATCH') return stop('mismatch', 'mismatchMsg', false);
      if (['EXPIRED', 'FAILED_CREATE'].includes(s.state) || (s.state === 'CREATED' && ['FAILED', 'DROPPED'].includes(s.attempt))) return stop('failed', 'failedMsg', true);
      await new Promise(r => setTimeout(r, 2000));
    }
    stop('pending', 'pendingMsg', false);
  }

  // ---- Quiz ----
  let selected = null, cur = null;
  async function afterQuiz() { try { const st = await api('GET', '/assessment/state'); st.paid ? results() : show('pay'); } catch (e) { alert(e.message); } }
  async function nextQuestion() { try { const q = await api('GET', '/assessment/next'); if (q.done) return afterQuiz(); render(q); } catch (e) { alert(e.message); } }
  function render(q) {
    cur = q; selected = null; clearInterval(S.tick); show('quiz');
    $('bar').style.width = (q.index / q.total * 100) + '%';
    $('step-label').textContent = `${t('q')} ${q.index + 1} ${t('of')} ${q.total}`;
    $('q-domain').textContent = q.domain; $('q-text').textContent = q.text; $('btn-next').disabled = true;
    $('btn-next').textContent = q.index + 1 === q.total ? t('finish') : t('next');
    if (q.stage === 'memorize') {   // options do not exist in the page until the server releases them
      $('memorize').hidden = false; $('memorize').textContent = q.memory.sequence; $('q-text').textContent = t('memorise'); $('q-options').innerHTML = '';
      let ms = q.memory.displayMs; $('timer').textContent = '';
      setTimeout(async () => { try { render(await api('POST', '/assessment/reveal')); } catch { setTimeout(() => nextQuestion(), 500); } }, ms + 150);
      return;
    }
    $('memorize').hidden = true;
    $('q-options').innerHTML = ''; q.options.forEach((o, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'opt';
      b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false'); b.textContent = o; b.onclick = () => pick(i); $('q-options').appendChild(b); });
    let left = q.remainingSec; const paint = () => { $('timer').textContent = `${left}${t('timeLeft')}`; $('timer').classList.toggle('low', left <= 10); };
    paint(); S.tick = setInterval(() => { left--; paint(); if (left <= 0) { clearInterval(S.tick); submit(null); } }, 1000);
  }
  function pick(i) { selected = i; [...$('q-options').children].forEach((el, k) => el.setAttribute('aria-checked', String(k === i))); $('btn-next').disabled = false; }
  async function submit(choice) {
    clearInterval(S.tick); $('btn-next').disabled = true;
    try { const r = await api('POST', '/assessment/answer', { questionId: cur.id, choice }); r.done ? afterQuiz() : nextQuestion(); }
    catch (e) { alert(e.message); nextQuestion(); }
  }
  $('btn-next').onclick = () => selected !== null && submit(selected);

  // ---- Results ----
  const bar = (p) => `<div class="res-bar"><b style="width:${p}%"></b></div>`;
  async function results() {
    let r; try { r = await api('GET', '/assessment/results'); } catch (e) { if (e.status === 402) return show('pay'); return alert(e.message); }
    show('results'); const emailBox = S.emailEnabled ? `<form id="email-form" class="card" novalidate><label>${t('emailTitle')}<input type="email" name="email" placeholder="you@example.com" maxlength="120" required></label><button class="btn" type="submit">${t('emailBtn')}</button><p class="meta" id="email-msg" role="status"></p></form>` : '';
    const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    $('results').innerHTML = `<h2>${t('yourResults')}</h2>
      <div class="card iq"><p class="meta">${t('estIq')}</p><p class="iq-num">${esc(r.iq.label)}</p></div>
      <div class="card"><p><strong>${t('score')}:</strong> ${r.total}/${r.outOf} · <strong>${t('accuracy')}:</strong> ${r.percent}% · <strong>${t('timeWeighted')}:</strong> ${r.timeWeightedPercent}% · <strong>${t('avgTime')}:</strong> ${r.avgTimeSec}${t('sec')}</p>
      <p>${esc(r.summary)}</p></div>
      ${emailBox}<div class="res-grid">${r.domains.map(d => `<div class="res-row"><strong>${esc(d.label)}</strong> ${d.correct}/${d.total} · ${d.percent}% · ${d.avgTimeSec}${t('sec')}${bar(d.percent)}</div>`).join('')}</div>
      ${r.strongest ? `<p><strong>${t('strongest')}:</strong> ${esc(r.strongest.label)} · <strong>${t('weakest')}:</strong> ${esc(r.weakest.label)}</p>` : ''}
      <h2>${r.fields.chosen.length ? t('yourFields') : t('fields')}</h2>
      ${(r.fields.chosen.length ? r.fields.chosen : r.fields.topOverall).map(f => `<div class="res-row"><strong>${esc(f.field)}</strong> ${f.alignment}% · ${esc(f.basedOn.join(' + '))}${bar(f.alignment)}</div>`).join('')}
      <p class="meta">${t('fieldNote')}</p><h2>${t('review')}</h2>
      ${r.details.map(d => `<div class="res-item"><p class="pre">${esc(d.question)}</p><p class="${d.correct ? 'ok' : 'bad'}">${t('yours')}: ${d.yourAnswer === null ? t('skipped') : esc(d.yourAnswer)} · ${d.timeSec}${t('sec')}</p>${d.correct ? '' : `<p>${t('correct')}: ${esc(d.correctAnswer)}</p>`}<p class="meta">${esc(d.explanation)}</p></div>`).join('')}`;
    $('results').insertAdjacentHTML('beforeend', '<div class="card support" data-support></div>'); renderSupport();
    const ef = $('email-form');
    if (ef) ef.onsubmit = async (e) => { e.preventDefault(); const m = $('email-msg'); m.textContent = '';
      try { await api('POST', '/assessment/email', { email: ef.elements.email.value }); m.textContent = t('emailSent'); }
      catch (err) { m.textContent = err.status === 400 ? t('emailBad') : err.message; } };
  }

  const scope = document.querySelector('.scope'), dot = $('scope-dot');
  addEventListener('pointermove', (e) => { if (!scope.offsetParent) return; const r = scope.getBoundingClientRect();
    dot.style.transform = `translate(${(e.clientX - r.left - r.width / 2) / innerWidth * r.width * .4}px,${(e.clientY - r.top - r.height / 2) / innerHeight * r.height * .4}px)`; });
  init();
})();
