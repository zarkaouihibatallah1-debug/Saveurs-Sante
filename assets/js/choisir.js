(function(){
  SS.setupNav();
  const data = SS.DATA;
  const state = {
    ingredients: new Set(),
    occasion: null,
    pays: null,
    tempsMax: '',
    moment: null
  };

  const ingWrap = document.getElementById('ingredientOptions');
  const ingSearch = document.getElementById('ingredientSearch');
  const ingCount = document.getElementById('ingredientCount');
  const resultsGrid = document.getElementById('resultsGrid');
  const resultsSummary = document.getElementById('resultsSummary');
  const liveCount = document.getElementById('liveCount');
  const msgBox = document.getElementById('msgBox');
  const commonIds = new Set([1,2,3,4,5,7,8,9,10,11,12,13,14,16,17,19,20,21,28,30,31,32,33,34,35]);
  const quickRecipeMaxMinutes = 30;
  const storageKey = 'saveurs-sante-choix';
  /* Seuls les 4 moments demandés sont proposés dans l'assistant. */
  const allowedMomentIds = [1, 2, 3, 4];
  const momentLabels = {3: 'Goûter'};
  const momentOptions = data.moment
    .filter(m => allowedMomentIds.includes(m.id_moment))
    .map(m => ({id_moment: m.id_moment, nom: momentLabels[m.id_moment] || m.nom}));
  const momentName = id => (momentOptions.find(m => m.id_moment === id) || {}).nom || 'Peu importe';

  function saveChoices(){
    collectInputs();
    try{
      localStorage.setItem(storageKey, JSON.stringify({
        ingredients: [...state.ingredients],
        occasion: state.occasion,
        pays: state.pays,
        tempsMax: state.tempsMax,
        moment: state.moment
      }));
    }catch(e){}
  }

  function loadChoices(){
    /* Occasion obligatoire : « Repas quotidien » est présélectionnée pour éviter
       un blocage et permettre d'aller aux résultats en un seul clic. */
    state.occasion = 1;
    try{
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if(!saved || typeof saved !== 'object') return;
      state.ingredients = new Set((saved.ingredients || []).map(Number).filter(Boolean));
      state.occasion = saved.occasion === null ? 1 : (Number(saved.occasion) || 1);
      state.pays = saved.pays === null ? null : Number(saved.pays) || null;
      document.getElementById('prefTemps').value = saved.tempsMax || '';
      state.tempsMax = saved.tempsMax || '';
      const savedMoment = Number(saved.moment) || null;
      state.moment = allowedMomentIds.includes(savedMoment) ? savedMoment : null;
    }catch(e){}
  }

  document.querySelectorAll('[data-toggle]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.toggle).classList.toggle('open');
    });
  });

  function showMsg(text, type){
    msgBox.className = 'notice ' + (type || '');
    msgBox.textContent = text;
    msgBox.classList.remove('hidden');
  }
  function hideMsg(){ msgBox.classList.add('hidden'); msgBox.textContent=''; }

  function updateSummaries(){
    document.getElementById('sum-ingredients').textContent = state.ingredients.size ? (state.ingredients.size + ' ingrédient(s) sélectionné(s)') : 'Sélectionnez ce que vous avez';
    const occ = data.occasion.find(o => o.id_occasion === state.occasion);
    document.getElementById('sum-occasion').textContent = occ ? (occ.id_occasion === 4 ? occ.nom + ' · 30 min maximum' : occ.nom) : 'À choisir';
    const pays = data.pays.find(p => p.id_pays === state.pays);
    document.getElementById('sum-pays').textContent = pays ? pays.nom : 'Peu importe';
    const t = document.getElementById('prefTemps').value;
    document.getElementById('sum-temps').textContent = t ? (t + ' min maximum') : 'Peu importe';
    document.getElementById('sum-moment').textContent = momentName(state.moment);
    saveChoices();
  }

  function renderChoicesSummary(){
    const ingNames = [...state.ingredients].map(id =>
      (data.ingredient.find(i => i.id_ingredient === id) || {}).nom
    ).filter(Boolean);
    const occasionOption = data.occasion.find(o => o.id_occasion === state.occasion);
    const occasion = occasionOption ? (occasionOption.id_occasion === 4 ? occasionOption.nom + ' · 30 min maximum' : occasionOption.nom) : 'Non choisie';
    const pays = (data.pays.find(p => p.id_pays === state.pays) || {}).nom || 'Peu importe';
    const temps = state.tempsMax ? state.tempsMax + ' min maximum' : 'Peu importe';
    const moment = momentName(state.moment);
    const chips = [
      ['Ingrédients', ingNames.length ? ingNames.join(', ') : 'Aucun sélectionné'],
      ['Occasion', occasion],
      ['Pays', pays],
      ['Temps', temps],
      ['Moment', moment]
    ];
    document.getElementById('choicesSummary').innerHTML = chips.map(([label,value]) =>
      `<span class="choice-chip"><strong>${SS.escapeHtml(label)} :</strong> ${SS.escapeHtml(value)}</span>`
    ).join('');
  }

  function getIngredientList(){
    const q = ingSearch.value.trim().toLowerCase();
    let list = data.ingredient.slice();
    if(q){
      list = list.filter(i => i.nom.toLowerCase().includes(q));
    } else {
      list.sort((a,b) => (commonIds.has(b.id_ingredient)?1:0) - (commonIds.has(a.id_ingredient)?1:0) || a.nom.localeCompare(b.nom,'fr'));
    }
    return list.slice(0, q ? 60 : 30);
  }

  function renderIngredients(){
    const list = getIngredientList();
    ingWrap.innerHTML = list.map(i => {
      const sel = state.ingredients.has(i.id_ingredient) ? 'selected' : '';
      return `<button type="button" class="option-card ${sel}" data-ing="${i.id_ingredient}">
        <span class="opt-title">${SS.escapeHtml(i.nom)}</span>
        <span class="opt-sub">${SS.escapeHtml((data.categorie_ingredient.find(c=>c.id_categorie===i.id_categorie)||{}).nom || '')}</span>
      </button>`;
    }).join('');
    ingCount.textContent = state.ingredients.size ? (state.ingredients.size + ' ingrédient(s) sélectionné(s).') : 'Aucun ingrédient sélectionné (optionnel).';
    ingWrap.querySelectorAll('[data-ing]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.ing);
        if(state.ingredients.has(id)) state.ingredients.delete(id); else state.ingredients.add(id);
        renderIngredients();
        updateSummaries();
        hideMsg();
      });
    });
  }

  function renderChoiceGrid(containerId, items, idKey, labelKey, stateKey, allowNull){
    const box = document.getElementById(containerId);
    const list = allowNull ? [{[idKey]:null,[labelKey]:'Peu importe'}].concat(items) : items;
    box.innerHTML = list.map(item => {
      const val = item[idKey];
      const sel = state[stateKey] === val ? 'selected' : '';
      return `<button type="button" class="option-card ${sel}" data-val="${val===null?'':val}" data-key="${stateKey}">
        <span class="opt-title">${SS.escapeHtml(item[labelKey])}</span>
      </button>`;
    }).join('');
    box.querySelectorAll('[data-key]').forEach(btn => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.val;
        state[stateKey] = raw === '' ? null : Number(raw);
        renderChoiceGrid(containerId, items, idKey, labelKey, stateKey, allowNull);
        updateSummaries();
        hideMsg();
      });
    });
  }

  function collectInputs(){
    state.tempsMax = document.getElementById('prefTemps').value;
  }

  /* Recherche souple : les ingrédients servent uniquement à classer, jamais à exclure.
     L'occasion est obligatoire ; les filtres optionnels (pays, temps, moment) sont
     appliqués avec assouplissement progressif pour ne jamais laisser d'écran vide. */
  function matchRecipes(){
    collectInputs();
    const requestedMax = state.tempsMax !== '' ? Math.max(10, Number(state.tempsMax)) : null;
    const maxT = state.occasion === 4
      ? (requestedMax === null ? quickRecipeMaxMinutes : Math.min(requestedMax, quickRecipeMaxMinutes))
      : requestedMax;
    const selectedIngs = state.ingredients;

    const all = data.recettes.map(r => ({
      ...r,
      totalTime: (r.temps_preparation_min||0) + (r.temps_cuisson_min||0),
      ...SS.ingredientComparison(r, selectedIngs)
    }));

    /* Chaque recette proposée doit contenir AU MOINS UN des ingrédients choisis.
       Les ingrédients absents sont signalés « Sans '...' » et servent uniquement au tri. */
    const withIng = selectedIngs.size ? all.filter(r => r.count > 0) : all;

    const occOk = r => !state.occasion || r.occasions.some(o => o.id === state.occasion);
    const paysOk = r => !state.pays || r.id_pays === state.pays;
    const tempsOk = r => maxT === null || r.totalTime <= maxT;
    const momentOk = r => !state.moment
      || (allowedMomentIds.includes(state.moment) && (r.moments || []).some(m => m.id === state.moment));

    // Assouplissement progressif : temps, pays, moment, puis combinaisons ;
    // l'occasion et « au moins un ingrédient choisi » sont toujours conservés.
    const ladder = [
      [[paysOk, tempsOk, momentOk], ''],
      [[paysOk, momentOk], 'le temps maximum'],
      [[tempsOk, momentOk], 'le pays'],
      [[paysOk, tempsOk], 'le moment'],
      [[momentOk], 'le pays et le temps maximum'],
      [[tempsOk], 'le pays et le moment'],
      [[paysOk], 'le temps maximum et le moment'],
      [[], 'le pays, le temps maximum et le moment']
    ];
    let list = [], relaxed = '';
    for(const [tests, label] of ladder){
      list = withIng.filter(r => occOk(r) && tests.every(fn => fn(r)));
      if(list.length){ relaxed = label; break; }
    }
    if(!list.length){ list = withIng; relaxed = "l'occasion, le pays, le temps maximum et le moment"; }
    if(!list.length){ list = all; relaxed = 'tous les filtres'; }

    // Tri : le moins d'ingrédients manquants d'abord (= le plus d'ingrédients en commun),
    // puis budget par personne, temps total et titre (conformité à la requête du PDF).
    list.sort((a,b) => b.count - a.count
      || a.budget_personne - b.budget_personne
      || a.totalTime - b.totalTime
      || String(a.titre).localeCompare(String(b.titre),'fr'));

    // Pour expliquer un résultat très étroit sans jamais modifier les choix de l'utilisateur.
    const occIng = withIng.filter(occOk);
    const withoutTemps = occIng.filter(r => paysOk(r) && momentOk(r)).length;
    const withoutPays = occIng.filter(r => tempsOk(r) && momentOk(r)).length;
    const withoutMoment = occIng.filter(r => paysOk(r) && tempsOk(r)).length;
    return {list, relaxed, maxT, withoutTemps, withoutPays, withoutMoment, wideAll: occIng.length};
  }

  function renderResults(){
    hideMsg();
    if(!state.occasion){
      showMsg("Veuillez choisir une occasion avant d’afficher les recettes finales.", "error");
      resultsGrid.innerHTML = '';
      resultsSummary.textContent = '';
      liveCount.textContent = '';
      return;
    }

    const {list, relaxed, withoutTemps, withoutPays, withoutMoment, wideAll} = matchRecipes();
    const parts = [list.length + ' recette(s) finale(s)'];
    if(state.ingredients.size) parts.push('au moins un ingrédient choisi par recette', 'moins d’ingrédients « Sans » en premier');
    resultsSummary.textContent = parts.join(' · ') + '.';
    renderChoicesSummary();
    liveCount.textContent = list.length + ' recette(s) trouvée(s).';

    if(relaxed){
      showMsg('Aucune recette avec tous vos filtres : nous avons assoupli ' + relaxed + ', en gardant au moins un ingrédient choisi dans chaque recette.', 'notice');
    } else if(list.length <= 3 && (state.tempsMax !== '' || state.pays || state.moment)){
      const ingLabel = [...state.ingredients].map(id => SS.ingredientName(id)).filter(Boolean).join(', ');
      const nRec = n => n === 1 ? '1 recette' : n + ' recettes';
      const hints = [];
      if(state.tempsMax !== '' && withoutTemps > list.length){
        hints.push('sans le temps maximum (' + nRec(withoutTemps) + (ingLabel ? ' avec ' + ingLabel : '') + ')');
      }
      if(state.pays && withoutPays > list.length){
        hints.push('avec « Peu importe » pour le pays (' + nRec(withoutPays) + ')');
      }
      if(state.moment && withoutMoment > list.length){
        hints.push('avec « Peu importe » pour le moment (' + nRec(withoutMoment) + ')');
      }
      if(hints.length){
        showMsg((list.length === 1 ? '1 seule recette' : nRec(list.length)) + ' avec ces filtres. Pour en voir davantage, essayez ' + hints.join(' ou ') + ' — chaque recette garde au moins un ingrédient choisi.', 'notice');
      }
    }

    resultsGrid.innerHTML = list.slice(0, 60).map(r => cardHtml(r)).join('');
    SS.loadPixabayImages(resultsGrid);
  }

  function cardHtml(r){
    const total = r.totalTime;
    const photoHtml = `<img class="thumb-img" data-recipe-id="${r.id_recette}" data-pixabay-image="1" src="assets/img/default.jpg" alt="${SS.escapeHtml(r.titre)}" loading="lazy">`;
    return `<article class="recipe-card">
      <a class="recipe-thumb-link" href="recette.html?id=${r.id_recette}&from=choisir" aria-label="Voir la recette : ${SS.escapeHtml(r.titre)}">
        <div class="recipe-thumb">
          ${photoHtml}
          <span class="thumb-country">${SS.escapeHtml(r.pays)}</span>
          <div class="thumb-title">${SS.escapeHtml(r.titre)}</div>
        </div>
      </a>
      <div class="recipe-body">
        <div class="recipe-badges">
          <span class="badge green">${SS.escapeHtml(r.type_plat)}</span>
          <span class="badge">${SS.escapeHtml(r.difficulte)}</span>
          ${r.count ? `<span class="badge orange">${r.count} ingrédient(s) en commun</span>` : ''}
        </div>
        ${SS.ingredientBadgesHtml(r, state.ingredients)}
        <div class="recipe-meta">
          <span><strong>Temps</strong><br>${SS.fmtMin(total)}</span>
          <span><strong>Budget / pers.</strong><br>${Number(r.budget_personne).toFixed(2)} MAD</span>
          <span><strong>Difficulté</strong><br>${SS.escapeHtml(r.difficulte)}</span>
          <span><strong>Pays</strong><br>${SS.escapeHtml(r.pays)}</span>
        </div>
        <div class="card-actions">
          <a class="btn btn-primary btn-small" href="recette.html?id=${r.id_recette}&from=choisir">Voir la recette</a>
        </div>
      </div>
    </article>`;
  }

  function resetAll(){
    state.ingredients.clear();
    state.occasion = null;
    state.pays = null;
    state.tempsMax = '';
    state.moment = null;
    document.getElementById('ingredientSearch').value = '';
    document.getElementById('prefTemps').value = '';
    renderIngredients();
    renderChoiceGrid('occasionOptions', data.occasion, 'id_occasion', 'nom', 'occasion', false);
    renderChoiceGrid('paysOptions', data.pays, 'id_pays', 'nom', 'pays', true);
    renderChoiceGrid('momentOptions', momentOptions, 'id_moment', 'nom', 'moment', true);
    updateSummaries();
    hideMsg();
    resultsGrid.innerHTML = '';
    resultsSummary.textContent = 'Choisissez une occasion, puis cliquez sur “Voir les recettes finales”.';
    document.getElementById('choicesSummary').innerHTML = '';
    liveCount.textContent = '';
    try{ localStorage.removeItem(storageKey); }catch(e){}
  }

  document.getElementById('showResultsBtn').addEventListener('click', () => {
    renderResults();
    document.getElementById('resultsSection').scrollIntoView({behavior:'smooth', block:'start'});
  });
  document.getElementById('resetBtn').addEventListener('click', resetAll);
  ingSearch.addEventListener('input', renderIngredients);
  document.getElementById('prefTemps').addEventListener('input', () => { collectInputs(); updateSummaries(); hideMsg(); });

  loadChoices();
  renderIngredients();
  renderChoiceGrid('occasionOptions', data.occasion, 'id_occasion', 'nom', 'occasion', false);
  renderChoiceGrid('paysOptions', data.pays, 'id_pays', 'nom', 'pays', true);
  renderChoiceGrid('momentOptions', momentOptions, 'id_moment', 'nom', 'moment', true);
  updateSummaries();
  resultsSummary.textContent = 'Choisissez une occasion, puis cliquez sur “Voir les recettes finales”.';
})();
