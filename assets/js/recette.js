(function(){
  SS.setupNav();
  const params = new URLSearchParams(location.search);
  const id = Number(params.get('id'));
  const from = params.get('from');
  const r = SS.recipeById(id);

  const notFound = document.getElementById('recipeNotFound');
  const content = document.getElementById('recipeContent');
  if(!r){
    notFound.classList.remove('hidden');
    content.classList.add('hidden');
    return;
  }

  document.title = 'Saveurs & Santé — ' + r.titre;

  // back link
  const back = document.getElementById('backLink');
  if(from === 'choisir'){
    back.href = 'choisir.html';
    back.textContent = '← Retour aux choix';
  } else if(from === 'pays'){
    const pays = params.get('pays') || r.id_pays;
    back.href = 'pays.html?id=' + encodeURIComponent(pays);
    back.textContent = '← Retour aux plats du pays';
  } else {
    const pays = params.get('pays') || r.id_pays;
    const type = params.get('type') || '';
    back.href = type ? 'pays.html?id=' + encodeURIComponent(pays) + '&type=' + encodeURIComponent(type)
                     : 'livre.html?pays=' + encodeURIComponent(pays);
    back.textContent = '← Retour au sommaire';
  }

  const photo = document.getElementById('rPhoto');
  photo.alt = 'Photo de ' + r.titre;
  photo.dataset.recipeId = String(r.id_recette);
  photo.src = 'assets/img/default.jpg';
  SS.loadPixabayImages(photo.parentNode);

  // content
  document.getElementById('rTitle').textContent = r.titre;
  const total = (r.temps_preparation_min||0) + (r.temps_cuisson_min||0);
  document.getElementById('rMeta').textContent = [r.pays, r.type_plat, r.difficulte, 'Préparation ' + SS.fmtMin(r.temps_preparation_min), 'Cuisson ' + SS.fmtMin(r.temps_cuisson_min), 'Total ' + SS.fmtMin(total)].join(' · ');
  document.getElementById('rPortionsNote').textContent = 'Portions de base : ' + r.portions_base + ' personne(s). Ajustez la quantité ci-dessous.';

  const portionInput = document.getElementById('portionInput');
  const base = r.portions_base || 1;
  portionInput.value = base;

  function formatQty(qty, unit){
    let n;
    if(unit === 'kg' || unit === 'L'){
      if(unit === 'kg' && qty < 1){ n = Math.round(qty*1000); return n + ' g'; }
      if(unit === 'L' && qty < 1){ n = Math.round(qty*1000); return n + ' ml'; }
      n = Math.round(qty * 100) / 100;
      return trimNum(n) + ' ' + unit;
    }
    n = Math.round(qty * 100) / 100;
    return trimNum(n) + (unit === 'pièce' ? ' pièce(s)' : (' ' + unit));
  }
  function trimNum(n){
    if(Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
    return String(Number(n.toFixed(2))).replace(/\.0+$/,'').replace(/(\.\d*[1-9])0+$/,'$1');
  }

  function renderIngredients(){
    const people = Math.min(30, Math.max(1, Number(portionInput.value) || base));
    portionInput.value = people;
    const ratio = people / base;
    const ul = document.getElementById('rIngredients');
    ul.innerHTML = (r.ingredients||[]).map(ing => {
      const qty = ing.q * ratio;
      return `<li><span>${SS.escapeHtml(ing.nom)}</span><span style="color:#3D352E;white-space:nowrap;">${formatQty(qty, ing.u)}</span></li>`;
    }).join('');
    const totalBudget = r.budget_total * ratio;
    document.getElementById('rBudget').textContent = 'Budget indicatif : ' + totalBudget.toFixed(2) + ' MAD au total (' + (totalBudget / people).toFixed(2) + ' MAD par personne).';
  }
  portionInput.addEventListener('input', renderIngredients);
  renderIngredients();

  // steps
  document.getElementById('rSteps').innerHTML = (r.etapes||[]).map(s => `<li><p>${SS.escapeHtml(s.t)}</p></li>`).join('');

  // source
  document.getElementById('rSource').textContent = 'Source : ' + r.source + '. Prix indicatifs en MAD.';

  // favorite
  const favBtn = document.getElementById('favBtn');
  function refreshFav(){
    const u = SS.currentUser();
    const fav = u && SS.isFav(u.email, r.id_recette);
    favBtn.textContent = fav ? '★ Dans vos favoris' : '☆ Ajouter aux favoris';
  }
  favBtn.addEventListener('click', () => {
    const u = SS.currentUser();
    if(!u){ location.href = 'compte.html?next=' + encodeURIComponent('recette.html?id=' + r.id_recette + (from?('&from='+from):'')); return; }
    SS.toggleFav(u.email, r.id_recette);
    refreshFav();
  });
  refreshFav();

  // discovered tracking
  const u = SS.currentUser();
  if(u && from === 'choisir'){
    SS.addSeen(u.email, r.id_recette);
  }

  document.getElementById('printBtn').addEventListener('click', () => window.print());
})();
