(function () {
  const fallbackPath = (window.SS_BASE || '') + 'assets/img/default.jpg';
  const requests = new Map();
  const queue = [];
  const maxConcurrent = 3;
  let active = 0;
  let observer = null;
  let validatedImagesRequest = null;

  function requestServerImage(recipeId) {
    const request = fetch((window.SS_BASE || '') + 'pixabay.php?id='
      + encodeURIComponent(recipeId) + '&mode=image')
      .then(async response => {
        let result;
        try {
          result = await response.json();
        } catch (_) {
          throw new Error('Réponse Pixabay illisible.');
        }
        if (!response.ok) throw new Error(result.error || 'La recherche Pixabay a échoué.');
        if (typeof result.image_url !== 'string' || result.image_url === '') {
          throw new Error('Pixabay n’a pas renvoyé d’image valide.');
        }
        return result;
      });
    return request;
  }

  function requestValidatedImage(recipeId) {
    if (!validatedImagesRequest) {
      validatedImagesRequest = fetch((window.SS_BASE || '') + 'assets/data/validated-images.json')
        .then(response => {
          if (!response.ok) return null;
          return response.json();
        });
    }
    return validatedImagesRequest.then(images => {
      if (!images || typeof images !== 'object') return null;
      const image = images[String(recipeId)];
      if (!image || image.status !== 'validée'
        || typeof image.validated_url !== 'string' || image.validated_url === '') {
        return null;
      }
      return {
        image_url: image.validated_url,
        status: image.status,
        source: image
      };
    });
  }

  function requestImage(recipeId) {
    if (requests.has(recipeId)) return requests.get(recipeId);
    const request = requestValidatedImage(recipeId).then(
      image => image || requestServerImage(recipeId),
      () => requestServerImage(recipeId)
    );
    requests.set(recipeId, request);
    return request;
  }

  function processQueue() {
    while (active < maxConcurrent && queue.length) {
      const { image, recipeId } = queue.shift();
      if (!image.isConnected) continue;
      active++;
      image.dataset.pixabayState = 'loading';
      requestImage(recipeId).then(result => {
        if (!image.isConnected) return;
        image.dataset.pixabayStatus = result.status || 'à vérifier';
        image.dataset.pixabayFallback = result.status === 'introuvable' ? '1' : '';
        image.src = result.image_url;
        image.title = result.status === 'validée'
          ? 'Photo déjà validée.'
          : result.status === 'introuvable'
            ? 'Aucune photo Pixabay trouvée ; image locale de secours.'
            : 'Photo proposée par Pixabay ; correspondance à vérifier.';
      }).catch(error => {
        if (!image.isConnected) return;
        image.dataset.pixabayFallback = '1';
        image.dataset.pixabayStatus = 'erreur';
        image.title = 'Image de secours : ' + error.message;
        image.src = fallbackPath;
        console.error('Pixabay image request failed for recipe ' + recipeId + ':', error);
      }).finally(() => {
        active--;
        processQueue();
      });
    }
  }

  function queueImage(image) {
    if (!image || image.dataset.pixabayState) return;
    const recipeId = Number(image.dataset.recipeId)
      || (image.id === 'rPhoto' ? Number(new URLSearchParams(location.search).get('id')) : 0);
    if (!Number.isInteger(recipeId) || recipeId < 1) return;
    image.dataset.pixabayState = 'queued';
    queue.push({ image, recipeId });
    processQueue();
  }

  function loadPixabayImages(root) {
    const scope = root || document;
    const images = [];
    if (scope.nodeType === 1 && scope.matches('img[data-pixabay-image="1"]')) {
      images.push(scope);
    }
    if (typeof scope.querySelectorAll === 'function') {
      images.push(...scope.querySelectorAll('img[data-pixabay-image="1"]'));
    }
    if (!observer && 'IntersectionObserver' in window) {
      observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          observer.unobserve(entry.target);
          queueImage(entry.target);
        });
      }, { rootMargin: '300px' });
    }
    images.forEach(image => {
      if (image.dataset.pixabayState) return;
      if (observer) observer.observe(image);
      else queueImage(image);
    });
  }

  if (window.SS) window.SS.loadPixabayImages = loadPixabayImages;
})();
