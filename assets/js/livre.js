(function(){
  SS.setupNav();
  const data = SS.DATA;
  const root = document.getElementById('tocRoot');

  /* Compatibilité : les anciens liens « livre.html?pays=… » ouvrent la page du pays. */
  const params = new URLSearchParams(location.search);
  const oldPays = Number(params.get('pays'));
  if(oldPays){
    const type = Number(params.get('type'));
    location.replace('pays.html?id=' + oldPays + (type ? '&type=' + type : ''));
    return;
  }

  const byPays = new Map();
  data.recettes.forEach(r => {
    if(!byPays.has(r.id_pays)) byPays.set(r.id_pays, []);
    byPays.get(r.id_pays).push(r);
  });

  function roman(n){
    const vals = [[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];
    let out = '';
    for(const [v,s] of vals){ while(n >= v){ out += s; n -= v; } }
    return out || String(n);
  }

  root.innerHTML = data.pays.map((p, idx) => {
    const count = (byPays.get(p.id_pays) || []).length;
    return `<div class="country-block">
      <a class="country-line" href="pays.html?id=${p.id_pays}" aria-label="Voir tous les plats de ${SS.escapeHtml(p.nom)} (${count} recettes)">
        <span class="country-num">${roman(idx+1)}.</span>
        <span class="country-name">${SS.escapeHtml(p.nom)}</span>
        <span class="country-count">${count} recettes</span>
        <span class="country-arrow" aria-hidden="true">→</span>
      </a>
    </div>`;
  }).join('');
})();
