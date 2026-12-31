(function(){
  SS.setupNav();
  const data = SS.DATA;
  const params = new URLSearchParams(location.search);
  const paysId = Number(params.get('id')) || 1;
  const activeType = Number(params.get('type')) || 'all';

  const pays = data.pays.find(p => p.id_pays === paysId) || data.pays[0];
  const list = data.recettes
    .filter(r => r.id_pays === pays.id_pays)
    .slice()
    .sort((a,b) => a.id_type - b.id_type || String(a.titre).localeCompare(String(b.titre),'fr'));

  const typeCounts = new Map();
  list.forEach(r => typeCounts.set(r.id_type, (typeCounts.get(r.id_type) || 0) + 1));

  document.title = 'Saveurs & Santé — ' + pays.nom;
  document.getElementById('countryTitle').textContent = pays.nom;
  document.getElementById('countrySub').textContent =
    list.length + ' recettes de ' + pays.nom + ' · choisissez un type de plat pour filtrer, ou parcourez toute la liste.';

  const tabs = document.getElementById('typeTabs');
  const grid = document.getElementById('recipeGrid');
  const countEl = document.getElementById('resultCount');
  let selected = activeType === 'all' ? 'all' : (typeCounts.has(activeType) ? activeType : 'all');

  function cardHtml(r){
    const total = (r.temps_preparation_min || 0) + (r.temps_cuisson_min || 0);
    const photoHtml = `<img class="thumb-img" data-recipe-id="${r.id_recette}" data-pixabay-image="1" src="assets/img/default.jpg" alt="${SS.escapeHtml(r.titre)}" loading="lazy">`;
    return `<article class="recipe-card">
      <a class="recipe-thumb-link" href="recette.html?id=${r.id_recette}&from=pays&pays=${pays.id_pays}" aria-label="Voir la recette : ${SS.escapeHtml(r.titre)}">
        <div class="recipe-thumb">
          ${photoHtml}
          <span class="thumb-country">${SS.escapeHtml(pays.nom)}</span>
          <div class="thumb-title">${SS.escapeHtml(r.titre)}</div>
        </div>
      </a>
      <div class="recipe-body">
        <div class="recipe-badges">
          <span class="badge green">${SS.escapeHtml(r.type_plat)}</span>
          <span class="badge">${SS.escapeHtml(r.difficulte)}</span>
        </div>
        <h3><a href="recette.html?id=${r.id_recette}&from=pays&pays=${pays.id_pays}">${SS.escapeHtml(r.titre)}</a></h3>
        <div class="recipe-meta">
          <span><strong>Temps</strong><br>${SS.fmtMin(total)}</span>
          <span><strong>Budget / pers.</strong><br>${Number(r.budget_personne).toFixed(2)} MAD</span>
          <span><strong>Type</strong><br>${SS.escapeHtml(r.type_plat)}</span>
          <span><strong>Pays</strong><br>${SS.escapeHtml(pays.nom)}</span>
        </div>
        <div class="card-actions">
          <a class="btn btn-primary btn-small" href="recette.html?id=${r.id_recette}&from=pays&pays=${pays.id_pays}">Voir la recette</a>
        </div>
      </div>
    </article>`;
  }

  function renderTabs(){
    const all = [{id:'all', nom:'Tous les plats', count:list.length}]
      .concat(data.type_plat.filter(t => typeCounts.has(t.id_type)).map(t => ({id:t.id_type, nom:t.nom, count:typeCounts.get(t.id_type)})));
    tabs.innerHTML = all.map(t =>
      `<button type="button" class="filter-type${selected === t.id ? ' active' : ''}" data-type="${t.id}" aria-pressed="${selected === t.id}">${SS.escapeHtml(t.nom)}<small>(${t.count})</small></button>`
    ).join('');
    tabs.querySelectorAll('[data-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        selected = btn.dataset.type === 'all' ? 'all' : Number(btn.dataset.type);
        renderTabs();
        renderGrid();
      });
    });
  }

  function renderGrid(){
    const shown = selected === 'all' ? list : list.filter(r => r.id_type === selected);
    const typeName = selected === 'all' ? 'tous les types' : (data.type_plat.find(t => t.id_type === selected) || {}).nom || '';
    countEl.textContent = shown.length + ' recette(s) affichée(s) · ' + pays.nom + ' · ' + typeName;
    grid.innerHTML = shown.map(cardHtml).join('');
    SS.loadPixabayImages(grid);
  }

  renderTabs();
  renderGrid();
})();
