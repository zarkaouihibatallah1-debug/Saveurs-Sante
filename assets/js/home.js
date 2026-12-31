(function () {
  const container = document.getElementById('homeRecipes');
  const recipes = (SS.DATA.recettes || []).slice(0, 3);
  container.innerHTML = recipes.map(recipe => `
    <a class="home-recipe-card" href="recette.html?id=${recipe.id_recette}">
      <img class="home-recipe-photo" data-pixabay-image="1" data-recipe-id="${recipe.id_recette}"
           src="assets/img/default.jpg" alt="Photo de ${SS.escapeHtml(recipe.titre)}" loading="lazy">
      <span class="home-recipe-country">${SS.escapeHtml(recipe.pays)}</span>
      <strong>${SS.escapeHtml(recipe.titre)}</strong>
    </a>
  `).join('');
  SS.loadPixabayImages(container);
})();
