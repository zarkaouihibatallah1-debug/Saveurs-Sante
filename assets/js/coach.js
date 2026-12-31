/* Coach culinaire intelligent — V1
   Guidage une étape à la fois, règles de confiance, substitution, minuteur,
   avertissement sécurité alimentaire. Aucune clé API côté client. */
(function () {
  const panel = document.getElementById('coachPanel');
  if (!panel || !window.SS) return;

  const params = new URLSearchParams(location.search);
  const r = SS.recipeById(Number(params.get('id')));
  if (!r || !Array.isArray(r.etapes) || !r.etapes.length) return;

  const STORE = 'ss_coach_' + r.id_recette;
  const $ = (id) => document.getElementById(id);
  const el = {
    start: $('coachStartBtn'), exit: $('coachExitBtn'),
    subtitle: $('coachSubtitle'), modeHint: $('coachModeHint'),
    counter: $('coachStepCounter'), timeNote: $('coachTimeNote'),
    fill: $('coachProgressFill'), stepText: $('coachStepText'),
    stepIng: $('coachStepIngredients'), portionsNote: $('coachPortionsNote'),
    feedback: $('coachFeedback'), confiance: $('coachConfiance'),
    observation: $('coachObservation'), message: $('coachMessage'),
    confirmBox: $('coachConfirmActions'), confirmYes: $('coachConfirmYes'), confirmNo: $('coachConfirmNo'),
    cameraBox: $('coachCameraBox'), video: $('coachVideo'),
    camEnable: $('coachCamEnable'), camAnalyze: $('coachCamAnalyze'),
    photoInput: $('coachPhotoInput'), camHint: $('coachCamHint'),
    questionRow: $('coachQuestionInput'), askBtn: $('coachAskBtn'),
    askFocus: $('coachAskFocusBtn'), answer: $('coachAnswer'),
    timerDisplay: $('coachTimerDisplay'), timerNote: $('coachTimerNote'),
    timerManual: $('coachTimerManual'), timerBtn: $('coachTimerBtn'),
    repeat: $('coachRepeatBtn'), stepDone: $('coachStepDoneBtn'),
    clear: $('coachClearBtn'),
    recipeSimple: document.querySelector('.recipe-simple'),
    source: $('rSource'), portionInput: $('portionInput')
  };

  const MODE_HINTS = {
    texte: 'Mode texte : lisez l’instruction et avancez avec « Étape terminée ».',
    camera: 'Mode caméra : montrez votre préparation puis cliquez sur « Analyser la photo » (ou choisissez une photo).',
    vocal: 'Mode vocal : l’instruction est lue à voix haute ; si votre navigateur le permet, dites « étape terminée ». Les boutons restent visibles.',
    combine: 'Mode combiné : instruction lue à voix haute + analyse photo ; les boutons restent visibles.'
  };
  const CONFIANCE_LABEL = { elevee: 'Confiance : Élevée', moyenne: 'Confiance : Moyenne', faible: 'Confiance : Faible' };

  let active = false;
  let step = 0;
  let mode = 'texte';
  let finished = false;
  let stream = null;
  let recognition = null;
  let timerId = null;
  let timerLeft = 0;
  let advanceTimeout = null;
  let persist = true;

  function norm(s) {
    return String(s || '').toLowerCase().replace(/[’‘`´]/g, "'");
  }
  function save() {
    if (!persist) return;
    try { localStorage.setItem(STORE, JSON.stringify({ step, mode })); } catch (e) { /* stockage indisponible */ }
  }
  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (saved && typeof saved === 'object') {
        if (Number.isInteger(saved.step) && saved.step >= 0 && saved.step < r.etapes.length) step = saved.step;
        if (MODE_HINTS[saved.mode]) mode = saved.mode;
      }
    } catch (e) { /* ignoré */ }
  }

  function trimNum(n) {
    if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
    return String(Number(n.toFixed(2))).replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
  }
  function formatQty(qty, unit) {
    let n;
    if (unit === 'kg' && qty < 1) return Math.round(qty * 1000) + ' g';
    if (unit === 'L' && qty < 1) return Math.round(qty * 1000) + ' ml';
    n = trimNum(Math.round(qty * 100) / 100);
    return n + (unit === 'pièce' ? ' pièce(s)' : (' ' + unit));
  }
  function peopleCount() {
    const base = r.portions_base || 1;
    return Math.min(30, Math.max(1, Number(el.portionInput && el.portionInput.value) || base));
  }
  function stepDuration(text) {
    const m = /(\d+)\s*(?:h|heures?|min|minutes?)\b/i.exec(text || '');
    if (!m) return 0;
    const n = Number(m[1]);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return /^h/i.test(m[2].replace(/^\s*/, '')) || /^heures?/i.test(m[2]) ? Math.min(240, n * 60) : Math.min(240, n);
  }
  function speak(text) {
    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'fr-FR';
      u.rate = 1;
      window.speechSynthesis.speak(u);
    } catch (e) { /* synthèse indisponible */ }
  }

  function hideFeedback() {
    el.feedback.className = 'coach-feedback hidden';
    el.confirmBox.classList.add('hidden');
    el.observation.classList.add('hidden');
    el.observation.textContent = '';
    el.message.textContent = '';
  }
  function showFeedback(type, label, message, observation, showConfirm) {
    el.feedback.className = 'coach-feedback conf-' + type + (type === 'faible' && label === 'Erreur' ? ' is-error' : '');
    el.confiance.textContent = label;
    el.message.textContent = message || '';
    if (observation) {
      el.observation.textContent = 'Observation : ' + observation;
      el.observation.classList.remove('hidden');
    } else {
      el.observation.classList.add('hidden');
    }
    el.confirmBox.classList.toggle('hidden', !showConfirm);
  }
  function showAnswer(text, warning) {
    el.answer.textContent = text;
    el.answer.className = 'coach-answer' + (warning ? ' is-warning' : '');
  }

  function stopCamera() {
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      stream = null;
    }
    el.video.srcObject = null;
    el.video.hidden = true;
    el.camAnalyze.disabled = true;
    el.camEnable.textContent = 'Autoriser la caméra';
  }
  function stopVoice() {
    if (recognition) {
      try { recognition.abort(); } catch (e) { /* ignoré */ }
      recognition = null;
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (e) { /* ignoré */ }
    }
  }
  function stopTimer() {
    if (timerId) { clearInterval(timerId); timerId = null; }
    timerLeft = 0;
    el.timerDisplay.classList.remove('running');
    el.timerBtn.textContent = 'Démarrer le minuteur';
  }
  function clearAdvance() {
    if (advanceTimeout) { clearTimeout(advanceTimeout); advanceTimeout = null; }
  }

  function applyMode() {
    document.querySelectorAll('.coach-mode-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
    el.modeHint.textContent = MODE_HINTS[mode];
    el.cameraBox.classList.toggle('hidden', !(mode === 'camera' || mode === 'combine'));
    if (!(mode === 'camera' || mode === 'combine')) stopCamera();
    if ((mode === 'vocal' || mode === 'combine') && active && !finished) {
      startVoiceCommands();
      speak(r.etapes[step].t);
    } else {
      stopVoice();
    }
    save();
  }

  function startVoiceCommands() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      el.modeHint.textContent = MODE_HINTS[mode] + ' Reconnaissance vocale non disponible ici : utilisez les boutons.';
      return;
    }
    try {
      recognition = new SR();
      recognition.lang = 'fr-FR';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (ev) => {
        const said = (ev.results[0][0].transcript || '').toLowerCase();
        if (/termin[ée]|j['’]ai fini|étape suivante/.test(said)) {
          advance();
        } else if (/r[ée]p[ée]t|r[ée]p[ée]te/.test(said)) {
          speak(r.etapes[step].t);
        } else if (/minuteur/.test(said)) {
          startTimer();
        } else {
          showFeedback('moyenne', 'Confiance : Moyenne',
            'Je n’ai pas compris « ' + said + ' ». Utilisez les boutons visibles pour continuer.', '', false);
        }
      };
      recognition.onerror = () => {
        el.modeHint.textContent = MODE_HINTS[mode] + ' Micro indisponible : les boutons restent utilisables.';
      };
      recognition.start();
    } catch (e) {
      el.modeHint.textContent = MODE_HINTS[mode] + ' Reconnaissance vocale indisponible : utilisez les boutons.';
    }
  }

  function renderStep() {
    clearAdvance();
    stopTimer();
    hideFeedback();
    el.answer.classList.add('hidden');
    if (finished) {
      el.counter.textContent = 'Préparation terminée';
      el.timeNote.textContent = '';
      el.fill.style.width = '100%';
      el.stepText.textContent = 'Toutes les étapes sont terminées. Bon appétit !';
      el.stepIng.innerHTML = '';
      el.portionsNote.textContent = 'Vous pouvez revenir sur une étape en recommençant le coach.';
      el.stepDone.textContent = 'Recommencer le coach';
      el.stepDone.disabled = false;
      el.timerManual.classList.add('hidden');
      el.timerNote.textContent = '';
      el.timerDisplay.textContent = '--:--';
      el.camAnalyze.disabled = true;
      return;
    }
    const text = r.etapes[step].t;
    const people = peopleCount();
    const ratio = people / (r.portions_base || 1);
    const normText = norm(text);
    const matched = (r.ingredients || []).filter(ing => normText.indexOf(norm(ing.nom)) !== -1);
    const list = matched.length ? matched : (r.ingredients || []).slice(0, 4);
    el.stepIng.innerHTML = list.map(ing =>
      '<li>' + SS.escapeHtml(ing.nom) + ' : ' + formatQty(ing.q * ratio, ing.u) + '</li>'
    ).join('');
    el.counter.textContent = 'Étape ' + (step + 1) + ' / ' + r.etapes.length;
    el.timeNote.textContent = 'Temps total de la recette : ' + SS.fmtMin((r.temps_preparation_min || 0) + (r.temps_cuisson_min || 0));
    el.fill.style.width = Math.round(((step + 1) / r.etapes.length) * 100) + '%';
    el.stepText.textContent = text;
    el.portionsNote.textContent = 'Quantités affichées pour ' + people + ' personne(s).';
    el.stepDone.textContent = 'Étape terminée';
    el.stepDone.disabled = false;
    el.camAnalyze.disabled = !(stream && stream.active);
    const duration = stepDuration(text);
    el.timerManual.classList.toggle('hidden', duration > 0);
    el.timerNote.textContent = duration > 0
      ? 'Durée indiquée dans l’étape : ' + duration + ' min.'
      : 'Aucune durée chiffrée dans cette étape : saisissez vos minutes si vous voulez un minuteur.';
    el.timerDisplay.textContent = duration > 0 ? String(duration).padStart(2, '0') + ':00' : '--:--';
    save();
  }

  function advance() {
    clearAdvance();
    stopTimer();
    stopVoice();
    hideFeedback();
    if (step + 1 < r.etapes.length) {
      step += 1;
      renderStep();
      if (mode === 'vocal' || mode === 'combine') {
        startVoiceCommands();
        speak(r.etapes[step].t);
      }
    } else {
      finished = true;
      renderStep();
      showFeedback('elevee', CONFIANCE_LABEL.elevee, 'Bravo, toutes les étapes ont été validées manuellement. Bon appétit !', '', false);
    }
  }

  function startTimer() {
    if (timerId) { stopTimer(); return; }
    const duration = stepDuration(r.etapes[step].t);
    const chosen = duration > 0 ? duration : Number(el.timerManual.value);
    if (!Number.isFinite(chosen) || chosen < 1 || chosen > 240) {
      el.timerNote.textContent = 'Indiquez une durée en minutes (1 à 240) pour démarrer le minuteur.';
      el.timerManual.classList.remove('hidden');
      el.timerManual.focus();
      return;
    }
    timerLeft = Math.round(chosen * 60);
    el.timerDisplay.classList.add('running');
    el.timerBtn.textContent = 'Arrêter le minuteur';
    const tick = () => {
      const m = String(Math.floor(timerLeft / 60)).padStart(2, '0');
      const s = String(timerLeft % 60).padStart(2, '0');
      el.timerDisplay.textContent = m + ':' + s;
      if (timerLeft <= 0) {
        stopTimer();
        showFeedback('elevee', 'Minuteur terminé', 'Le temps prévu pour cette étape est écoulé. Vérifiez votre préparation avant de continuer.', '', false);
        speak('Minuteur terminé. Vérifiez votre préparation.');
        return;
      }
      timerLeft -= 1;
    };
    tick();
    timerId = setInterval(tick, 1000);
  }

  async function analyzePhoto(file) {
    if (!file) return;
    clearAdvance();
    showFeedback('moyenne', 'Analyse en cours…', 'J’examine votre photo par rapport à l’étape actuelle.', '', false);
    el.camAnalyze.disabled = true;
    const form = new FormData();
    form.append('action', 'analyse');
    form.append('id_recette', String(r.id_recette));
    form.append('etape', String(step));
    form.append('photo', file, file.name || 'photo.jpg');
    try {
      const resp = await fetch('coach.php', { method: 'POST', body: form });
      let data;
      try { data = await resp.json(); } catch (e) { data = null; }
      if (!resp.ok || !data || typeof data.message !== 'string') {
        showFeedback('faible', 'Erreur', 'Réponse du serveur invalide ou service momentanément indisponible. Vérifiez votre connexion, ou validez l’étape manuellement avec « Étape terminée ».', '', false);
        return;
      }
      const label = CONFIANCE_LABEL[data.confiance] || 'Confiance : Faible';
      const type = data.confiance === 'elevee' ? 'elevee' : (data.confiance === 'moyenne' ? 'moyenne' : 'faible');
      const needsConfirm = data.action === 'confirmer';
      showFeedback(type, label, data.message, data.observation, needsConfirm);
      if (data.message) speak(data.message);
      if (data.etape_validee === true) {
        showFeedback('elevee', label, data.message + ' (Étape validée — passage à l’étape suivante…)', data.observation, false);
        advanceTimeout = setTimeout(advance, 1600);
      }
    } catch (e) {
      showFeedback('faible', 'Erreur', 'Pas de connexion pendant l’analyse. Réessayez, ou confirmez l’étape manuellement avec « Étape terminée ».', '', false);
    } finally {
      el.camAnalyze.disabled = !(stream && stream.active);
      el.photoInput.value = '';
    }
  }

  async function askQuestion() {
    const question = el.questionRow.value.trim();
    if (!question) {
      el.questionRow.focus();
      return;
    }
    el.askBtn.disabled = true;
    showAnswer('Question en cours de traitement…', false);
    const form = new FormData();
    form.append('action', 'question');
    form.append('id_recette', String(r.id_recette));
    form.append('etape', String(step));
    form.append('question', question);
    try {
      const resp = await fetch('coach.php', { method: 'POST', body: form });
      let data;
      try { data = await resp.json(); } catch (e) { data = null; }
      if (!resp.ok || !data || typeof data.reponse !== 'string') {
        showAnswer('Pas de réponse du serveur. Vérifiez votre connexion, ou utilisez les boutons de validation.', true);
        return;
      }
      const prefix = CONFIANCE_LABEL[data.confiance] ? '(' + CONFIANCE_LABEL[data.confiance] + ') ' : '';
      showAnswer(prefix + data.reponse + (data.securite ? ' ' + data.securite : ''), !!data.avertissement);
      if (data.reponse) speak(data.reponse);
    } catch (e) {
      showAnswer('Connexion interrompue. Réessayez dans un instant.', true);
    } finally {
      el.askBtn.disabled = false;
    }
  }

  async function enableCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      el.camHint.textContent = 'Caméra inaccessible sur ce navigateur : utilisez « Choisir une photo » ci-dessous.';
      return;
    }
    el.camHint.textContent = 'Demande d’autorisation de la caméra…';
    try {
      stopCamera();
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      el.video.srcObject = stream;
      el.video.hidden = false;
      await el.video.play();
      el.camAnalyze.disabled = false;
      el.camEnable.textContent = 'Arrêter la caméra';
      el.camHint.textContent = 'Caméra active : montrez votre préparation puis cliquez sur « Analyser la photo ». La photo n’est pas conservée après réponse.';
    } catch (e) {
      stopCamera();
      el.camHint.textContent = 'Caméra inaccessible ou autorisation refusée : utilisez « Choisir une photo » ci-dessous.';
    }
  }

  function startCoach() {
    active = true;
    finished = false;
    panel.classList.remove('hidden');
    el.recipeSimple.classList.add('hidden');
    el.source.classList.add('hidden');
    el.start.parentElement.classList.add('hidden');
    renderStep();
    applyMode();
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function exitCoach() {
    active = false;
    clearAdvance();
    stopCamera();
    stopVoice();
    stopTimer();
    panel.classList.add('hidden');
    el.recipeSimple.classList.remove('hidden');
    el.source.classList.remove('hidden');
    el.start.parentElement.classList.remove('hidden');
  }
  function clearCoachData() {
    try { localStorage.removeItem(STORE); } catch (e) { /* ignoré */ }
    persist = false;
    stopCamera(); stopVoice(); stopTimer(); clearAdvance();
    step = 0; mode = 'texte'; finished = false;
    hideFeedback();
    el.answer.classList.add('hidden');
    el.questionRow.value = '';
    renderStep();
    applyMode();
    persist = true;
    showFeedback('elevee', 'Données effacées', 'Votre progression dans le coach a été effacée. Aucune photo n’est conservée.', '', false);
  }

  restore();
  renderStep();
  applyMode();

  el.start.addEventListener('click', startCoach);
  el.exit.addEventListener('click', exitCoach);
  document.querySelectorAll('.coach-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      mode = btn.dataset.mode;
      applyMode();
    });
  });
  el.stepDone.addEventListener('click', () => {
    if (finished) {
      finished = false;
      step = 0;
      renderStep();
      applyMode();
    } else {
      advance();
    }
  });
  el.confirmYes.addEventListener('click', advance);
  el.confirmNo.addEventListener('click', () => {
    hideFeedback();
    showFeedback('moyenne', CONFIANCE_LABEL.moyenne, 'Reprenez une photo plus nette ou validez l’étape manuellement avec « Étape terminée ».', '', false);
  });
  el.askFocus.addEventListener('click', () => el.questionRow.focus());
  el.askBtn.addEventListener('click', askQuestion);
  el.questionRow.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') askQuestion(); });
  el.timerBtn.addEventListener('click', startTimer);
  el.repeat.addEventListener('click', () => {
    if ('speechSynthesis' in window && mode !== 'vocal' && mode !== 'combine') {
      speak(r.etapes[step].t);
    } else if (mode === 'vocal' || mode === 'combine') {
      startVoiceCommands();
      speak(r.etapes[step].t);
    } else {
      showFeedback('moyenne', 'Mode texte', r.etapes[step].t, '', false);
    }
  });
  el.camEnable.addEventListener('click', () => {
    if (stream) { stopCamera(); el.camHint.textContent = 'Caméra arrêtée. Vous pouvez toujours choisir une photo.'; }
    else { enableCamera(); }
  });
  el.camAnalyze.addEventListener('click', () => {
    if (stream && el.video.videoWidth > 0) {
      const canvas = document.createElement('canvas');
      canvas.width = el.video.videoWidth;
      canvas.height = el.video.videoHeight;
      canvas.getContext('2d').drawImage(el.video, 0, 0);
      canvas.toBlob((blob) => {
        if (blob) analyzePhoto(blob);
        else showFeedback('faible', 'Erreur', 'Impossible de capturer l’image. Utilisez « Choisir une photo » ou validez manuellement.', '', false);
      }, 'image/jpeg', 0.85);
    } else {
      showFeedback('faible', 'Caméra', 'La caméra n’est pas prête. Utilisez « Choisir une photo » ou validez manuellement.', '', false);
    }
  });
  el.photoInput.addEventListener('change', () => { if (el.photoInput.files && el.photoInput.files[0]) analyzePhoto(el.photoInput.files[0]); });
  el.clear.addEventListener('click', clearCoachData);
  if (el.portionInput) el.portionInput.addEventListener('input', renderStep);
  window.addEventListener('pagehide', () => { stopCamera(); stopVoice(); });
})();
